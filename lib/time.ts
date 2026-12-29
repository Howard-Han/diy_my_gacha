const TAIPEI_OFFSET_MS = 8 * 3_600_000;

/** ISO 時間 → datetime-local 欄位值，一律以台北時間表示，不受瀏覽器時區影響。 */
export function toTaipeiInput(iso: string | null): string {
  if (!iso) return "";
  return new Date(Date.parse(iso) + TAIPEI_OFFSET_MS).toISOString().slice(0, 16);
}

/** datetime-local 欄位值（台北時間）→ ISO；空白或格式錯誤時回傳 null。 */
export function fromTaipeiInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}:00+08:00`);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

const formatter = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatTaipei(iso: string): string {
  return formatter.format(new Date(iso));
}
