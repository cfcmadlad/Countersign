"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-slate-600">Your invoice is safe. Please try again.</p>
      <button type="button" onClick={reset} className="mt-6 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white">Try again</button>
    </main>
  );
}
