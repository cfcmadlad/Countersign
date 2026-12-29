import { cn } from "cn";

const box = "w-full min-w-0 rounded-md border border-control bg-surface px-3 disabled:opacity-60";

export const Input = ({ className, ...props }: React.ComponentProps<"input">) => <input className={cn(box, "h-11", className)} {...props} />;
/** One line high, and it grows with the text. */
export const Textarea = ({ className, ...props }: React.ComponentProps<"textarea">) => (
  <textarea rows={1} className={cn(box, "field-sizing-content max-h-32 min-h-11.5 resize-none py-2.5 leading-snug", className)} {...props} />
);
export const Select = ({ className, ...props }: React.ComponentProps<"select">) => <select className={cn(box, "h-11", className)} {...props} />;
