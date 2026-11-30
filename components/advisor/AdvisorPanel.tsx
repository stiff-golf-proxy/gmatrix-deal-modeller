'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUp, History, Loader2, Paperclip, Plus, RotateCcw, Sparkles, Square, X, AlertTriangle, Check } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listConversations, loadConversation, undoAdvisor } from '@/app/actions/advisor';
import { uploadDocument } from '@/app/actions/quotes';
import { cn } from '@/components/ui/cn';
import type { AdvisorEvent, Card, ScreenContext, UiMessage } from '@/lib/advisor/types';
import { AdvisorCard } from './Cards';
import { announceChange } from './events';
import { Markdown } from './Markdown';

type Assistant = Extract<UiMessage, { role: 'assistant' }>;

function screenFrom(path: string, scenarioId: string | null): ScreenContext {
  const deal = path.match(/^\/(?:deals|present)\/([^/?]+)/)?.[1];
  const reseller = path.match(/^\/resellers\/([^/?]+)/)?.[1];
  return { path, dealId: deal && deal !== 'import' ? deal : null, scenarioId: deal ? scenarioId : null, resellerId: reseller ?? null };
}

function starters(s: ScreenContext): string[] {
  if (s.path.startsWith('/present/')) return ['What would the monthly payment be over 24 months?', 'How does buying compare with renting over the term?'];
  if (s.dealId) return ['What does this deal do to our overhead coverage?', 'Compare 12, 24 and 36 months', 'The customer wants to own the devices but pay over 18 months with a 20% deposit. How should I structure it?', 'Why is the peak cash need what it is?'];
  if (s.path.startsWith('/pipeline')) return ['Which deals are likely to close this month, and what do they add to coverage?', 'Which deals are stalled, and what should I do about them?'];
  if (s.path.startsWith('/resellers')) return ['Which reseller brings in the most annuity, and who is falling behind?', 'How do resellers compare with Direct on margin?'];
  if (s.path === '/') return ['How far are we from covering overheads, and what would close the gap?', 'How many more rental units do we need?'];
  return ['Help me structure a deal for a new customer', 'Take me to the Overhead Coverage page'];
}

