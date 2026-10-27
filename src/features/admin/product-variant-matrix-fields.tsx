"use client";

import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/atoms/button";
import { Input } from "@/components/atoms/input";
import { AdminSelect } from "@/features/admin/admin-select";
import { FileUploadField } from "@/features/admin/file-upload";
import { moveArrayItem } from "@/features/admin/catalog-form-utils";
import {
  Field,
  adminFieldClass,
  emptyLocalized,
} from "@/features/admin/form-ui";
import {
  cartesianOptionCombos,
  comboKey,
} from "@/lib/product-variants";
import { cn } from "@/lib/utils";
import { getLocalized } from "@/data/catalog";
import type {
  LocalizedString,
  ProductOption,
  ProductOptionValue,
  ProductVariant,
} from "@/types";

/** Keep hero/thumb fields aligned with the ordered gallery list. */
function withSyncedImages(
  variant: ProductVariant,
  images: string[],
  opts?: { preserveThumb?: boolean },
): ProductVariant {
  const nextImages = images.map((src) => (typeof src === "string" ? src : ""));
  const filled = nextImages.map((src) => src.trim()).filter(Boolean);
  const first = filled[0] || "";
  const preserveThumb = opts?.preserveThumb ?? true;
  const existingThumb = variant.thumbUrl?.trim() || "";
  const thumb =
    preserveThumb && existingThumb && filled.includes(existingThumb)
      ? existingThumb
      : first;
  return {
    ...variant,
    images: nextImages,
    imageUrl: first,
    thumbUrl: thumb,
  };
}

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyOption(): ProductOption {
  return {
    id: uid("opt"),
    key: "",
    label: emptyLocalized(),
    uiType: "buttons",
    sortOrder: 0,
    values: [emptyOptionValue()],
  };
}

export function emptyOptionValue(): ProductOptionValue {
  return {
    id: uid("ov"),
    label: emptyLocalized(),
    value: "",
    hex: null,
    swatchUrl: null,
    sortOrder: 0,
  };
}

export function emptyVariant(optionValueIds: string[] = []): ProductVariant {
  return {
    id: uid("var"),
    sku: "",
    optionValueIds,
    imageUrl: "",
    thumbUrl: "",
    images: [],
    textureMapUrl: "",
    texturePreviewUrl: "",
    price: null,
    availability: null,
    height: null,
    width: null,
    depth: null,
    length: null,
    isDefault: false,
    sortOrder: 0,
  };
}

function L(am: string, ru: string, en: string): LocalizedString {
  return { am, ru, en };
}

