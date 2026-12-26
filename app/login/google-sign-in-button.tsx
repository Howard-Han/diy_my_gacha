"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function GoogleSignInButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setPending(true);
    setFailed(false);
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", next);
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString() },
      });
      if (error) throw error;
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" onClick={signIn} disabled={pending} className="btn-primary">
        {pending ? "正在前往 Google…" : "使用 Google 登入"}
      </button>
      {failed && (
        <p role="alert" className="text-berry-dark">
          無法開啟 Google 登入，請確認網路後再試一次。
        </p>
      )}
    </>
  );
}
