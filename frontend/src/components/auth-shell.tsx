import { BrandMark } from "@/components/brand-mark";

type AuthShellProps = {
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
};

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <main className="relative flex min-h-svh flex-col justify-center overflow-hidden bg-background px-5 py-10">
      <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-brand/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-28 -left-16 size-72 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative mx-auto w-full max-w-md animate-rise">
        <div className="mb-7 grid gap-3">
          <BrandMark className="size-14" />
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">ScoreHistory</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>

        <div className="rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">{children}</div>

        <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>
      </div>
    </main>
  );
}
