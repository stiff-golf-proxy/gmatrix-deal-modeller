/** Window events that connect the advisor panel with the rest of the app. */
export const openAdvisor = (detail: { conversationId?: string; prompt?: string } = {}) => window.dispatchEvent(new CustomEvent('advisor:open', { detail }));
export const reportScenario = (scenarioId: string | null) => window.dispatchEvent(new CustomEvent('advisor:scenario', { detail: { scenarioId } }));
export const announceChange = (dealId: string, areas: string[]) => window.dispatchEvent(new CustomEvent('advisor:changed', { detail: { dealId, areas } }));
export type ChangedDetail = { dealId: string; areas: string[] };
