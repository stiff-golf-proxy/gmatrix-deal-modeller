'use client';

import { MessageSquare, Sparkles } from 'lucide-react';
import { openAdvisor } from './events';

/** Advice is visible on the deal record (brief §11.5): the user's own conversations about this deal. */
export function DealConversations({ items }: { items: { id: string; title: string; updatedAt: string }[] }) {
  return (
    <section className="mt-10 rounded-[var(--radius-card)] bg-surface p-5 shadow-card" aria-labelledby="deal-advice">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="deal-advice" className="text-headline font-semibold">
          Advisor conversations
        </h2>
        <button type="button" onClick={() => openAdvisor()} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-subhead font-semibold text-accent hover:bg-accent-soft">
          <Sparkles className="size-4" aria-hidden /> Ask about this deal
        </button>
      </div>
      {items.length ? (
        <ul className="mt-2 divide-y divide-separator">
          {items.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => openAdvisor({ conversationId: c.id })} className="flex min-h-11 w-full items-center gap-3 py-2 text-left hover:text-accent">
                <MessageSquare className="size-4 shrink-0 text-label-2" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-subhead">{c.title}</span>
                <span className="shrink-0 text-caption text-label-2">{new Date(c.updatedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-subhead text-label-2">No conversations about this deal yet. Ask the advisor to stress-test the structure, compare terms or explain the numbers.</p>
      )}
    </section>
  );
}
