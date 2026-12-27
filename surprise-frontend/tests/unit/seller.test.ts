import { describe, expect, it } from "vitest";
import { applicationSchema, detectDocumentType, slugify } from "@/lib/seller";

describe("shop address", () => {
  it.each([
    ["Café Niño!", "cafe-nino"],
    ["  Rosa's  Gifts & More ", "rosa-s-gifts-more"],
    ["ギフト", "shop"],
    ["--- 24/7 ---", "24-7"],
  ])("turns %s into %s", (name, slug) => expect(slugify(name)).toBe(slug));

  it("stays short and never ends in a dash", () => {
    const slug = slugify(`${"a".repeat(47)} bcd`);
    expect(slug.length).toBeLessThanOrEqual(48);
    expect(slug).not.toMatch(/-$/);
  });
});

describe("document type", () => {
  const bytes = (text: string) => Buffer.from(text, "latin1");
  it.each([
    ["a PDF", bytes("%PDF-1.7 ..."), "application/pdf"],
    ["a JPG", Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"],
    ["a PNG", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"],
    ["a web page", bytes("<html><script>alert(1)</script>"), null],
    ["a program", bytes("MZ\x90"), null],
    ["an SVG", bytes("<svg onload=alert(1)>"), null],
    ["nothing", bytes(""), null],
  ])("recognises %s by its contents", (_name, content, type) => expect(detectDocumentType(content)).toBe(type));
});

describe("application", () => {
  const valid = {
    shopName: "Rosa Gifts",
    legalName: "Rosa Trading",
    tin: "123-456-789-00000",
    phone: "0917 123 4567",
    addressLine: "1 Mabini St",
    city: "Cebu City",
    province: "Cebu",
  };

  it("stores the TIN as digits", () => {
    expect(applicationSchema.parse(valid).tin).toBe("12345678900000");
    expect(applicationSchema.parse({ ...valid, tin: "123 456 789" }).tin).toBe("123456789");
  });

  it.each([
    ["tin", "12345"],
    ["tin", "123-456-789-0000x"],
    ["shopName", "!!!"],
    ["shopName", " "],
    ["province", "Narnia"],
  ])("refuses %s %s", (field, value) => {
    const result = applicationSchema.safeParse({ ...valid, [field]: value });
    expect(result.error?.issues.map((issue) => issue.path[0])).toContain(field);
  });

  it("ignores fields that only an admin may set", () => {
    const parsed = applicationSchema.parse({ ...valid, status: "approved", approved: true, ownerId: "someone" });
    expect(Object.keys(parsed).sort()).toEqual([...Object.keys(valid), "description"].sort());
  });
});
