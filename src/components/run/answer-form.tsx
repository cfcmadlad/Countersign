"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Cross, Tick } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { OrderChoice, VendorChoice } from "@/lib/db/get-run";
import { post } from "@/lib/post";

type Kind = "accept" | "choose" | "correct" | "decline";
type Props = {
  url: string;
  reviewId?: number; // none when a manager reopens a rejected duplicate
  kinds: Kind[];
  acceptLabel: string;
  /** Said after "Reason", such as "more than ₹5,000 over needs a manager". */
  rule?: string | null;
  hint?: string;
  orders?: (Pick<OrderChoice, "id" | "number" | "score" | "for" | "against"> & { items: string })[];
  vendors?: VendorChoice[];
  fields?: { key: string; label: string; value: string }[];
  children: React.ReactNode;
};

/** The place for the buttons. It stays in view when the window is low. */
export function AnswerArea({ children }: { children: React.ReactNode }) {
  const end = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(false); // something is behind it, so a line shows where it starts
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOver(!entry!.isIntersecting && entry!.boundingClientRect.top > 0));
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div data-answer className={`mt-auto flex flex-col gap-3 bg-surface pinned:sticky pinned:bottom-0 pinned:z-10 pinned:-mx-6 pinned:-mb-5 pinned:rounded-b-lg pinned:px-6 pinned:pt-2 pinned:border-t pinned:pb-5 low:pt-3 low:pb-3 ${over ? "border-control" : "border-transparent"}`}>{children}</div>
      <span ref={end} aria-hidden className="-mt-3.5 h-px" />
    </>
  );
}

/** What a person sees and answers. Neither answer stands out, and every answer needs a reason. */
export function AnswerForm({ url, reviewId, kinds, acceptLabel, rule, hint, orders = [], vendors = [], fields = [], children }: Props) {
  const router = useRouter();
  const id = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const [typed, setTyped] = useState(Object.fromEntries(fields.map((f) => [f.key, f.value])));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<Kind | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const main = kinds.find((kind) => kind === "correct" || kind === "choose") ?? kinds.find((kind) => kind === "accept");
  const changed = fields.some((field) => typed[field.key] !== field.value);
  const label = main === "correct" ? (changed || fields.some((field) => !field.value) ? "Save" : "Values are correct") : main === "choose" ? (vendors.length ? "Use this vendor" : "Use this order") : acceptLabel;

  async function send(kind: Kind) {
    if (busy) return;
    if (kind === "choose" && chosen === null) return setMessage(vendors.length ? "Choose a vendor first." : "Choose an order first.");
    if (reason.trim().length < 3) {
      setMessage("Enter a reason first.");
      return document.getElementById(`${id}-reason`)?.focus();
    }
    setBusy(kind);
    setMessage(null);
    const answer = kind === "choose" ? { kind, id: chosen } : kind === "correct" ? { kind, values: typed } : { kind };
    const problem = await post(url, { reviewId, reason, answer });
    setMessage(problem);
    if (problem) setBusy(null);
    router.refresh(); // on success this form disappears
  }

  return (
    <form onSubmit={(event) => event.preventDefault()} className="flex flex-1 flex-col gap-3.5">
      {children}
      {orders.length > 0 && (
        <fieldset className="grid gap-3">
          <legend className="sr-only">Order</legend>
          {orders.map((order) => (
            <label key={order.id} className="flex gap-3 rounded-lg border border-control px-3.5 py-2.5 text-md has-checked:border-ink has-checked:bg-ground">
              <input type="radio" name="order" className="mt-0.5 size-6 shrink-0 accent-ink" checked={chosen === order.id} onChange={() => setChosen(order.id)} />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-3"><b className="font-semibold">{order.number}</b><span className="text-soft">{order.score}% match</span></span>
                <span className="block">{order.items}</span>
                {order.for.length > 0 && <span className="mt-1 block text-sm"><b className="font-semibold">Matches: </b>{order.for.join(" ")}</span>}
                {order.against.length > 0 && <span className="mt-0.5 block text-sm"><b className="font-semibold">Differences: </b>{order.against.join(" ")}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {vendors.length > 0 && (
        <div>
          <label htmlFor={`${id}-vendor`} className="mb-1 block text-md font-semibold">Vendor</label>
          <Select id={`${id}-vendor`} value={chosen ?? ""} onChange={(event) => setChosen(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Choose a vendor</option>
            {vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name} ({vendor.taxId})</option>)}
          </Select>
        </div>
      )}
      {fields.length > 0 && (
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.key}>
              <label htmlFor={`${id}-${field.key}`} className="mb-1 block text-md text-soft first-letter:uppercase">{field.label}</label>
              <Input id={`${id}-${field.key}`} value={typed[field.key]} onChange={(event) => setTyped({ ...typed, [field.key]: event.target.value })} />
            </div>
          ))}
        </div>
      )}
      <AnswerArea>
        <div>
          <label htmlFor={`${id}-reason`} className="mb-1.25 block text-md font-semibold">Reason{rule && <span className="max-md:sr-only"> ({rule})</span>}</label>
          <Textarea id={`${id}-reason`} value={reason} maxLength={500} placeholder={hint} onChange={(event) => setReason(event.target.value)} aria-describedby={message ? `${id}-problem` : undefined} />
        </div>
        {message && <p role="alert" id={`${id}-problem`} className="text-md font-semibold">{message}</p>}
        <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 md:max-lg:gap-x-3">
          {kinds.includes("decline") && <Button size="decision" aria-disabled={busy !== null} onClick={() => void send("decline")}><Cross />{busy === "decline" ? "Saving" : "Reject invoice"}</Button>}
          {main && <Button size="decision" aria-disabled={busy !== null} onClick={() => void send(main)}><Tick />{busy && busy !== "decline" ? "Saving" : label}</Button>}
        </div>
      </AnswerArea>
    </form>
  );
}
