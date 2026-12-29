import { cn } from "cn";

export const Table = ({ className, ...props }: React.ComponentProps<"table">) => (
  <div className="w-full overflow-x-auto"><table className={cn("w-full text-sm tabular-nums", className)} {...props} /></div>
);
export const TableRow = ({ className, ...props }: React.ComponentProps<"tr">) => <tr className={cn("border-b border-border last:border-0", className)} {...props} />;
export const TableHead = ({ className, ...props }: React.ComponentProps<"th">) => (
  <th scope="col" className={cn("h-10 px-3 text-left font-medium whitespace-nowrap text-muted-foreground", className)} {...props} />
);
export const TableCell = ({ className, ...props }: React.ComponentProps<"td">) => <td className={cn("px-3 py-2.5 align-top", className)} {...props} />;
