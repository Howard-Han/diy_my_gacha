import { Capsule, CAPSULE_COLORS } from "./capsule";
import type { GachaPhase } from "./use-gacha-animation";

const OUTLINE = "#3f2438";
const BALLS = [
  [110, 142, 20], [160, 136, -35], [208, 144, 60],
  [86, 176, -25], [132, 172, 75], [180, 174, 15], [228, 178, -60],
  [76, 212, 40], [118, 211, -12], [160, 213, 160], [202, 211, -40], [243, 213, 25],
] as const;

/** 原創轉蛋機圖。正面構圖、粗外框、扁平色塊；純裝飾，結果另以文字呈現。 */
export function GachaMachine({
  phase = "idle",
  className,
}: {
  phase?: GachaPhase;
  className?: string;
}) {
  const state =
    phase === "turning" ? "gacha-turning" : phase === "done" ? "gacha-dropped" : "";

  return (
    <svg viewBox="0 0 320 408" aria-hidden className={`${state} ${className ?? ""}`}>
      {/* 外框：同樣的輪廓加粗，墊在最下層 */}
      <g fill={OUTLINE} stroke={OUTLINE} strokeWidth="24" strokeLinejoin="round">
        <circle cx="160" cy="28" r="13" />
        <path d="M62 84C66 52 104 38 160 38s94 14 98 46z" />
        <rect x="52" y="84" width="216" height="154" rx="14" />
        <rect x="38" y="238" width="244" height="124" rx="20" />
        <rect x="62" y="362" width="42" height="24" rx="6" />
        <rect x="216" y="362" width="42" height="24" rx="6" />
      </g>

      {/* 頂蓋 */}
      <circle cx="160" cy="28" r="13" fill="#7f9df0" />
      <path d="M62 84C66 52 104 38 160 38s94 14 98 46z" fill="#e8404f" />
      <path d="M206 43c30 6 49 19 52 41h-36c-1-17-6-31-16-41z" fill="#ad1a2c" opacity="0.55" />

      {/* 玻璃櫃 */}
      <rect x="52" y="84" width="216" height="154" rx="14" fill="#fff3ec" />
      <rect x="62" y="92" width="196" height="146" rx="10" fill="#fbdcd3" />
      <g>
        {BALLS.map(([x, y, tilt], index) => (
          <g key={`${x}-${y}`} className="gacha-ball">
            <Capsule x={x} y={y} r={22} tilt={tilt} color={CAPSULE_COLORS[(index * 3) % 5]} />
          </g>
        ))}
      </g>
      <path d="M78 104h22l-14 74H76z" fill="#fff" opacity="0.5" />
      <path d="M226 92h22a10 10 0 0 1 10 10v136h-24z" fill="#e8404f" opacity="0.14" />

      {/* 機身 */}
      <rect x="38" y="238" width="244" height="124" rx="20" fill="#e8404f" />
      <path d="M246 238h16a20 20 0 0 1 20 20v84a20 20 0 0 1-20 20h-16z" fill="#ad1a2c" opacity="0.55" />
      <rect x="62" y="362" width="42" height="24" rx="6" fill="#8b3347" />
      <rect x="216" y="362" width="42" height="24" rx="6" fill="#8b3347" />
      <rect x="54" y="252" width="184" height="96" rx="16" fill="#fff3ec" />

      {/* 旋鈕 */}
      <circle cx="106" cy="300" r="37" fill="#ffd45c" />
      <g className="gacha-dial">
        <circle cx="106" cy="300" r="28" fill="#fff8f3" />
        <rect x="80" y="292" width="52" height="16" rx="8" fill="#e8404f" />
        <circle cx="122" cy="300" r="4" fill="#fff8f3" />
      </g>

      {/* 取物口 */}
      <rect x="160" y="264" width="64" height="72" rx="14" fill={OUTLINE} />
      <path d="M160 278a14 14 0 0 1 14-14h36a14 14 0 0 1 14 14v6h-64z" fill="#75606d" />
      <g className="gacha-out">
        <Capsule x={192} y={312} r={21} tilt={-20} color="#ffc94d" />
      </g>
    </svg>
  );
}
