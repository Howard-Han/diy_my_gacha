"use client";

import { useFormStatus } from "react-dom";

/** 送出期間停用，避免連按造成重複建立。 */
export function SubmitButton({
  children,
  pendingText,
  className,
  label,
}: {
  children: React.ReactNode;
  pendingText: string;
  className: string;
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label={label} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}
