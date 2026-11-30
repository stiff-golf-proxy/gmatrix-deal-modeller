import { describe, expect, it, vi } from 'vitest';

// The toolset imports the app's server actions; stub the session layer (no Next.js request here).
vi.mock('@/auth', () => ({ auth: async () => null, signIn: async () => undefined, signOut: async () => undefined }));
vi.mock('@/lib/session', () => ({ requireUser: async () => { throw new Error('no session'); }, requirePermission: async () => { throw new Error('no session'); } }));
import { TOOL_DEFINITIONS, TOOLS, toolByName } from './tools';
import { buildSystemPrompt } from './prompt';
import { CUSTOMER_MODE_TOOLS } from './runtime';

describe('advisor toolset guardrails (brief §11.3)', () => {
  it('has exactly the reviewed toolset: nothing that approves, sends to DraftSmith, deletes, or changes prices, assumptions, limits or users', () => {
    // Adding a tool means reviewing it against §11.3 and updating this list on purpose.
    expect(TOOLS.map((t) => t.name).sort()).toEqual(
      ['add_additional_cost', 'add_scenario', 'analyse_document', 'clone_deal', 'compare_scenarios', 'convert_to_agreement', 'create_deal', 'create_opportunity', 'generate_proposal', 'get_approval_rules', 'get_deal', 'get_overhead_coverage', 'get_pipeline', 'get_reseller_performance', 'list_customers', 'list_products', 'navigate', 'run_scenario', 'search_deals', 'select_scenario', 'set_funding', 'submit_for_approval', 'update_opportunity', 'update_scenario'].sort(),
    );
  });
  it('asks for confirmation before anything bigger than a draft edit', () => {
    expect(toolByName.get('submit_for_approval')!.kind).toBe('confirm');
    expect(toolByName.get('generate_proposal')!.kind).toBe('confirm');
    // Convert to Agreement only opens the pre-flight review.
    expect(toolByName.get('convert_to_agreement')!.kind).toBe('navigate');
  });
  it('covers the brief’s toolset', () => {
    for (const n of ['get_deal', 'list_products', 'run_scenario', 'compare_scenarios', 'get_overhead_coverage', 'get_approval_rules', 'analyse_document', 'convert_to_agreement', 'create_opportunity', 'update_opportunity', 'navigate', 'create_deal', 'clone_deal', 'add_scenario', 'update_scenario', 'add_additional_cost', 'set_funding', 'generate_proposal', 'submit_for_approval']) expect(toolByName.has(n)).toBe(true);
  });
  it('publishes an object JSON schema for every tool, generated once', () => {
    for (const d of TOOL_DEFINITIONS) {
      expect(d.input_schema.type).toBe('object');
      expect(d.input_schema).not.toHaveProperty('$schema');
      expect(d.description.length).toBeGreaterThan(20);
    }
    expect(new Set(TOOL_DEFINITIONS.map((d) => d.name)).size).toBe(TOOL_DEFINITIONS.length);
  });
  it('validates inputs server-side', () => {
    expect(toolByName.get('update_scenario')!.schema.safeParse({ patch: { lines: [{ product: 'pro', quantity: -5 }] } }).success).toBe(false);
    expect(toolByName.get('update_opportunity')!.schema.safeParse({ stage: 'SIGNED' }).success).toBe(false);
    expect(toolByName.get('add_additional_cost')!.schema.safeParse({ label: 'SIM', amount: 35, frequency: 'MONTHLY', basis: 'PER_UNIT', classification: 'ANNUITY' }).success).toBe(true);
  });
  it('Customer mode only offers read tools that are redacted for the customer', () => {
    expect([...CUSTOMER_MODE_TOOLS].sort()).toEqual(['compare_scenarios', 'get_deal', 'list_products', 'run_scenario']);
    for (const n of CUSTOMER_MODE_TOOLS) expect(toolByName.get(n)!.kind).toBe('read');
  });
  it('the system prompt carries the non-negotiables', () => {
    const p = buildSystemPrompt({ businessContext: 'X', userName: 'Sam', role: 'sales' });
    expect(p).toMatch(/never from your own arithmetic/);
    expect(p).toMatch(/cannot approve deals/);
    expect(p).toMatch(/Never suggest ways to restructure purely to slip under a limit/);
    expect(p).toMatch(/Customer mode/);
    expect(p).toMatch(/IFRS 16/);
  });
});
