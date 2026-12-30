"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SAMPLES } from "@/lib/samples";
import { StateIcon, UploadArrow } from "./icons";
import { Keep } from "./keep";
import { rememberUpload } from "./last-upload";
import { Button } from "./ui/button";

/** Where an invoice comes in. The button is solid only when nothing else on the screen needs attention. */
export function UploadForm({ strong }: { strong: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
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
      if (!answer.id) throw new Error(answer.error ?? "Upload failed. Try again.");
      rememberUpload(answer.id, file);
      router.push(`/runs/${answer.id}`);
    } catch (problem) {
      setError(problem instanceof TypeError ? "Upload failed. Check your connection and try again." : (problem as Error).message);
      setBusy(null);
    }
  }
  // A sample is sent like any other file.
  const sample = (file: string) => upload(file, async () => new File([await (await fetch(`/samples/${file}`)).blob()], file, { type: "application/pdf" }));

  return (
    <section aria-label="Add an invoice" className="sheet mt-5 grid gap-x-7 gap-y-5 px-4 pt-5 pb-6 sm:px-6 md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div>
        <h1 className="mb-3 text-lg leading-tight font-semibold">Add an invoice</h1>
        <div
          data-upload
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) void upload(file.name, async () => file);
          }}
          className="flex h-51.5 flex-col items-center justify-center gap-2.5 rounded-lg border-2 border-dashed border-control bg-ground/50 px-3 text-center"
        >
          <p className="text-lg leading-tight font-semibold">Drop an invoice PDF here</p>
          <Button size="upload" variant={strong ? "solid" : "outline"} disabled={busy !== null} onClick={() => input.current?.click()} className="disabled:opacity-100"><UploadArrow />Choose a file</Button>
          <input
            ref={input} type="file" accept="application/pdf" hidden aria-label="Invoice PDF"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file.name, async () => file);
            }}
          />
          <p role="status" className="flex items-center gap-2 text-sm leading-tight text-soft">
            {busy ? <><StateIcon of="running" className="size-5" />Uploading {busy}</> : "Up to 4 MB, 5 pages"}
          </p>
          <p className="text-sm leading-tight text-soft">Demo app. Don&apos;t upload confidential invoices.</p>
        </div>
      </div>
      <div>
        <h2 className="mb-3 text-lg leading-tight font-semibold">Or try a sample</h2>
        <ul className="grid gap-3 xs:grid-cols-2 lg:grid-cols-4 md:max-lg:gap-2">
          {SAMPLES.map(({ file, title, about }) => (
            <li key={file}>
              <button type="button" disabled={busy !== null} onClick={() => void sample(file)}
                className="flex h-24.25 w-full flex-col justify-center gap-0.75 rounded-lg border border-control bg-surface px-3.5 text-left leading-tight hover:border-ink md:max-lg:h-16">
                <span className="text-md font-semibold">{title}</span>
                <span className="text-sm text-soft"><Keep>{about}</Keep></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {error && <p role="alert" className="flex items-center gap-2 font-semibold md:col-span-2"><StateIcon of="stopped" className="size-5.5" />{error}</p>}
    </section>
  );
}
