import { z } from "zod";

const optional = z.string().min(1).optional();

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: optional,
  APP_URL: z.url().transform((url) => url.replace(/\/$/, "")),
  BETTER_AUTH_SECRET: z.string().min(32),
  PAYMONGO_SECRET_KEY: optional,
  PAYMONGO_WEBHOOK_SECRET: optional,
  PAYMONGO_API_BASE: z.url().default("https://api.paymongo.com"),
  PAYMONGO_METHODS: z
    .string()
    .default("card,gcash,qrph")
    .transform((list) => list.split(",").map((method) => method.trim()).filter(Boolean)),
  RESEND_API_KEY: optional,
  RESEND_API_BASE: z.url().default("https://api.resend.com"),
  EMAIL_FROM: optional,
  CRON_SECRET: z.string().min(16).optional(),
  BLOB_READ_WRITE_TOKEN: optional,
  PHOTO_DIR: z.string().default(".local/photos"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  // Treat "KEY=" in an env file as unset.
  const present = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    // Names and reasons only: never print the values.
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment variables:\n  ${problems.join("\n  ")}`);
  }
  return (cached = parsed.data);
}

export const DEV_AUTH_SECRET = "local-development-only-secret-do-not-deploy";

/** Settings that development can do without but a deployed shop cannot. */
export function missingForProduction(current: Env): string[] {
  const required = [
    "REDIS_URL",
    "PAYMONGO_SECRET_KEY",
    "PAYMONGO_WEBHOOK_SECRET",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "CRON_SECRET",
    "BLOB_READ_WRITE_TOKEN",
  ] as const;
  return required.filter((key) => !current[key]);
}
