"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { OrderChoice, VendorChoice } from "@/lib/db/get-run";
import { post } from "@/lib/post";

type Kind = "accept" | "choose" | "correct" | "decline";
type Props = {
  url: string;
  reviewId?: number; // none when a manager reopens a rejected copy
  kinds: Kind[];
  mainLabel: string;
  orders?: (Pick<OrderChoice, "id" | "number" | "score" | "for" | "against"> & { items: string })[];
  vendors?: VendorChoice[];
  fields?: { key: string; label: string; value: string }[];
};

/** Where a person answers. Every answer needs a reason, and every check runs again afterwards. */
export function AnswerForm({ url, reviewId, kinds, mainLabel, orders = [], vendors = [], fields = [] }: Props) {
  const router = useRouter();
  const id = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const [typed, setTyped] = useState(Object.fromEntries(fields.map((f) => [f.key, f.value])));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const main = kinds.find((kind) => kind === "correct" || kind === "choose") ?? kinds.find((kind) => kind === "accept");

  async function send(kind: Kind) {
    if (kind === "choose" && chosen === null) return setMessage("Choose one first.");
    if (reason.trim().length < 3) return setMessage("Please write a short reason. It is kept in the history.");
    setBusy(true);
    const answer = kind === "choose" ? { kind, id: chosen } : kind === "correct" ? { kind, values: typed } : { kind };
    const problem = await post(url, { reviewId, reason, answer });
    setMessage(problem);
    if (problem) setBusy(false);
    router.refresh(); // on success this form disappears
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (main) void send(main); }} className="space-y-4">
      {orders.length > 0 && (
        <fieldset className="grid gap-3 md:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Which order is it for?</legend>
          {orders.map((order) => (
            <label key={order.id} className="flex cursor-pointer gap-3 rounded-lg border border-slate-300 p-4 text-sm has-checked:border-blue-700 has-checked:bg-blue-50 has-checked:ring-1 has-checked:ring-blue-700 has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <input type="radio" name="order" className="mt-1 accent-blue-700" checked={chosen === order.id} onChange={() => setChosen(order.id)} />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-3 font-medium"><span>{order.number}</span><span className="tabular-nums text-slate-600">{order.score} of 100</span></span>
                <span className="mt-1 block text-slate-700">{order.items}</span>
                {order.for.length > 0 && <span className="mt-2 block"><span className="font-medium text-emerald-800">For: </span>{order.for.join(" ")}</span>}
                <span className="mt-1 block"><span className="font-medium text-amber-900">Against: </span>{order.against.join(" ") || "Nothing found."}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {vendors.length > 0 && (
        <div className="max-w-md">
          <label htmlFor={`${id}-vendor`} className="mb-1 block text-sm font-medium">Which vendor is it from?</label>
          <Select id={`${id}-vendor`} value={chosen ?? ""} onChange={(event) => setChosen(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Choose a vendor</option>
            {vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} ({vendor.taxId})</option>)}
          </Select>
        </div>
      )}
      {fields.length > 0 && (
        <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-medium">Compare with the document, and correct what is wrong</legend>
          {fields.map((field) => (
            <div key={field.key}>
              <label htmlFor={`${id}-${field.key}`} className="mb-1 block text-sm text-slate-700 first-letter:uppercase">{field.label}</label>
              <Input id={`${id}-${field.key}`} value={typed[field.key]} onChange={(event) => setTyped({ ...typed, [field.key]: event.target.value })} />
            </div>
          ))}
        </fieldset>
      )}
      <div>
        <label htmlFor={`${id}-reason`} className="mb-1 block text-sm font-medium">Reason (required)</label>
        <Textarea id={`${id}-reason`} value={reason} maxLength={500} rows={2} onChange={(event) => setReason(event.target.value)} />
      </div>
      {message && <p role="alert" className="text-sm font-medium text-red-800">{message}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {main && <Button type="submit" disabled={busy}>{busy ? "Saving…" : mainLabel}</Button>}
        {kinds.includes("decline") && <Button variant="destructive" disabled={busy} onClick={() => void send("decline")}>Decline the invoice</Button>}
        <span className="text-sm text-slate-600">Every check runs again after your answer.</span>
      </div>
    </form>
  );
}
