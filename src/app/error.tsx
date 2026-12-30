"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="page pt-5">
      <section className="sheet px-4 py-6 sm:px-6">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">This page could not be loaded</h1>
        <p className="mt-2 mb-5">Saved invoices are not affected.</p>
        <Button onClick={reset}>Try again</Button>
      </section>
    </main>
  );
}
