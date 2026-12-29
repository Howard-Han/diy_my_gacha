import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { getQrMachine } from "@/lib/machines/queries";
import { formatTaipei } from "@/lib/time";
import { QrScreen } from "./qr-screen";

export const metadata: Metadata = { title: "QR code" };

export default async function QrPage({ params }: PageProps<"/machines/[id]/qr">) {
  const { id } = await params;
  const user = await requireUser(`/machines/${id}/qr`);
  const machine = await getQrMachine(id, user.id);
  if (!machine) notFound();
  if (machine.status === "draft") redirect(`/machines/${id}/edit`);

  return (
    <main className="dotted-sun flex min-h-dvh flex-1 flex-col items-center gap-[2vmin] px-4 py-4 text-center">
      <Link href="/dashboard" className="inline-flex min-h-11 items-center self-start font-bold underline">
        ← 我的轉蛋機
      </Link>
      <h1 className="max-w-5xl text-[clamp(1.75rem,5vmin,4rem)] leading-tight font-black break-words">
        {machine.title}
      </h1>
      <QrScreen
        id={id}
        startsAt={!machine.startsAt ? null : { iso: machine.startsAt, text: formatTaipei(machine.startsAt) }}
      />
    </main>
  );
}
