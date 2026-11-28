import type { ReactNode } from 'react';

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <div className="rounded-[var(--radius-sheet)] bg-surface p-6 shadow-card sm:p-8">
        <h1 className="text-title-2 font-bold">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-subhead text-label-2">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
      </div>
      {footer ? <div className="mt-5 text-center text-subhead">{footer}</div> : null}
    </>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[var(--radius-control)] bg-negative-soft px-3.5 py-2.5 text-subhead text-negative">
      {children}
    </p>
  );
}

export function FormNotice({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="status" className="rounded-[var(--radius-control)] bg-positive-soft px-3.5 py-2.5 text-subhead text-positive">
      {children}
    </p>
  );
}
