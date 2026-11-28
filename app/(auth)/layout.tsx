import { Logo } from '@/components/shell/Sidebar';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo className="size-12" />
          <span className="text-footnote font-medium uppercase tracking-[0.08em] text-label-2">G Matrix</span>
        </div>
        {children}
      </div>
    </main>
  );
}
