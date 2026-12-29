"use client";

import { type DraftErrors, LIMITS, type PrizeForm } from "@/lib/machines/draft";
import { Field } from "./field";
import { PrizeImage } from "./prize-image";

export function PrizeList({
  prizes,
  errors,
  onChange,
  onUploading,
}: {
  prizes: PrizeForm[];
  errors: DraftErrors;
  /** 傳入更新函式，圖片上傳完成時才不會蓋掉期間的其他修改 */
  onChange: (update: (prizes: PrizeForm[]) => PrizeForm[]) => void;
  onUploading: (uploading: boolean) => void;
}) {
  const edit = (key: string, changes: Partial<PrizeForm>) =>
    onChange((current) =>
      current.map((prize) => (prize.key === key ? { ...prize, ...changes } : prize)),
    );
  const add = (isConsolation: boolean) =>
    onChange((current) => [
      ...current,
      {
        key: crypto.randomUUID(),
        name: isConsolation ? "銘謝惠顧" : "",
        quantity: "1",
        imagePath: null,
        isConsolation,
      },
    ]);
  const full = prizes.length >= LIMITS.prizes;

  return (
    <section aria-labelledby="prizes" className="card flex flex-col gap-4 p-5">
      <h2 id="prizes" className="text-xl font-black">
        獎項 <span className="text-base font-bold text-muted">{prizes.length}／{LIMITS.prizes} 種</span>
      </h2>
      {errors.prizes && (
        <p data-error tabIndex={-1} className="font-bold text-red-dark">{errors.prizes}</p>
      )}
      {prizes.length === 0 && <p className="text-muted">還沒有獎項，先新增一種吧。</p>}

      <ul className="flex flex-col gap-4">
        {prizes.map((prize, index) => {
          const label = prize.name.trim() || `第 ${index + 1} 種獎項`;
          return (
            <li key={prize.key} className="flex gap-3 rounded-2xl bg-blush p-3">
              <PrizeImage
                path={prize.imagePath}
                label={label}
                onChange={(imagePath) => edit(prize.key, { imagePath })}
                onUploading={onUploading}
              />
              <div className="min-w-0 flex-1">
                <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                  <Field label="獎項名稱" error={errors[`prize:${prize.key}:name`]}>
                    {(props) => (
                      <input {...props} className="field" value={prize.name} maxLength={LIMITS.prizeName}
                        onChange={(event) => edit(prize.key, { name: event.target.value })} />
                    )}
                  </Field>
                  <Field label="數量" error={errors[`prize:${prize.key}:quantity`]}>
                    {(props) => (
                      <input {...props} className="field" type="number" inputMode="numeric" min={1}
                        max={LIMITS.prizeQuantity} value={prize.quantity}
                        onChange={(event) => edit(prize.key, { quantity: event.target.value })} />
                    )}
                  </Field>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
                  <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
                    <input type="checkbox" className="size-5 accent-red" checked={prize.isConsolation}
                      onChange={(event) => edit(prize.key, { isConsolation: event.target.checked })} />
                    沒中獎（不需兌獎）
                  </label>
                  <button type="button" aria-label={`移除${label}`}
                    className="min-h-11 cursor-pointer text-sm font-bold text-red-dark underline"
                    onClick={() => onChange((current) => current.filter((item) => item.key !== prize.key))}>
                    移除
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sun" disabled={full} onClick={() => add(false)}>
          新增獎項
        </button>
        <button type="button" className="btn btn-plain" disabled={full} onClick={() => add(true)}>
          新增銘謝惠顧
        </button>
      </div>
    </section>
  );
}
