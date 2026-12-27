import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isRefundEvent, isValidSignature, readPaidEvent } from "@/server/paymongo";

const sign = (body: string, timestamp = "1700000000", secret = "whsk_fake") =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

describe("webhook signature", () => {
  const body = '{"data":{}}';

  it("accepts a correctly signed test event", () => {
    expect(isValidSignature(body, `t=1700000000,te=${sign(body)},li=`)).toBe(true);
  });

  it.each([
    ["no header", null],
    ["an empty header", ""],
    ["a changed body", `t=1700000000,te=${sign(`${body} `)},li=`],
    ["a changed timestamp", `t=1700000001,te=${sign(body)},li=`],
    ["the wrong secret", `t=1700000000,te=${sign(body, undefined, "other")},li=`],
    ["a signature in the live slot while using test keys", `t=1700000000,te=,li=${sign(body)}`],
    ["a signature that is not hex", "t=1700000000,te=zzzz,li="],
  ])("rejects %s", (_name, header) => expect(isValidSignature(body, header)).toBe(false));
});

describe("paid event", () => {
  const type = "checkout_session.payment.paid";
  const session = {
    id: "cs_1",
    attributes: {
      reference_number: "ref",
      payments: [
        { id: "pay_0", attributes: { amount: 5, currency: "PHP", status: "failed" } },
        { id: "pay_1", attributes: { amount: 49900, currency: "PHP", status: "paid" } },
      ],
    },
  };

  it.each([
    ["current", { event_type: "send.webhook", data: { type, data: session } }],
    ["older", { data: { id: "evt_1", type: "event", attributes: { type, data: session } } }],
  ])("reads the %s envelope", (_name, event) => {
    expect(readPaidEvent(JSON.stringify(event))).toMatchObject({
      session: { id: "cs_1" },
      payment: { id: "pay_1", amountCentavos: 49900 },
    });
  });

  it("ignores other events", () => {
    expect(readPaidEvent('{"data":{"type":"payment.failed","data":{}}}')).toBeNull();
  });

  it("throws on a malformed paid event, so PayMongo retries it", () => {
    const event = { data: { type, data: { id: "cs_1", attributes: { payments: [] } } } };
    expect(() => readPaidEvent(JSON.stringify(event))).toThrow();
  });
});

it.each([
  ["payment.refund.updated", true],
  ["payment.refunded", true],
  ["checkout_session.payment.paid", false],
])("tells whether %s is about a refund", (type, expected) => {
  expect(isRefundEvent(JSON.stringify({ data: { type } }))).toBe(expected);
  expect(isRefundEvent(JSON.stringify({ data: { id: "evt_1", type: "event", attributes: { type } } }))).toBe(expected);
});
