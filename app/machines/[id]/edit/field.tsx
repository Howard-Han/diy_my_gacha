import { useId } from "react";

type InputProps = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined };

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: InputProps) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block font-bold">{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": hint || error ? `${id}-note` : undefined })}
      {(hint || error) && (
        <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "font-bold text-red-dark" : "text-muted"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
