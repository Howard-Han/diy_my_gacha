export type Notice = { title: string; body: string };

const RESCAN = "請掃描建立者畫面上最新的 QR code。";

const EXPIRED_PASS: Notice = {
  title: "入場時間過了",
  body: `掃碼後要在 15 分鐘內完成加入。${RESCAN}`,
};

const JOIN_NOTICES: Record<string, Notice> = {
  QR_INVALID: { title: "這個 QR code 已經失效", body: `QR code 會定時更換。${RESCAN}` },
  PASS_INVALID: EXPIRED_PASS,
  PASS_EXPIRED: EXPIRED_PASS,
  PASS_USED: { title: "這次掃碼已經用過了", body: `每次掃碼只能讓一個帳號加入。${RESCAN}` },
  PAUSED: { title: "活動暫停中", body: "目前不能加入。等建立者恢復活動後，請重新掃描 QR code。" },
  ENDED: { title: "活動已經結束", body: "這個活動不能再加入了。" },
  RATE_LIMITED: { title: "現在太多人了", body: "請等 1 分鐘，再重新掃描 QR code。" },
  OWNER_CANNOT_DRAW: {
    title: "這是你自己的轉蛋機",
    body: "你建立時沒有勾選「我自己也要參加抽獎」，所以不能加入。這個設定發布後不能更改。",
  },
  NETWORK: { title: "暫時無法連線", body: "請確認網路後，重新掃描 QR code。" },
};

export const joinNotice = (code: string): Notice => JOIN_NOTICES[code] ?? JOIN_NOTICES.NETWORK;

/** 抽獎頁目前不能抽的原因與下一步；代碼與 draw_ticket 的 error_code 相同。 */
const PLAY_NOTICES: Record<string, Notice> = {
  BLOCKED: { title: "你不能再抽這個活動", body: "建立者停止了你的抽獎資格。有疑問請直接詢問建立者。" },
  PAUSED: { title: "活動暫停中", body: "等建立者恢復後就能繼續抽，次數會保留。" },
  ENDED: { title: "活動已經結束", body: "不能再抽了，但你仍可在下方查看結果和兌獎碼。" },
  NOT_ACTIVE: { title: "活動已經結束", body: "不能再抽了，但你仍可在下方查看結果和兌獎碼。" },
  NOT_STARTED: { title: "活動還沒開始", body: "你已經加入了，時間到就能抽，不必重新掃碼。" },
  LIMIT_REACHED: { title: "你的次數用完了", body: "結果都在「我的結果」，有兌獎碼的可以找建立者兌獎。" },
  SOLD_OUT: { title: "轉蛋全部抽完了", body: "如果建立者追加獎項，回到這一頁就能繼續抽。" },
  OWNER_CANNOT_DRAW: { title: "你不能抽自己的轉蛋機", body: "這個設定發布後不能更改。" },
  RATE_LIMITED: { title: "轉得太快了", body: "請等 1 分鐘再試，次數沒有減少。" },
};

export const playNotice = (code: string): Notice =>
  PLAY_NOTICES[code] ?? { title: "目前不能抽", body: "請重新整理這一頁再試一次。" };
