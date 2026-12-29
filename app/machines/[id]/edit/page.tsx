import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth/require-user";
import { getDraft } from "@/lib/machines/queries";
import { DraftEditor } from "./draft-editor";

export const metadata: Metadata = { title: "編輯轉蛋機" };

export default async function EditMachinePage({ params }: PageProps<"/machines/[id]/edit">) {
  const { id } = await params;
  const user = await requireUser(`/machines/${id}/edit`);
  const machine = await getDraft(id, user.id);
  if (!machine) notFound();
  if (machine.status !== "draft") redirect("/dashboard");

  return (
    <>
      <SiteHeader user={user} fullPageNavigation />
      <DraftEditor id={id} initial={machine.form} />
    </>
  );
}
