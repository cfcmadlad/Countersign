"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RetryButton({ runId }: { runId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function retry() {
    setBusy(true);
    const answer = await fetch(`/api/runs/${runId}/retry`, { method: "POST" }).then((r) => r.json()).catch(() => ({ error: "The server did not answer. Please try again." }));
    setMessage(answer.error ?? null);
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="mt-4">
      <button type="button" onClick={() => void retry()} disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50">
        Try again
      </button>
      {message && <p role="alert" className="mt-2 text-sm text-red-800">{message}</p>}
    </div>
  );
}
