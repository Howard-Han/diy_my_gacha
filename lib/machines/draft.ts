import { fromTaipeiInput, toTaipeiInput } from "@/lib/time";

export const LIMITS = {
  title: 50,
  description: 500,
  drawsPerPerson: 20,
  prizes: 30,
  prizeName: 50,
  prizeQuantity: 500,
  tickets: 1000,
  days: 30,
} as const;

export const QR_TTL_OPTIONS = ["1", "5", "10", "30", "60"] as const;
export const WHOLE_EVENT = "whole";

export type PrizeForm = {
  /** 只供畫面辨識，不會存入資料庫 */
  key: string;
  name: string;
  quantity: string;
  imagePath: string | null;
  isConsolation: boolean;
};

/** 編輯畫面的內容；數字與時間保留輸入框的文字。 */
export type DraftForm = {
  title: string;
  description: string;
  drawsPerPerson: string;
  allowOwnerDraw: boolean;
  qrTtl: string;
  startsAt: string;
  endsAt: string;
  prizes: PrizeForm[];
};

type DraftRow = {
  title: string;
  description: string;
  draws_per_person: number;
  allow_owner_draw: boolean;
  qr_ttl_minutes: number | null;
  starts_at: string | null;
  ends_at: string | null;
  prizes: {
    id: string;
    name: string;
    quantity: number;
    image_path: string | null;
    is_consolation: boolean;
  }[];
};

export function fromRow(row: DraftRow): DraftForm {
  return {
    title: row.title,
    description: row.description,
    drawsPerPerson: String(row.draws_per_person),
    allowOwnerDraw: row.allow_owner_draw,
    qrTtl: row.qr_ttl_minutes === null ? WHOLE_EVENT : String(row.qr_ttl_minutes),
    startsAt: toTaipeiInput(row.starts_at),
    endsAt: toTaipeiInput(row.ends_at),
    prizes: row.prizes.map((prize) => ({
      key: prize.id,
      name: prize.name,
      quantity: String(prize.quantity),
      imagePath: prize.image_path,
      isConsolation: prize.is_consolation,
    })),
  };
}

export function toPayload(form: DraftForm) {
  return {
    settings: {
      title: form.title.trim(),
      description: form.description.trim(),
      draws_per_person: Number(form.drawsPerPerson),
      allow_owner_draw: form.allowOwnerDraw,
      qr_ttl_minutes: form.qrTtl === WHOLE_EVENT ? null : Number(form.qrTtl),
      starts_at: fromTaipeiInput(form.startsAt),
      ends_at: fromTaipeiInput(form.endsAt),
    },
    prizes: form.prizes.map((prize) => ({
      name: prize.name.trim(),
      quantity: Number(prize.quantity),
      image_path: prize.imagePath,
      is_consolation: prize.isConsolation,
    })),
  };
}

function wholeNumber(value: string, max: number): number | null {
  if (!/^\d{1,4}$/.test(value.trim())) return null;
  const number = Number(value);
  return number >= 1 && number <= max ? number : null;
}

/** 總籤數，以及每人都抽滿時最多可供幾人；數字還沒填好時該項以 0 計。 */
export function summarize(form: DraftForm) {
  const total = form.prizes.reduce(
    (sum, prize) => sum + (wholeNumber(prize.quantity, LIMITS.prizeQuantity) ?? 0),
    0,
  );
  const perPerson = wholeNumber(form.drawsPerPerson, LIMITS.drawsPerPerson);
  return { total, perPerson, people: perPerson ? Math.floor(total / perPerson) : 0 };
}

/** 鍵為欄位名稱；獎項為 `prize:{key}:name` 或 `prize:{key}:quantity`。 */
export type DraftErrors = Record<string, string>;

/** 與資料庫限制一致，用來提供清楚的提示；真正的把關仍在資料庫。 */
export function validateDraft(form: DraftForm, forPublish: boolean, now: number): DraftErrors {
  const errors: DraftErrors = {};
  // 與 Postgres char_length 相同，以字元而非 UTF-16 單位計算
  const length = (value: string) => [...value.trim()].length;

  if (length(form.title) < 1) errors.title = "請填寫活動名稱";
  else if (length(form.title) > LIMITS.title) errors.title = `活動名稱最多 ${LIMITS.title} 字`;
  if (length(form.description) > LIMITS.description) {
    errors.description = `說明最多 ${LIMITS.description} 字`;
  }
  if (!wholeNumber(form.drawsPerPerson, LIMITS.drawsPerPerson)) {
    errors.drawsPerPerson = `請填 1 到 ${LIMITS.drawsPerPerson} 的整數`;
  }

  for (const prize of form.prizes) {
    if (length(prize.name) < 1) errors[`prize:${prize.key}:name`] = "請填寫獎項名稱";
    else if (length(prize.name) > LIMITS.prizeName) {
      errors[`prize:${prize.key}:name`] = `獎項名稱最多 ${LIMITS.prizeName} 字`;
    }
    if (!wholeNumber(prize.quantity, LIMITS.prizeQuantity)) {
      errors[`prize:${prize.key}:quantity`] = `請填 1 到 ${LIMITS.prizeQuantity} 的整數`;
    }
  }

  const starts = fromTaipeiInput(form.startsAt);
  const ends = fromTaipeiInput(form.endsAt);
  // 發布時，空白或已過去的開始時間會改為當下
  const startTime = Math.max(starts ? Date.parse(starts) : 0, forPublish ? now : 0);
  if (ends && startTime) {
    const duration = Date.parse(ends) - startTime;
    if (duration <= 0) {
      errors.endsAt = starts && Date.parse(starts) > now ? "結束時間要晚於開始時間" : "結束時間已經過去，請重新設定";
    } else if (duration > LIMITS.days * 86_400_000) {
      errors.endsAt = `活動最長 ${LIMITS.days} 天`;
    }
  }

  if (forPublish) {
    if (!ends) errors.endsAt = "請設定結束時間";
    if (form.prizes.length === 0) errors.prizes = "至少需要一種獎項";
    else if (summarize(form).total > LIMITS.tickets) {
      errors.prizes = `總數量最多 ${LIMITS.tickets.toLocaleString("en-US")}，請減少數量`;
    }
  }
  if (form.prizes.length > LIMITS.prizes) errors.prizes = `獎項最多 ${LIMITS.prizes} 種`;
  return errors;
}
