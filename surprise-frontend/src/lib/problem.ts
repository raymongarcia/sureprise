import { z } from "zod";
import type { problemReason } from "@/db/schema";

export type ProblemReason = (typeof problemReason.enumValues)[number];

/** What a buyer can choose. Cancelling only makes sense before the parcel is on its way. */
export const BUYER_REASONS = {
  cancel: "I want to cancel this",
  not_arrived: "It has not arrived",
  damaged: "It arrived damaged",
  wrong_or_missing: "Something is wrong or missing",
  other: "Something else",
} as const satisfies Partial<Record<ProblemReason, string>>;

/** How a reason reads to everyone else. */
export const REASON_LABEL: Record<ProblemReason, string> = {
  cancel: "The buyer wants to cancel",
  not_arrived: "It has not arrived",
  damaged: "It arrived damaged",
  wrong_or_missing: "Something is wrong or missing",
  other: "Other problem",
  cannot_ship: "The shop cannot send this",
  refund_failed: "A refund failed",
};

export const problemMessage = z.string().trim().min(1, "Tell us what happened").max(1000, "Keep it under 1,000 characters");

export const buyerProblemSchema = z.object({
  orderId: z.uuid(),
  sellerId: z.coerce.number().int().positive(),
  reason: z.enum(Object.keys(BUYER_REASONS) as [keyof typeof BUYER_REASONS, ...(keyof typeof BUYER_REASONS)[]], "Choose what happened"),
  message: problemMessage,
});
