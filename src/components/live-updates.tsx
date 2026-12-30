"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Follows the stages of one run and refreshes the page whenever the database records a change. */
export function LiveUpdates({ runId }: { runId: string }) {
  const router = useRouter();
  useEffect(() => {
    let stop = () => {};
    let ended = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Changes that arrive together need only one refresh.
    const refresh = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        router.refresh();
      }, 300);
    };
    void import("@supabase/supabase-js").then(({ createClient }) => {
      if (ended) return;
      const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
      client
        .channel(`run-${runId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "run_stages", filter: `run_id=eq.${runId}` }, refresh)
        .subscribe((status) => status === "SUBSCRIBED" && refresh()); // shows what happened before we were connected
      stop = () => void client.removeAllChannels();
    });
    // In case the live connection is blocked, for example by a company network.
    const fallback = setInterval(refresh, 5000);
    return () => {
      ended = true;
      stop();
      clearInterval(fallback);
      clearTimeout(timer);
    };
  }, [runId, router]);
  return null;
}
