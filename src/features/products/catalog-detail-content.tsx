"use client";

import {
  Suspense,
  useMemo,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUpRight, Download, Expand, FileText } from "lucide-react";
import { ProductViewer3D } from "@/features/viewer/product-viewer-3d";
import { Badge } from "@/components/atoms/badge";
import { Button } from "@/components/atoms/button";
import { Link } from "@/i18n/routing";
import { SwatchRow } from "@/components/molecules/chip-swiper";
import { ExpandableText } from "@/components/molecules/expandable-text";
import { ImageLightbox } from "@/components/molecules/image-lightbox";
import { ProductCutoutImage } from "@/components/molecules/product-cutout-image";
import { Reveal } from "@/components/molecules/reveal";
import { ProductOptionSelectors } from "@/features/products/product-option-selectors";
import { isValidModelUrl } from "@/lib/product-model";
import { buildProductTitle, type TitlePart } from "@/lib/product-title";
import {
  defaultVariantSelection,
  findVariantBySelection,
} from "@/lib/product-variants";
import { cn, FALLBACK_MEDIA, formatPrice, mediaList, mediaSrc, jsonArray } from "@/lib/utils";
import { getLocalized } from "@/data/catalog";
import type {
  LocalizedString,
  ProductColor,
  ProductDownload,
  ProductGalleryVariant,
  ProductOption,
  ProductSpec,
  ProductVariant,
} from "@/types";

function ProductPageTitle({ title }: { title: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const fit = () => {
      el.style.display = "";
      el.style.webkitLineClamp = "";
      el.style.webkitBoxOrient = "";
      el.style.fontSize = "";

      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      if (!desktop) return;

      const maxPx = Number.parseFloat(getComputedStyle(el).fontSize);
      if (!Number.isFinite(maxPx) || maxPx <= 0) return;

      // Slot height matches one line at the large size. Shrink until the
      // full title fits there, so the color swatches stay put.
      const minPx = maxPx * 0.5;
      const overflows = () => el.scrollHeight > el.clientHeight + 2;

      if (!overflows()) return;

      let low = minPx;
      let high = maxPx;
      let best = minPx;
      for (let step = 0; step < 12; step += 1) {
        const mid = (low + high) / 2;
        el.style.fontSize = `${mid}px`;
        if (overflows()) high = mid;
        else {
          best = mid;
          low = mid;
        }
      }

      el.style.fontSize = `${best}px`;
      if (!overflows()) return;

      el.style.display = "-webkit-box";
      el.style.webkitBoxOrient = "vertical";
      el.style.webkitLineClamp = "2";
    };

    fit();
    const parent = el.parentElement;
    const observer =
      parent && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(fit)
        : null;
    observer?.observe(parent ?? el);

    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    desktopQuery.addEventListener("change", fit);

    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) fit();
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      desktopQuery.removeEventListener("change", fit);
    };
  }, [title]);

  return (
    <h1
      ref={ref}
      title={title}
      className="display break-words leading-[1.15] text-3xl text-foreground max-lg:line-clamp-2 md:text-4xl lg:h-[calc(2.75rem*1.15+2px)] lg:overflow-hidden lg:text-[2.75rem]"
    >
      {title}
    </h1>
  );
}

function slideFromSrc(id: string, imageUrl: string, thumbUrl?: string | null) {
  const src = mediaSrc(imageUrl?.trim() || thumbUrl || "");
  return {
    id,
    src,
    thumb: mediaSrc(thumbUrl || imageUrl || ""),
    // Optimize same-origin /uploads via Next image pipeline; skip only
    // external absolute URLs and the brand fallback asset.
    unoptimized: src === FALLBACK_MEDIA || /^https?:\/\//i.test(src),
    isBrandFallback: src === FALLBACK_MEDIA,
  };
}

