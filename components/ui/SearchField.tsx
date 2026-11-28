'use client';

import { Search, X } from 'lucide-react';

export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-label-2" aria-hidden />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="block min-h-11 w-full rounded-[var(--radius-control)] bg-surface-2 pl-9 pr-10 text-body text-label placeholder:text-label-2 focus:outline-none focus:ring-4 focus:ring-accent-soft [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute right-0 top-0 flex size-11 items-center justify-center text-label-2">
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
