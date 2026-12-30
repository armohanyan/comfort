"use client";

import { ImageOff } from "lucide-react";
import { normalizeCollection, normalizeProduct } from "@/lib/normalize";
import { mediaSrc } from "@/lib/utils";
import type { Collection, Product } from "@/types";

/** The photo the storefront card shows (default variant first), small version when there is one. */
export function productThumb(product: Product): string | null {
  const p = normalizeProduct(product);
  const variant = p.variants?.find((v) => v.isDefault) ?? p.variants?.[0];
  return (
    variant?.thumbUrl ||
    variant?.imageUrl ||
    p.galleryVariants?.[0]?.thumbUrl ||
    p.images?.[0] ||
    null
  );
}

export function collectionThumb(collection: Collection): string | null {
  const c = normalizeCollection(collection);
  return c.galleryVariants?.[0]?.thumbUrl || c.image || c.images?.[0] || null;
}

/** Small square photo for admin lists, so items are easy to spot. */
export function AdminThumb({
  src,
  alt,
  noImageLabel,
}: {
  src: string | null | undefined;
  alt: string;
  noImageLabel: string;
}) {
  const resolved = mediaSrc(src, "");
  if (!resolved) {
    return (
      <div
        className="flex h-12 w-12 items-center justify-center rounded-[5px] border border-dashed border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300"
        title={noImageLabel}
        aria-label={noImageLabel}
      >
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }
  return (
    <div className="h-12 w-12 overflow-hidden rounded-[5px] border border-border bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={resolved} alt={alt} loading="lazy" className="h-full w-full object-contain" />
    </div>
  );
}
