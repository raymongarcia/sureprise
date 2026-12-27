import { notFound } from "next/navigation";
import { readLocalPhoto } from "@/server/photos";

/** Serves photos saved on this server's disk. With Vercel Blob set up, photos have their own address instead. */
export async function GET(_request: Request, { params }: RouteContext<"/photos/[name]">) {
  const photo = await readLocalPhoto((await params).name);
  if (!photo) notFound();
  return new Response(new Uint8Array(photo), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
