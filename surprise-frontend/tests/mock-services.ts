// Stand-in for PayMongo and Resend, used by the integration and browser tests.
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Session = {
  id: string;
  status: "active" | "expired";
  attributes: {
    reference_number: string;
    success_url: string;
    cancel_url: string;
    line_items: { name: string; amount: number; quantity: number }[];
  };
  payments: { id: string; attributes: { amount: number; currency: string; status: string; source: { type: string } } }[];
};
type Refund = { id: string; key: string; status: string; amount: number; payment_id: string };

export type MockServices = Awaited<ReturnType<typeof startMockServices>>;

export async function startMockServices(options: { port: number; webhookUrl?: string; webhookSecret?: string }) {
  const base = `http://127.0.0.1:${options.port}`;
  const sessions = new Map<string, Session>();
  const byIdempotencyKey = new Map<string, Session>();
  const emails: { to: string; subject: string; text: string }[] = [];
  const state = {
    failCreate: false,
    createDelayMs: 0,
    failEmails: false,
    /** "refuse" answers 400. "lose-answer" makes the refund and then fails to say so. */
    refunds: "pending" as "pending" | "succeeded" | "refuse" | "lose-answer",
    /** How PayMongo says a payment was made. */
    paymentMethod: "gcash",
  };
  const refunds: Refund[] = [];

  const total = (session: Session) =>
    session.attributes.line_items.reduce((sum, item) => sum + item.amount * item.quantity, 0);

  const present = (session: Session) => ({
    id: session.id,
    type: "checkout_session",
    attributes: {
      ...session.attributes,
      checkout_url: `${base}/pay/${session.id}`,
      status: session.status,
      payments: session.payments,
    },
  });

  /** Marks a session as paid and returns it as PayMongo would present it. */
  function pay(id: string, amount?: number, status = "paid") {
    const session = sessions.get(id)!;
    session.payments = [
      { id: `pay_${randomUUID()}`, attributes: { amount: amount ?? total(session), currency: "PHP", status, source: { type: state.paymentMethod } } },
    ];
    return present(session);
  }

  async function sendWebhook(session: Session) {
    const body = JSON.stringify({
      event_type: "send.webhook",
      data: { type: "checkout_session.payment.paid", livemode: false, data: present(session) },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", options.webhookSecret!).update(`${timestamp}.${body}`).digest("hex");
    return fetch(options.webhookUrl!, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Paymongo-Signature": `t=${timestamp},te=${signature},li=` },
      body,
    });
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString();
    const url = new URL(request.url!, base);
    const route = `${request.method} ${url.pathname}`;
    const json = (status: number, value: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    };

    if (route === "GET /ready") return json(200, { ready: true });
    if (route === "POST /emails") {
      if (state.failEmails) return json(500, {});
      emails.push(JSON.parse(body));
      return json(200, { id: randomUUID() });
    }
    if (route === "GET /emails") {
      return json(200, emails.filter((email) => email.to === url.searchParams.get("to")));
    }

    if (route === "POST /v1/checkout_sessions") {
      const key = String(request.headers["idempotency-key"]);
      if (state.createDelayMs) await new Promise((resolve) => setTimeout(resolve, state.createDelayMs));
      if (state.failCreate) return json(500, { errors: [] });
      let session = byIdempotencyKey.get(key);
      if (!session) {
        session = {
          id: `cs_${randomUUID()}`,
          status: "active",
          attributes: JSON.parse(body).data.attributes,
          payments: [],
        };
        sessions.set(session.id, session);
        byIdempotencyKey.set(key, session);
      }
      return json(200, { data: present(session) });
    }

    if (route === "POST /v1/refunds") {
      const key = String(request.headers["idempotency-key"]);
      const { amount, payment_id } = JSON.parse(body).data.attributes;
      if (state.refunds === "refuse") return json(400, { errors: [] });
      let refund = refunds.find((candidate) => candidate.key === key);
      if (!refund) {
        refund = { id: `ref_${randomUUID()}`, key, status: state.refunds === "succeeded" ? "succeeded" : "pending", amount, payment_id };
        refunds.push(refund);
      }
      if (state.refunds === "lose-answer") return json(504, {});
      return json(200, { data: { id: refund.id, attributes: refund } });
    }
    const refund = refunds.find((candidate) => route === `GET /v1/refunds/${candidate.id}`);
    if (refund) return json(200, { data: { id: refund.id, attributes: refund } });

    const [, id, action] = /^\/(?:v1\/checkout_sessions|pay)\/([^/]+)(?:\/(\w+))?$/.exec(url.pathname) ?? [];
    const session = id ? sessions.get(id) : undefined;
    if (!session) return json(404, { errors: [] });

    if (url.pathname.startsWith("/v1/")) {
      if (action !== "expire") return json(200, { data: present(session) });
      if (session.status === "expired" || session.payments.length > 0) return json(400, { errors: [] });
      session.status = "expired";
      return json(200, { data: present(session) });
    }

    // The page a buyer sees at PayMongo.
    if (request.method === "GET") {
      response.writeHead(200, { "Content-Type": "text/html" });
      return response.end(
        `<h1>Fake PayMongo</h1><p>Total ${total(session)}</p>` +
          `<form method="post"><button>Pay now</button></form><a href="${session.attributes.cancel_url}">Cancel</a>`,
      );
    }
    pay(session.id);
    await sendWebhook(session);
    response.writeHead(303, { Location: session.attributes.success_url });
    response.end();
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error("Mock service error:", error);
      response.writeHead(500).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port, "127.0.0.1", resolve));
  return { base, sessions, emails, refunds, state, pay, close: () => new Promise((resolve) => server.close(resolve)) };
}
