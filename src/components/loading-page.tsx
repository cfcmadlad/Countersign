/** Grey shapes while a page loads. */
export const LoadingPage = () => (
  <main className="mx-auto max-w-7xl animate-pulse space-y-6 px-4 py-6 motion-reduce:animate-none sm:px-6" aria-busy="true">
    <p className="sr-only" role="status">Loading…</p>
    <div className="h-32 rounded-xl bg-slate-200" />
    <div className="grid gap-6 lg:grid-cols-2"><div className="h-96 rounded-xl bg-slate-200" /><div className="h-96 rounded-xl bg-slate-200" /></div>
  </main>
);
