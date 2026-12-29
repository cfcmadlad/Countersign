import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-2xl font-semibold">We could not find that page</h1>
      <p className="mt-2 text-slate-600">An invoice is visible only to the visitor who uploaded it. &quot;Start fresh&quot; also hides earlier ones.</p>
      <Link href="/" className="mt-6 inline-block text-blue-700 underline underline-offset-4">Check an invoice</Link>
    </main>
  );
}
