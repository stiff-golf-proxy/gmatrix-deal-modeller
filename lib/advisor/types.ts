/** Shapes shared by the advisor server and the chat panel. No server code here. */

export type Card =
  | { kind: 'change'; actionId: string; dealId: string | null; title: string; lines: string[]; undoable: boolean; undone?: boolean }
  | { kind: 'scenario'; title: string; subtitle?: string; figures: { label: string; value: string }[]; approval?: { ok: boolean; reasons: string[] } }
  | { kind: 'compare'; title: string; columns: string[]; rows: { label: string; values: string[] }[] }
  | { kind: 'coverage'; title: string; from: number | null; to: number | null; detail: string }
  | { kind: 'confirm'; actionId: string; title: string; detail: string; confirmLabel: string; status?: 'pending' | 'confirmed' | 'cancelled' }
  | { kind: 'link'; title: string; href: string; detail?: string };

export type AdvisorEvent =
  | { type: 'meta'; conversationId: string; turnId: string }
  | { type: 'text'; delta: string }
  | { type: 'tool'; id: string; name: string; label: string; status: 'running' | 'done' | 'error' }
  | { type: 'card'; card: Card }
  | { type: 'navigate'; href: string }
  | { type: 'changed'; dealId: string; areas: string[] }
  | { type: 'done' }
  | { type: 'error'; message: string };

/** What the panel shows for one message; stored with the conversation. */
export type UiMessage =
  | { id: string; role: 'user'; text: string; at: string }
  | { id: string; role: 'assistant'; turnId: string; text: string; cards: Card[]; tools: { id: string; label: string; status: 'running' | 'done' | 'error' }[]; at: string; error?: string };

/** The screen the user is on, sent with every message so the advisor is context-aware (§11.1). */
export interface ScreenContext {
  path: string;
  dealId?: string | null;
  scenarioId?: string | null;
  resellerId?: string | null;
}

export const TOOL_LABEL: Record<string, string> = {
  get_deal: 'Reading the deal',
  search_deals: 'Searching deals',
  list_products: 'Checking the catalogue',
  list_customers: 'Looking up customers and resellers',
  run_scenario: 'Running the numbers',
  compare_scenarios: 'Comparing scenarios',
  get_overhead_coverage: 'Checking overhead coverage',
  get_approval_rules: 'Checking approval limits',
  get_pipeline: 'Reading the pipeline',
  get_reseller_performance: 'Reading reseller performance',
  analyse_document: 'Reading the document',
  navigate: 'Opening the page',
  create_deal: 'Creating the deal',
  create_opportunity: 'Adding the opportunity',
  clone_deal: 'Cloning the deal',
  add_scenario: 'Adding a scenario',
  update_scenario: 'Updating the scenario',
  add_additional_cost: 'Adding the cost',
  set_funding: 'Changing the funding',
  select_scenario: 'Choosing the scenario',
  update_opportunity: 'Updating the opportunity',
  generate_proposal: 'Preparing the proposal',
  submit_for_approval: 'Preparing the approval request',
  convert_to_agreement: 'Opening Convert to Agreement',
};
