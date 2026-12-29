"use client";

import { FileUp, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SAMPLES } from "@/lib/samples";

export function UploadForm() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null); // the name of the file on its way
  const [error, setError] = useState<string | null>(null);

  async function upload(name: string, getFile: () => Promise<File>) {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      const file = await getFile();
      if (file.size > 4 * 1024 * 1024) throw new Error("This file is larger than 4 MB.");
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/runs", { method: "POST", body });
      const answer: { id?: string; error?: string } = await response.json().catch(() => ({}));
      if (!answer.id) throw new Error(answer.error ?? "The upload did not work. Please try again.");
      router.push(`/runs/${answer.id}`);
    } catch (problem) {
      setError(problem instanceof TypeError ? "The upload did not reach the server. Check your connection." : (problem as Error).message);
      setBusy(null);
    }
  }
  // A sample is sent like any other file.
  const sample = (file: string) => upload(file, async () => new File([await (await fetch(`/samples/${file}`)).blob()], file, { type: "application/pdf" }));

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_3fr]">
      <div>
        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) void upload(file.name, async () => file);
          }}
          className="flex h-full min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-6 py-8 text-center focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-200 hover:border-blue-700"
        >
          {busy ? <LoaderCircle className="size-8 animate-spin text-blue-700" aria-hidden /> : <FileUp className="size-8 text-blue-700" aria-hidden />}
          <span className="mt-3 text-base font-medium" aria-live="polite">{busy ? `Uploading ${busy}…` : "Drop a PDF here, or choose a file"}</span>
          <span className="mt-1 text-sm text-slate-600">Up to 4 MB and 5 pages</span>
          <input
            type="file"
            accept="application/pdf"
            disabled={busy !== null}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file.name, async () => file);
            }}
          />
        </label>
      </div>
      <div>
        <h2 className="text-sm font-medium">Or try a sample invoice</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {SAMPLES.map(({ file, title, about }) => (
            <li key={file}>
              <button type="button" disabled={busy !== null} onClick={() => void sample(file)}
                className="h-full w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-left text-sm outline-none hover:border-blue-700 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
                <span className="block font-medium text-blue-700">{title}</span>
                <span className="text-slate-600">{about}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="lg:col-span-2">
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <p className="text-sm text-slate-600">
          <strong className="font-medium text-slate-800">Use made-up invoices only.</strong> The AI runs on a free plan, where Google may review what is sent. Every company, order and bank account here is fictional.
        </p>
      </div>
    </div>
  );
}
