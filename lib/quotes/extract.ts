import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { extractionSchema, type Extraction } from './schema';

export class ExtractionUnavailable extends Error {}

export interface CatalogueHint {
  id: string;
  sku: string;
  name: string;
  aliases: string[];
}

const SYSTEM = `You read commercial documents for G Matrix, a South African company that sells and rents cable-theft tracking devices with a monitoring platform.

Extract the deal from the document faithfully. Do not guess: use null where the document doesn't say, and give lower confidence where you are inferring. Amounts are South African rand; record whether the document's prices include VAT, and give line prices as written.

Match each line item to the catalogue by name, SKU, alias or obvious description, and give its id; use null when nothing in the catalogue matches. Decide the structure: SALE (customer buys the devices), RENTAL (a monthly all-inclusive service; G Matrix keeps the devices), INSTALMENT (customer buys and pays over time), HYBRID (an upfront hardware charge plus a monthly service fee), PILOT (a trial), or UNKNOWN.

List special conditions that a standard G Matrix agreement wouldn't contain, the details still needed for a binding agreement (registration number, signatory name and capacity, site addresses, start date…), and anything inconsistent you notice. Write the summary as one plain-English sentence, e.g. "36-month rental of 120 trackers to Acme Mining at R420 per unit per month, 15% deposit, installation included, 6% annual escalation."`;

/**
 * Ask Claude to understand the document (brief §10.1). The model is the Admin's choice in Settings →
 * AI Advisor (Claude Sonnet 5.5 by default, per the brief). Server-side refusal fallback is on, so a
 * policy decline is retried on a fallback model inside the same call.
 */
export async function extractWithClaude(input: { blocks: Anthropic.Beta.BetaContentBlockParam[]; catalogue: CatalogueHint[]; model: string; customers: string[] }): Promise<{ extraction: Extraction; model: string; usage: { input: number; output: number } }> {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) throw new ExtractionUnavailable('Document reading isn’t switched on yet: ANTHROPIC_API_KEY is not set on the server.');
  const client = new Anthropic();
  const catalogueText = input.catalogue.map((p) => `- id ${p.id} · ${p.sku} · ${p.name}${p.aliases.length ? ` (also: ${p.aliases.join(', ')})` : ''}`).join('\n');
  try {
    const response = await client.beta.messages.parse({
      model: input.model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(extractionSchema) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            ...input.blocks,
            { type: 'text', text: `Product catalogue:\n${catalogueText}\n\nExisting customers (for spelling only):\n${input.customers.slice(0, 200).join('\n')}\n\nExtract the deal from the document above.` },
          ],
        },
      ],
    });
    if (response.stop_reason === 'refusal') throw new ExtractionUnavailable('Claude declined to read this document. Enter the deal by hand instead.');
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) throw new ExtractionUnavailable('The document was too long or unclear to read in one pass. Try a shorter file, or enter the deal by hand.');
    return { extraction: response.parsed_output, model: response.model, usage: { input: response.usage.input_tokens, output: response.usage.output_tokens } };
  } catch (e) {
    if (e instanceof ExtractionUnavailable) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractionUnavailable('The Claude API key on the server was rejected. Check ANTHROPIC_API_KEY.');
    if (e instanceof Anthropic.RateLimitError) throw new ExtractionUnavailable('Claude is busy right now. Try again in a minute.');
    if (e instanceof Anthropic.BadRequestError) throw new ExtractionUnavailable(`Claude couldn’t read this file: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.InternalServerError) throw new ExtractionUnavailable('Couldn’t reach Claude. Try again shortly.');
    throw e;
  }
}
