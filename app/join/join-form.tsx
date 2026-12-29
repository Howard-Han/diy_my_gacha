"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { joinActivity } from "./actions";

export function JoinForm({ initialName }: { initialName: string }) {
  const [state, action] = useActionState(joinActivity, { name: initialName });
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 font-bold">
        你的顯示名稱
        <input name="name" className="field font-normal" defaultValue={state.name} required maxLength={30}
          autoComplete="name" aria-invalid={!!state.error} aria-describedby={state.error ? "join-error" : undefined} />
      </label>
      {state.error && <p id="join-error" role="alert" className="font-bold text-red-dark">{state.error}</p>}
      <p className="rounded-xl bg-blush px-4 py-3 text-sm">
        建立者會看到你的顯示名稱、Google 信箱和抽獎結果。
      </p>
      <SubmitButton className="btn btn-red" pendingText="加入中…">加入活動</SubmitButton>
    </form>
  );
}