export type CatalogDetailItem = {
  id: string;
  sku?: string;
  name: LocalizedString;
  description: LocalizedString;
  price?: number | null;
  availability?: "in_stock" | "limited" | "preorder";
  images: string[];
  galleryVariants?: ProductGalleryVariant[];
  options?: ProductOption[];
  variants?: ProductVariant[];
  colors: ProductColor[];
  specs: ProductSpec[];
  downloads: ProductDownload[];
  material: string;
  finish: string;
  modelUrl?: string;
  height: number;
  width: number;
  depth: number;
  length: number;
};

export function CatalogDetailContent({
  item,
  footer,
  titleCategoryName,
}: {
  item: CatalogDetailItem;
  footer?: ReactNode;
  /** Category title name (localized); when set the title is built automatically. */
  titleCategoryName?: string;
}) {
  return (
    <Suspense
      fallback={
        <CatalogDetailInner
          item={item}
          footer={footer}
          preferredVariantId={null}
          titleCategoryName={titleCategoryName}
        />
      }
    >
      <CatalogDetailWithSearch item={item} footer={footer} titleCategoryName={titleCategoryName} />
    </Suspense>
  );
}

function CatalogDetailWithSearch({
  item,
  footer,
  titleCategoryName,
}: {
  item: CatalogDetailItem;
  footer?: ReactNode;
  titleCategoryName?: string;
}) {
  const searchParams = useSearchParams();
  return (
    <CatalogDetailInner
      item={item}
      footer={footer}
      preferredVariantId={searchParams.get("v")}
      titleCategoryName={titleCategoryName}
    />
  );
}

