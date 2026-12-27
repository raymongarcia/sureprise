import { z } from "zod";
import { PROVINCES } from "./provinces";

// Form fields used by more than one form.

export const textLine = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const phoneNumber = z
  .string()
  .trim()
  .regex(/^\+?[\d\s()-]{7,20}$/, "Enter a valid phone number");

export const provinceName = z
  .string()
  .refine((value) => (PROVINCES as readonly string[]).includes(value), "Choose a province");
