/** A page whose content ships in a later milestone. */
export function Placeholder({ title, milestone, children }: { title: string; milestone: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted">This page arrives in {milestone}.</p>
      {children}
    </div>
  );
}