export function AdvisorPanel({ customerMode = false }: { customerMode?: boolean }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; title: string; updatedAt: string }[] | null>(null);
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const screen = useMemo(() => screenFrom(pathname, scenarioId), [pathname, scenarioId]);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
    opener.current = document.activeElement as HTMLElement | null;
    setOpen(true);
    setTimeout(() => input.current?.focus(), 80);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
    opener.current?.focus?.();
  }, []);

  const openConversation = useCallback(async (id: string) => {
    const r = await loadConversation(id);
    if (!r.ok) return setNotice(r.error);
    const undone = new Set(r.data.undone);
    setMessages(
      r.data.messages.map((m) =>
        m.role === 'assistant'
          ? { ...m, cards: m.cards.map((c) => (c.kind === 'change' && undone.has(c.actionId) ? { ...c, undone: true } : c.kind === 'confirm' && r.data.answered[c.actionId] ? { ...c, status: r.data.answered[c.actionId] as 'confirmed' | 'cancelled' } : c)) }
          : m,
      ),
    );
    setConversationId(r.data.id);
    setTitle(r.data.title);
    setView('chat');
    setNotice(null);
  }, []);

  // ⌘K / Ctrl K anywhere; open requests from buttons elsewhere in the app; the Deal Builder reports its scenario.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) hide();
        else show();
      } else if (e.key === 'Escape' && open) hide();
    };
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId?: string; prompt?: string }>).detail ?? {};
      show();
      if (d.conversationId && !customerMode) void openConversation(d.conversationId);
      if (d.prompt) setDraft(d.prompt);
    };
    const onScenario = (e: Event) => setScenarioId((e as CustomEvent<{ scenarioId: string | null }>).detail.scenarioId);
    window.addEventListener('keydown', onKey);
    window.addEventListener('advisor:open', onOpen);
    window.addEventListener('advisor:scenario', onScenario);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('advisor:open', onOpen);
      window.removeEventListener('advisor:scenario', onScenario);
    };
  }, [open, show, hide, openConversation, customerMode]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  }, [messages, reduce]);

  const refreshSoon = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => router.refresh(), 150);
  }, [router]);

  const updateLast = (fn: (m: Assistant) => Assistant) => setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 && m.role === 'assistant' ? fn(m) : m)));

  async function send(payload: { text?: string; confirm?: { actionId: string; decision: 'confirm' | 'cancel' }; documentId?: string }, shownText: string) {
    if (streaming) return;
    setNotice(null);
    const now = new Date().toISOString();
    setMessages((ms) => [...ms, { id: `u-${now}`, role: 'user', text: shownText, at: now }, { id: `a-${now}`, role: 'assistant', turnId: '', text: '', cards: [], tools: [], at: now }]);
    setStreaming(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch('/api/advisor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId, screen, ...payload }), signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error(res.status === 401 ? 'Your session has ended — sign in again.' : 'The advisor is unavailable right now.');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 2);
          if (!line.startsWith('data:')) continue;
          const e = JSON.parse(line.slice(5)) as AdvisorEvent;
          if (e.type === 'meta') {
            setConversationId(e.conversationId);
            if (!title) setTitle(shownText.slice(0, 70));
            updateLast((m) => ({ ...m, turnId: e.turnId }));
          } else if (e.type === 'text') updateLast((m) => ({ ...m, text: m.text + e.delta }));
          else if (e.type === 'tool') updateLast((m) => ({ ...m, tools: m.tools.some((t) => t.id === e.id) ? m.tools.map((t) => (t.id === e.id ? { ...t, status: e.status } : t)) : [...m.tools, { id: e.id, label: e.label, status: e.status }] }));
          else if (e.type === 'card') updateLast((m) => ({ ...m, cards: [...m.cards, e.card] }));
          else if (e.type === 'navigate') router.push(e.href);
          else if (e.type === 'changed') {
            announceChange(e.dealId, e.areas);
            refreshSoon();
          } else if (e.type === 'error') updateLast((m) => ({ ...m, error: e.message }));
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') updateLast((m) => ({ ...m, error: (err as Error).message }));
    } finally {
      setStreaming(false);
      abort.current = null;
      setTimeout(() => input.current?.focus(), 30);
    }
  }

  const submit = () => {
    const t = draft.trim();
    if (!t) return;
    setDraft('');
    void send({ text: t }, t);
  };

  const undo = async (args: { actionId?: string; turnId?: string }) => {
    setBusy(true);
    const r = await undoAdvisor({ actionId: args.actionId, conversationId: conversationId ?? undefined, turnId: args.turnId });
    setBusy(false);
    if (!r.ok) return setNotice(r.error);
    const done = new Set(r.data.undone);
    setMessages((ms) => ms.map((m) => (m.role === 'assistant' ? { ...m, cards: m.cards.map((c) => (c.kind === 'change' && done.has(c.actionId) ? { ...c, undone: true } : c)) } : m)));
    for (const d of r.data.dealIds) announceChange(d, ['lines', 'deal', 'more', 'funding', 'custom', 'costs', 'type', 'scenarios', 'results']);
    router.refresh();
  };

  const confirm = (actionId: string, decision: 'confirm' | 'cancel') => {
    setMessages((ms) => ms.map((m) => (m.role === 'assistant' ? { ...m, cards: m.cards.map((c) => (c.kind === 'confirm' && c.actionId === actionId ? { ...c, status: decision === 'confirm' ? 'confirmed' : 'cancelled' } : c)) } : m)));
    void send({ confirm: { actionId, decision } }, decision === 'confirm' ? 'Confirmed' : 'Cancelled');
  };

  const attach = async (file: File) => {
    setBusy(true);
    setNotice('Reading the document…');
    const fd = new FormData();
    fd.set('file', file);
    const r = await uploadDocument(fd);
    setBusy(false);
    setNotice(null);
    if (!r.ok) return setNotice(r.error);
    void send({ text: draft.trim() || `Please look at “${file.name}”.`, documentId: r.data.docId }, `${draft.trim() || `Please look at “${file.name}”.`} 📎`);
    setDraft('');
  };

  const newChat = () => {
    abort.current?.abort();
    setMessages([]);
    setConversationId(null);
    setTitle(null);
    setView('chat');
    setNotice(null);
    setTimeout(() => input.current?.focus(), 30);
  };

  const showHistory = async () => {
    setView('history');
    const r = await listConversations();
    setHistory(r.ok ? r.data : []);
  };

  return (
    <>
      {customerMode ? (
        <button type="button" onClick={show} aria-label="Open the advisor" className="glass fixed bottom-5 right-5 z-40 flex size-12 items-center justify-center rounded-full border border-separator text-accent shadow-sheet">
          <Sparkles className="size-5" aria-hidden />
        </button>
      ) : null}
      <AnimatePresence>
        {open ? (
          <motion.aside
            role="dialog"
            aria-label="Business Advisor"
            initial={reduce ? { opacity: 0 } : { x: '100%' }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: '100%' }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 42 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-separator bg-bg shadow-sheet sm:w-[440px]"
          >
            <header className="glass flex h-14 shrink-0 items-center gap-1 border-b border-separator px-2">
              <Sparkles className="ml-2 size-4 shrink-0 text-accent" aria-hidden />
              <div className="min-w-0 flex-1 px-1.5">
                <div className="truncate text-subhead font-semibold">{view === 'history' ? 'Conversations' : (title ?? 'Business Advisor')}</div>
                {customerMode ? <div className="text-caption text-caution">Customer mode — internal figures hidden</div> : null}
              </div>
              {!customerMode ? (
                <button type="button" onClick={showHistory} aria-label="Conversation history" className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                  <History className="size-[18px]" aria-hidden />
                </button>
              ) : null}
              <button type="button" onClick={newChat} aria-label="New conversation" className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                <Plus className="size-[18px]" aria-hidden />
              </button>
              <button type="button" onClick={hide} aria-label="Close the advisor" className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-surface-2">
                <X className="size-[18px]" aria-hidden />
              </button>
            </header>

            {view === 'history' ? (
              <div className="flex-1 overflow-y-auto p-3">
                {history === null ? <p className="p-4 text-subhead text-label-2">Loading…</p> : null}
                {history?.length === 0 ? <p className="p-4 text-subhead text-label-2">No conversations yet.</p> : null}
                <ul className="space-y-1">
                  {history?.map((h) => (
                    <li key={h.id}>
                      <button type="button" onClick={() => openConversation(h.id)} className={cn('w-full rounded-[var(--radius-control)] px-3 py-2.5 text-left hover:bg-surface-2', h.id === conversationId && 'bg-surface-2')}>
                        <span className="block truncate text-subhead font-medium">{h.title}</span>
                        <span className="text-caption text-label-2">{new Date(h.updatedAt).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={streaming}>
                {messages.length === 0 ? (
                  <div className="space-y-4 pt-6">
                    <div>
                      <h2 className="text-title-3 font-semibold">How can I help?</h2>
                      <p className="mt-1 text-subhead text-label-2">Ask about structuring, pricing, cash or the annuity strategy — or tell me what to change. Every figure comes from the calculation engine, and every change can be undone.</p>
                    </div>
                    <ul className="space-y-2">
                      {starters(screen).map((s) => (
                        <li key={s}>
                          <button type="button" onClick={() => void send({ text: s }, s)} className="w-full rounded-[12px] border border-separator bg-surface px-3.5 py-2.5 text-left text-subhead hover:border-accent hover:text-accent">
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <ol className="space-y-4">
                  {messages.map((m, idx) =>
                    m.role === 'user' ? (
                      <li key={m.id} className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-accent px-3.5 py-2 text-subhead text-accent-text">{m.text}</div>
                      </li>
                    ) : (
                      <li key={m.id} className="space-y-2">
                        {m.text ? (
                          <div className="text-subhead leading-relaxed">
                            <Markdown text={m.text} />
                          </div>
                        ) : null}
                        {m.tools.length ? (
                          <ul className="flex flex-wrap gap-1.5" aria-label="Steps">
                            {m.tools.map((t) => (
                              <li key={t.id} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption', t.status === 'error' ? 'bg-caution-soft text-caution' : 'bg-surface-2 text-label-2')}>
                                {t.status === 'running' ? <Loader2 className="size-3 animate-spin" aria-hidden /> : t.status === 'error' ? <AlertTriangle className="size-3" aria-hidden /> : <Check className="size-3" aria-hidden />}
                                {t.label}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {m.cards.map((c: Card, i) => (
                          <AdvisorCard key={i} card={c} busy={busy || streaming} onUndo={(actionId) => void undo({ actionId })} onConfirm={confirm} />
                        ))}
                        {m.cards.filter((c) => c.kind === 'change' && c.undoable && !c.undone).length > 1 ? (
                          <button type="button" disabled={busy || streaming} onClick={() => void undo({ turnId: m.turnId })} className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-footnote font-semibold text-accent hover:bg-accent-soft disabled:opacity-50">
                            <RotateCcw className="size-3.5" aria-hidden /> Undo all these changes
                          </button>
                        ) : null}
                        {m.error ? (
                          <p role="alert" className="rounded-[10px] bg-caution-soft px-3 py-2 text-footnote text-caution">
                            {m.error}
                          </p>
                        ) : null}
                        {streaming && idx === messages.length - 1 && !m.text && !m.tools.length ? (
                          <p className="flex items-center gap-2 text-footnote text-label-2">
                            <Loader2 className="size-3.5 animate-spin" aria-hidden /> Thinking…
                          </p>
                        ) : null}
                      </li>
                    ),
                  )}
                </ol>
              </div>
            )}

            {view === 'chat' ? (
              <form
                className="shrink-0 border-t border-separator bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                {notice ? <p className="mb-2 px-1 text-footnote text-caution">{notice}</p> : null}
                <div className="flex items-end gap-1.5 rounded-[18px] border border-separator-strong bg-bg px-1.5 py-1.5 focus-within:border-accent">
                  {!customerMode ? (
                    <>
                      <input
                        ref={fileInput}
                        type="file"
                        className="hidden"
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.eml,.csv"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void attach(f);
                        }}
                      />
                      <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || streaming} aria-label="Attach a quote or document" className="flex size-9 shrink-0 items-center justify-center rounded-full text-label-2 hover:bg-surface-2 disabled:opacity-50">
                        <Paperclip className="size-[18px]" aria-hidden />
                      </button>
                    </>
                  ) : null}
                  <label htmlFor="advisor-input" className="sr-only">
                    Message the advisor
                  </label>
                  <textarea
                    id="advisor-input"
                    ref={input}
                    rows={1}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        submit();
                      }
                    }}
                    placeholder="Ask or tell me what to change…"
                    className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-subhead outline-none placeholder:text-label-2"
                  />
                  {streaming ? (
                    <button type="button" onClick={() => abort.current?.abort()} aria-label="Stop" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-label text-bg">
                      <Square className="size-3.5 fill-current" aria-hidden />
                    </button>
                  ) : (
                    <button type="submit" disabled={!draft.trim()} aria-label="Send" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-text disabled:opacity-40">
                      <ArrowUp className="size-[18px]" aria-hidden />
                    </button>
                  )}
                </div>
                <p className="mt-1.5 px-1 text-caption text-label-2">Advice on contracts, VAT and accounting should be confirmed with finance or legal.</p>
              </form>
            ) : null}
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </>
  );
}
