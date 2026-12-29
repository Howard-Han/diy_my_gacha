/** get_play_state 與 get_my_draws 的回傳格式（見 supabase/migrations）。 */
export type MyDraw = {
  id: string;
  prize_id: string;
  prize_name: string;
  image_path: string | null;
  is_consolation: boolean;
  redeem_code: string | null;
  drawn_at: string;
  redeemed_at: string | null;
  voided_at: string | null;
};

export type PlayPrize = {
  id: string;
  name: string;
  image_path: string | null;
  is_consolation: boolean;
  total: number;
  remaining: number;
};

export type PlayState = {
  machine: {
    id: string;
    title: string;
    description: string;
    starts_at: string;
    ends_at: string;
    draws_per_person: number;
    delete_at: string;
  };
  availability: string;
  server_time: string;
  display_name: string;
  draws_left: number;
  total_remaining: number;
  prizes: PlayPrize[];
  stock_added_at: string[];
  draws: MyDraw[];
};

export type MyActivity = {
  machine_id: string;
  title: string;
  joined_at: string;
  ends_at: string;
  delete_at: string;
  draws: MyDraw[];
};

/** 目前機率 = 剩餘數 ÷ 總剩餘數 */
export function chance(remaining: number, total: number): string {
  if (total <= 0 || remaining <= 0) return "0%";
  return `${Number(((remaining / total) * 100).toFixed(1))}%`;
}
