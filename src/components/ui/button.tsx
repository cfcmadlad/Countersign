import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2.5 rounded-md border-[1.5px] font-semibold whitespace-nowrap disabled:opacity-60",
  {
    variants: {
      variant: { outline: "border-ink bg-surface text-ink hover:bg-ground", solid: "border-blue bg-blue text-surface" },
      size: { default: "h-11 px-4", decision: "h-13 px-2 text-base md:max-lg:gap-1.5", upload: "h-14 px-8 text-lg" },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);

export function Button({ className, variant, size, type = "button", ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
