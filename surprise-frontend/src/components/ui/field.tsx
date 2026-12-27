import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const control =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive sm:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function SelectField({ label, name, error, className, ...props }: { label: string; name: string; error?: string } & ComponentProps<"select">) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      <select
        {...props}
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-note` : undefined}
        className={cn(control, "h-[2.375rem]", className)}
      />
      {error && (
        <p id={`${name}-note`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

type FieldProps = { label: string; name: string; hint?: string; error?: string } & (
  | ({ multiline?: false } & ComponentProps<"input">)
  | ({ multiline: true } & ComponentProps<"textarea">)
);

/** A labelled input with its hint and error announced to screen readers. */
export function Field({ label, name, hint, error, multiline, className, ...props }: FieldProps) {
  const note = error ?? hint;
  const shared = {
    id: name,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": note ? `${name}-note` : undefined,
    className: cn(control, className),
  };
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea rows={3} {...(props as ComponentProps<"textarea">)} {...shared} />
      ) : (
        <input {...(props as ComponentProps<"input">)} {...shared} />
      )}
      {note && (
        <p id={`${name}-note`} className={cn("text-sm", error ? "text-destructive" : "text-muted-foreground")}>
          {note}
        </p>
      )}
    </div>
  );
}
