"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GachaPhase = "idle" | "turning" | "done";

/** SPEC 第 5 節：動畫 2–4 秒 */
export const GACHA_DURATION_MS = 2700;

/** 結果必須先決定好再呼叫 start()；系統設定減少動態效果時直接完成。 */
export function useGachaAnimation() {
  const [phase, setPhase] = useState<GachaPhase>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const finish = useCallback((next: GachaPhase) => {
    clearTimeout(timer.current);
    setPhase(next);
  }, []);
  const start = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish("done");
    finish("turning");
    timer.current = setTimeout(() => setPhase("done"), GACHA_DURATION_MS);
  }, [finish]);
  const skip = useCallback(() => finish("done"), [finish]);
  const reset = useCallback(() => finish("idle"), [finish]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { phase, start, skip, reset };
}
