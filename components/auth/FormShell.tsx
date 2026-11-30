export function FormShell({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-3xl font-bold">{title}</h1>
      {intro && <p className="mt-2 text-muted">{intro}</p>}
      <div className="mt-8">{children}</div>
    </main>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-danger px-3 py-2 text-danger">
      {message}
    </p>
  );
}

export function EmailOffNotice({ children }: { children: React.ReactNode }) {
  return <p role="note" className="mb-6 rounded-lg border border-line bg-surface px-4 py-3 text-sm">{children}</p>;
}
