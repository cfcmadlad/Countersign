"use client";

import { FileUp, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

const SAMPLE = "/samples/normal.pdf";

export function UploadForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(getFile: () => Promise<File>) {
    setBusy(true);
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
      setBusy(false);
    }
  }
  const sample = async () => new File([await (await fetch(SAMPLE)).blob()], "sample-normal.pdf", { type: "application/pdf" });

  return (
    <div className="mt-8">
      <label
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file && !busy) void upload(async () => file);
        }}
        className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-6 py-12 text-center focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-200 hover:border-blue-700"
      >
        {busy ? <LoaderCircle className="size-8 animate-spin text-blue-700" aria-hidden /> : <FileUp className="size-8 text-blue-700" aria-hidden />}
        <span className="mt-3 text-base font-medium" aria-live="polite">{busy ? "Uploading…" : "Drop a PDF here, or choose a file"}</span>
        <span className="mt-1 text-sm text-slate-600">Up to 4 MB and 5 pages</span>
        <input
          type="file"
          accept="application/pdf"
          disabled={busy}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(async () => file);
          }}
        />
      </label>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button type="button" disabled={busy} onClick={() => void upload(sample)} className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-50">
          Use the sample invoice
        </button>
        <a href={SAMPLE} target="_blank" className="text-blue-700 underline underline-offset-4">Look at it first</a>
      </div>
    </div>
  );
}
