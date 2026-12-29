"use client";

import { useEffect, useState, useTransition } from "react";
import {
  type DraftErrors, type DraftForm, LIMITS, QR_TTL_OPTIONS, summarize, validateDraft, WHOLE_EVENT,
} from "@/lib/machines/draft";
import { GENERIC_ERROR } from "@/lib/machines/errors";
import { publishDraft, saveDraft, type SaveResult } from "../../actions";
import { Field } from "./field";
import { PrizeList } from "./prize-list";
import { PublishDialog } from "./publish-dialog";
import { TrialDialog } from "./trial-dialog";

export function DraftEditor({ id, initial }: { id: string; initial: DraftForm }) {
  const [form, setForm] = useState(initial);
  const [savedForm, setSavedForm] = useState(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [uploads, setUploads] = useState(0);
  const [pending, startTransition] = useTransition();

  const dirty = JSON.stringify(form) !== JSON.stringify(savedForm);
  const busy = pending || uploads > 0;
  const { total, perPerson, people } = summarize(form);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (changes: Partial<DraftForm>) => {
    setForm((current) => ({ ...current, ...changes }));
    setMessage(null);
  };

  function check(forPublish: boolean) {
    const found = validateDraft(form, forPublish, Date.now());
    setErrors(found);
    const count = Object.keys(found).length;
    if (count === 0) return true;
    setMessage({ text: `還有 ${count} 個地方需要修正，請看紅字說明。`, failed: true });
    // 等錯誤標示出現後，把焦點移到第一個有問題的欄位
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[aria-invalid="true"], [data-error]')?.focus(),
    );
    return false;
  }

  function run(action: () => Promise<SaveResult>, successText: string) {
    const submitted = form;
    setMessage(null);
    startTransition(async () => {
      let result: SaveResult;
      try {
        result = await action();
      } catch {
        result = { message: `${GENERIC_ERROR}（請確認網路連線，內容仍保留在畫面上）` };
      }
      // 發布成功時會直接換頁，沒有回傳值
      if (!result) return;
      setErrors(result.errors ?? {});
      if (result.errors) setMessage({ text: "有些內容需要修正，請看紅字說明。", failed: true });
      else if (result.message) setMessage({ text: result.message, failed: true });
      else {
        setSavedForm(submitted);
        setMessage({ text: successText, failed: false });
      }
    });
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6">
      {/* 使用整頁換頁，有未儲存的修改時瀏覽器才會提醒 */}
      <a href="/dashboard" className="inline-flex min-h-11 items-center font-bold underline">
        ← 我的轉蛋機
      </a>
      <h1 className="text-3xl font-black">編輯轉蛋機</h1>
      <p className="mt-1 text-muted">這是草稿，發布前都可以修改。</p>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
        <section aria-labelledby="basics" className="card flex flex-col gap-5 p-5">
          <h2 id="basics" className="text-xl font-black">基本設定</h2>

          <Field label="活動名稱" error={errors.title}>
            {(props) => (
              <input {...props} className="field" value={form.title} maxLength={LIMITS.title}
                onChange={(event) => set({ title: event.target.value })} />
            )}
          </Field>
          <Field label="說明（選填）" error={errors.description}>
            {(props) => (
              <textarea {...props} className="field" rows={3} value={form.description}
                maxLength={LIMITS.description}
                onChange={(event) => set({ description: event.target.value })} />
            )}
          </Field>
          <Field label="每人可抽次數" error={errors.drawsPerPerson}>
            {(props) => (
              <input {...props} className="field" type="number" inputMode="numeric" min={1}
                max={LIMITS.drawsPerPerson} value={form.drawsPerPerson}
                onChange={(event) => set({ drawsPerPerson: event.target.value })} />
            )}
          </Field>
          <Field label="開始時間" hint="台北時間。留空代表發布後立即開始。" error={errors.startsAt}>
            {(props) => (
              <input {...props} className="field" type="datetime-local" value={form.startsAt}
                onChange={(event) => set({ startsAt: event.target.value })} />
            )}
          </Field>
          <Field label="結束時間" hint={`台北時間。最長 ${LIMITS.days} 天，發布後只能延後。`} error={errors.endsAt}>
            {(props) => (
              <input {...props} className="field" type="datetime-local" value={form.endsAt}
                onChange={(event) => set({ endsAt: event.target.value })} />
            )}
          </Field>
          <Field label="QR code 有效時間" hint="到期會自動更換。要印出來張貼，請選整場有效。">
            {(props) => (
              <select {...props} className="field" value={form.qrTtl}
                onChange={(event) => set({ qrTtl: event.target.value })}>
                {QR_TTL_OPTIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes} 分鐘</option>
                ))}
                <option value={WHOLE_EVENT}>整場有效</option>
              </select>
            )}
          </Field>
          <label className="flex min-h-11 items-center gap-3 font-bold">
            <input type="checkbox" className="size-5 accent-red" checked={form.allowOwnerDraw}
              onChange={(event) => set({ allowOwnerDraw: event.target.checked })} />
            我自己也要參加抽獎
          </label>
        </section>

        <PrizeList
          prizes={form.prizes}
          errors={errors}
          onChange={(update) => {
            setForm((current) => ({ ...current, prizes: update(current.prizes) }));
            setMessage(null);
          }}
          onUploading={(uploading) => setUploads((count) => count + (uploading ? 1 : -1))}
        />
      </div>

      <div className="sticky bottom-0 -mx-4 mt-6 border-t-2 border-line bg-white px-4 py-3 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <p className="font-bold tabular-nums">
              共 {total} 個
              {perPerson !== null && `，依每人 ${perPerson} 次，最多可供 ${people} 人抽滿`}
            </p>
            <p role="status" className={`text-sm ${message?.failed ? "font-bold text-red-dark" : "text-muted"}`}>
              {message?.text ?? (dirty ? "有尚未儲存的修改" : "內容都已儲存")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-plain" disabled={busy}
              onClick={() => check(false) && run(() => saveDraft(id, form), "已儲存")}>
              {pending ? "處理中…" : "儲存"}
            </button>
            <TrialDialog prizes={form.prizes} />
            <PublishDialog
              form={form}
              disabled={busy}
              onOpen={() => check(true)}
              onConfirm={() => run(() => publishDraft(id, form), "已發布")}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
