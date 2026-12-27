import { z } from "zod";
import { parsePesos } from "./product";

/** The text fields of a form. Files are left out. */
export const textValues = (form: FormData): Record<string, string> =>
  Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

/** The first message for each field that is wrong. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return errors;
}

export const CHECK_FIELDS = "Please check the highlighted fields.";

/** An amount in pesos, as centavos. Empty counts as nothing. */
export const pesos = z.string().transform((raw, ctx) => {
  const centavos = raw.trim() === "" ? 0 : parsePesos(raw);
  if (centavos === null) ctx.addIssue({ code: "custom", message: "Enter an amount in pesos, such as 150 or 99.50" });
  return centavos ?? z.NEVER;
});

/** A percentage such as 10 or 12.5, in hundredths of a percent. */
export const percentage = (max: number) =>
  z.string().transform((raw, ctx) => {
    // Two decimals of a percent work like the centavos of a peso.
    const bps = parsePesos(raw);
    if (bps === null || bps > max * 100) ctx.addIssue({ code: "custom", message: `Enter a percentage from 0 to ${max}` });
    return bps ?? z.NEVER;
  });

export const toPercentInput = (bps: number) => String(bps / 100);
