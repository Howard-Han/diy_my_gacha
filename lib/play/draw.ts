export type DrawOutcome =
  | { kind: "drawn"; drawId: string; prizeId: string; redeemCode: string }
  | { kind: "refused"; code: string }
  | { kind: "signed-out" }
  /** 沒有收到回應，伺服器可能已經抽出；必須用同一個 requestId 再問一次 */
  | { kind: "unknown" };

type Row = {
  draw_id: string | null;
  prize_id: string | null;
  redeem_code: string | null;
  error_code: string | null;
};
export type DrawResponse = { data: Row[] | null; error: unknown; status: number };

const ATTEMPTS = 3;
const TIMEOUT_MS = 8_000;
const PAUSE_MS = 800;

/** 每次重試都使用同一個 requestId，因此不會重複扣次數。 */
export async function requestDraw(
  send: (requestId: string, signal: AbortSignal) => PromiseLike<DrawResponse>,
  requestId: string,
  pauseMs = PAUSE_MS,
): Promise<DrawOutcome> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const { data, error, status } = await send(requestId, AbortSignal.timeout(TIMEOUT_MS));
      const row = data?.[0];
      if (!error && row) {
        if (row.error_code) return { kind: "refused", code: row.error_code };
        if (row.draw_id && row.prize_id && row.redeem_code) {
          return { kind: "drawn", drawId: row.draw_id, prizeId: row.prize_id, redeemCode: row.redeem_code };
        }
      }
      if (status === 401 || status === 403) return { kind: "signed-out" };
    } catch {
      // 逾時或斷線，稍後重試
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return { kind: "unknown" };
}
