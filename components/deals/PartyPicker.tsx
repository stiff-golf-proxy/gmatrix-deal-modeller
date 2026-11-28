'use client';

export interface PartyOption {
  id: string;
  name: string;
}

const cls = 'min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body';

/**
 * Who G Matrix sells to: a direct customer, or a reseller (who is then the customer, brief §9.3).
 * Values are "c:<id>" / "r:<id>"; "" means a new customer when `allowNew` is set.
 */
export function PartyPicker({ id, name, value, onChange, customers, resellers, allowNew, error }: { id: string; name?: string; value: string; onChange: (v: string) => void; customers: PartyOption[]; resellers: PartyOption[]; allowNew?: boolean; error?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block px-1 text-footnote font-medium text-label-2">
        Sold to
      </label>
      <select id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint`} className={cls}>
        {!allowNew ? (
          <option value="" disabled>
            Choose a customer or reseller
          </option>
        ) : null}
        <optgroup label="Direct — customer">
          {customers.map((c) => (
            <option key={c.id} value={`c:${c.id}`}>
              {c.name}
            </option>
          ))}
          {allowNew ? <option value="">A new customer…</option> : null}
        </optgroup>
        {resellers.length ? (
          <optgroup label="Through a reseller">
            {resellers.map((r) => (
              <option key={r.id} value={`r:${r.id}`}>
                {r.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      <p id={`${id}-hint`} className="px-1 text-footnote text-label-2">
        {value.startsWith('r:') ? 'The reseller is the customer. Their price list is used instead of list prices.' : 'G Matrix sells to the end user directly.'}
      </p>
      {error ? (
        <p role="alert" className="px-1 text-footnote text-negative">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function EndUserField({ name, value, onChange }: { name?: string; value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor="end-user" className="block px-1 text-footnote font-medium text-label-2">
        End user (optional)
      </label>
      <input id="end-user" name={name} value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined} placeholder="Who the reseller is selling to" maxLength={160} aria-describedby="end-user-hint" className={cls} />
      <p id="end-user-hint" className="px-1 text-footnote text-label-2">
        For tracking the installed base and renewals. It doesn’t affect pricing or the contract.
      </p>
    </div>
  );
}
