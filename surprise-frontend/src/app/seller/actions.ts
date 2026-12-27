"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { applicationSchema, detectDocumentType, MAX_DOCUMENT_BYTES, type Application } from "@/lib/seller";
import { sendEmail } from "@/server/email";
import { withinRateLimit } from "@/server/rate-limit";
import { ApplicationError, listAdminEmails, submitApplication } from "@/server/sellers";
import { requireUser } from "@/server/session";

type FieldName = keyof Application | "document";

export type ApplicationState = {
  message?: string;
  errors?: Partial<Record<FieldName, string>>;
  values?: Partial<Record<keyof Application, string>>;
};

async function readDocument(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { error: "Choose your BIR certificate" };
  if (file.size > MAX_DOCUMENT_BYTES) return { error: "Choose a file under 3 MB" };
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectDocumentType(bytes);
  return type ? { document: { type, bytes } } : { error: "Choose a PDF, JPG or PNG file" };
}

export async function applyAction(_previous: ApplicationState, form: FormData): Promise<ApplicationState> {
  const user = await requireUser("/seller");
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

  const parsed = applicationSchema.safeParse(values);
  const { document, error: documentError } = await readDocument(form.get("document"));
  if (!parsed.success || !document) {
    const fields: Record<string, string[] | undefined> = parsed.success ? {} : z.flattenError(parsed.error).fieldErrors;
    const errors: ApplicationState["errors"] = Object.fromEntries(Object.entries(fields).map(([name, messages]) => [name, messages?.[0]]));
    // Browsers never keep a chosen file after a form is sent.
    errors.document = documentError ?? "Please choose your BIR certificate again";
    return { message: "Please check the highlighted fields.", errors, values };
  }
  if (!(await withinRateLimit(`seller-application:${user.id}`, 5, 3600))) {
    return { message: "Too many attempts. Please wait an hour and try again.", values };
  }

  try {
    await submitApplication(user.id, parsed.data, document);
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    if (error.problem === "name-taken") {
      return {
        message: "Please check the highlighted fields.",
        errors: { shopName: "Another shop already uses this name", document: "Please choose your BIR certificate again" },
        values,
      };
    }
    revalidatePath("/seller");
    return { message: "You have already applied. Reload the page to see where it stands." };
  }

  after(async () => {
    const link = `${env().APP_URL}/admin/sellers`;
    const text = `"${parsed.data.shopName}" applied to sell on Sureprise.\n\nReview it here: ${link}`;
    const admins = await listAdminEmails();
    const results = await Promise.allSettled(admins.map((to) => sendEmail({ to, subject: "New seller application", text })));
    for (const result of results) if (result.status === "rejected") console.error("Could not email an admin:", result.reason);
  });
  revalidatePath("/seller");
  return {};
}
