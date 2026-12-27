import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { emailNewOrders } from "@/server/fulfilment";
import { endFinishedSales, releaseOverdueOrders } from "@/server/orders";
import { checkPendingRefunds } from "@/server/refunds";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Called on a schedule (see vercel.json). Vercel sends CRON_SECRET as a bearer token. */
export async function GET(request: Request) {
  const { CRON_SECRET } = env();
  const received = request.headers.get("authorization") ?? "";
  if (!CRON_SECRET || !timingSafeEqual(digest(received), digest(`Bearer ${CRON_SECRET}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const releasedOrders = await releaseOverdueOrders({ limit: 50 });
  const endedSales = await endFinishedSales();
  const emailedSellers = await emailNewOrders();
  const finishedRefunds = await checkPendingRefunds();
  return Response.json({ releasedOrders, endedSales, emailedSellers, finishedRefunds });
}
