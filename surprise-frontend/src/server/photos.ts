import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import sharp from "sharp";
import { env } from "@/lib/env";
import { PHOTO_SIZE } from "@/lib/product";

function isPhoto(bytes: Buffer): boolean {
  const jpg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP";
  return jpg || png || webp;
}

/**
 * Redraws an uploaded photo as a web-sized WebP, or returns null if it is not a photo. The result contains only
 * pixels: hidden data such as the place a phone took the picture is dropped, and so is anything disguised as one.
 */
export async function preparePhoto(bytes: Buffer): Promise<Buffer | null> {
  // Checked first, because sharp also opens formats such as SVG that can refer to other files.
  if (!isPhoto(bytes)) return null;
  try {
    return await sharp(bytes, { limitInputPixels: 50_000_000 })
      .rotate() // Applies the phone's orientation, which is about to be dropped.
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}

const LOCAL_PREFIX = "/photos/";
const LOCAL_NAME = /^[0-9a-f-]{36}\.webp$/;
const localFile = (name: string) => path.join(/* turbopackIgnore: true */ process.cwd(), env().PHOTO_DIR, name);

/** Stores a prepared photo and returns its address. Names are never reused, so browsers may keep them forever. */
export async function storePhoto(photo: Buffer): Promise<string> {
  const name = `${randomUUID()}.webp`;
  const token = env().BLOB_READ_WRITE_TOKEN;
  if (token) {
    const options = { access: "public", contentType: "image/webp", cacheControlMaxAge: 31_536_000, addRandomSuffix: false, token } as const;
    return (await put(`products/${name}`, photo, options)).url;
  }
  await mkdir(path.dirname(localFile(name)), { recursive: true });
  await writeFile(localFile(name), photo);
  return LOCAL_PREFIX + name;
}

export async function deletePhoto(url: string): Promise<void> {
  if (!url.startsWith(LOCAL_PREFIX)) {
    await del(url, { token: env().BLOB_READ_WRITE_TOKEN });
    return;
  }
  const name = url.slice(LOCAL_PREFIX.length);
  if (LOCAL_NAME.test(name)) await unlink(localFile(name));
}

export async function readLocalPhoto(name: string): Promise<Buffer | null> {
  return LOCAL_NAME.test(name) ? readFile(localFile(name)).catch(() => null) : null;
}
