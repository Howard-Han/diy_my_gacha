import type { Metadata } from "next";
import Link from "next/link";
import { CAPSULE_COLORS, Capsule } from "@/components/gacha/capsule";
import { GachaMachine } from "@/components/gacha/gacha-machine";
import { SiteHeader } from "@/components/site-header";
import { SubmitButton } from "@/components/submit-button";
import { requireUser } from "@/lib/auth/require-user";
import { errorMessage } from "@/lib/machines/errors";
import { listMachines, type MachineSummary } from "@/lib/machines/queries";
import { formatTaipei } from "@/lib/time";
import { copyMachine, createMachine } from "../machines/actions";

export const metadata: Metadata = { title: "我的轉蛋機" };

const TONES = {
  draft: "bg-sun-soft text-ink",
  live: "bg-leaf text-white",
  wait: "bg-blush text-ink",
  over: "bg-ink text-white",
} as const;

function CreateButton() {
  return (
    <form action={createMachine}>
      <SubmitButton className="btn btn-red" pendingText="建立中…">建立轉蛋機</SubmitButton>
    </form>
  );
}

function MachineCard({ machine, index }: { machine: MachineSummary; index: number }) {
  const isDraft = machine.status === "draft";
  return (
    <li className="card flex flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <svg viewBox="0 0 48 48" aria-hidden className="size-12 shrink-0">
          <circle cx="24" cy="24" r="23" fill="#3f2438" />
          <Capsule x={24} y={24} r={18} tilt={-25} color={CAPSULE_COLORS[index % 5]} />
        </svg>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-black break-words">{machine.title}</h2>
          <span className={`mt-1 inline-block rounded-full px-3 py-0.5 text-sm font-bold ${TONES[machine.label.tone]}`}>
            {machine.label.text}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">{isDraft ? "獎項總數" : "已抽／總數"}</dt>
        <dd className="font-bold tabular-nums">
          {isDraft ? machine.total : `${machine.drawn}／${machine.total}`}
        </dd>
        <dt className="text-muted">結束時間</dt>
        <dd className="font-bold">{machine.endsAt ? formatTaipei(machine.endsAt) : "尚未設定"}</dd>
      </dl>

      <div className="mt-auto flex flex-wrap gap-2">
        {isDraft && (
          <Link href={`/machines/${machine.id}/edit`} className="btn btn-red">繼續編輯</Link>
        )}
        <form action={copyMachine}>
          <input type="hidden" name="id" value={machine.id} />
          <SubmitButton className="btn btn-plain" pendingText="複製中…" label={`複製「${machine.title}」`}>
            複製
          </SubmitButton>
        </form>
      </div>
    </li>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser("/dashboard");
  const { notice, error } = await searchParams;
  const machines = await listMachines(user.id);

  return (
    <>
      <SiteHeader user={user} />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8">
        {notice === "published" && (
          <p role="status" className="rounded-2xl bg-sun-soft px-5 py-3 font-bold">
            已發布！獎項和數量已經鎖定。
          </p>
        )}
        {typeof error === "string" && (
          <p role="alert" className="rounded-2xl bg-red px-5 py-3 font-bold text-white">
            {errorMessage(error)}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-black">我的轉蛋機</h1>
          {machines.length > 0 && <CreateButton />}
        </div>

        {machines.length === 0 ? (
          <section className="card flex flex-col items-center gap-4 px-5 py-10 text-center">
            <GachaMachine className="w-36" />
            <p className="max-w-sm">還沒有轉蛋機。先建立一台草稿，設定好獎項後再發布。</p>
            <CreateButton />
          </section>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {machines.map((machine, index) => (
              <MachineCard key={machine.id} machine={machine} index={index} />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
