export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-3xl font-semibold tracking-tight">Countersign</h1>
      <p className="mt-3 text-lg text-slate-600">AI reads. Rules decide. People handle the exceptions.</p>
      <p className="mt-8">
        This app is being built. The first working part finds text hidden inside a PDF.{" "}
        <a className="font-medium text-blue-700 underline" href="/api/checks/hidden-text">
          Run the hidden-text check
        </a>
      </p>
    </main>
  );
}
