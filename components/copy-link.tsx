"use client";

import { useState, useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/** 複製本站的連結；無法使用剪貼簿時，仍可長按欄位自行複製。 */
export function CopyLink({ path }: { path: string }) {
  const [message, setMessage] = useState("");
  const origin = useSyncExternalStore(noSubscription, () => window.location.origin, () => "");
  const url = origin + path;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("已複製，請到瀏覽器的網址列貼上。");
    } catch {
      setMessage("無法自動複製，請長按上方網址自行複製。");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input readOnly aria-label="連結" value={url} className="field text-muted"
        onFocus={(event) => event.target.select()} />
      <button type="button" onClick={copy} className="btn btn-sun">複製連結</button>
      <p role="status" className="text-sm font-bold empty:hidden">{message}</p>
    </div>
  );
}
