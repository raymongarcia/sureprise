import { notFound } from "next/navigation";
import { findSellerDocument } from "@/server/sellers";
import { requireAdmin } from "@/server/session";

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

export async function GET(_request: Request, { params }: RouteContext<"/admin/sellers/[id]/document">) {
  await requireAdmin("/admin/sellers");
  const { id } = await params;
  const document = /^[1-9]\d{0,8}$/.test(id) ? await findSellerDocument(Number(id)) : null;
  if (!document) notFound();
  return new Response(new Uint8Array(document.bytes), {
    headers: {
      "Content-Type": document.type,
      // Always a download: a stranger's file should never open as a page on this site.
      "Content-Disposition": `attachment; filename="seller-${id}-bir.${EXTENSIONS[document.type] ?? "bin"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
