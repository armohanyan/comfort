"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import { Minus, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { preloadImage } from "@/lib/preload-image";

const MIN_ZOOM = 1;
const FULL_SIZES = "100vw";
// 90 looks the same as 100 here at roughly half the download.
const FULL_QUALITY = 90;

/** Call on hover/focus of whatever opens the lightbox. */
export function preloadLightboxImage(src: string, unoptimized?: boolean) {
  preloadImage(src, { sizes: FULL_SIZES, quality: FULL_QUALITY, unoptimized });
}
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

export function ImageLightbox({
  open,
  onOpenChange,
  src,
  alt,
  unoptimized,
  previewSizes,
  previewQuality = 80,
  closeLabel = "Close",
  zoomInLabel = "Zoom in",
  zoomOutLabel = "Zoom out",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  alt: string;
  unoptimized?: boolean;
  /**
   * `sizes`/`quality` of the same photo already shown on the page. It is
   * displayed from cache at once while the full-size copy loads.
   */
  previewSizes?: string;
  previewQuality?: number;
  closeLabel?: string;
  zoomInLabel?: string;
  zoomOutLabel?: string;
}) {
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [fullLoadedSrc, setFullLoadedSrc] = useState<string | null>(null);
  const showPreview = Boolean(previewSizes) && fullLoadedSrc !== src;

  useEffect(() => {
    if (!open) setZoom(MIN_ZOOM);
  }, [open, src]);

  const adjustZoom = useCallback((delta: number) => {
    setZoom((current) =>
      Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((current + delta).toFixed(2)))),
    );
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/90" />
        <Dialog.Content
          className="fixed inset-0 z-[81] flex outline-none"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onWheel={(event) => {
            event.preventDefault();
            adjustZoom(event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
          }}
        >
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          <Dialog.Description className="sr-only">{alt}</Dialog.Description>

          <div className="absolute right-3 top-3 z-10 flex items-center gap-2 sm:right-5 sm:top-5">
            <button
              type="button"
              onClick={() => adjustZoom(-ZOOM_STEP)}
              disabled={zoom <= MIN_ZOOM}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-40"
              aria-label={zoomOutLabel}
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(ZOOM_STEP)}
              disabled={zoom >= MAX_ZOOM}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-40"
              aria-label={zoomInLabel}
            >
              <Plus className="h-4 w-4" />
            </button>
            <Dialog.Close
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              aria-label={closeLabel}
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div
            className={cn(
              "flex h-full w-full items-center justify-center overflow-auto p-4 sm:p-10",
              zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in",
            )}
            onClick={(event) => {
              if (event.target === event.currentTarget) onOpenChange(false);
            }}
            onDoubleClick={() =>
              setZoom((current) => (current > MIN_ZOOM ? MIN_ZOOM : 2))
            }
          >
            <div
              className="relative h-[min(88vh,100%)] w-[min(96vw,1400px)] transition-transform duration-200 ease-out"
              style={{ transform: `scale(${zoom})` }}
            >
              {showPreview ? (
                <Image
                  src={src}
                  alt=""
                  aria-hidden
                  fill
                  quality={previewQuality}
                  unoptimized={unoptimized}
                  className="object-contain object-center"
                  sizes={previewSizes}
                />
              ) : null}
              <Image
                key={src}
                src={src}
                alt={alt}
                fill
                quality={FULL_QUALITY}
                unoptimized={unoptimized}
                className="object-contain object-center"
                sizes={FULL_SIZES}
                priority
                onLoad={() => setFullLoadedSrc(src)}
              />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
