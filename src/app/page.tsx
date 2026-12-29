import { UploadForm } from "@/components/upload-form";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Check an invoice</h1>
      <p className="mt-2 text-lg text-slate-600">AI reads. Rules decide. People handle the exceptions.</p>
      <UploadForm />
      <p className="mt-6 text-sm text-slate-600">
        <strong className="font-medium text-slate-800">Use made-up invoices only.</strong> The AI runs on a free plan, where Google may review what is
        sent. The companies, orders and bank accounts in this demo are fictional.
      </p>
    </main>
  );
}
