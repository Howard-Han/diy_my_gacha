import Image from "next/image";
import { prizeImageUrl } from "@/lib/machines/images";
import type { MyDraw } from "@/lib/play/state";
import { formatTaipei } from "@/lib/time";

export function RedeemCode({ code }: { code: string }) {
  return <span className="font-mono text-2xl font-bold tracking-[0.18em]">{code}</span>;
}

function status(draw: MyDraw) {
  if (draw.voided_at) return "已作廢";
  if (draw.is_consolation) return "沒中獎";
  return draw.redeemed_at ? "已兌獎" : "尚未兌獎";
}

export function DrawList({ draws }: { draws: MyDraw[] }) {
  return (
    <ul className="divide-y-2 divide-line">
      {draws.map((draw) => (
        <li key={draw.id} className="flex items-center gap-3 py-3">
          {draw.image_path && (
            <Image src={prizeImageUrl(draw.image_path)} alt="" width={56} height={56} unoptimized
              className="size-14 shrink-0 rounded-xl object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <p className={`font-black break-words ${draw.voided_at ? "line-through" : ""}`}>{draw.prize_name}</p>
            <p className="text-sm text-muted">{formatTaipei(draw.drawn_at)}</p>
            {draw.voided_at && <p className="text-sm">建立者已作廢這筆結果，並還給你一次機會。</p>}
          </div>
          <div className="shrink-0 text-right">
            {draw.redeem_code && !draw.voided_at && <p><RedeemCode code={draw.redeem_code} /></p>}
            <p className="text-sm font-bold">{status(draw)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
