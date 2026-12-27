const appPort = Number(process.env.E2E_PORT ?? 3217);
const appUrl = `http://localhost:${appPort}`;
const mockPort = 54340;
const mockUrl = `http://127.0.0.1:${mockPort}`;

export const E2E = {
  appPort,
  appUrl,
  mockPort,
  mockUrl,
  appEnv: {
    NODE_ENV: "production" as const,
    DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/sureprise_e2e",
    REDIS_URL: process.env.TEST_REDIS_URL ?? "",
    APP_URL: appUrl,
    BETTER_AUTH_SECRET: "browser-test-secret-browser-test-secret",
    PAYMONGO_SECRET_KEY: "sk_test_fake",
    PAYMONGO_WEBHOOK_SECRET: "whsk_fake",
    PAYMONGO_API_BASE: mockUrl,
    RESEND_API_KEY: "re_fake",
    RESEND_API_BASE: mockUrl,
    EMAIL_FROM: "Sureprise <test@example.test>",
    CRON_SECRET: "browser-test-cron-secret",
    PHOTO_DIR: ".local/e2e-photos",
  },
};
