"use client";

import { useRef } from "react";
import { type DraftForm, summarize } from "@/lib/machines/draft";
import { formatTaipei, fromTaipeiInput } from "@/lib/time";

export function PublishDialog({
  form,
  disabled,
  onOpen,
  onConfirm,
}: {
  form: DraftForm;
  disabled: boolean;
  /** 檢查內容；回傳 false 時不開啟 */
  onOpen: () => boolean;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { total, people } = summarize(form);
  const ends = fromTaipeiInput(form.endsAt);

  return (
    <>
      <button type="button" className="btn btn-red" disabled={disabled}
        onClick={() => onOpen() && dialog.current?.showModal()}>
        發布
      </button>
      <dialog ref={dialog} aria-labelledby="publish-title"
        className="card m-auto w-[min(26rem,calc(100%-2rem))] p-6 text-ink">
        <h2 id="publish-title" className="text-2xl font-black">確定要發布嗎？</h2>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">活動</dt>
          <dd className="min-w-0 font-bold break-words">{form.title}</dd>
          <dt className="text-muted">獎項</dt>
          <dd className="font-bold">{form.prizes.length} 種，共 {total} 個</dd>
          <dt className="text-muted">每人</dt>
          <dd className="font-bold">{form.drawsPerPerson} 次，最多 {people} 人抽滿</dd>
          <dt className="text-muted">結束</dt>
          <dd className="font-bold">{ends && formatTaipei(ends)}</dd>
        </dl>
        <p className="mt-4 rounded-xl bg-sun-soft p-3 text-sm">
          發布後不能退回草稿，也不能修改活動名稱、每人次數、開始時間和現有獎項。
          之後仍可追加獎項、延後結束時間。
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-plain" onClick={() => dialog.current?.close()}>再檢查一下</button>
          <button type="button" className="btn btn-red"
            onClick={() => { dialog.current?.close(); onConfirm(); }}>
            確定發布
          </button>
        </div>
      </dialog>
    </>
  );
}
