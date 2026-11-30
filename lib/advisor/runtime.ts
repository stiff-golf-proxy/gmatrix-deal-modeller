import 'server-only';
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { submitForApproval } from '@/app/actions/approvals';
import { prisma } from '@/lib/db';
import type { CurrentUser } from '@/lib/session';
import { getSetting } from '@/lib/settings';
import { advisorScope } from './als';
import { describeScreen, isCustomerMode } from './context';
import { mockReply } from './mock';
import { buildSystemPrompt } from './prompt';
import { toolByName, TOOL_DEFINITIONS, type ToolCtx } from './tools';
import { TOOL_LABEL, type AdvisorEvent, type Card, type ScreenContext, type UiMessage } from './types';
import { monthSpendZar, recordUsage, type TurnUsage } from './usage';

type ApiMessage = Anthropic.Beta.BetaMessageParam;
export interface Stored {
  api: ApiMessage[];
  ui: UiMessage[];
}

const MAX_STEPS = 10;
/** The only tools in Customer mode: nothing about overheads, limits, other deals or other customers. */
export const CUSTOMER_MODE_TOOLS = new Set(['get_deal', 'list_products', 'run_scenario', 'compare_scenarios']);
const MAX_API_MESSAGES = 160;

export class AdvisorUnavailable extends Error {}

export const advisorMode = () => (process.env.ADVISOR_MODE === 'mock' ? 'mock' : 'claude');

export function readStored(raw: unknown): Stored {
  const v = raw as Partial<Stored> | unknown[] | null;
  if (!v || Array.isArray(v)) return { api: [], ui: [] };
  return { api: v.api ?? [], ui: v.ui ?? [] };
}

interface ModelResponse {
  content: Anthropic.Beta.BetaContentBlock[];
  stop_reason: string | null;
  usage: TurnUsage;
}

async function callModel(model: string, system: string, messages: ApiMessage[], onText: (d: string) => void, signal: AbortSignal): Promise<ModelResponse> {
  if (advisorMode() === 'mock') {
    const r = mockReply(messages as never);
    for (const b of r.content) if (b.type === 'text') onText(b.text);
    return { content: r.content as unknown as Anthropic.Beta.BetaContentBlock[], stop_reason: r.stop_reason, usage: { input: 0, output: 0, cacheRead: 0 } };
  }
  const client = new Anthropic();
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: 16000,
      // Tools and system are identical for the whole conversation, so this prefix stays cached.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: TOOL_DEFINITIONS as unknown as Anthropic.Beta.BetaToolUnion[],
      messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming,
    { signal },
  );
  stream.on('text', onText);
  const msg = await stream.finalMessage();
  const u = msg.usage;
  return { content: msg.content, stop_reason: msg.stop_reason, usage: { input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0 } };
}

