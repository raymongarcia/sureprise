"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { MAX_PHOTO_BYTES, productSchema, type ProductField } from "@/lib/product";
import { getCategories, productTag, shopTag } from "@/server/catalog";
import { deletePhoto, preparePhoto, storePhoto } from "@/server/photos";
import { withinRateLimit } from "@/server/rate-limit";
import { createProduct, updateProduct } from "@/server/seller-products";
import { requireShop } from "@/server/session";

export type ProductState = {
  message?: string;
  saved?: boolean;
  errors?: Partial<Record<ProductField | "photo", string>>;
  values?: Partial<Record<ProductField, string>>;
};

const hiddenSchema = z.object({ id: z.coerce.number().int().positive(), stockSeen: z.coerce.number().int().min(0) });

const forget = (url: string) => deletePhoto(url).catch((error) => console.error("Could not delete photo", url, error));

/** Creates a product, or changes one when the form carries its id. */
export async function saveProductAction(_previous: ProductState, form: FormData): Promise<ProductState> {
  const shop = await requireShop("/seller");
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const upload = form.get("photo");
  const file = upload instanceof File && upload.size > 0 ? upload : null;

  const parsed = productSchema.safeParse(values);
  const errors: ProductState["errors"] = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[issue.path[0] as ProductField] ??= issue.message;
  } else if (!(await getCategories()).some((category) => category.id === parsed.data.categoryId)) {
    errors.categoryId = "Choose a category";
  }
  if (file && file.size > MAX_PHOTO_BYTES) errors.photo = "Choose a photo under 3 MB";
  // Browsers never keep a chosen file after a form is sent.
  else if (file && Object.keys(errors).length > 0) errors.photo = "Please choose the photo again";
  if (!parsed.success || Object.keys(errors).length > 0) return { message: "Please check the highlighted fields.", errors, values };

  if (!(await withinRateLimit(`product:${shop.id}`, 200, 3600))) {
    return { message: "You have made a lot of changes. Please wait a while and try again.", values };
  }

  let imageUrl: string | null | undefined;
  if (file) {
    const photo = await preparePhoto(Buffer.from(await file.arrayBuffer()));
    if (!photo) return { message: "Please check the highlighted fields.", errors: { photo: "Choose a JPG, PNG or WebP photo" }, values };
    imageUrl = await storePhoto(photo);
  } else if (values.removePhoto === "on") {
    imageUrl = null;
  }

  try {
    if (values.id === undefined) {
      await createProduct(shop.id, parsed.data, imageUrl ?? null);
    } else {
      const hidden = hiddenSchema.safeParse(values);
      const updated = hidden.success ? await updateProduct(shop.id, hidden.data.id, parsed.data, { stockSeen: hidden.data.stockSeen, imageUrl }) : null;
      if (!updated) {
        if (imageUrl) after(() => forget(imageUrl));
        return { message: "We could not find this product in your shop. Go back to your products and try again." };
      }
      updateTag(productTag(updated.slug));
      const { replacedImageUrl } = updated;
      if (replacedImageUrl) after(() => forget(replacedImageUrl));
    }
  } catch (error) {
    if (imageUrl) after(() => forget(imageUrl));
    throw error;
  }
  // Only this product and this shop refresh at once. Refreshing every page for every change by every seller would
  // undo the caching that keeps the site fast, so the home and category pages follow within five minutes.
  updateTag(shopTag(shop.id));
  if (values.id === undefined) redirect("/seller");
  return { saved: true };
}
