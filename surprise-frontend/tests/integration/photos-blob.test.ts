import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

// Runs Vercel's own library against a stand-in for its service.
type Call = { method: string; url: string; authorization: string; access: string; body: Buffer };
const calls: Call[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    calls.push({
      method: request.method!,
      url: request.url!,
      authorization: request.headers.authorization ?? "",
      access: String(request.headers["x-vercel-blob-access"] ?? ""),
      body: Buffer.concat(chunks),
    });
    const pathname = new URL(request.url!, "http://x").searchParams.get("pathname") ?? "";
    const url = `https://store.public.blob.vercel-storage.com/${pathname}`;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ url, downloadUrl: url, pathname, contentType: "image/webp", contentDisposition: "inline", etag: "x" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("VERCEL_BLOB_API_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_store_secret");
});
afterAll(() => {
  vi.unstubAllEnvs();
  server.close();
});

it("stores and deletes photos on Vercel Blob when it is set up", async () => {
  const { deletePhoto, storePhoto } = await import("@/server/photos");
  const url = await storePhoto(Buffer.from("photo"));
  expect(url).toMatch(/^https:\/\/store\.public\.blob\.vercel-storage\.com\/products\/[0-9a-f-]{36}\.webp$/);
  expect(calls[0]).toMatchObject({ method: "PUT", authorization: "Bearer vercel_blob_rw_store_secret", access: "public" });
  expect(calls[0]!.body.toString()).toBe("photo");
  await deletePhoto(url);
  expect(calls[1]!.url).toContain("/delete");
  expect(calls[1]!.body.toString()).toContain(url);
});
