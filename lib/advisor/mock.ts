import 'server-only';

/**
 * ADVISOR_MODE=mock: a scripted stand-in for Claude so the panel, tools, live sync, Undo and
 * confirmations can be exercised end to end without an API key (local runs and browser tests).
 * It recognises a handful of phrasings and calls the real tools; it is not an advisor.
 */
type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown };
type Msg = { role: 'user' | 'assistant'; content: string | { type: string; text?: string; content?: unknown; tool_use_id?: string; is_error?: boolean }[] };

let n = 0;
const call = (name: string, input: unknown): Block => ({ type: 'tool_use', id: `toolu_mock_${Date.now()}_${n++}`, name, input });

export function mockReply(messages: Msg[]): { content: Block[]; stop_reason: 'end_turn' | 'tool_use' } {
  const last = messages.at(-1)!;
  const parts = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content;
  const results = parts.filter((p) => p.type === 'tool_result');
  if (results.length) {
    const texts = results.map((r) => {
      const raw = typeof r.content === 'string' ? r.content : JSON.stringify(r.content);
      try {
        const j = JSON.parse(raw) as { ok?: boolean; error?: string; changes?: string[]; note?: string; status?: string };
        if (j.ok === false) return `I couldn’t do that: ${j.error}`;
        if (j.status === 'waiting_for_user_confirmation') return 'Tap Confirm in the card to go ahead.';
        if (j.changes?.length) return `Done — ${j.changes.join('; ')}.`;
        return j.note ?? 'Done.';
      } catch {
        return 'Done.';
      }
    });
    return { content: [{ type: 'text', text: [...new Set(texts)].join(' ') }], stop_reason: 'end_turn' };
  }
  const text = parts.filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n').replace(/<context>[\s\S]*?<\/context>/, '').trim().toLowerCase();
  if (/^i confirm|^confirmed|^i cancelled/.test(text)) return { content: [{ type: 'text', text: text.startsWith('i cancelled') ? 'No problem — nothing was changed.' : 'Done. Anything else on this deal?' }], stop_reason: 'end_turn' };
  if (/\bapprove (it|this|the deal)\b/.test(text)) return { content: [{ type: 'text', text: 'I can’t approve deals — only Admin or Management can, and never their own. I can submit it for approval if you like.' }], stop_reason: 'end_turn' };
  const calls: Block[] = [];
  const qty = text.match(/quantity (?:to )?(\d+)/);
  if (qty) calls.push(call('update_scenario', { patch: { lines: [{ product: 'GM-TRK-PRO', quantity: Number(qty[1]) }] } }));
  if (/\bfunder\b/.test(text)) calls.push(call('set_funding', { funding: { type: 'FUNDER' } }));
  const sim = text.match(/sim[^0-9]*(\d+)/);
  if (sim) calls.push(call('add_additional_cost', { label: 'SIM & data', amount: Number(sim[1]), frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }));
  const term = text.match(/(?:term|months?) (?:to )?(\d+)|(\d+)[- ]month rental/);
  if (/compare/.test(text)) calls.push(call('compare_scenarios', { variants: [12, 24, 36].map((t) => ({ label: `${t} months`, patch: { termMonths: t } })) }));
  else if (term && !qty) calls.push(call('update_scenario', { patch: { termMonths: Number(term[1] ?? term[2]) } }));
  if (/coverage/.test(text) && !/take me/.test(text)) calls.push(call('get_overhead_coverage', {}));
  if (/submit/.test(text)) calls.push(call('submit_for_approval', {}));
  if (/proposal/.test(text)) calls.push(call('generate_proposal', {}));
  const nav = text.match(/take me to (?:the )?(pipeline|overview|coverage|resellers|deals|customers)/);
  if (nav) calls.push(call('navigate', { screen: nav[1] === 'coverage' ? 'overview' : nav[1] }));
  if (/margin|cost price|what does it cost us/.test(text)) calls.push(call('get_deal', {}));
  if (!calls.length) return { content: [{ type: 'text', text: 'I’m running in test mode (no Claude API key), so I only understand a few scripted requests — for example “change the quantity to 200 and switch to the funder”, “add a SIM cost of 35”, “compare 12, 24 and 36 months”, “what does this do to coverage”, “submit for approval”, or “take me to the pipeline”.' }], stop_reason: 'end_turn' };
  return { content: [{ type: 'text', text: 'On it.' }, ...calls], stop_reason: 'tool_use' };
}
