import { z } from "zod";
import type { sellerStatus } from "@/db/schema";
import { phoneNumber, provinceName, textLine } from "./fields";

export type SellerStatus = (typeof sellerStatus.enumValues)[number];

export const SELLER_STATUS: Record<SellerStatus, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  rejected: "Not approved",
  suspended: "Suspended",
};

export const applicationSchema = z.object({
  shopName: textLine("Shop name", 60).refine((name) => /[\p{L}\p{N}]/u.test(name), "Use letters or numbers in the shop name"),
  description: z.string().trim().max(500, "Keep the description under 500 characters").default(""),
  legalName: textLine("Registered business name", 150),
  tin: z
    .string()
    .transform((raw) => raw.replace(/[\s-]/g, ""))
    // Nine digits, optionally followed by a branch code of three or five digits.
    .refine((digits) => /^\d{9}(\d{3}|\d{5})?$/.test(digits), "Enter the TIN on your BIR certificate, such as 123-456-789-00000"),
  phone: phoneNumber,
  addressLine: textLine("Address", 200),
  city: textLine("City", 100),
  province: provinceName,
});
export type Application = z.infer<typeof applicationSchema>;

export const MAX_DOCUMENT_BYTES = 3 * 1024 * 1024;
export const DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Works out the file type from its first bytes. The name and type a browser sends can be anything. */
export function detectDocumentType(bytes: Uint8Array): DocumentType | null {
  const startsWith = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}

/** "Café Niño!" becomes "cafe-nino". Names without any Latin letters or digits become "shop". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48)
    .replace(/^-+|-+$/g, "");
  return slug || "shop";
}
