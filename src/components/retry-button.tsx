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
    <div className="mt-4">
      <Button onClick={() => void retry()} disabled={busy}>Try again</Button>
      {message && <p role="alert" className="mt-2 text-sm text-red-800">{message}</p>}
    </div>
  );
}
