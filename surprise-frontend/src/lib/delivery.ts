import { z } from "zod";

const line = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const deliverySchema = z.object({
  recipientName: line("Recipient name", 100),
  recipientPhone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, "Enter a valid phone number"),
  addressLine: line("Address", 200),
  city: line("City", 100),
  province: line("Province", 100),
  giftMessage: z.string().trim().max(500, "Keep the message under 500 characters").default(""),
});
export type Delivery = z.infer<typeof deliverySchema>;
