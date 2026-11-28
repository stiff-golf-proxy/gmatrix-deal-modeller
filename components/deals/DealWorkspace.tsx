'use client';

import { AlertCircle, BarChart3, Check, Lock } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Badge } from '@/components/ui/Badge';
import type { CatalogueProduct, ScenarioDraft } from '@/lib/deals/scenario';
import type { ApprovalRules } from '@/lib/engine';
import { DealBuilder } from './DealBuilder';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface DealMeta {
  id: string;
  reference: string;
  title: string;
  customerName: string;
  stageLabel: string;
  stageTone: 'positive' | 'negative' | 'caution' | 'neutral';
  ownerName: string;
}

export function DealWorkspace({ deal, scenarios, selectedId, catalogue, rules, editable, lockedReason }: { deal: DealMeta; scenarios: ScenarioDraft[]; selectedId: string; catalogue: CatalogueProduct[]; rules: ApprovalRules; editable: boolean; lockedReason?: string }) {
  const [save, setSave] = useState<{ state: SaveState; message?: string }>({ state: 'idle' });
  const onSave = useCallback((state: SaveState, message?: string) => setSave({ state, message }), []);
  return (
    <>
      <PageHeader
        width="max-w-6xl"
        back={{ href: '/deals', label: 'Deals' }}
        title={deal.customerName}
        actions={
          <Link href={`/deals/${deal.id}/compare`} className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-accent hover:bg-separator">
            <BarChart3 className="size-4" aria-hidden /> Compare
          </Link>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {deal.title} · {deal.reference} · {deal.ownerName}
            </span>
            <Badge tone={deal.stageTone}>{deal.stageLabel}</Badge>
            <SaveIndicator state={save.state} message={save.message} editable={editable} lockedReason={lockedReason} />
          </span>
        }
      />
      <div className="mx-auto max-w-6xl">
        <DealBuilder dealId={deal.id} initial={scenarios} initialSelectedId={selectedId} catalogue={catalogue} rules={rules} editable={editable} onSaveStateChange={onSave} />
      </div>
    </>
  );
}

function SaveIndicator({ state, message, editable, lockedReason }: { state: SaveState; message?: string; editable: boolean; lockedReason?: string }) {
  if (!editable)
    return (
      <span className="inline-flex items-center gap-1 text-footnote text-label-2">
        <Lock className="size-3.5" aria-hidden /> {lockedReason ?? 'Read only'}
      </span>
    );
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-1 text-footnote text-label-2">
      {state === 'saving' ? 'Saving…' : null}
      {state === 'saved' ? (
        <>
          <Check className="size-3.5 text-positive" aria-hidden /> Saved
        </>
      ) : null}
      {state === 'error' ? (
        <span className="inline-flex items-center gap-1 text-negative">
          <AlertCircle className="size-3.5" aria-hidden /> Not saved: {message}
        </span>
      ) : null}
      {state === 'idle' ? 'Changes save automatically' : null}
    </span>
  );
}
