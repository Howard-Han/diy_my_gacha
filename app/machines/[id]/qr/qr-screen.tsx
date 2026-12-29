"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { QrCode } from "./qr-code";

/** 定時確認，才會知道 QR 被其他裝置更換，或活動已暫停、結束 */
const POLL_MS = 10_000;

type Token = {
  url: string;
  wholeEvent: boolean;
  paused: boolean;
  /** 以下換算成 performance.now()，不受裝置時鐘影響 */
  expiresAt: number;
  startsAt: number;
};

function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function QrScreen({ id, startsAt }: { id: string; startsAt: { iso: string; text: string } | null }) {
  const [token, setToken] = useState<Token | null>(null);
  const [problem, setProblem] = useState<"network" | "ended" | "signed-out" | null>(null);
  const [now, setNow] = useState(0);
  const [replacing, setReplacing] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const sequence = useRef(0);
  const startsIso = startsAt?.iso;

  const load = useCallback(async (force: boolean) => {
    const current = ++sequence.current;
    const { data, error, status } = await createClient()
      .rpc("get_or_rotate_token", { p_machine_id: id, p_force: force })
      .abortSignal(AbortSignal.timeout(8_000));
    // 較早送出的請求可能較晚回來，不可蓋掉新的 QR
    if (current !== sequence.current) return;
    const row = data?.[0];
    if (error || !row) {
      if (error?.message === "ENDED") setProblem("ended");
      else setProblem(status === 401 || status === 403 ? "signed-out" : "network");
      return;
    }
    const at = performance.now();
    const serverNow = Date.parse(row.server_time);
    setProblem(null);
    setNow(at);
    setToken({
      url: `${window.location.origin}/j/${row.token}?openExternalBrowser=1`,
      wholeEvent: row.whole_event,
      paused: row.status === "paused",
      expiresAt: at + Date.parse(row.expires_at) - serverNow,
      startsAt: startsIso ? at + Date.parse(startsIso) - serverNow : 0,
    });
  }, [id, startsIso]);

  const ended = problem === "ended";
  useEffect(() => {
    if (ended) return;
    const first = setTimeout(() => {
      setCanFullscreen(document.fullscreenEnabled);
      void load(false);
    });
    const poll = setInterval(() => void load(false), POLL_MS);
    const tick = setInterval(() => setNow(performance.now()), 500);
    const onVisible = () => document.visibilityState === "visible" && void load(false);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, ended]);

  // 到期當下立即換新
  const expiresAt = token?.expiresAt;
  useEffect(() => {
    if (expiresAt === undefined || ended) return;
    const delay = expiresAt - performance.now() + 100;
    if (delay > 2 ** 31 - 1) return;
    const timer = setTimeout(() => void load(false), Math.max(delay, 500));
    return () => clearTimeout(timer);
  }, [expiresAt, load, ended]);

  async function replace() {
    if (token?.wholeEvent && !window.confirm("更換後，已經印出或傳出去的 QR code 會立刻失效。確定要更換嗎？")) return;
    setReplacing(true);
    await load(true);
    setReplacing(false);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // 瀏覽器拒絕時維持原畫面
    }
  }

  if (ended) {
    return <p role="status" className="card my-auto px-8 py-10 text-2xl font-black">活動已經結束，不能再加入。</p>;
  }

  const left = token ? token.expiresAt - now : 0;
  const usable = token && left > 0;
  return (
    <>
      <div className="flex size-[min(92vw,56vh)] items-center justify-center overflow-hidden rounded-3xl border-8 border-ink bg-white">
        {usable ? <QrCode value={token.url} className="size-full" /> : (
          <p className="p-6 text-xl font-black">{problem ? "QR code 暫時無法顯示" : "正在產生 QR code…"}</p>
        )}
      </div>

      <p className="text-[clamp(1.125rem,3vmin,2.25rem)] font-black">用手機相機或 LINE 掃描加入</p>
      {token?.paused && <p role="status" className="rounded-full bg-ink px-5 py-2 font-black text-white">活動暫停中，現在掃描不能加入</p>}
      {usable && startsAt && token.startsAt > now && (
        <p className="font-bold">可以先加入，{startsAt.text} 開始抽獎</p>
      )}
      {problem && (
        <p role="alert" className="rounded-2xl bg-red px-5 py-2 font-bold text-white">
          {problem === "signed-out"
            ? "登入已經過期，請重新整理這一頁並登入。"
            : "連線中斷，正在重試。畫面上的 QR code 可能已經失效。"}
        </p>
      )}
      {usable && (
        <p className="font-bold tabular-nums">
          {token.wholeEvent ? "活動結束前都有效" : <>更換倒數 <span role="timer">{clock(left)}</span></>}
        </p>
      )}

      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-red" onClick={replace} disabled={replacing || !token}>
          {replacing ? "更換中…" : "立即更換"}
        </button>
        {canFullscreen && (
          <button type="button" className="btn btn-plain" onClick={toggleFullscreen}>切換全螢幕</button>
        )}
      </div>
    </>
  );
}
