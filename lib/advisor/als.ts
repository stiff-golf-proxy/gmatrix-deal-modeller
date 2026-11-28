import { AsyncLocalStorage } from 'node:async_hooks';

/** Set while an advisor tool runs, so every audit row it causes is tagged "via Advisor" (brief §11.3). */
export const advisorScope = new AsyncLocalStorage<{ conversationId: string }>();
export const viaAdvisor = () => !!advisorScope.getStore();
