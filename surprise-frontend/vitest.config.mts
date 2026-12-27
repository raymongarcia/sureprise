import path from "node:path";
import { defineConfig } from "vitest/config";

const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/sureprise_test",
  DB_POOL_MAX: "20",
  // Set TEST_REDIS_URL to run the rate limit tests against a real Redis.
  REDIS_URL: process.env.TEST_REDIS_URL ?? "",
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
  PAYMONGO_SECRET_KEY: "sk_test_fake",
  PAYMONGO_WEBHOOK_SECRET: "whsk_fake",
  PAYMONGO_API_BASE: "http://127.0.0.1:54330",
  PHOTO_DIR: ".local/test-photos",
  RESEND_API_KEY: "re_fake",
  RESEND_API_BASE: "http://127.0.0.1:54330",
  EMAIL_FROM: "Sureprise <test@example.test>",
};

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // This marker package only works inside a Next.js build.
  "server-only": path.resolve(import.meta.dirname, "tests/empty.ts"),
};

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], env } },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          env,
          globalSetup: "tests/integration/global-setup.ts",
          // The files share one database.
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
