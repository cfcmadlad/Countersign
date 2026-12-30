"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { post } from "@/lib/post";

export function RetryButton({ runId }: { runId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function retry() {
    setBusy(true);
    setMessage(await post(`/api/runs/${runId}/retry`));
    setBusy(false);
    router.refresh();
  }
  return (
    <div>
      <Button onClick={() => void retry()} disabled={busy}>{busy ? "Starting" : "Try again"}</Button>
      {message && <p role="alert" className="mt-2 font-semibold">{message}</p>}
    </div>
  );
}
