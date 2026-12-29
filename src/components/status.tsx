import { Ban, Circle, CircleAlert, CircleCheck, CircleDashed, CircleX, Info, LoaderCircle, PauseCircle, UserCheck, type LucideIcon } from "lucide-react";

type Look = { label: string; icon: LucideIcon; tone: string; spin?: boolean };

// Every status is an icon and a word, never a colour alone.
const LOOKS = {
  APPROVE: { label: "Approved", icon: CircleCheck, tone: "text-emerald-800 bg-emerald-50 ring-emerald-200" },
  HOLD: { label: "On hold", icon: PauseCircle, tone: "text-amber-900 bg-amber-50 ring-amber-300" },
  REJECT: { label: "Rejected", icon: Ban, tone: "text-red-800 bg-red-50 ring-red-200" },
  running: { label: "Working", icon: LoaderCircle, tone: "text-blue-800 bg-blue-50 ring-blue-200", spin: true },
  failed: { label: "Stopped", icon: CircleX, tone: "text-red-800 bg-red-50 ring-red-200" },
  done: { label: "Done", icon: CircleCheck, tone: "text-slate-600" },
  waiting: { label: "Not started", icon: Circle, tone: "text-slate-500" },
  pass: { label: "Passed", icon: CircleCheck, tone: "text-emerald-800" },
  note: { label: "Note", icon: Info, tone: "text-slate-700" },
  accepted: { label: "Accepted", icon: UserCheck, tone: "text-emerald-800" },
  notNeeded: { label: "Skipped", icon: CircleDashed, tone: "text-slate-500" },
  skipped: { label: "Not run", icon: CircleDashed, tone: "text-amber-900" },
  hold: { label: "Hold", icon: PauseCircle, tone: "text-amber-900" },
  reject: { label: "Reject", icon: CircleAlert, tone: "text-red-800" },
} satisfies Record<string, Look>;

export function Status({ of, badge = false }: { of: keyof typeof LOOKS; badge?: boolean }) {
  const { label, icon: Icon, tone, spin }: Look = LOOKS[of];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-medium ${tone} ${badge ? "rounded-full px-3 py-1 ring-1" : "bg-transparent"}`}>
      <Icon className={`size-4 ${spin ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
      {label}
    </span>
  );
}
