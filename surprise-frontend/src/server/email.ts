import "server-only";
import { env } from "@/lib/env";

type Email = { to: string; subject: string; text: string };

export async function sendEmail({ to, subject, text }: Email): Promise<void> {
  const { RESEND_API_KEY, RESEND_API_BASE, EMAIL_FROM } = env();
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    if (process.env.NODE_ENV === "production") throw new Error("Email is not configured");
    console.log(`\n--- Email (not sent, no RESEND_API_KEY) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n---\n`);
    return;
  }
  const response = await fetch(`${RESEND_API_BASE}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to, subject, text }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Email provider answered ${response.status}`);
}

/** For news that is also on the site, where a failed email must not undo what was done. */
export async function tryEmail(email: Email): Promise<void> {
  await sendEmail(email).catch((error) => console.error(`Could not send "${email.subject}":`, error instanceof Error ? error.message : error));
}
