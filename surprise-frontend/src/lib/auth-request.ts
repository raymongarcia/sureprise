// Calls Better Auth's HTTP endpoints directly. The forms need one request each, so its client library
// (and the JavaScript every visitor would download for it) is not worth including.
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password do not match.",
  EMAIL_NOT_VERIFIED: "Please confirm your email first. We just sent you a new link.",
  INVALID_PASSWORD: "Your current password is not right.",
  INVALID_TOKEN: "This link has expired or was already used. Please ask for a new one.",
  PASSWORD_TOO_SHORT: "Use at least 10 characters.",
};

export type AuthResult = { ok: true } | { ok: false; message: string };

export async function authRequest(path: string, body: Record<string, unknown> = {}): Promise<AuthResult> {
  try {
    const response = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    if (response.status === 429) return { ok: false, message: "Too many attempts. Please wait a minute and try again." };
    const { code } = (await response.json().catch(() => ({}))) as { code?: string };
    return { ok: false, message: (code && MESSAGES[code]) || "Something went wrong. Please try again." };
  } catch {
    return { ok: false, message: "Could not reach the server. Check your connection and try again." };
  }
}