function friendly(e: unknown): string {
  if (e instanceof AdvisorUnavailable) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return 'The Claude API key on the server was rejected. An Admin needs to check ANTHROPIC_API_KEY.';
  if (e instanceof Anthropic.RateLimitError) return 'Claude is busy right now. Try again in a minute.';
  if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.InternalServerError) return 'Couldn’t reach Claude just now. Your deal is unchanged — try again shortly.';
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status ?? 'unknown'}). Try rephrasing, or start a new conversation.`;
  if ((e as Error)?.name === 'AbortError') return 'Stopped.';
  console.error('[advisor]', e);
  return 'Something went wrong in the advisor. Your deal is unchanged unless a change card says otherwise.';
}

/**
 * One user turn (brief §11.5): context + message in, streamed text, tool calls through the same server
 * actions as the UI, cards out. History is append-only and stored with the conversation.
 */
export async function runTurn(opts: { user: CurrentUser; conversationId?: string | null; text?: string; confirm?: { actionId: string; decision: 'confirm' | 'cancel' }; documentId?: string; screen: ScreenContext; emit: (e: AdvisorEvent) => void; signal: AbortSignal }) {
  const { user, emit, signal, screen } = opts;
  const settings = await getSetting('advisor');
  if (!settings.enabled) throw new AdvisorUnavailable('The advisor is switched off in Settings → AI Advisor.');
  if (advisorMode() === 'claude' && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) throw new AdvisorUnavailable('The advisor isn’t switched on yet: an Admin needs to set ANTHROPIC_API_KEY on the server.');
  if (advisorMode() === 'claude' && settings.monthlyBudgetZar > 0 && (await monthSpendZar()) >= settings.monthlyBudgetZar) throw new AdvisorUnavailable('This month’s advisor budget has been used. An Admin can raise it in Settings → AI Advisor.');

  const ctxInfo = await describeScreen(user, screen);
  let convo = opts.conversationId ? await prisma.advisorConversation.findFirst({ where: { id: opts.conversationId, userId: user.id } }) : null;
  if (opts.conversationId && !convo) throw new AdvisorUnavailable('That conversation no longer exists. Start a new one.');
  // Never carry an internal conversation onto the customer's screen, or the other way round.
  if (convo && convo.customerMode !== isCustomerMode(screen)) throw new AdvisorUnavailable(isCustomerMode(screen) ? 'Start a new conversation for the customer presentation — earlier conversations stay private.' : 'That conversation was held in Customer mode. Start a new one here.');
  if (!convo) {
    const first = (opts.text ?? 'Conversation').replace(/\s+/g, ' ').trim();
    convo = await prisma.advisorConversation.create({
      data: { userId: user.id, dealId: ctxInfo.dealId, customerMode: isCustomerMode(screen), title: first.length > 70 ? `${first.slice(0, 67)}…` : first, model: settings.model, systemPrompt: buildSystemPrompt({ businessContext: settings.businessContext, userName: user.name, role: user.role.toLowerCase() }), messages: { api: [], ui: [] } },
    });
  }
  const stored = readStored(convo.messages);
  if (stored.api.length > MAX_API_MESSAGES) throw new AdvisorUnavailable('This conversation is getting long. Start a new one to keep answers sharp.');
  const turnId = randomUUID();
  emit({ type: 'meta', conversationId: convo.id, turnId });

  // ── The user's turn: a message, or the answer to a confirmation card. ──
  let userText = opts.text?.trim() ?? '';
  const ctx: ToolCtx = { user, conversationId: convo.id, turnId, customerMode: isCustomerMode(screen), openDealId: ctxInfo.dealId, emit, scenarioCards: new Map() };
  const assistantUi: Extract<UiMessage, { role: 'assistant' }> = { id: randomUUID(), role: 'assistant', turnId, text: '', cards: [], tools: [], at: new Date().toISOString() };
  const relay = (e: AdvisorEvent) => {
    if (e.type === 'text') assistantUi.text += e.delta;
    if (e.type === 'card') assistantUi.cards.push(e.card);
    emit(e);
  };
  ctx.emit = relay;

  if (opts.confirm) {
    const a = await prisma.advisorAction.findFirst({ where: { id: opts.confirm.actionId, userId: user.id, conversationId: convo.id, status: 'pending' } });
    if (!a) throw new AdvisorUnavailable('That request has already been answered.');
    let outcome: string;
    if (opts.confirm.decision === 'cancel') {
      await prisma.advisorAction.update({ where: { id: a.id }, data: { status: 'cancelled' } });
      outcome = `I cancelled: ${a.summary}`;
    } else {
      const input = a.input as { dealId: string; note?: string };
      const result = await advisorScope.run({ conversationId: convo.id }, async () => {
        if (a.tool === 'submit_for_approval') {
          const r = await submitForApproval(input.dealId, input.note);
          if (r.ok) relay({ type: 'changed', dealId: input.dealId, areas: ['stage', 'results'] });
          return r.ok ? `Submitted. ${'message' in r && r.message ? r.message : ''}`.trim() : `It failed: ${r.error}`;
        }
        if (a.tool === 'generate_proposal') {
          relay({ type: 'navigate', href: `/deals/${input.dealId}/proposal` });
          relay({ type: 'card', card: { kind: 'link', title: 'Download the proposal PDF', href: `/api/deals/${input.dealId}/proposal-pdf` } });
          return 'The proposal is open on screen.';
        }
        return 'Unknown action.';
      });
      await prisma.advisorAction.update({ where: { id: a.id }, data: { status: 'confirmed' } });
      outcome = `I confirm: ${a.summary} Result: ${result}`;
    }
    userText = outcome;
  }
  if (opts.documentId) userText = `${userText}\n\n[I attached a document: id ${opts.documentId}. Read it with analyse_document.]`.trim();
  if (!userText) throw new AdvisorUnavailable('Type a message first.');

  const api: ApiMessage[] = [...stored.api, { role: 'user', content: [{ type: 'text', text: ctxInfo.text }, { type: 'text', text: userText }] }];
  const userUi: UiMessage = { id: randomUUID(), role: 'user', text: opts.confirm ? (opts.confirm.decision === 'confirm' ? 'Confirmed' : 'Cancelled') : (opts.text ?? '').trim() + (opts.documentId ? ' 📎' : ''), at: new Date().toISOString() };
  const usage: TurnUsage = { input: 0, output: 0, cacheRead: 0 };
  const model = convo.model ?? settings.model;
  const system = convo.systemPrompt ?? buildSystemPrompt({ businessContext: settings.businessContext, userName: user.name, role: user.role.toLowerCase() });

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const res = await callModel(model, system, api, (d) => relay({ type: 'text', delta: d }), signal);
      usage.input += res.usage.input;
      usage.output += res.usage.output;
      usage.cacheRead += res.usage.cacheRead;
      // Assistant content goes back exactly as received (thinking blocks included).
      api.push({ role: 'assistant', content: res.content as unknown as Anthropic.Beta.BetaContentBlockParam[] });
      if (res.stop_reason === 'refusal') {
        relay({ type: 'text', delta: '\n\nI can’t help with that request.' });
        break;
      }
      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (!uses.length) break;
      if (res.stop_reason === 'max_tokens') {
        relay({ type: 'text', delta: '\n\nThat answer ran too long — ask for one change at a time.' });
        // The cut-off tool calls never run; answer them so the history stays valid.
        api.push({ role: 'user', content: uses.map((u) => ({ type: 'tool_result' as const, tool_use_id: u.id, is_error: true, content: 'Not run: the response was cut off.' })) });
        break;
      }
      if (assistantUi.text && !assistantUi.text.endsWith('\n')) relay({ type: 'text', delta: '\n\n' });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const u of uses) {
        const t = toolByName.get(u.name);
        const label = TOOL_LABEL[u.name] ?? u.name;
        assistantUi.tools.push({ id: u.id, label, status: 'running' });
        emit({ type: 'tool', id: u.id, name: u.name, label, status: 'running' });
        let content: string;
        let isError = false;
        if (!t) {
          content = JSON.stringify({ ok: false, error: `Unknown tool ${u.name}.` });
          isError = true;
        } else if (ctx.customerMode && !CUSTOMER_MODE_TOOLS.has(u.name)) {
          content = JSON.stringify({ ok: false, error: 'Not available in Customer mode — the customer may be watching. Offer to follow up after the meeting.' });
          isError = true;
        } else {
          // Inputs stream eagerly and aren't validated by the API, so validate every one here.
          const parsed = t.schema.safeParse(u.input);
          if (!parsed.success) {
            content = JSON.stringify({ ok: false, error: 'Invalid input', issues: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) });
            isError = true;
          } else {
            try {
              const out = await advisorScope.run({ conversationId: convo.id }, () => t.run(parsed.data as never, ctx));
              content = JSON.stringify(out);
              isError = !out.ok;
            } catch (e) {
              console.error('[advisor] tool failed', u.name, e);
              content = JSON.stringify({ ok: false, error: 'That step failed on the server. Nothing else was changed.' });
              isError = true;
            }
          }
        }
        const status = isError ? 'error' : 'done';
        assistantUi.tools = assistantUi.tools.map((x) => (x.id === u.id ? { ...x, status } : x));
        emit({ type: 'tool', id: u.id, name: u.name, label, status });
        results.push({ type: 'tool_result', tool_use_id: u.id, content, ...(isError ? { is_error: true } : {}) });
      }
      api.push({ role: 'user', content: results });
      for (const card of ctx.scenarioCards.values()) relay({ type: 'card', card });
      ctx.scenarioCards.clear();
      if (step === MAX_STEPS - 1) relay({ type: 'text', delta: '\n\nI’ve stopped after several steps — tell me if you want me to carry on.' });
    }
  } catch (e) {
    assistantUi.error = friendly(e);
    emit({ type: 'error', message: assistantUi.error });
    // Keep the history valid: drop a dangling assistant turn whose tool calls never got results.
    const lastMsg = api.at(-1);
    if (lastMsg?.role === 'assistant' && Array.isArray(lastMsg.content) && lastMsg.content.some((b) => (b as { type: string }).type === 'tool_use')) api.pop();
    if (api.at(-1)?.role === 'user' && api.length === stored.api.length + 1) api.pop();
  } finally {
    if (api.length > stored.api.length && api.at(-1)?.role === 'user') {
      // A trailing user turn (e.g. after an error) would make two user turns in a row next time.
      api.push({ role: 'assistant', content: [{ type: 'text', text: assistantUi.error ? '(The previous request failed.)' : '(Stopped.)' }] });
    }
    const ui = api.length > stored.api.length ? [...stored.ui, userUi, assistantUi] : stored.ui;
    await prisma.advisorConversation.update({ where: { id: convo.id }, data: { messages: { api: api as unknown as object[], ui: ui as unknown as object[] } as object, ...(convo.dealId ? {} : ctxInfo.dealId ? { dealId: ctxInfo.dealId } : {}) } });
    if (usage.input || usage.output) await recordUsage(user.id, model, usage, settings.usdToZar);
  }
  emit({ type: 'done' });
  return { conversationId: convo.id, turnId, cards: assistantUi.cards as Card[] };
}
