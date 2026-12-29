type MachineState = {
  status: string;
  starts_at: string | null;
  ends_at: string | null;
};

export type StatusLabel = { text: string; tone: "draft" | "live" | "wait" | "over" };

/** 尚未開始、已截止、已抽完由時間與剩餘籤數判斷，不另存狀態（SPEC 4.2）。 */
export function statusLabel(machine: MachineState, remaining: number, now: number): StatusLabel {
  if (machine.status === "draft") return { text: "草稿", tone: "draft" };
  if (machine.status === "ended") return { text: "已結束", tone: "over" };
  if (machine.ends_at && now >= Date.parse(machine.ends_at)) return { text: "已截止", tone: "over" };
  if (machine.status === "paused") return { text: "暫停中", tone: "wait" };
  if (machine.starts_at && now < Date.parse(machine.starts_at)) {
    return { text: "尚未開始", tone: "wait" };
  }
  if (remaining <= 0) return { text: "已抽完", tone: "over" };
  return { text: "進行中", tone: "live" };
}
