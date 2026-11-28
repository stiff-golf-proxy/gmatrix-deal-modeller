import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

export function SectionHeader({ title, summary }: { title: string; summary?: string }) {
  return (
    <div className="mb-6">
      <Link href="/settings" className="mb-2 -ml-1 inline-flex min-h-11 items-center text-subhead text-accent md:hidden">
        <ChevronLeft className="size-5" aria-hidden /> Settings
      </Link>
      <h2 className="text-title-1 font-bold">{title}</h2>
      {summary ? <p className="mt-1 text-subhead text-label-2">{summary}</p> : null}
    </div>
  );
}
