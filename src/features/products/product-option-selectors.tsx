"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { useLocale } from "next-intl";
import { SwatchRow } from "@/components/molecules/chip-swiper";
import { getLocalized } from "@/data/catalog";
import { isOptionValueAvailable } from "@/lib/product-variants";
import { cn, mediaList, mediaSrc } from "@/lib/utils";
import type { ProductOption, ProductVariant } from "@/types";

type ValuesContainerProps = { initialIndex: number; children: ReactNode };

function SwatchValues({ initialIndex, children }: ValuesContainerProps) {
  return (
    <div className="min-w-0">
      <SwatchRow initialSlide={initialIndex}>{children}</SwatchRow>
    </div>
  );
}

function ButtonRow({ children }: ValuesContainerProps) {
  return <div className="flex flex-wrap gap-1.5 sm:gap-2">{children}</div>;
}

function isColorLikeOption(option: ProductOption) {
  const key = option.key.trim().toLowerCase();
  return option.uiType === "swatches" || key === "color" || key === "colour";
}

/** Prefer explicit swatch, then a matching variant photo, then hex. */
function resolveSwatchSrc(
  option: ProductOption,
  valueId: string,
  options: ProductOption[],
  variants: ProductVariant[],
  selectedByOptionId: Record<string, string>,
): string | null {
  const value = option.values.find((entry) => entry.id === valueId);
  if (!value) return null;
  if (value.swatchUrl?.trim()) return mediaSrc(value.swatchUrl);

  const trialSelection = { ...selectedByOptionId, [option.id]: valueId };
  const selectedIds = options
    .map((entry) => trialSelection[entry.id])
    .filter(Boolean);
  const matched =
    variants.find((variant) =>
      selectedIds.every((id) => variant.optionValueIds.includes(id)),
    ) ??
    variants.find((variant) => variant.optionValueIds.includes(valueId));

  if (matched) {
    const fromGallery = mediaList(matched.images).find((src) => src.trim());
    const primary =
      matched.thumbUrl?.trim() ||
      matched.imageUrl?.trim() ||
      fromGallery ||
      "";
    if (primary) return mediaSrc(primary);
  }

  return null;
}

export function ProductOptionSelectors({
  options,
  variants,
  selectedByOptionId,
  onSelect,
  onPreview,
}: {
  options: ProductOption[];
  variants: ProductVariant[];
  selectedByOptionId: Record<string, string>;
  onSelect: (optionId: string, valueId: string) => void;
  /** Pointer is over a value: a chance to start loading its photo. */
  onPreview?: (optionId: string, valueId: string) => void;
}) {
  const locale = useLocale();

  if (options.length === 0) return null;

  return (
    <div className="space-y-5">
      {options.map((option) => {
        const selectedValueId = selectedByOptionId[option.id];
        const selectedValue = option.values.find(
          (value) => value.id === selectedValueId,
        );
        const optionLabel =
          getLocalized(option.label, locale).trim() || option.key;
        const selectedLabel = selectedValue
          ? getLocalized(selectedValue.label, locale).trim() ||
            selectedValue.value
          : "";
        // ideal.ru style: "Высота: 100 мм"
        const heading = selectedLabel
          ? `${optionLabel}: ${selectedLabel}`
          : optionLabel;

        const useSwatches = isColorLikeOption(option);
        const ValuesContainer = useSwatches ? SwatchValues : ButtonRow;

        return (
          <div key={option.id}>
            <p className="mb-2 text-sm font-medium text-foreground">{heading}</p>
            <ValuesContainer
              initialIndex={Math.max(
                0,
                option.values.findIndex((value) => value.id === selectedValueId),
              )}
            >
              {option.values.map((value) => {
                const valueLabel =
                  getLocalized(value.label, locale).trim() || value.value;
                const isSelected = selectedValueId === value.id;
                const available = isOptionValueAvailable(
                  variants,
                  options,
                  option.id,
                  value.id,
                  selectedByOptionId,
                );
                const swatch = useSwatches
                  ? resolveSwatchSrc(
                      option,
                      value.id,
                      options,
                      variants,
                      selectedByOptionId,
                    )
                  : null;

                if (useSwatches) {
                  return (
                    <button
                      key={value.id}
                      type="button"
                      title={valueLabel}
                      disabled={!available}
                      onClick={() => onSelect(option.id, value.id)}
                      onPointerEnter={
                        available && !isSelected
                          ? () => onPreview?.(option.id, value.id)
                          : undefined
                      }
                      className={cn(
                        "relative h-11 w-11 shrink-0 overflow-hidden rounded-[3px] border bg-[#f3f3f0] shadow-sm ring-2 ring-offset-1 ring-offset-background transition sm:h-12 sm:w-12",
                        isSelected
                          ? "border-accent ring-accent"
                          : "border-border/70 ring-transparent opacity-90 hover:ring-foreground/25 hover:opacity-100",
                        !available && "cursor-not-allowed opacity-35",
                      )}
                      style={
                        !swatch && value.hex
                          ? { backgroundColor: value.hex }
                          : !swatch
                            ? { backgroundColor: "#ffffff" }
                            : undefined
                      }
                      aria-pressed={isSelected}
                      aria-label={valueLabel}
                    >
                      {swatch ? (
                        <Image
                          src={swatch}
                          alt={valueLabel}
                          fill
                          unoptimized={
                            /^https?:\/\//i.test(swatch) ||
                            /\.svg(\?|$)/i.test(swatch)
                          }
                          className="object-cover object-center"
                          sizes="48px"
                        />
                      ) : null}
                    </button>
                  );
                }

                return (
                  <button
                    key={value.id}
                    type="button"
                    disabled={!available}
                    onClick={() => onSelect(option.id, value.id)}
                    onPointerEnter={
                      available && !isSelected
                        ? () => onPreview?.(option.id, value.id)
                        : undefined
                    }
                    className={cn(
                      "min-w-[4.75rem] rounded-md border bg-background px-3.5 py-2.5 text-sm transition",
                      isSelected
                        ? "border-accent font-medium text-foreground shadow-[inset_0_0_0_1px_var(--accent)]"
                        : "border-border/80 text-foreground hover:border-foreground/35",
                      !available &&
                        "cursor-not-allowed opacity-35 hover:border-border/80",
                    )}
                    aria-pressed={isSelected}
                  >
                    {valueLabel}
                  </button>
                );
              })}
            </ValuesContainer>
          </div>
        );
      })}
    </div>
  );
}
