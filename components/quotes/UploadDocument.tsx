'use client';

import { FileUp, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { uploadDocument } from '@/app/actions/quotes';
import { FormError } from '@/components/auth/AuthCard';
import { cn } from '@/components/ui/cn';

const ACCEPT = '.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.eml';

/** Drag-and-drop a quote, proposal, tender, PO or email; Claude reads it, then the review sheet opens. */
export function UploadDocument() {
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const send = (file: File) => {
    setError(null);
    setName(file.name);
    const fd = new FormData();
    fd.set('file', file);
    start(async () => {
      const r = await uploadDocument(fd);
      if (!r.ok) {
        setError(r.error);
        setName(null);
        return;
      }
      router.push(`/deals/import/${r.data.docId}`);
    });
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload a document"
        aria-busy={pending || undefined}
        onClick={() => !pending && input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !pending && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f && !pending) send(f);
        }}
        className={cn('flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed bg-surface p-8 text-center transition-colors', drag ? 'border-accent bg-accent-soft' : 'border-separator-strong hover:border-accent')}
      >
        {pending ? (
          <>
            <Loader2 className="size-8 animate-spin text-accent" aria-hidden />
            <p className="text-headline font-semibold">Reading {name}…</p>
            <p className="text-subhead text-label-2">Claude is working out the customer, products, prices and terms. This usually takes under a minute.</p>
          </>
        ) : (
          <>
            <FileUp className="size-8 text-accent" strokeWidth={1.5} aria-hidden />
            <p className="text-headline font-semibold">Drop a quote, proposal, tender, PO or email here</p>
            <p className="text-subhead text-label-2">PDF, Word, Excel, image, text or .eml · up to 15 MB. Nothing is added until you check it.</p>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) send(f);
            e.target.value = '';
          }}
        />
      </div>
      <FormError>{error}</FormError>
    </div>
  );
}
