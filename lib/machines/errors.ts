const MESSAGES: Record<string, string> = {
  MACHINE_LIMIT_REACHED: "每人最多 20 台轉蛋機，目前已達上限。",
  MACHINE_LOCKED: "這台轉蛋機已經發布，不能再修改草稿。",
  ALREADY_PUBLISHED: "這台轉蛋機已經發布了。",
  PRIZE_LIMIT_REACHED: "獎項最多 30 種。",
  INVALID_PRIZE_COUNT: "發布前需要 1 到 30 種獎項。",
  TOO_MANY_TICKETS: "總數量最多 1,000。",
  INVALID_SCHEDULE: "請確認活動時間：結束時間要晚於現在和開始時間，最長 30 天。",
  NOT_FOUND: "找不到這台轉蛋機。",
};

export const GENERIC_ERROR = "沒有成功，請稍後再試一次。";

export function errorMessage(code: string | undefined): string {
  return (code && MESSAGES[code]) || GENERIC_ERROR;
}
