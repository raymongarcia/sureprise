import Image from "next/image";
import placeholder from "@/assets/surprise-box.png";
import { cn } from "@/lib/utils";

/** The product photo, or the Sureprise box on pink until a photo is added. */
export function ProductImage({ imageUrl, name, sizes, priority, eager, className }: { imageUrl: string | null; name: string; sizes: string; priority?: boolean; eager?: boolean; className?: string }) {
  const loading = eager ? "eager" : undefined;
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-pink-100", className)}>
      {imageUrl ? (
        <Image src={imageUrl} alt={name} fill sizes={sizes} preload={priority} loading={loading} className="object-cover" />
      ) : (
        <Image src={placeholder} alt="" fill sizes={sizes} preload={priority} loading={loading} className="object-contain p-[22%]" />
      )}
    </div>
  );
}
