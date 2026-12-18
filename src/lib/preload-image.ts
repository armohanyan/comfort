import { getImageProps } from "next/image";

const requested = new Set<string>();

/**
 * Warms the browser cache with the same srcset a `<Image fill>` with these
 * props would request, so showing it later is instant.
 */
export function preloadImage(
  src: string,
  {
    sizes,
    quality,
    unoptimized,
  }: { sizes: string; quality: number; unoptimized?: boolean },
) {
  if (typeof window === "undefined" || !src) return;
  const key = `${src}|${sizes}|${quality}|${unoptimized ? 1 : 0}`;
  if (requested.has(key)) return;
  requested.add(key);

  const { props } = getImageProps({
    src,
    alt: "",
    fill: true,
    sizes,
    quality,
    unoptimized,
  });
  const image = new window.Image();
  image.decoding = "async";
  // `sizes` before `srcset`, so the browser picks the same candidate as the page.
  if (props.sizes) image.sizes = props.sizes;
  if (props.srcSet) image.srcset = props.srcSet;
  image.src = props.src;
}
