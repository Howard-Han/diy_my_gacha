"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { DrawList, RedeemCode } from "@/components/draw-list";
import { GachaMachine } from "@/components/gacha/gacha-machine";
import { useGachaAnimation } from "@/components/gacha/use-gacha-animation";
import { prizeImageUrl } from "@/lib/machines/images";
import { requestDraw } from "@/lib/play/draw";
import { type Notice, playNotice } from "@/lib/play/messages";
import { chance, type MyDraw, type PlayState } from "@/lib/play/state";
import { createClient } from "@/lib/supabase/client";
import { formatTaipei } from "@/lib/time";

const NO_RESPONSE: Notice = {
  title: "網路中斷，還沒收到結果",
  body: "請確認網路後按「再試一次」。就算剛才已經抽出，也只會算一次。",
};
const SIGNED_OUT: Notice = {
  title: "登入已經過期",
  body: "請重新整理這一頁並登入，結果和次數都會保留。",
};

async function fetchState(id: string): Promise<PlayState | null> {
  const { data, error } = await createClient()
    .rpc("get_play_state", { p_machine_id: id })
    .abortSignal(AbortSignal.timeout(8_000));
  return error ? null : (data as PlayState);
}

export function PlayScreen({ initial }: { initial: PlayState }) {
  const id = initial.machine.id;
  const [state, setState] = useState(initial);
  // 動畫播放時仍顯示抽獎前的數字，避免提早洩漏結果
  const [before, setBefore] = useState(initial);
  const [result, setResult] = useState<MyDraw | null>(null);
  const [problem, setProblem] = useState<Notice | null>(null);
  const [waiting, setWaiting] = useState(false);
  const { phase, start, skip, reset } = useGachaAnimation();
  const pendingRequest = useRef<string | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    // 還有未確認的抽獎時不更新，等同一個請求得到答案
    if (busy.current || pendingRequest.current) return;
    const fresh = await fetchState(id);
    if (fresh && !busy.current && !pendingRequest.current) setState(fresh);
  }, [id]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    // 從瀏覽器的上一頁返回時，畫面可能是舊的
    const onPageShow = (event: PageTransitionEvent) => event.persisted && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [refresh]);

  // 到了開始時間自動開放；以伺服器時間計算剩餘時間
  useEffect(() => {
    if (state.availability !== "NOT_STARTED") return;
    const delay = Date.parse(state.machine.starts_at) - Date.parse(state.server_time) + 300;
    if (delay > 2 ** 31 - 1) return;
    const timer = setTimeout(() => void refresh(), Math.max(delay, 1000));
    return () => clearTimeout(timer);
  }, [state, refresh]);

  async function draw() {
    if (busy.current) return;
    busy.current = true;
    setWaiting(true);
    setProblem(null);
    setResult(null);
    reset();
    const requestId = (pendingRequest.current ??= crypto.randomUUID());
    const supabase = createClient();
    const outcome = await requestDraw(
      (p_request_id, signal) =>
        supabase.rpc("draw_ticket", { p_machine_id: id, p_request_id }).abortSignal(signal),
      requestId,
    );

    if (outcome.kind === "unknown") setProblem(NO_RESPONSE);
    else if (outcome.kind === "signed-out") setProblem(SIGNED_OUT);
    else {
      pendingRequest.current = null;
      const fresh = await fetchState(id);
      const current = fresh ?? state;
      if (outcome.kind === "refused") {
        // 狀態改變造成的拒絕，更新後畫面自然會說明；其餘另外顯示
        if (current.availability !== outcome.code) setProblem(playNotice(outcome.code));
        setState(current);
      } else {
        const prize = current.prizes.find((item) => item.id === outcome.prizeId);
        setBefore(state);
        setState(current);
        setResult(current.draws.find((item) => item.id === outcome.drawId) ?? {
          id: outcome.drawId,
          prize_id: outcome.prizeId,
          prize_name: prize?.name ?? "獎項（重新整理後顯示名稱）",
          image_path: prize?.image_path ?? null,
          is_consolation: prize?.is_consolation ?? false,
          redeem_code: prize?.is_consolation ? null : outcome.redeemCode,
          drawn_at: current.server_time,
          redeemed_at: null,
          voided_at: null,
        });
        start();
      }
    }
    busy.current = false;
    setWaiting(false);
  }

  const turning = phase === "turning";
  const shown = turning ? before : state;
  const { machine } = shown;
  const open = shown.availability === "OPEN";
  const notice = problem ?? (open || turning ? null : playNotice(shown.availability));
  const retrying = problem === NO_RESPONSE;

  return (
    <main className="mx-auto grid w-full max-w-5xl flex-1 items-start gap-6 px-4 py-6 lg:grid-cols-2">
      <section aria-labelledby="play-title" className="dotted-sun flex flex-col items-center gap-3 rounded-3xl p-5 text-center">
        <h1 id="play-title" className="max-w-full text-3xl font-black break-words">{machine.title}</h1>
        {machine.description && <p className="max-w-full break-words whitespace-pre-line">{machine.description}</p>}

        <GachaMachine phase={phase} className="w-full max-w-64" />

        <div aria-live="polite" className="flex w-full flex-col items-center gap-3">
          {result && phase === "done" && (
            <div className="card flex w-full max-w-sm flex-col items-center gap-2 p-5" data-testid="result">
              <p className="font-bold text-muted">{result.is_consolation ? "這次沒中獎" : "恭喜抽到"}</p>
              {result.image_path && (
                <Image src={prizeImageUrl(result.image_path)} alt="" width={160} height={160} unoptimized
                  className="size-40 rounded-2xl object-cover" />
              )}
              <p className="max-w-full text-2xl font-black break-words">{result.prize_name}</p>
              {result.redeem_code && (
                <>
                  <p>兌獎碼 <RedeemCode code={result.redeem_code} /></p>
                  <p className="text-sm text-muted">向建立者出示兌獎碼即可兌獎，之後也能在這一頁找到。</p>
                </>
              )}
            </div>
          )}
          {notice && !waiting && (
            <div className="card w-full max-w-sm p-4">
              <p className="text-lg font-black">{notice.title}</p>
              <p>{notice.body}</p>
              {!problem && shown.availability === "NOT_STARTED" && (
                <p className="mt-1 font-bold">開始時間：{formatTaipei(machine.starts_at)}</p>
              )}
            </div>
          )}
        </div>

        {turning ? (
          <button type="button" className="btn btn-plain" onClick={skip}>跳過動畫</button>
        ) : open || retrying ? (
          <button type="button" className="btn btn-red min-h-14 px-14 text-xl" onClick={draw} disabled={waiting}>
            {waiting ? "連線中…" : retrying ? "再試一次" : result ? "再轉一次" : "轉"}
          </button>
        ) : ["PAUSED", "SOLD_OUT", "NOT_STARTED"].includes(shown.availability) && (
          <button type="button" className="btn btn-plain" onClick={() => void refresh()}>重新整理狀態</button>
        )}
        <p className="font-bold tabular-nums">
          {shown.display_name}，你還有 {shown.draws_left} 次機會（共 {machine.draws_per_person} 次）
        </p>
      </section>

      <div className="flex flex-col gap-6">
        <section aria-labelledby="mine" className="card p-5">
          <h2 id="mine" className="text-xl font-black">我的結果</h2>
          {shown.draws.length > 0 ? <DrawList draws={shown.draws} /> : <p className="mt-2 text-muted">還沒有抽獎紀錄。</p>}
        </section>

        <section aria-labelledby="prizes" className="card p-5">
          <h2 id="prizes" className="text-xl font-black">獎項與機率</h2>
          <p className="text-sm text-muted">
            還有 {shown.total_remaining} 顆，每顆被轉到的機會相同。數字在抽獎後和回到這一頁時更新。
          </p>
          {shown.stock_added_at.map((time) => (
            <p key={time} className="mt-2 rounded-xl bg-sun-soft px-3 py-2 text-sm font-bold">
              建立者於 {formatTaipei(time)} 追加了獎項
            </p>
          ))}
          <ul className="mt-2 divide-y-2 divide-line">
            {shown.prizes.map((prize) => (
              <li key={prize.id} className={`flex items-center gap-3 py-3 ${prize.remaining === 0 ? "text-muted" : ""}`}>
                {prize.image_path && (
                  <Image src={prizeImageUrl(prize.image_path)} alt="" width={48} height={48} unoptimized
                    className="size-12 shrink-0 rounded-xl object-cover" />
                )}
                <p className="min-w-0 flex-1 font-bold break-words">{prize.name}</p>
                <p className="shrink-0 text-right text-sm tabular-nums">
                  剩 {prize.remaining}／{prize.total}
                  <span className="block text-base font-black">{chance(prize.remaining, shown.total_remaining)}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>

        <p className="text-sm text-muted">
          活動到 {formatTaipei(machine.ends_at)} 截止。所有紀錄會在 {formatTaipei(machine.delete_at)} 之後刪除。
        </p>
      </div>
    </main>
  );
}
