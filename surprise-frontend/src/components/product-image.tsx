import Image from "next/image";
import placeholder from "@/assets/surprise-box.png";
import { cn } from "@/lib/utils";

/** The product photo, or the Sureprise box on pink until a photo is added. */
export function ProductImage({ imageUrl, name, sizes, priority, className }: { imageUrl: string | null; name: string; sizes: string; priority?: boolean; className?: string }) {
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-pink-100", className)}>
      {imageUrl ? (
        <Image src={imageUrl} alt={name} fill sizes={sizes} preload={priority} className="object-cover" />
      ) : (
        <Image src={placeholder} alt="" fill sizes={sizes} preload={priority} className="object-contain p-[22%]" />
      )}
    </div>
  );
}