function CatalogDetailInner({
  item,
  footer,
  preferredVariantId,
  titleCategoryName,
}: {
  item: CatalogDetailItem;
  footer?: ReactNode;
  preferredVariantId: string | null;
  titleCategoryName?: string;
}) {
  const t = useTranslations("product");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const options = jsonArray<ProductOption>(item.options);
  const matrixVariants = jsonArray<ProductVariant>(item.variants);
  const hasMatrix = options.length > 0 && matrixVariants.length > 0;

  const galleryVariants = jsonArray<ProductGalleryVariant>(item.galleryVariants);

  const initialMatrix = useMemo(() => {
    if (!hasMatrix) {
      return {
        variant: null as ProductVariant | null,
        selectedByOptionId: {} as Record<string, string>,
      };
    }
    return defaultVariantSelection(options, matrixVariants, preferredVariantId);
    // Seed from URL / product identity only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, hasMatrix, preferredVariantId]);

  const [selectedByOptionId, setSelectedByOptionId] = useState<
    Record<string, string>
  >(() => initialMatrix.selectedByOptionId);
  const [activeMatrixVariant, setActiveMatrixVariant] = useState<ProductVariant | null>(
    () => initialMatrix.variant,
  );

  const gallerySlides = useMemo(() => {
    if (hasMatrix) {
      const variant = activeMatrixVariant ?? matrixVariants[0] ?? null;
      if (!variant) return [];
      const fromGallery = mediaList(variant.images)
        .map((src) => src.trim())
        .filter(Boolean);
      const primary =
        variant.imageUrl?.trim() ||
        variant.thumbUrl?.trim() ||
        "";
      const urls =
        fromGallery.length > 0
          ? fromGallery
          : primary
            ? [primary]
            : mediaList(item.images).map((src) => src.trim()).filter(Boolean);
      return urls.map((url, index) =>
        slideFromSrc(
          `${variant.id}::${index}`,
          url,
          index === 0 ? variant.thumbUrl || url : url,
        ),
      );
    }

    const variants = jsonArray<ProductGalleryVariant>(item.galleryVariants);
    if (variants.length > 0) {
      return variants.map((variant) =>
        slideFromSrc(
          variant.id,
          variant.imageUrl?.trim() || variant.thumbUrl || "",
          variant.thumbUrl || variant.imageUrl,
        ),
      );
    }
    const fallback = mediaSrc(mediaList(item.images)[0]);
    if (!fallback) return [];
    return [slideFromSrc("default", fallback, fallback)];
  }, [
    hasMatrix,
    activeMatrixVariant,
    matrixVariants,
    item.galleryVariants,
    item.images,
  ]);

  const firstSlideId = gallerySlides[0]?.id ?? null;

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => firstSlideId,
  );
  const [displayedVariantId, setDisplayedVariantId] = useState<string | null>(
    () => firstSlideId,
  );  const [lightboxOpen, setLightboxOpen] = useState(false);
  const pendingIdRef = useRef<string | null>(null);
  const loadedSrcsRef = useRef<Set<string>>(new Set());

  const specs = jsonArray<ProductSpec>(item.specs);
  const downloads = jsonArray<ProductDownload>(item.downloads);
  const productColors = jsonArray<ProductColor>(item.colors);
  const viewerColors = productColors.filter((color) => color.hex?.trim());
  const selectedGalleryVariant =
    galleryVariants.find((variant) => variant.id === selectedVariantId) ??
    galleryVariants[0];
  const displayedSlide =
    gallerySlides.find((slide) => slide.id === displayedVariantId) ??
    gallerySlides[0];
  const activeSrc = displayedSlide?.src ?? "";
  const activeUnoptimized = displayedSlide?.unoptimized ?? false;
  const baseTitle = getLocalized(item.name, locale);
  const selectedVariantName = selectedGalleryVariant
    ? getLocalized(selectedGalleryVariant.name, locale).trim()
    : "";

  const matrixTitleSuffix = useMemo(() => {
    if (!hasMatrix) return "";
    const parts: string[] = [];
    for (const option of options) {
      const valueId = selectedByOptionId[option.id];
      const value = option.values.find((entry) => entry.id === valueId);
      if (!value) continue;
      const label =
        getLocalized(value.label, locale).trim() || value.value.trim();
      if (label) parts.push(label);
    }
    return parts.join(" · ");
  }, [hasMatrix, options, selectedByOptionId, locale]);

  // Selected values with their option, for the automatic title (category name set in admin).
  const titleParts: TitlePart[] = hasMatrix
    ? options.flatMap((option) => {
        const value = option.values.find((entry) => entry.id === selectedByOptionId[option.id]);
        const label = value ? getLocalized(value.label, locale).trim() || value.value.trim() : "";
        return label
          ? [{ key: option.key, optionLabel: getLocalized(option.label, locale), value: label, uiType: option.uiType }]
          : [];
      })
    : selectedVariantName && galleryVariants.length > 1
      ? [{ key: "color", value: selectedVariantName }]
      : [];

  const displayTitle = titleCategoryName
    ? buildProductTitle({ categoryName: titleCategoryName, productName: baseTitle, parts: titleParts, locale })
    : hasMatrix
      ? matrixTitleSuffix
        ? `${baseTitle} - ${matrixTitleSuffix}`
        : baseTitle
      : selectedVariantName && selectedVariantName.length <= 48
        ? `${baseTitle} - ${selectedVariantName}`
        : baseTitle;

  const activePrice =
    hasMatrix && activeMatrixVariant?.price != null
      ? Number(activeMatrixVariant.price)
      : item.price;
  const hasPrice =
    activePrice != null && Number.isFinite(Number(activePrice)) && Number(activePrice) > 0;
  const activeSku = (
    (hasMatrix && activeMatrixVariant?.sku?.trim()) ||
    item.sku?.trim() ||
    ""
  ).trim();

  const dimensionFromOptions = useMemo(() => {
    const result: Partial<
      Record<"height" | "width" | "depth" | "length", number>
    > = {};
    if (!hasMatrix) return result;
    for (const option of options) {
      const key = option.key.trim().toLowerCase();
      if (
        key !== "height" &&
        key !== "width" &&
        key !== "depth" &&
        key !== "length"
      ) {
        continue;
      }
      const valueId = selectedByOptionId[option.id];
      const value = option.values.find((entry) => entry.id === valueId);
      if (!value) continue;
      const parsed = Number.parseFloat(
        value.value.replace(",", ".").replace(/[^\d.-]/g, ""),
      );
      if (Number.isFinite(parsed) && parsed > 0) {
        result[key] = parsed;
      }
    }
    return result;
  }, [hasMatrix, options, selectedByOptionId]);

  const activeHeight =
    hasMatrix && activeMatrixVariant?.height != null
      ? Number(activeMatrixVariant.height)
      : (dimensionFromOptions.height ?? item.height);
  const activeWidth =
    hasMatrix && activeMatrixVariant?.width != null
      ? Number(activeMatrixVariant.width)
      : (dimensionFromOptions.width ?? item.width);
  const activeDepth =
    hasMatrix && activeMatrixVariant?.depth != null
      ? Number(activeMatrixVariant.depth)
      : (dimensionFromOptions.depth ?? item.depth);
  const activeLength =
    hasMatrix && activeMatrixVariant?.length != null
      ? Number(activeMatrixVariant.length)
      : (dimensionFromOptions.length ?? item.length);

  const orderedOptions = useMemo(() => {
    const rank = (option: ProductOption) => {
      const key = option.key.trim().toLowerCase();
      const preferred = ["height", "type", "color", "width", "depth", "length"];
      const index = preferred.indexOf(key);
      return index === -1 ? 100 + (option.sortOrder ?? 0) : index;
    };
    return [...options].sort((a, b) => rank(a) - rank(b));
  }, [options]);

  const description = getLocalized(item.description, locale).trim();
  const dimensionRows = (
    [
      { key: "height", label: t("height"), value: activeHeight },
      { key: "width", label: t("width"), value: activeWidth },
      { key: "depth", label: t("depth"), value: activeDepth },
      { key: "length", label: t("length"), value: activeLength },
    ] as const
  ).filter((row) => Number(row.value) > 0);
  const hasMaterial = Boolean(item.material?.trim());
  const hasFinish = Boolean(item.finish?.trim());
  const specRows = [
    ...specs.map((spec) => {
      // Imported specs carry translations; ignore them once the value was edited in admin.
      const translated =
        spec.valueLocalized && spec.valueLocalized.en === spec.value
          ? getLocalized(spec.valueLocalized, locale).trim()
          : "";
      return {
        key: `spec-${spec.key}`,
        label: getLocalized(spec.label, locale),
        value: `${translated || spec.value}${spec.unit ? ` ${spec.unit}` : ""}`,
      };
    }),
    ...(hasMaterial ? [{ key: "material", label: t("material"), value: item.material }] : []),
    ...(hasFinish ? [{ key: "finish", label: t("finish"), value: item.finish }] : []),
  ];
  const hasSpecs = specRows.length > 0;
  const openImageLabel =
    locale === "am"
      ? `Բացել լրիվ էկրանով - ${displayTitle}`
      : locale === "ru"
        ? `Открыть на весь экран - ${displayTitle}`
        : `Open fullscreen - ${displayTitle}`;
  const closeLabel =
    locale === "am" ? "Փակել" : locale === "ru" ? "Закрыть" : "Close";
  const zoomInLabel =
    locale === "am" ? "Մեծացնել" : locale === "ru" ? "Увеличить" : "Zoom in";
  const zoomOutLabel =
    locale === "am" ? "Փոքրացնել" : locale === "ru" ? "Уменьшить" : "Zoom out";

  const selectSlide = (id: string) => {
    setSelectedVariantId(id);
    const slide = gallerySlides.find((entry) => entry.id === id);
    if (!slide || loadedSrcsRef.current.has(slide.src)) {
      pendingIdRef.current = null;
      setDisplayedVariantId(id);
      return;
    }
    pendingIdRef.current = id;
  };

  const handleSlideLoad = (id: string, src: string) => {
    loadedSrcsRef.current.add(src);
    if (pendingIdRef.current === id) {
      setDisplayedVariantId(id);
      pendingIdRef.current = null;
    }
  };

  const syncVariantUrl = (variantId: string | null) => {
    const params = new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    );
    if (variantId) params.set("v", variantId);
    else params.delete("v");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const slidesForVariant = (variant: ProductVariant | null) => {
    if (!variant) return [] as string[];
    const fromGallery = mediaList(variant.images)
      .map((src) => src.trim())
      .filter(Boolean);
    if (fromGallery.length > 0) return fromGallery;
    const primary =
      variant.imageUrl?.trim() || variant.thumbUrl?.trim() || "";
    if (primary) return [primary];
    return mediaList(item.images)
      .map((src) => src.trim())
      .filter(Boolean);
  };

  const applyMatrixSelection = (nextSelected: Record<string, string>) => {
    setSelectedByOptionId(nextSelected);
    const selectedIds = options
      .map((option) => nextSelected[option.id])
      .filter(Boolean);
    const matched =
      findVariantBySelection(matrixVariants, selectedIds) ??
      matrixVariants.find((variant) =>
        selectedIds.every((id) => variant.optionValueIds.includes(id)),
      ) ??
      (matrixVariants.length === 1 ? matrixVariants[0] : null);
    setActiveMatrixVariant(matched);
    if (matched) {
      syncVariantUrl(matched.id);
      const urls = slidesForVariant(matched);
      const firstId = urls.length > 0 ? `${matched.id}::0` : null;
      pendingIdRef.current = null;
      setSelectedVariantId(firstId);
      setDisplayedVariantId(firstId);
    }
  };

  useEffect(() => {
    setLightboxOpen(false);
    const seeded = hasMatrix
      ? defaultVariantSelection(options, matrixVariants, preferredVariantId)
      : {
          variant: null,
          selectedByOptionId: {},
        };
    setSelectedByOptionId(seeded.selectedByOptionId);
    setActiveMatrixVariant(seeded.variant);
    const seededUrls = slidesForVariant(seeded.variant);
    const firstId = hasMatrix
      ? seeded.variant && seededUrls.length > 0
        ? `${seeded.variant.id}::0`
        : null
      : gallerySlides[0]?.id ?? null;
    setSelectedVariantId(firstId);
    setDisplayedVariantId(firstId);
    pendingIdRef.current = null;
    loadedSrcsRef.current = new Set();
    // Reset only when navigating to a different product.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  // When the active combo's gallery changes, keep selection on a valid slide.
  useEffect(() => {
    if (!hasMatrix || gallerySlides.length === 0) return;
    if (gallerySlides.some((slide) => slide.id === selectedVariantId)) return;
    const firstId = gallerySlides[0]?.id ?? null;
    pendingIdRef.current = null;
    setSelectedVariantId(firstId);
    setDisplayedVariantId(firstId);
  }, [hasMatrix, gallerySlides, selectedVariantId]);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
        <div className="min-w-0 lg:sticky lg:top-28">
          <Reveal>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className={cn(
                "catalog-panel group relative mx-auto block aspect-square w-full cursor-zoom-in overflow-hidden rounded-[5px] border text-left outline-none transition focus-visible:ring-2 focus-visible:ring-foreground/40 lg:max-w-[min(100%,calc(100dvh-9rem))]",
                gallerySlides.some((slide) => slide.isBrandFallback) &&
                  "bg-[#ecece8]",
              )}
              aria-label={openImageLabel}
            >
              {gallerySlides.map((slide, index) => {
                const isSelected = slide.id === selectedVariantId;
                const isVisible =
                  isSelected || slide.id === displayedVariantId;
                return (
                  <div
                    key={slide.id}
                    className={cn(
                      "absolute inset-0",
                      isSelected ? "z-[1]" : "z-0",
                      isVisible ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden={!isSelected}
                  >
                    <ProductCutoutImage
                      src={slide.src}
                      alt={displayTitle}
                      align="center"
                      shadow={!slide.isBrandFallback}
                      quality={80}
                      unoptimized={slide.unoptimized}
                      priority={index === 0}
                      loading={index === 0 ? undefined : "eager"}
                      className={cn(
                        "object-contain object-center",
                        slide.isBrandFallback && "p-[22%]",
                      )}
                      sizes="(max-width: 1024px) 100vw, 55vw"
                      onLoad={() => handleSlideLoad(slide.id, slide.src)}
                    />
                  </div>
                );
              })}
              <span className="pointer-events-none absolute bottom-3 right-3 z-[2] flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                <Expand className="h-4 w-4" aria-hidden />
              </span>
            </button>
          </Reveal>

          {hasMatrix && gallerySlides.length > 1 ? (
            <Reveal delay={0.04} className="mt-4">
              <div className="mx-auto flex max-w-[min(100%,calc(100dvh-9rem))] flex-wrap gap-2">
                {gallerySlides.map((slide, index) => {
                  const isSelected = slide.id === selectedVariantId;
                  const thumbLabel = `${displayTitle} — ${index + 1}`;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      title={thumbLabel}
                      onClick={() => selectSlide(slide.id)}
                      className={cn(
                        "relative h-14 w-14 shrink-0 overflow-hidden rounded-[3px] bg-muted ring-2 ring-offset-1 ring-offset-background transition sm:h-16 sm:w-16",
                        isSelected
                          ? "ring-accent"
                          : "ring-transparent opacity-90 hover:ring-foreground/25 hover:opacity-100",
                        slide.isBrandFallback && "bg-[#ecece8]",
                      )}
                      aria-pressed={isSelected}
                      aria-label={thumbLabel}
                    >
                      <Image
                        src={slide.thumb || slide.src}
                        alt=""
                        fill
                        unoptimized={slide.unoptimized}
                        className={cn(
                          "object-cover object-center",
                          slide.isBrandFallback && "object-contain p-[18%]",
                        )}
                        sizes="64px"
                      />
                    </button>
                  );
                })}
              </div>
            </Reveal>
          ) : null}
        </div>

        <div className="min-w-0 divide-y divide-border/70 [&>*:last-child]:pb-0">
          <Reveal className="pb-6">
            <div className="space-y-3">
              <ProductPageTitle title={displayTitle} />
              {hasPrice ? (
                <p className="display text-2xl text-accent dark:text-foreground">
                  {formatPrice(Number(activePrice), locale)}
                </p>
              ) : null}
              {activeSku ? (
                <p className="text-sm text-muted-foreground">
                  {t("sku")}:{" "}
                  <span className="font-medium text-foreground">{activeSku}</span>
                </p>
              ) : null}
            </div>
          </Reveal>

          {hasMatrix ? (
            <Reveal delay={0.05} className="py-6">
              <ProductOptionSelectors
                options={orderedOptions}
                variants={matrixVariants}
                selectedByOptionId={selectedByOptionId}
                onSelect={(optionId, valueId) =>
                  applyMatrixSelection({
                    ...selectedByOptionId,
                    [optionId]: valueId,
                  })
                }
              />
            </Reveal>
          ) : null}

          {!hasMatrix && galleryVariants.length > 0 ? (
            <Reveal delay={0.05} className="py-6">
              <p className="mb-3 text-sm font-medium text-foreground">
                {selectedVariantName
                  ? `${t("galleryColors")}: ${selectedVariantName}`
                  : t("galleryColors")}
              </p>
              <SwatchRow
                initialSlide={Math.max(
                  0,
                  galleryVariants.findIndex(
                    (variant) => variant.id === selectedGalleryVariant?.id,
                  ),
                )}
              >
                {galleryVariants.map((variant) => {
                  const label =
                    getLocalized(variant.name, locale).trim() || baseTitle;
                  const thumb = mediaSrc(variant.thumbUrl || variant.imageUrl);
                  const isSelected = selectedGalleryVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      title={label}
                      onClick={() => selectSlide(variant.id)}
                      className={cn(
                        "relative h-12 w-12 shrink-0 overflow-hidden rounded-[3px] bg-muted ring-2 ring-offset-1 ring-offset-background transition sm:h-14 sm:w-14",
                        isSelected
                          ? "ring-accent"
                          : "ring-transparent opacity-90 hover:ring-foreground/25 hover:opacity-100",
                      )}
                      aria-pressed={isSelected}
                      aria-label={label}
                    >
                      <Image
                        src={thumb}
                        alt={label}
                        fill
                        unoptimized={
                          thumb.includes("/uploads/") || thumb.startsWith("http")
                        }
                        className="scale-125 object-cover object-center"
                        sizes="56px"
                      />
                    </button>
                  );
                })}
              </SwatchRow>
            </Reveal>
          ) : null}

          {dimensionRows.length > 0 ? (
            <Reveal delay={0.1} className="py-6">
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {dimensionRows.map((row) => (
                  <div
                    key={row.key}
                    className="catalog-panel rounded-[5px] border px-3 py-3"
                  >
                    <dt className="truncate text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                      {row.label}
                    </dt>
                    <dd className="display mt-1 text-xl text-foreground">
                      {Number(row.value)}
                      <span className="ml-1 text-sm text-muted-foreground">mm</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          ) : null}

          <Reveal delay={0.15} className="py-6">
            <Button asChild variant="accent" size="lg" className="w-full sm:w-auto">
              <Link href="/contact">
                {t("requestQuote")}
                <ArrowUpRight />
              </Link>
            </Button>
          </Reveal>

          {downloads.length > 0 && (
            <Reveal delay={0.2} className="py-6">
              <div>
                <h2 className="mb-3 text-sm font-medium text-foreground">
                  {t("downloads")}
                </h2>
                <ul className="space-y-2">
                  {downloads.map((file) => (
                    <li key={file.id}>
                      <a
                        href={file.url}
                        download
                        className="catalog-panel group flex items-center gap-3 rounded-[5px] border px-4 py-3 transition hover:border-foreground/30"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
                          {file.type === "pdf" ? (
                            <FileText className="h-4 w-4" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                        </span>
                        <span className="flex-1">
                          <span className="block text-sm font-medium text-foreground">
                            {getLocalized(file.label, locale)}
                          </span>
                          {file.size && (
                            <span className="text-xs text-muted-foreground">{file.size}</span>
                          )}
                        </span>
                        <Badge>{file.type.toUpperCase()}</Badge>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          )}
        </div>
      </div>

      {isValidModelUrl(item.modelUrl) ? (
        <section className="mt-16 md:mt-20">
          <Reveal>
            <h2 className="display mb-6 text-xl text-foreground md:text-2xl">
              {t("viewer3d")}
            </h2>
            <ProductViewer3D
              key={item.id}
              modelUrl={item.modelUrl}
              colors={viewerColors}
              height={activeHeight}
              depth={activeDepth}
            />
          </Reveal>
        </section>
      ) : null}

      {description || hasSpecs ? (
        <section
          className={cn(
            "mt-16 grid items-start gap-10 border-t border-border pt-12 md:mt-20 md:pt-16",
            description &&
              hasSpecs &&
              "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16",
          )}
        >
          {description ? (
            <Reveal>
              <div className="max-w-2xl">
                <h2 className="display mb-6 text-xl text-foreground md:text-2xl">
                  {t("description")}
                </h2>
                <ExpandableText
                  className="font-montserratarm text-[13px] leading-relaxed text-muted-foreground md:text-base"
                  moreLabel={t("showMore")}
                  lessLabel={t("showLess")}
                >
                  {description}
                </ExpandableText>
              </div>
            </Reveal>
          ) : null}

          {hasSpecs ? (
            <Reveal delay={0.1}>
              <div className={cn(!description && "max-w-3xl")}>
                <h2 className="display mb-6 text-xl text-foreground md:text-2xl">
                  {t("specs")}
                </h2>
                <dl className="catalog-panel divide-y divide-border rounded-[5px] border">
                  {specRows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-start justify-between gap-3 px-4 py-3.5 sm:items-center sm:gap-4 sm:px-6 sm:py-4"
                    >
                      <dt className="min-w-0 text-sm text-muted-foreground">{row.label}</dt>
                      <dd className="shrink-0 text-right text-sm font-medium text-foreground">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>
          ) : null}
        </section>
      ) : null}

      {footer}

      <ImageLightbox
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
        src={activeSrc}
        alt={displayTitle}
        unoptimized={activeUnoptimized}
        closeLabel={closeLabel}
        zoomInLabel={zoomInLabel}
        zoomOutLabel={zoomOutLabel}
      />
    </>
  );
}