function parseMm(value: string): number | null {
  const parsed = Number.parseFloat(
    value.replace(",", ".").replace(/[^\d.-]/g, ""),
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getLabelFallback(label: LocalizedString) {
  return label.en || label.ru || label.am || "";
}

function enrichVariantFromOptions(
  variant: ProductVariant,
  options: ProductOption[],
): ProductVariant {
  let next = { ...variant };
  for (const option of options) {
    const value = option.values.find((entry) =>
      variant.optionValueIds.includes(entry.id),
    );
    if (!value) continue;
    const key = option.key.trim().toLowerCase();
    const mm = parseMm(value.value || getLabelFallback(value.label));
    if (key === "height" && mm != null && next.height == null) {
      next = { ...next, height: mm };
    }
    if (key === "width" && mm != null && next.width == null) {
      next = { ...next, width: mm };
    }
    if (key === "depth" && mm != null && next.depth == null) {
      next = { ...next, depth: mm };
    }
    if (key === "length" && mm != null && next.length == null) {
      next = { ...next, length: mm };
    }
  }
  if (!next.sku.trim()) {
    const parts = options
      .map((option) => {
        const value = option.values.find((entry) =>
          next.optionValueIds.includes(entry.id),
        );
        return value?.value?.trim() || "";
      })
      .filter(Boolean);
    if (parts.length > 0) next = { ...next, sku: parts.join("-") };
  }
  return next;
}

const HEIGHT_PRESET = {
  key: "height",
  uiType: "buttons" as const,
  label: L("Բարձրություն", "Высота", "Height"),
};

const EXTRA_PRESETS: Array<{
  key: string;
  uiType: ProductOption["uiType"];
  label: LocalizedString;
  sampleValues: Array<{ value: string; label: LocalizedString }>;
}> = [
  {
    key: "type",
    uiType: "buttons",
    label: L("Տիպ", "Тип", "Type"),
    sampleValues: [
      { value: "figured", label: L("Ֆիգուրային", "Фигурный", "Figured") },
      {
        value: "rectangular",
        label: L("Ուղղանկյուն", "Прямоугольный", "Rectangular"),
      },
    ],
  },
  {
    key: "color",
    uiType: "swatches",
    label: L("Գույն", "Цвет", "Color"),
    sampleValues: [
      {
        value: "001-white",
        label: L("001 Սպիտակ", "001 Белый", "001 White"),
      },
    ],
  },
];

function withColorDefaults(
  sample: { value: string; label: LocalizedString },
  index: number,
): ProductOptionValue {
  return {
    ...emptyOptionValue(),
    label: sample.label,
    value: sample.value,
    hex: "#FFFFFF",
    swatchUrl: null,
    sortOrder: index,
  };
}

function VariantGalleryEditor({
  variant,
  onChange,
  labels,
}: {
  variant: ProductVariant;
  onChange: (next: ProductVariant) => void;
  labels: {
    gallery: string;
    mainImage: string;
    addImage: string;
    upload: string;
    delete: string;
    moveUp: string;
    moveDown: string;
  };
}) {
  const imageList =
    variant.images?.length
      ? variant.images
      : variant.imageUrl
        ? [variant.imageUrl]
        : [""];

  return (
    <div className="space-y-3 rounded-xl border border-dashed border-border bg-muted/15 p-4">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {labels.gallery}
      </h4>
      <div className="grid gap-3 sm:grid-cols-2">
        {imageList.map((imageSrc, imageIndex) => (
          <div
            key={`${variant.id}-img-${imageIndex}`}
            className="space-y-2 rounded-lg border border-border/80 bg-background p-3"
          >
            <Field
              label={
                imageIndex === 0
                  ? labels.mainImage
                  : `${labels.addImage} ${imageIndex + 1}`
              }
            >
              <FileUploadField
                value={imageSrc}
                accept="image/*"
                label={labels.upload}
                onChange={(nextUrl) => {
                  const nextImages = [...imageList];
                  nextImages[imageIndex] = nextUrl;
                  onChange(
                    withSyncedImages(variant, nextImages, {
                      preserveThumb: imageIndex !== 0,
                    }),
                  );
                }}
              />
            </Field>
            <div className="flex justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={imageIndex === 0}
                aria-label={labels.moveUp}
                onClick={() =>
                  onChange(
                    withSyncedImages(
                      variant,
                      moveArrayItem(imageList, imageIndex, imageIndex - 1),
                      { preserveThumb: false },
                    ),
                  )
                }
              >
                <ChevronUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={imageIndex >= imageList.length - 1}
                aria-label={labels.moveDown}
                onClick={() =>
                  onChange(
                    withSyncedImages(
                      variant,
                      moveArrayItem(imageList, imageIndex, imageIndex + 1),
                      { preserveThumb: false },
                    ),
                  )
                }
              >
                <ChevronDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground hover:text-red-600"
                disabled={imageList.length <= 1 && !imageSrc}
                onClick={() => {
                  const nextImages = imageList.filter((_, i) => i !== imageIndex);
                  onChange(
                    withSyncedImages(
                      variant,
                      nextImages.length > 0 ? nextImages : [],
                      { preserveThumb: false },
                    ),
                  );
                }}
              >
                <Trash2 />
                {labels.delete}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        className="rounded-xl border-border text-foreground"
        onClick={() => {
          const current =
            variant.images?.length
              ? variant.images
              : variant.imageUrl
                ? [variant.imageUrl]
                : [];
          onChange(withSyncedImages(variant, [...current, ""]));
        }}
      >
        <Plus />
        {labels.addImage}
      </Button>
    </div>
  );
}

function VariantDetailsFields({
  variant,
  variantIndex,
  variants,
  onChange,
  onVariantsChange,
  label,
  t,
}: {
  variant: ProductVariant;
  variantIndex: number;
  variants: ProductVariant[];
  onChange: (next: ProductVariant) => void;
  onVariantsChange: (variants: ProductVariant[]) => void;
  label: (key: string, fallback: string) => string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={label("variantSku", "Article / SKU")} required>
          <Input
            value={variant.sku}
            onChange={(e) => onChange({ ...variant, sku: e.target.value })}
            className={adminFieldClass}
          />
        </Field>
        <Field label={t("price")}>
          <Input
            type="number"
            min={0}
            value={variant.price ?? ""}
            placeholder={label("inheritParent", "Inherit")}
            onChange={(e) =>
              onChange({
                ...variant,
                price:
                  e.target.value === "" ? null : Number(e.target.value) || 0,
              })
            }
            className={adminFieldClass}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ["height", label("variantHeight", "Height (mm)")],
            ["width", label("variantWidth", "Width (mm)")],
            ["depth", label("variantDepth", "Depth (mm)")],
            ["length", label("variantLength", "Length (mm)")],
          ] as const
        ).map(([dimKey, dimLabel]) => (
          <Field key={dimKey} label={dimLabel}>
            <Input
              type="number"
              min={0}
              value={variant[dimKey] ?? ""}
              placeholder={label("inheritParent", "Inherit")}
              onChange={(e) =>
                onChange({
                  ...variant,
                  [dimKey]:
                    e.target.value === "" ? null : Number(e.target.value) || 0,
                })
              }
              className={adminFieldClass}
            />
          </Field>
        ))}
      </div>

      <label className="flex items-center gap-3 text-sm text-foreground/80">
        <input
          type="checkbox"
          checked={Boolean(variant.isDefault)}
          onChange={(e) => {
            const checked = e.target.checked;
            onVariantsChange(
              variants.map((entry, i) => ({
                ...entry,
                isDefault: i === variantIndex ? checked : false,
              })),
            );
          }}
          className="h-4 w-4 accent-accent"
        />
        {label("defaultVariant", "Default variant")}
      </label>
    </div>
  );
}

/**
 * Size-first admin UI: each height (size) card contains its images and details.
 * Extra axes (type/color) nest as sub-variants under each size.
 */
export function ProductVariantMatrixFields({
  options,
  variants,
  onOptionsChange,
  onVariantsChange,
}: {
  options: ProductOption[];
  variants: ProductVariant[];
  onOptionsChange: (options: ProductOption[]) => void;
  onVariantsChange: (variants: ProductVariant[]) => void;
}) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const label = (key: string, fallback: string) =>
    t.has(key) ? t(key) : fallback;

  const heightOption =
    options.find((option) => option.key.trim().toLowerCase() === "height") ??
    options.find((option) => option.uiType === "buttons") ??
    null;
  const heightOptionIndex = heightOption
    ? options.findIndex((option) => option.id === heightOption.id)
    : -1;
  const otherOptions = options.filter(
    (option) => option.id !== heightOption?.id,
  );

  const ensureHeightOption = (): ProductOption[] => {
    if (heightOption) return options;
    const created: ProductOption = {
      id: uid("opt"),
      key: HEIGHT_PRESET.key,
      label: HEIGHT_PRESET.label,
      uiType: HEIGHT_PRESET.uiType,
      sortOrder: 0,
      values: [],
    };
    const next = [created, ...options];
    onOptionsChange(next);
    return next;
  };

  const syncVariantsForOptions = (
    nextOptions: ProductOption[],
    keepExisting = true,
  ) => {
    const combos = cartesianOptionCombos(nextOptions);
    if (combos.length === 0) {
      onVariantsChange([]);
      return;
    }
    const byKey = new Map(
      variants.map((variant) => [comboKey(variant.optionValueIds), variant]),
    );
    const nextVariants = combos.map((combo, index) => {
      const key = comboKey(combo);
      const existing = keepExisting ? byKey.get(key) : undefined;
      if (existing) {
        return {
          ...existing,
          optionValueIds: combo,
          sortOrder: index,
        };
      }
      return enrichVariantFromOptions(
        {
          ...emptyVariant(combo),
          sortOrder: index,
          isDefault: false,
        },
        nextOptions,
      );
    });
    const hasDefault = nextVariants.some((variant) => variant.isDefault);
    onVariantsChange(
      nextVariants.map((variant, index) => ({
        ...variant,
        isDefault: hasDefault ? Boolean(variant.isDefault) : index === 0,
      })),
    );
  };

  const addHeight = () => {
    const nextOptions = ensureHeightOption();
    const option =
      nextOptions.find((entry) => entry.key === "height") ?? nextOptions[0];
    if (!option) return;
    const n = option.values.length + 1;
    const mm = String(n === 1 ? 80 : n === 2 ? 100 : 60 + n * 20);
    const value: ProductOptionValue = {
      ...emptyOptionValue(),
      label: L(`${mm} мм`, `${mm} мм`, `${mm} mm`),
      value: mm,
      sortOrder: option.values.length,
    };
    const updatedOptions = nextOptions.map((entry) =>
      entry.id === option.id
        ? { ...entry, values: [...entry.values, value] }
        : entry,
    );
    onOptionsChange(updatedOptions);
    syncVariantsForOptions(updatedOptions);
  };

  const updateHeightValue = (
    valueId: string,
    patch: Partial<ProductOptionValue>,
  ) => {
    if (!heightOption || heightOptionIndex < 0) return;
    const values = heightOption.values.map((value) =>
      value.id === valueId ? { ...value, ...patch } : value,
    );
    const updatedOption = { ...heightOption, values };
    const nextOptions = [...options];
    nextOptions[heightOptionIndex] = updatedOption;
    onOptionsChange(nextOptions);

    // Keep linked variant height in sync when mm code changes
    const mm = parseMm(patch.value ?? "");
    if (mm != null) {
      onVariantsChange(
        variants.map((variant) =>
          variant.optionValueIds.includes(valueId)
            ? { ...variant, height: mm }
            : variant,
        ),
      );
    }
  };

  const removeHeightValue = (valueId: string) => {
    if (!heightOption || heightOptionIndex < 0) return;
    const values = heightOption.values.filter((value) => value.id !== valueId);
    const updatedOption = { ...heightOption, values };
    const nextOptions = [...options];
    nextOptions[heightOptionIndex] = updatedOption;
    onOptionsChange(nextOptions);
    onVariantsChange(
      variants.filter((variant) => !variant.optionValueIds.includes(valueId)),
    );
  };

  const addExtraPreset = (preset: (typeof EXTRA_PRESETS)[number]) => {
    if (options.some((option) => option.key === preset.key)) return;
    const base = heightOption ? options : ensureHeightOption();
    const values =
      preset.key === "color"
        ? preset.sampleValues.map((sample, index) =>
            withColorDefaults(sample, index),
          )
        : preset.sampleValues.map((sample, index) => ({
            ...emptyOptionValue(),
            label: sample.label,
            value: sample.value,
            sortOrder: index,
          }));
    const nextOptions = [
      ...base,
      {
        id: uid("opt"),
        key: preset.key,
        label: preset.label,
        uiType: preset.uiType,
        sortOrder: base.length,
        values,
      },
    ];
    onOptionsChange(nextOptions);
    syncVariantsForOptions(nextOptions);
  };

  const updateVariantById = (variantId: string, next: ProductVariant) => {
    onVariantsChange(
      variants.map((variant) => (variant.id === variantId ? next : variant)),
    );
  };

  const variantsForHeight = (heightValueId: string) =>
    variants
      .map((variant, index) => ({ variant, index }))
      .filter(({ variant }) => variant.optionValueIds.includes(heightValueId));

  const galleryLabels = {
    gallery: label("variantGallery", "Photos for this size"),
    mainImage: label("galleryVariantImage", "Main image"),
    addImage: t("addImage"),
    upload: t("upload"),
    delete: t("delete"),
    moveUp: label("moveUp", "Move up"),
    moveDown: label("moveDown", "Move down"),
  };

  const sizeValues = heightOption?.values ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">
            {label("sizeCardsTitle", "Heights (sizes)")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {label(
              "sizeCardsHint",
              "Each height has its own photos below. Add 80 mm, 100 mm, … then upload images under that size.",
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-xl border-border text-foreground"
          onClick={addHeight}
        >
          <Plus />
          {label("addHeightSize", "Add height")}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {EXTRA_PRESETS.map((preset) => {
          const exists = options.some((option) => option.key === preset.key);
          return (
            <Button
              key={preset.key}
              type="button"
              variant="ghost"
              size="sm"
              disabled={exists || sizeValues.length === 0}
              className="rounded-lg text-muted-foreground"
              onClick={() => addExtraPreset(preset)}
            >
              <Plus className="h-3.5 w-3.5" />
              {getLocalized(preset.label, locale)}
            </Button>
          );
        })}
      </div>

      {sizeValues.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {label(
            "sizeCardsEmpty",
            "No heights yet. Click «Add height» — each size will get its own image upload area.",
          )}
        </div>
      ) : null}

      <div className="space-y-5">
        {sizeValues.map((sizeValue, sizeIndex) => {
          const sizeLabel =
            getLocalized(sizeValue.label, locale).trim() ||
            sizeValue.value ||
            `${sizeIndex + 1}`;
          const linked = variantsForHeight(sizeValue.id);

          return (
            <div
              key={sizeValue.id}
              className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm md:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="min-w-0 flex-1 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {label("heightSizeCard", "Height")} {sizeIndex + 1}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={label("sizeLabel", "Label on site")}>
                      <Input
                        value={getLocalized(sizeValue.label, locale)}
                        placeholder="80 мм"
                        onChange={(e) => {
                          const text = e.target.value;
                          updateHeightValue(sizeValue.id, {
                            label: L(text, text, text),
                            value: sizeValue.value || text.replace(/[^\d.,]/g, ""),
                          });
                        }}
                        className={adminFieldClass}
                      />
                    </Field>
                    <Field label={label("optionValueCode", "Value code (mm)")}>
                      <Input
                        value={sizeValue.value}
                        placeholder="80"
                        onChange={(e) =>
                          updateHeightValue(sizeValue.id, {
                            value: e.target.value,
                            label:
                              sizeValue.label.am || sizeValue.label.ru
                                ? sizeValue.label
                                : L(
                                    `${e.target.value} мм`,
                                    `${e.target.value} мм`,
                                    `${e.target.value} mm`,
                                  ),
                          })
                        }
                        className={adminFieldClass}
                      />
                    </Field>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-muted-foreground hover:text-red-600"
                  onClick={() => removeHeightValue(sizeValue.id)}
                >
                  <Trash2 />
                  {t("delete")}
                </Button>
              </div>

              {linked.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {label(
                    "sizeNoVariant",
                    "No variant linked. Click «Sync variants» below or re-add this height.",
                  )}
                </p>
              ) : null}

              {linked.map(({ variant, index: variantIndex }) => {
                const otherLabels = otherOptions
                  .map((option) => {
                    const value = option.values.find((entry) =>
                      variant.optionValueIds.includes(entry.id),
                    );
                    if (!value) return null;
                    return (
                      getLocalized(value.label, locale).trim() || value.value
                    );
                  })
                  .filter(Boolean);

                return (
                  <div
                    key={variant.id}
                    className={cn(
                      "space-y-4",
                      linked.length > 1 &&
                        "rounded-xl border border-border/70 bg-muted/10 p-4",
                    )}
                  >
                    {otherLabels.length > 0 ? (
                      <p className="text-sm font-medium text-foreground">
                        {sizeLabel}
                        {otherLabels.length > 0
                          ? ` · ${otherLabels.join(" · ")}`
                          : ""}
                      </p>
                    ) : null}

                    {otherOptions.length > 0 ? (
                      <div className="grid gap-3 md:grid-cols-2">
                        {otherOptions.map((option) => {
                          const selected =
                            option.values.find((value) =>
                              variant.optionValueIds.includes(value.id),
                            )?.id ?? "";
                          return (
                            <Field
                              key={option.id}
                              label={
                                getLocalized(option.label, locale) || option.key
                              }
                            >
                              <AdminSelect
                                value={selected}
                                onValueChange={(valueId) => {
                                  const withoutAxis =
                                    variant.optionValueIds.filter(
                                      (id) =>
                                        !option.values.some(
                                          (value) => value.id === id,
                                        ),
                                    );
                                  updateVariantById(variant.id, {
                                    ...variant,
                                    optionValueIds: valueId
                                      ? [...withoutAxis, valueId]
                                      : withoutAxis,
                                  });
                                }}
                                placeholder={label("selectValue", "Select")}
                                options={option.values.map((value) => ({
                                  value: value.id,
                                  label:
                                    getLocalized(value.label, locale) ||
                                    value.value ||
                                    value.id,
                                }))}
                              />
                            </Field>
                          );
                        })}
                      </div>
                    ) : null}

                    <VariantGalleryEditor
                      variant={variant}
                      onChange={(next) => updateVariantById(variant.id, next)}
                      labels={galleryLabels}
                    />

                    <VariantDetailsFields
                      variant={variant}
                      variantIndex={variantIndex}
                      variants={variants}
                      onChange={(next) => updateVariantById(variant.id, next)}
                      onVariantsChange={onVariantsChange}
                      label={label}
                      t={t}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {sizeValues.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-border text-foreground"
            onClick={() => syncVariantsForOptions(options)}
          >
            {label("generateVariants", "Sync / generate variants")}
          </Button>
        </div>
      ) : null}

      {otherOptions.length > 0 ? (
        <div className="space-y-4 rounded-xl border border-border/70 p-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {label("extraAxesTitle", "Extra options (type / color)")}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {label(
                "extraAxesHint",
                "For Color, upload a small swatch image for each value — it shows as a tiny photo on the product page.",
              )}
            </p>
          </div>
          {otherOptions.map((option) => {
            const optionIndex = options.findIndex(
              (entry) => entry.id === option.id,
            );
            const isColor =
              option.uiType === "swatches" ||
              option.key.trim().toLowerCase() === "color";

            return (
              <div
                key={option.id}
                className="space-y-3 rounded-xl border border-border bg-muted/10 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {getLocalized(option.label, locale) || option.key}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() => {
                      const removed = new Set(
                        option.values.map((value) => value.id),
                      );
                      const nextOptions = options.filter(
                        (entry) => entry.id !== option.id,
                      );
                      onOptionsChange(nextOptions);
                      onVariantsChange(
                        variants.map((variant) => ({
                          ...variant,
                          optionValueIds: variant.optionValueIds.filter(
                            (id) => !removed.has(id),
                          ),
                        })),
                      );
                      syncVariantsForOptions(nextOptions);
                    }}
                  >
                    <Trash2 />
                    {t("delete")}
                  </Button>
                </div>

                <div className="space-y-3">
                  {option.values.map((value, valueIndex) => (
                    <div
                      key={value.id}
                      className="grid gap-3 rounded-lg border border-border/70 bg-background p-3 md:grid-cols-[1fr_minmax(0,11rem)]"
                    >
                      <div className="space-y-3">
                        <Field label={label("sizeLabel", "Label on site")}>
                          <Input
                            value={getLocalized(value.label, locale)}
                            onChange={(e) => {
                              const text = e.target.value;
                              if (optionIndex < 0) return;
                              const values = [...option.values];
                              values[valueIndex] = {
                                ...value,
                                label: L(text, text, text),
                                value: value.value || text,
                              };
                              const next = [...options];
                              next[optionIndex] = { ...option, values };
                              onOptionsChange(next);
                            }}
                            className={adminFieldClass}
                          />
                        </Field>
                        {isColor ? (
                          <Field label="HEX">
                            <Input
                              value={value.hex ?? ""}
                              placeholder="#FFFFFF"
                              onChange={(e) => {
                                if (optionIndex < 0) return;
                                const values = [...option.values];
                                values[valueIndex] = {
                                  ...value,
                                  hex: e.target.value || null,
                                };
                                const next = [...options];
                                next[optionIndex] = { ...option, values };
                                onOptionsChange(next);
                              }}
                              className={adminFieldClass}
                            />
                          </Field>
                        ) : null}
                      </div>
                      {isColor ? (
                        <Field
                          label={label("swatchImage", "Small color image")}
                        >
                          <FileUploadField
                            value={value.swatchUrl ?? ""}
                            accept="image/*"
                            label={t("upload")}
                            onChange={(swatchUrl) => {
                              if (optionIndex < 0) return;
                              const values = [...option.values];
                              values[valueIndex] = {
                                ...value,
                                swatchUrl: swatchUrl || null,
                              };
                              const next = [...options];
                              next[optionIndex] = { ...option, values };
                              onOptionsChange(next);
                            }}
                          />
                        </Field>
                      ) : null}
                    </div>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => {
                    if (optionIndex < 0) return;
                    const values = [
                      ...option.values,
                      {
                        ...emptyOptionValue(),
                        label: L("Նոր", "Новый", "New"),
                        value: `v${option.values.length + 1}`,
                        hex: isColor ? "#FFFFFF" : null,
                        sortOrder: option.values.length,
                      },
                    ];
                    const next = [...options];
                    next[optionIndex] = { ...option, values };
                    onOptionsChange(next);
                    syncVariantsForOptions(next);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {label("addOptionValue", "Add value")}
                </Button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
