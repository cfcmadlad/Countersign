// The sign is the shape: there is no circle or square around it. A word always stands beside it.
export type State = "hold" | "held" | "approved" | "done" | "rejected" | "todo" | "running" | "stopped";

export function StateIcon({ of, className = "size-7" }: { of: State; className?: string }) {
  return <svg viewBox="0 0 28 28" fill="none" aria-hidden className={`shrink-0 ${className}`}>{SHAPES[of]}</svg>;
}

const bars = (fill: string, edge: number, top: number) => [3.5, 16].map((x) => (
  <rect key={x} x={x} y={top} width="8.5" height={28 - 2 * top} rx="1.5" className={`${fill} stroke-amber-edge`} strokeWidth={edge} />
));
const TICK = "M4.5 15l6.5 6.5L23.5 7.5";
const CROSS = "M6 6l16 16M22 6L6 22";

const SHAPES: Record<State, React.ReactNode> = {
  hold: bars("fill-amber", 1.5, 2), // waiting for me
  held: bars("fill-surface", 2, 3), // older, or assigned to someone else
  approved: <path d={TICK} className="stroke-green" strokeWidth="4.5" />,
  done: <path d={TICK} className="stroke-soft" strokeWidth="3" />,
  rejected: <path d={CROSS} className="stroke-red" strokeWidth="4" />,
  todo: <circle cx="14" cy="14" r="5" className="fill-surface stroke-control" strokeWidth="2" />,
  running: (
    <>
      <circle cx="14" cy="14" r="11" className="stroke-blue/25" strokeWidth="4" />
      <path d="M14 3a11 11 0 0 1 11 11" className="origin-center animate-turn stroke-blue motion-reduce:animate-none" strokeWidth="4" />
    </>
  ),
  stopped: <path d="M14 4v13M14 21v4" className="stroke-ink" strokeWidth="4" />,
};

const Sign = ({ d }: { d: string }) => <svg viewBox="0 0 28 28" fill="none" aria-hidden className="size-5 shrink-0"><path d={d} className="stroke-current" strokeWidth="3.5" /></svg>;
export const Tick = () => <Sign d={TICK} />;
export const Cross = () => <Sign d={CROSS} />;
export const UploadArrow = () => <svg viewBox="0 0 22 22" fill="none" aria-hidden className="size-5.5 shrink-0"><path d="M11 15V4M6 8.5l5-5 5 5M3 14v5h16v-5" className="stroke-current" strokeWidth="2.2" /></svg>;
