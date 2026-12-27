"use client";

import Image from "next/image";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/field";
import { MAX_PHOTO_BYTES, PHOTO_SIZE, PHOTO_TYPES, type ProductField } from "@/lib/product";
import { saveProductAction, type ProductState } from "./actions";

type Props = {
  categories: { id: number; name: string }[];
  /** Set when changing a product. */
  product?: { id: number; stock: number; imageUrl: string | null; values: Partial<Record<ProductField, string>> };
};

/** Phone photos are often 5 to 10 MB. Making them smaller here saves the seller's data and always fits the limit. */
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "white"; // JPG has no transparency.
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
}

export function ProductForm({ categories, product }: Props) {
  const [state, submit, pending] = useActionState<ProductState, FormData>(saveProductAction, {});
  const [preparing, setPreparing] = useState(false);
  const values = state.values ?? product?.values ?? { active: "on" };
  const field = (name: ProductField) => ({ name, defaultValue: values[name], error: state.errors?.[name] });

  async function choosePhoto(input: HTMLInputElement) {
    input.setCustomValidity("");
    const file = input.files?.[0];
    if (!file) return;
    setPreparing(true);
    try {
      const photo = file.size > MAX_PHOTO_BYTES / 3 ? await shrink(file) : file;
      if (photo !== file) {
        const files = new DataTransfer();
        files.items.add(photo);
        input.files = files.files;
      }
      if (photo.size > MAX_PHOTO_BYTES) input.setCustomValidity("Choose a photo under 3 MB");
    } catch {
      input.setCustomValidity("Choose a JPG, PNG or WebP photo");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <form action={submit} className="space-y-4">
      {product && (
        <>
          <input type="hidden" name="id" value={product.id} />
          <input type="hidden" name="stockSeen" value={product.stock} />
        </>
      )}
      <Field label="Name" required maxLength={100} {...field("name")} />
      <Field label="Description" multiline rows={5} maxLength={5000} hint="What is inside, and what makes it special?" {...field("description")} />
      <SelectField key={values.categoryId} label="Category" required {...field("categoryId")}>
        <option value="">Choose a category</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Price in pesos" inputMode="decimal" required {...field("price")} />
        <Field label="Stock" inputMode="numeric" required hint="How many you can sell now" {...field("stock")} />
      </div>
      <fieldset className="rounded-md border p-4">
        <legend className="px-1 text-sm font-medium">Sale (optional)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Sale price in pesos" inputMode="decimal" {...field("salePrice")} />
          <Field label="Last day of the sale" type="date" {...field("saleEndsOn")} />
        </div>
      </fieldset>
      <div className="flex items-start gap-4">
        {product?.imageUrl && <Image src={product.imageUrl} alt="Current photo" width={96} height={96} loading="eager" className="size-24 rounded-md object-cover" />}
        <div className="flex-1 space-y-2">
          <Field
            label={product?.imageUrl ? "Replace the photo" : "Photo"}
            name="photo"
            type="file"
            accept={PHOTO_TYPES.join(",")}
            hint="JPG, PNG or WebP. Square photos look best."
            error={state.errors?.photo}
            onChange={(event) => void choosePhoto(event.currentTarget)}
          />
          {product?.imageUrl && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="removePhoto" /> Remove the photo
            </label>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={values.active === "on"} /> Show this product to buyers
      </label>
      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      {state.saved && !pending && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          Saved. Your shop is up to date. The home and category pages follow within five minutes.
        </p>
      )}
      <Button variant="brand" size="lg" className="w-full" disabled={pending || preparing}>
        {preparing ? "Preparing photo…" : pending ? "Saving…" : product ? "Save changes" : "Add product"}
      </Button>
    </form>
  );
}
