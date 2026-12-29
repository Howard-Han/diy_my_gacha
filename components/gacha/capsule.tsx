export const CAPSULE_COLORS = ["#f2606b", "#7f9df0", "#ffc94d", "#8fd07a", "#b98af0"] as const;

/** 雙色轉蛋，座標為圓心。 */
export function Capsule({
  x,
  y,
  r,
  color,
  tilt = 0,
}: {
  x: number;
  y: number;
  r: number;
  color: string;
  tilt?: number;
}) {
  return (
    <g transform={`rotate(${tilt} ${x} ${y})`}>
      <circle cx={x} cy={y} r={r} fill="#fff8f3" />
      <path d={`M${x - r} ${y}a${r} ${r} 0 0 1 ${2 * r} 0z`} fill={color} />
      <path
        d={`M${x - r * 0.62} ${y - r * 0.3}a${r * 0.7} ${r * 0.7} 0 0 1 ${r * 0.42} -${r * 0.42}`}
        fill="none"
        stroke="#fff"
        strokeWidth={r * 0.16}
        strokeLinecap="round"
        opacity="0.75"
      />
    </g>
  );
}
