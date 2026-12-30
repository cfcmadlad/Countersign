import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page pt-5">
      <section className="sheet px-4 py-6 sm:px-6">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2">An invoice can only be opened by the visitor who uploaded it. Reset clears your invoices from this view.</p>
        <p className="mt-4"><Link href="/" className="link inline-flex min-h-6">Show all invoices</Link></p>
      </section>
    </main>
  );
}
