"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <Button onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}><span aria-live="polite">{copied ? "Copied" : "Copy"}</span></Button>;
}
