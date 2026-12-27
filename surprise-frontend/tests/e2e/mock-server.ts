import { startMockServices } from "../mock-services";
import { E2E } from "./settings";

void startMockServices({
  port: E2E.mockPort,
  webhookUrl: `${E2E.appUrl}/api/webhooks/paymongo`,
  webhookSecret: E2E.appEnv.PAYMONGO_WEBHOOK_SECRET,
});
