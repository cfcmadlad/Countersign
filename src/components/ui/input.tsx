import { cn } from "cn";

const box = "w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50";

export const Input = ({ className, ...props }: React.ComponentProps<"input">) => <input className={cn(box, "h-9", className)} {...props} />;
export const Textarea = ({ className, ...props }: React.ComponentProps<"textarea">) => <textarea className={cn(box, "min-h-16 py-2", className)} {...props} />;
export const Select = ({ className, ...props }: React.ComponentProps<"select">) => <select className={cn(box, "h-9", className)} {...props} />;
