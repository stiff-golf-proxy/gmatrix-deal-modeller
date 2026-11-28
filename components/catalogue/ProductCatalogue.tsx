'use client';

import { Package, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { saveProduct } from '@/app/actions/catalogue';
import type { FormState } from '@/app/actions/auth';
import { FormError, FormNotice } from '@/components/auth/AuthCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Group, Row } from '@/components/ui/Grouped';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { Toggle } from '@/components/ui/Toggle';
import { submitKeepingValues } from '@/components/ui/form';
import { formatMonths, formatPercent, formatRand } from '@/lib/format';
import { productHints } from '@/lib/validation/catalogue';

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  aliases: string[];
  unitCost: number;
  defaultSalePrice: number;
  defaultMonthlyFee: number;
  defaultPlatformFee: number;
  active: boolean;
  dealLines: number;
}

export function ProductCatalogue({ products, editable }: { products: ProductRow[]; editable: boolean }) {
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<'active' | 'all'>('active');
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => (show === 'all' || p.active) && (!q || [p.name, p.sku, ...p.aliases].some((s) => s.toLowerCase().includes(q))));
  }, [products, query, show]);

  if (products.length === 0) {
    return (
      <>
        <EmptyState icon={Package} title="No products yet" message="Add your first product to start modelling deals." action={editable ? <Button onClick={() => setEditing('new')}>Add product</Button> : undefined} />
        <ProductSheet product={editing} editable={editable} onClose={() => setEditing(null)} />
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search name, SKU or alias" label="Search products" />
        <SegmentedControl
          label="Show"
          value={show}
          onChange={setShow}
          segments={[
            { value: 'active', label: 'Active' },
            { value: 'all', label: 'All' },
          ]}
        />
        {editable ? (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden /> Add product
          </Button>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card">
        <div className="hidden grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] gap-4 border-b border-separator px-4 py-2.5 text-footnote font-medium text-label-2 lg:grid">
          <span>Product</span>
          <span className="text-right">Cost</span>
          <span className="text-right">Sale price</span>
          <span className="text-right">Monthly fee</span>
          <span className="text-right">Platform / yr</span>
        </div>
        {visible.length === 0 ? <p className="px-4 py-8 text-center text-subhead text-label-2">No products match “{query}”.</p> : null}
        <ul className="divide-y divide-separator">
          {visible.map((p) => {
            const h = productHints(p);
            return (
              <li key={p.id}>
                <button type="button" onClick={() => setEditing(p)} className="grid w-full gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] lg:items-center">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-body font-medium">{p.name}</span>
                      {!p.active ? <Badge>Inactive</Badge> : null}
                    </span>
                    <span className="block text-footnote text-label-2">
                      {p.sku}
                      {h.saleMargin !== null ? ` · sale margin ${formatPercent(h.saleMargin, 0)}` : ''}
                      {h.rentalPaybackMonths !== null ? ` · rental pays back in ${formatMonths(h.rentalPaybackMonths)}` : ''}
                    </span>
                  </span>
                  <Money label="Cost" value={p.unitCost} />
                  <Money label="Sale price" value={p.defaultSalePrice} />
                  <Money label="Monthly fee" value={p.defaultMonthlyFee} />
                  <Money label="Platform / yr" value={p.defaultPlatformFee} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="px-1 text-footnote text-label-2">All prices exclude VAT. Changing a price affects new deals only — existing deals keep the cost they were modelled with.</p>

      <ProductSheet product={editing} editable={editable} onClose={() => setEditing(null)} />
    </div>
  );
}

function Money({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-baseline justify-between gap-2 text-subhead lg:block lg:text-right">
      <span className="text-footnote text-label-2 lg:hidden">{label}</span>
      <span className="num">{value > 0 ? formatRand(value, value % 1 ? 2 : 0) : '—'}</span>
    </span>
  );
}

function ProductSheet({ product, editable, onClose }: { product: ProductRow | 'new' | null; editable: boolean; onClose: () => void }) {
  const isNew = product === 'new';
  const p = product && product !== 'new' ? product : null;
  return (
    <Sheet open={product !== null} onClose={onClose} title={isNew ? 'New product' : (p?.name ?? '')} subtitle={p ? `${p.sku}${p.dealLines ? ` · on ${p.dealLines} deal line${p.dealLines === 1 ? '' : 's'}` : ''}` : 'Prices exclude VAT'}>
      {product === null ? null : editable ? <ProductForm key={p?.id ?? 'new'} product={p} onDone={onClose} /> : <ProductReadOnly product={p!} />}
    </Sheet>
  );
}

function ProductReadOnly({ product: p }: { product: ProductRow }) {
  return (
    <div className="space-y-6">
      <Group>
        <Row label="Cost price" value={formatRand(p.unitCost, 2)} />
        <Row label="Sale price" value={formatRand(p.defaultSalePrice, 2)} />
        <Row label="Monthly fee" value={formatRand(p.defaultMonthlyFee, 2)} />
        <Row label="Platform fee / year" value={formatRand(p.defaultPlatformFee, 2)} />
      </Group>
      {p.description ? <p className="px-1 text-subhead text-label-2">{p.description}</p> : null}
      <p className="px-1 text-footnote text-label-2">Only Admin can change the catalogue.</p>
    </div>
  );
}

function ProductForm({ product: p, onDone }: { product: ProductRow | null; onDone: () => void }) {
  const [state, action, pending] = useActionState<FormState & { id?: string }, FormData>(saveProduct, {});
  const router = useRouter();
  const e = state.fieldErrors ?? {};
  const done = useRef(onDone);
  done.current = onDone;
  // Run once per successful save (not on every re-render the refresh causes).
  useEffect(() => {
    if (!state.ok) return;
    router.refresh();
    const t = setTimeout(() => done.current(), 700);
    return () => clearTimeout(t);
  }, [state, router]);
  const money = (n?: number) => (n === undefined ? '' : String(n));
  return (
    <form onSubmit={submitKeepingValues(action)} className="space-y-6" noValidate>
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <TextField label="Name" name="name" defaultValue={p?.name} error={e.name} autoComplete="off" />
        <TextField label="SKU" name="sku" defaultValue={p?.sku} error={e.sku} autoComplete="off" className="uppercase" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Cost price (R)" name="unitCost" inputMode="decimal" defaultValue={money(p?.unitCost)} error={e.unitCost} placeholder="0" />
        <TextField label="Sale price (R)" name="defaultSalePrice" inputMode="decimal" defaultValue={money(p?.defaultSalePrice)} error={e.defaultSalePrice} placeholder="0" />
        <TextField label="Monthly fee (R)" name="defaultMonthlyFee" inputMode="decimal" defaultValue={money(p?.defaultMonthlyFee)} error={e.defaultMonthlyFee} placeholder="0" hint="Rental / service, per unit" />
        <TextField label="Platform fee / year (R)" name="defaultPlatformFee" inputMode="decimal" defaultValue={money(p?.defaultPlatformFee)} error={e.defaultPlatformFee} placeholder="0" hint="Sale deals, per unit" />
      </div>
      <TextField label="Also known as" name="aliases" defaultValue={p?.aliases.join(', ')} error={e.aliases} hint="Other names customers use, separated by commas. Helps match uploaded quotes." autoComplete="off" />
      <TextField label="Description" name="description" defaultValue={p?.description ?? ''} error={e.description} autoComplete="off" />
      <div className="rounded-[var(--radius-card)] bg-surface px-4 py-1 shadow-card">
        <Toggle name="active" label="Active" description="Inactive products can’t be added to new deals." defaultChecked={p?.active ?? true} />
      </div>
      <FormError>{state.error}</FormError>
      <FormNotice>{state.message}</FormNotice>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {p ? 'Save' : 'Add product'}
        </Button>
      </div>
    </form>
  );
}
