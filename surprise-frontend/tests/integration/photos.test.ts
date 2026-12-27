import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { deletePhoto, preparePhoto, readLocalPhoto, storePhoto } from "@/server/photos";

const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "pink" } });

describe("preparing a photo", () => {
  it("removes where the photo was taken and by which phone", async () => {
    const original = await picture(400, 300)
      .jpeg()
      .withExif({ IFD0: { Make: "SecretPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "14/1 35/1 0/1" } })
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    expect(original.toString("latin1")).toContain("SecretPhone");
    const prepared = (await preparePhoto(original))!;
    expect((await sharp(prepared).metadata()).exif).toBeUndefined();
    expect(prepared.toString("latin1")).not.toContain("SecretPhone");
  });

  it("makes large photos smaller, leaves small ones alone, and turns sideways ones upright", async () => {
    const size = async (photo: Buffer) => {
      const { width, height, format } = await sharp((await preparePhoto(photo))!).metadata();
      return { width, height, format };
    };
    expect(await size(await picture(4000, 2000).png().toBuffer())).toEqual({ width: 1600, height: 800, format: "webp" });
    expect(await size(await picture(300, 200).webp().toBuffer())).toEqual({ width: 300, height: 200, format: "webp" });
    expect(await size(await picture(300, 200).withMetadata({ orientation: 6 }).jpeg().toBuffer())).toEqual({ width: 200, height: 300, format: "webp" });
  });

  it("refuses anything that is not a photo", async () => {
    const jpg = await picture(200, 200).jpeg().toBuffer();
    const refused = {
      "a web page": Buffer.from("<html><script>alert(1)</script></html>"),
      // Valid, so only the check for photo formats refuses it. SVG files can contain links to other files.
      "a working SVG": Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="red"/></svg>'),
      "a working GIF": await picture(50, 50).gif().toBuffer(),
      "a script that starts like a JPG": Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("<script>alert(1)</script>")]),
      "half a photo": jpg.subarray(0, 100),
      "a picture too large to open safely": await picture(12_000, 12_000).png().toBuffer(),
      nothing: Buffer.alloc(0),
    };
    for (const [name, bytes] of Object.entries(refused)) expect(await preparePhoto(bytes), name).toBeNull();
  });
});

describe("keeping photos on this server", () => {
  it("stores, reads and deletes a photo", async () => {
    const photo = (await preparePhoto(await picture(50, 50).jpeg().toBuffer()))!;
    const url = await storePhoto(photo);
    expect(url).toMatch(/^\/photos\/[0-9a-f-]{36}\.webp$/);
    const name = url.slice("/photos/".length);
    expect(await readLocalPhoto(name)).toEqual(photo);
    await deletePhoto(url);
    expect(await readLocalPhoto(name)).toBeNull();
  });

  it("cannot be used to read or delete other files", async () => {
    for (const name of ["../../package.json", "..\\..\\package.json", "/etc/passwd", "%2e%2e%2fpackage.json", ""]) expect(await readLocalPhoto(name)).toBeNull();
    await deletePhoto("/photos/../../package.json");
    expect(existsSync("package.json")).toBe(true);
  });
});
