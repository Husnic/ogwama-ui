import { h01 } from "@/lib/sim";

/** Illustrative QR sticker art (deterministic pattern from the property ID — not a scannable code). */
export function QrArt({ value, size = 132 }: { value: string; size?: number }) {
  const n = 25;
  const cells: [number, number][] = [];
  const finder = (x: number, y: number) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && h01(`${value}:${x}:${y}`) > 0.52) cells.push([x, y]);
  const F = ({ x, y }: { x: number; y: number }) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width={7} height={7} rx={1.4} fill="#10150f" />
      <rect x={1} y={1} width={5} height={5} rx={1} fill="#fff" />
      <rect x={2} y={2} width={3} height={3} rx={0.6} fill="#159a3a" />
    </g>
  );
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} width={size} height={size} className="rounded-lg bg-white">
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.2} fill="#10150f" />
      ))}
      <F x={0} y={0} />
      <F x={n - 7} y={0} />
      <F x={0} y={n - 7} />
    </svg>
  );
}
