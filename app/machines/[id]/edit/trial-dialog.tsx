"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { GachaMachine } from "@/components/gacha/gacha-machine";
import { useGachaAnimation } from "@/components/gacha/use-gacha-animation";
import type { PrizeForm } from "@/lib/machines/draft";
import { prizeImageUrl } from "@/lib/machines/images";
import { pickPrize } from "@/lib/machines/trial";

type Trial = { prizes: PrizeForm[]; remaining: number[]; result: number | null };

/** 只在瀏覽器內模擬，不呼叫伺服器，也不寫入資料庫。 */
export function TrialDialog({ prizes }: { prizes: PrizeForm[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const { phase, start, skip, reset } = useGachaAnimation();

  const usable = prizes.filter((prize) => Number(prize.quantity) >= 1);
  const refill = () => {
    reset();
    setTrial({ prizes: usable, remaining: usable.map((prize) => Math.floor(Number(prize.quantity))), result: null });
  };

  function drawOnce() {
    if (!trial) return;
    const result = pickPrize(trial.remaining, Math.random());
    if (result === null) return;
    setTrial({
      ...trial,
      result,
      remaining: trial.remaining.map((count, index) => (index === result ? count - 1 : count)),
    });
    start();
  }

  const left = trial?.remaining.reduce((sum, count) => sum + count, 0) ?? 0;
  const prize = trial && trial.result !== null && phase === "done" ? trial.prizes[trial.result] : null;

  return (
    <>
      <button type="button" className="btn btn-sun" disabled={usable.length === 0}
        onClick={() => { refill(); dialog.current?.showModal(); }}>
        試抽
      </button>
      <dialog ref={dialog} aria-labelledby="trial-title" onClose={reset}
        className="dotted-sun m-auto max-h-[calc(100dvh-1rem)] w-[min(26rem,calc(100%-1rem))] overflow-y-auto rounded-3xl p-5 text-ink">
        <div className="flex items-center justify-between gap-3">
          <h2 id="trial-title" className="flex items-center gap-2 text-2xl font-black">
            試抽
            <span className="rounded-full bg-ink px-3 py-1 text-sm text-white">測試</span>
          </h2>
          <button type="button" className="btn btn-plain" onClick={() => dialog.current?.close()}>關閉</button>
        </div>
        <p className="mt-1 text-sm font-bold">這裡的結果不算數，也不會留下紀錄。</p>

        <GachaMachine phase={phase} className="mx-auto mt-2 w-full max-w-56" />

        <div aria-live="polite" className="mt-3 flex min-h-26 items-center justify-center">
          {prize ? (
            <div className="card flex w-full items-center gap-4 p-4">
              {prize.imagePath && (
                <Image src={prizeImageUrl(prize.imagePath)} alt="" width={72} height={72} unoptimized
                  className="size-18 rounded-xl object-cover" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-muted">
                  {prize.isConsolation ? "測試結果：沒中獎" : "測試結果：抽到了"}
                </p>
                <p className="text-xl font-black break-words">{prize.name.trim() || "（尚未命名）"}</p>
              </div>
            </div>
          ) : (
            <p className="font-bold">
              {phase === "turning" ? "轉動中…" : `裡面有 ${left} 顆轉蛋`}
            </p>
          )}
        </div>

        <div className="mt-3 flex justify-center gap-2">
          {phase === "turning" ? (
            <button type="button" className="btn btn-plain" onClick={skip}>跳過動畫</button>
          ) : left > 0 ? (
            <button type="button" className="btn btn-red px-10" onClick={drawOnce}>
              {phase === "done" ? `再轉一次（剩 ${left}）` : "轉"}
            </button>
          ) : (
            <button type="button" className="btn btn-red" onClick={refill}>抽完了，重新裝滿</button>
          )}
        </div>
      </dialog>
    </>
  );
}
