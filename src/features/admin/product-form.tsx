"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { Button } from "@/components/atoms/button";
import { Input } from "@/components/atoms/input";
import { AuthGate } from "@/features/admin/auth-gate";
import { AdminShell } from "@/features/admin/admin-shell";
import { PageHeader } from "@/features/admin/page-header";
import {
  Field,
  FormActions,
  LocalizedInputs,
  Section,
  adminFieldClass,
  emptyLocalized,
  asLocalized,
  slugify,
  useRequiredFieldMessage,
} from "@/features/admin/form-ui";
import { FileUploadField } from "@/features/admin/file-upload";
import { AdminSelect } from "@/features/admin/admin-select";
import { CategoryAttachFields } from "@/features/admin/category-attach";
import { AdminMultiSelect } from "@/features/admin/admin-multi-select";
import { GalleryVariantsFields } from "@/features/admin/gallery-variants-fields";
import { useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getLocalized } from "@/data/catalog";
import {
  ProductVariantMatrixFields,
} from "@/features/admin/product-variant-matrix-fields";
import type {
  Collection,
  LocalizedString,
  Product,
  ProductCategory,
  ProductColor,
  ProductDownload,
  ProductGalleryVariant,
  ProductOption,
  ProductOptionValue,
  ProductSpec,
  ProductTexture,
  ProductVariant,
} from "@/types";

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const emptyColor = (): ProductColor => ({
  id: uid("color"),
  name: emptyLocalized(),
  hex: "#F7F7F4",
});

const emptyGalleryVariant = (): ProductGalleryVariant => ({
  id: uid("gv"),
  name: emptyLocalized(),
  thumbUrl: "",
  imageUrl: "",
});

const emptyTexture = (): ProductTexture => ({
  id: uid("texture"),
  name: emptyLocalized(),
  mapUrl: "",
  previewUrl: "",
});

const emptySpec = (): ProductSpec => ({
  key: uid("spec"),
  label: emptyLocalized(),
  value: "",
  unit: "mm",
});

const emptyDownload = (): ProductDownload => ({
  id: uid("dl"),
  type: "pdf",
  label: emptyLocalized(),
  url: "",
  size: "",
});

function formatBytes(size?: number) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function asArray<T>(value: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed as T[];
    } catch {
      // Single URL / path stored as a plain string
      return [trimmed] as T[];
    }
  }
  return fallback;
}

function toForm(product?: Product): Omit<Product, "id"> {
  const images = asArray<string>(product?.images);
  const colors = asArray<ProductColor>(product?.colors).map((color) => ({
    ...color,
    id: color.id || uid("color"),
    name: asLocalized(color.name),
    hex: color.hex || "#F7F7F4",
  }));
  const storedGallery = asArray<ProductGalleryVariant>(product?.galleryVariants);
  const legacyFromColors = asArray<ProductColor & { imageUrl?: string }>(product?.colors)
    .filter((color) => color.imageUrl?.trim())
    .map((color) => ({
      id: color.id || uid("gv"),
      name: asLocalized(color.name),
      thumbUrl: color.imageUrl!.trim(),
      imageUrl: color.imageUrl!.trim(),
    }));
  const legacyFromImages = images
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url) => ({
      id: uid("gv"),
      name: emptyLocalized(),
      thumbUrl: url,
      imageUrl: url,
    }));
  const seedGallery =
    storedGallery.length > 0
      ? storedGallery
      : legacyFromColors.length > 0
        ? legacyFromColors
        : legacyFromImages;
  const galleryVariants = (
    seedGallery.length > 0 ? seedGallery : [emptyGalleryVariant()]
  ).map((variant) => {
    const imageUrl = variant.imageUrl ?? "";
    const thumbUrl = variant.thumbUrl?.trim() || imageUrl;
    return {
      ...variant,
      id: variant.id || uid("gv"),
      name: asLocalized(variant.name),
      thumbUrl,
      imageUrl,
    };
  });
  const textures = asArray<ProductTexture>(product?.textures).map((texture) => ({
    ...texture,
    id: texture.id || uid("texture"),
    name: asLocalized(texture.name),
    mapUrl: texture.mapUrl ?? "",
    previewUrl: texture.previewUrl ?? "",
  }));
  const specs = asArray<ProductSpec>(product?.specs).map((spec) => ({
    ...spec,
    key: spec.key || uid("spec"),
    label: asLocalized(spec.label),
    value: spec.value ?? "",
    unit: spec.unit ?? "mm",
  }));
  const downloads = asArray<ProductDownload>(product?.downloads).map((file) => ({
    ...file,
    id: file.id || uid("dl"),
    type: file.type || "pdf",
    label: asLocalized(file.label),
    url: file.url ?? "",
    size: file.size ?? "",
  }));
  const options: ProductOption[] = asArray<ProductOption>(product?.options).map(
    (option, index) => ({
      ...option,
      id: option.id || uid("opt"),
      key: option.key ?? "",
      label: asLocalized(option.label),
      uiType: option.uiType === "swatches" ? "swatches" : "buttons",
      sortOrder: option.sortOrder ?? index,
      values: asArray<ProductOptionValue>(option.values).map((value, valueIndex) => ({
        ...value,
        id: value.id || uid("ov"),
        label: asLocalized(value.label),
        value: value.value ?? "",
        hex: value.hex ?? null,
        swatchUrl: value.swatchUrl ?? null,
        sortOrder: value.sortOrder ?? valueIndex,
      })),
    }),
  );
  const variants = asArray<ProductVariant>(product?.variants).map((variant, index) => {
    const imageUrl = (variant.imageUrl ?? "").trim();
    const thumbUrl = (variant.thumbUrl ?? "").trim();
    const storedImages = asArray<string>(variant.images)
      .map((src) => src.trim())
      .filter(Boolean);
    const images =
      storedImages.length > 0
        ? storedImages
        : [imageUrl, thumbUrl].filter(Boolean).filter((src, i, list) => list.indexOf(src) === i);
    return {
      ...variant,
      id: variant.id || uid("var"),
      sku: variant.sku ?? "",
      optionValueIds: asArray<string>(variant.optionValueIds),
      imageUrl: images[0] || imageUrl,
      thumbUrl: thumbUrl || images[0] || "",
      images,
      textureMapUrl: variant.textureMapUrl ?? "",
      texturePreviewUrl: variant.texturePreviewUrl ?? "",
      price: variant.price ?? null,
      availability: variant.availability ?? null,
      height: variant.height ?? null,
      width: variant.width ?? null,
      depth: variant.depth ?? null,
      length: variant.length ?? null,
      isDefault: Boolean(variant.isDefault),
      sortOrder: variant.sortOrder ?? index,
    };
  });

  return {
    slug: product?.slug ?? "",
    sku: product?.sku ?? "",
    name: asLocalized(product?.name),
    description: asLocalized(product?.description),
    categoryId: product?.categoryId ?? "",
    collectionId: product?.collectionId ?? "",
    collectionIds:
      product?.collectionIds?.length
        ? product.collectionIds
        : product?.collectionId
          ? [product.collectionId]
          : [],
    images: galleryVariants.map((variant) => variant.imageUrl).filter(Boolean),
    modelUrl: product?.modelUrl ?? "",
    videoUrl: product?.videoUrl ?? "",
    height: product?.height ?? 80,
    width: product?.width ?? 16,
    depth: product?.depth ?? 16,
    length: product?.length ?? 2400,
    material: product?.material ?? "HD polymer",
    finish: product?.finish ?? "Matte",
    colors: colors.length ? colors : [emptyColor()],
    galleryVariants,
    options,
    variants,
    textures: textures.length ? textures : [emptyTexture()],
    specs: specs.length ? specs : [emptySpec()],
    downloads,
    price: product?.price ?? 0,
    featured: product?.featured ?? false,
    availability: product?.availability ?? "in_stock",
  };
}

export function ProductForm({ product }: { product?: Product }) {
  const t = useTranslations("admin");
  const tp = useTranslations("product");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEdit = Boolean(product);
  const label = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback);
  const [form, setForm] = useState(() => ({
    ...toForm(product),
    collectionIds:
      product?.collectionIds?.length
        ? product.collectionIds
        : product?.collectionId
          ? [product.collectionId]
          : [],
  }));
  const [slugLocked, setSlugLocked] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    nameEn?: string;
    slug?: string;
    sku?: string;
    categoryId?: string;
  }>({});
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const requiredMsg = useRequiredFieldMessage();

  useEffect(() => {
    Promise.all([adminApi.categories(), adminApi.collections()])
      .then(([nextCategories, nextCollections]) => {
        setCategories(nextCategories);
        setCollections(nextCollections);
      })
      .catch(() => {
        setError(t("apiUnavailable"));
      });
  }, [t]);


  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === "slug" || key === "sku" || key === "categoryId") {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleNameChange = (name: LocalizedString) => {
    const next = asLocalized(name);
    setFieldErrors((prev) => ({ ...prev, nameEn: undefined }));
    setForm((prev) => ({
      ...prev,
      name: next,
      slug: slugLocked ? prev.slug : slugify(next.en),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const name = asLocalized(form.name);
    const slug = (form.slug ?? "").trim();
    const sku = (form.sku ?? "").trim();
    const nextErrors: typeof fieldErrors = {};
    if (!name.en.trim()) nextErrors.nameEn = requiredMsg;
    if (!slug) nextErrors.slug = requiredMsg;
    if (!sku) nextErrors.sku = requiredMsg;
    if (!form.categoryId) nextErrors.categoryId = requiredMsg;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSaving(true);
    setFieldErrors({});
    const galleryVariants = asArray<ProductGalleryVariant>(form.galleryVariants)
      .map((variant) => {
        const imageUrl = variant.imageUrl?.trim() || "";
        const thumbUrl = variant.thumbUrl?.trim() || "";
        return {
          ...variant,
          name: asLocalized(variant.name),
          thumbUrl,
          imageUrl,
        };
      })
      .filter((variant) => variant.imageUrl && variant.thumbUrl);
    const options: ProductOption[] = asArray<ProductOption>(form.options)
      .map((option, index) => ({
        ...option,
        key: option.key.trim(),
        label: asLocalized(option.label),
        uiType: (option.uiType === "swatches" ? "swatches" : "buttons") as
          | "buttons"
          | "swatches",
        sortOrder: option.sortOrder ?? index,
        values: asArray<ProductOptionValue>(option.values)
          .map((value, valueIndex) => ({
            ...value,
            label: asLocalized(value.label),
            value: (value.value ?? "").trim(),
            hex: value.hex?.trim() || null,
            swatchUrl: value.swatchUrl?.trim() || null,
            sortOrder: value.sortOrder ?? valueIndex,
          }))
          .filter((value) => value.value || value.label.en.trim()),
      }))
      .filter((option) => option.key && option.values.length > 0);
    const variants = asArray<ProductVariant>(form.variants)
      .map((variant, index) => {
        const images = asArray<string>(variant.images)
          .map((src) => src.trim())
          .filter(Boolean);
        const imageUrl = images[0] || variant.imageUrl?.trim() || null;
        const thumbUrl =
          variant.thumbUrl?.trim() || imageUrl || null;
        return {
          ...variant,
          sku: variant.sku.trim(),
          optionValueIds: asArray<string>(variant.optionValueIds).filter(Boolean),
          imageUrl,
          thumbUrl,
          images: images.length > 0 ? images : imageUrl ? [imageUrl] : [],
          textureMapUrl: variant.textureMapUrl?.trim() || null,
          texturePreviewUrl: variant.texturePreviewUrl?.trim() || null,
          price: variant.price ?? null,
          availability: variant.availability ?? null,
          isDefault: Boolean(variant.isDefault),
          sortOrder: variant.sortOrder ?? index,
        };
      })
      .filter((variant) => variant.sku);
    const payload: Partial<Product> = {
      ...form,
      name,
      description: asLocalized(form.description),
      slug,
      sku,
      collectionIds: form.collectionIds ?? [],
      collectionId: form.collectionIds?.[0] || form.collectionId || "",
      images: galleryVariants.map((variant) => variant.imageUrl),
      modelUrl: form.modelUrl?.trim() || undefined,
      videoUrl: form.videoUrl?.trim() || undefined,
      colors: asArray<ProductColor>(form.colors)
        .map((color) => ({
          ...color,
          name: asLocalized(color.name),
        }))
        .filter((color) => color.name.en.trim() || color.hex),
      galleryVariants,
      options,
      variants,
      textures: asArray<ProductTexture>(form.textures)
        .map((texture) => ({ ...texture, name: asLocalized(texture.name) }))
        .filter((texture) => texture.name.en.trim()),
      specs: asArray<ProductSpec>(form.specs)
        .map((spec) => ({ ...spec, label: asLocalized(spec.label) }))
        .filter((spec) => spec.label.en.trim() || (spec.value ?? "").trim()),
      downloads: asArray<ProductDownload>(form.downloads)
        .map((file) => ({ ...file, label: asLocalized(file.label) }))
        .filter((file) => (file.url ?? "").trim() || file.label.en.trim()),
    };

    try {
      if (isEdit && product) {
        await adminApi.updateProduct(product.id, payload);
        await queryClient.invalidateQueries({ queryKey: ["products"] });
      } else {
        await adminApi.createProduct(payload);
        await queryClient.invalidateQueries({ queryKey: ["products"] });
        router.replace("/admin/products");
      }
    } catch {
      setError(t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthGate>
      <AdminShell>
        <PageHeader title={isEdit ? t("editProduct") : t("createProduct")} />

        <form onSubmit={handleSubmit} className="space-y-6 pb-16" noValidate>
          <Section title={label("sectionBasics", "1. Basic info")}>
            <LocalizedInputs
              label={t("name")}
              value={form.name}
              onChange={handleNameChange}
              requiredLocales={["en"]}
              errors={{ en: fieldErrors.nameEn }}
            />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <Field label={tp("sku")} required error={fieldErrors.sku}>
                <Input
                  value={form.sku}
                  onChange={(e) => update("sku", e.target.value)}
                  className={cn(adminFieldClass, fieldErrors.sku && "border-red-500")}
                  aria-invalid={Boolean(fieldErrors.sku)}
                />
              </Field>
              <Field label="Slug" required error={fieldErrors.slug}>
                <Input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugLocked(true);
                    update("slug", slugify(e.target.value));
                  }}
                  className={cn(adminFieldClass, fieldErrors.slug && "border-red-500")}
                  aria-invalid={Boolean(fieldErrors.slug)}
                />
              </Field>
              <Field label={tp("availability")}>
                <AdminSelect
                  value={form.availability}
                  onValueChange={(value) =>
                    update("availability", value as Product["availability"])
                  }
                  placeholder={tp("availability")}
                  options={[
                    { value: "in_stock", label: tp("inStock") },
                    { value: "limited", label: tp("limited") },
                    { value: "preorder", label: tp("preorder") },
                  ]}
                />
              </Field>
              <Field label={t("price")}>
                <Input
                  type="number"
                  min={0}
                  value={form.price}
                  onChange={(e) => update("price", Number(e.target.value) || 0)}
                  className={adminFieldClass}
                />
              </Field>
            </div>
            <CategoryAttachFields
              categories={categories}
              value={form.categoryId}
              error={fieldErrors.categoryId}
              onChange={(categoryId) => update("categoryId", categoryId)}
            />
            <label className="flex items-center gap-3 text-sm text-foreground/80">
              <input
                type="checkbox"
                checked={Boolean(form.featured)}
                onChange={(e) => update("featured", e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              {t("featured")}
            </label>
          </Section>

          <Section
            title={label("sectionSizes", "2. Heights & photos")}
            description={label(
              "variantMatrixHint",
              "Add each height (80 mm, 100 mm…). Under every height, upload that size’s photos.",
            )}
          >
            <ProductVariantMatrixFields
              options={asArray<ProductOption>(form.options)}
              variants={asArray<ProductVariant>(form.variants)}
              onOptionsChange={(options) => update("options", options)}
              onVariantsChange={(variants) => update("variants", variants)}
            />
          </Section>

          <Section title={label("sectionDescription", "3. Description")} collapsible>
            <LocalizedInputs
              label={t("description")}
              value={form.description}
              onChange={(description) => update("description", description)}
              multiline
            />
          </Section>

          <Section
            title={label("sectionDefaults", "4. Default dimensions & material")}
            collapsible
            defaultOpen={false}
          >
            <p className="text-xs text-muted-foreground">
              {label(
                "productDimensionsHint",
                "Used only when a height variant does not set its own dimensions.",
              )}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Field label={`${tp("height")} (mm)`}>
                <Input
                  type="number"
                  min={0}
                  value={form.height}
                  onChange={(e) => update("height", Number(e.target.value) || 0)}
                  className={adminFieldClass}
                />
              </Field>
              <Field label={`${t("width")} (mm)`}>
                <Input
                  type="number"
                  min={0}
                  value={form.width}
                  onChange={(e) => update("width", Number(e.target.value) || 0)}
                  className={adminFieldClass}
                />
              </Field>
              <Field label={`${tp("depth")} (mm)`}>
                <Input
                  type="number"
                  min={0}
                  value={form.depth}
                  onChange={(e) => update("depth", Number(e.target.value) || 0)}
                  className={adminFieldClass}
                />
              </Field>
              <Field label={`${tp("length")} (mm)`}>
                <Input
                  type="number"
                  min={0}
                  value={form.length}
                  onChange={(e) => update("length", Number(e.target.value) || 0)}
                  className={adminFieldClass}
                />
              </Field>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={tp("material")}>
                <Input
                  value={form.material}
                  onChange={(e) => update("material", e.target.value)}
                  className={adminFieldClass}
                />
              </Field>
              <Field label={tp("finish")}>
                <Input
                  value={form.finish}
                  onChange={(e) => update("finish", e.target.value)}
                  className={adminFieldClass}
                />
              </Field>
            </div>
          </Section>

          <Section
            title={label("sectionFallbackImages", "5. Fallback images")}
            collapsible
            defaultOpen={false}
          >
            <p className="mb-3 text-xs text-muted-foreground">
              {label(
                "productImagesHint",
                "Only if there are no height variants. Prefer photos under each height in section 2.",
              )}
            </p>
            <GalleryVariantsFields
              variants={asArray<ProductGalleryVariant>(form.galleryVariants)}
              onChange={(galleryVariants) => update("galleryVariants", galleryVariants)}
            />
          </Section>

          <Section title={label("sectionAdvanced", "6. 3D & media")} collapsible defaultOpen={false}>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="3D model">
                <FileUploadField
                  value={form.modelUrl ?? ""}
                  accept=".glb,.gltf,.usdz,model/gltf-binary"
                  label={t("upload")}
                  onChange={(modelUrl) => update("modelUrl", modelUrl)}
                />
                <p className="mt-2 text-xs text-muted-foreground">{t("modelUrlHint")}</p>
              </Field>
              <Field label="Video">
                <FileUploadField
                  value={form.videoUrl ?? ""}
                  accept="video/*,.mp4,.webm"
                  label={t("upload")}
                  onChange={(videoUrl) => update("videoUrl", videoUrl)}
                />
              </Field>
            </div>

            <div className="mt-8 space-y-4 border-t border-border pt-6">
              <h3 className="text-sm font-semibold text-foreground">{t("colors")}</h3>
            <div className="space-y-6">
              {form.colors.map((color, index) => (
                <div key={color.id} className="space-y-3 rounded-xl border border-border p-4">
                  <LocalizedInputs
                    label={t("name")}
                    value={color.name}
                    onChange={(name) => {
                      const colors = [...form.colors];
                      colors[index] = { ...color, name };
                      update("colors", colors);
                    }}
                  />
                  <div className="flex items-end gap-3">
                    <div
                      className="h-10 w-10 shrink-0 rounded-[5px] border border-border shadow-inner"
                      style={{ backgroundColor: color.hex || "#ffffff" }}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <Field label="HEX">
                        <Input
                          value={color.hex}
                          onChange={(e) => {
                            const colors = [...form.colors];
                            colors[index] = { ...color, hex: e.target.value };
                            update("colors", colors);
                          }}
                          className={adminFieldClass}
                        />
                      </Field>
                    </div>
                    <input
                      type="color"
                      value={color.hex || "#ffffff"}
                      onChange={(e) => {
                        const colors = [...form.colors];
                        colors[index] = { ...color, hex: e.target.value };
                        update("colors", colors);
                      }}
                      className="h-10 w-10 shrink-0 cursor-pointer rounded-[5px] border border-border bg-transparent p-1"
                      aria-label="HEX"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-muted-foreground hover:text-red-600"
                      onClick={() =>
                        update(
                          "colors",
                          form.colors.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <Trash2 />
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border text-foreground"
                onClick={() => update("colors", [...form.colors, emptyColor()])}
              >
                <Plus />
                {t("addColor")}
              </Button>
            </div>
            </div>
          </Section>

          <Section title={label("sectionTextures", "7. Textures")} collapsible defaultOpen={false}>
            <div className="space-y-6">
              {form.textures.map((texture, index) => (
                <div key={texture.id} className="space-y-3 rounded-xl border border-border p-4">
                  <LocalizedInputs
                    label={t("name")}
                    value={texture.name}
                    onChange={(name) => {
                      const textures = [...form.textures];
                      textures[index] = { ...texture, name };
                      update("textures", textures);
                    }}
                  />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Map URL">
                      <FileUploadField
                        value={texture.mapUrl}
                        accept="image/*"
                        label={t("upload")}
                        onChange={(mapUrl) => {
                          const textures = [...form.textures];
                          textures[index] = { ...texture, mapUrl };
                          update("textures", textures);
                        }}
                      />
                    </Field>
                    <Field label="Preview URL">
                      <FileUploadField
                        value={texture.previewUrl}
                        accept="image/*"
                        label={t("upload")}
                        onChange={(previewUrl) => {
                          const textures = [...form.textures];
                          textures[index] = { ...texture, previewUrl };
                          update("textures", textures);
                        }}
                      />
                    </Field>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() =>
                      update(
                        "textures",
                        form.textures.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 />
                    {t("delete")}
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border text-foreground"
                onClick={() => update("textures", [...form.textures, emptyTexture()])}
              >
                <Plus />
                {t("addTexture")}
              </Button>
            </div>
          </Section>

          <Section title={label("sectionSpecs", "8. Specs")} collapsible defaultOpen={false}>
            <div className="space-y-6">
              {form.specs.map((spec, index) => (
                <div key={spec.key} className="space-y-3 rounded-xl border border-border p-4">
                  <LocalizedInputs
                    label={t("name")}
                    value={spec.label}
                    onChange={(label) => {
                      const specs = [...form.specs];
                      specs[index] = { ...spec, label };
                      update("specs", specs);
                    }}
                  />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label={t("value")}>
                      <Input
                        value={spec.value}
                        onChange={(e) => {
                          const specs = [...form.specs];
                          specs[index] = { ...spec, value: e.target.value };
                          update("specs", specs);
                        }}
                        className={adminFieldClass}
                      />
                    </Field>
                    <Field label={t("unit")}>
                      <Input
                        value={spec.unit ?? ""}
                        onChange={(e) => {
                          const specs = [...form.specs];
                          specs[index] = { ...spec, unit: e.target.value };
                          update("specs", specs);
                        }}
                        className={adminFieldClass}
                      />
                    </Field>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() =>
                      update(
                        "specs",
                        form.specs.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 />
                    {t("delete")}
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border text-foreground"
                onClick={() => update("specs", [...form.specs, emptySpec()])}
              >
                <Plus />
                {t("addSpec")}
              </Button>
            </div>
          </Section>

          <Section title={label("sectionDownloads", "9. Downloads")} collapsible defaultOpen={false}>
            <div className="space-y-6">
              {form.downloads.map((file, index) => (
                <div key={file.id} className="space-y-3 rounded-xl border border-border p-4">
                  <LocalizedInputs
                    label={t("name")}
                    value={file.label}
                    onChange={(label) => {
                      const downloads = [...form.downloads];
                      downloads[index] = { ...file, label };
                      update("downloads", downloads);
                    }}
                  />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label={label("fileType", "File type")}>
                      <AdminSelect
                        value={file.type}
                        onValueChange={(type) => {
                          const downloads = [...form.downloads];
                          downloads[index] = {
                            ...file,
                            type: type as ProductDownload["type"],
                          };
                          update("downloads", downloads);
                        }}
                        placeholder="PDF"
                        options={[
                          { value: "pdf", label: "PDF" },
                          { value: "dwg", label: "DWG" },
                          { value: "bim", label: "BIM" },
                          { value: "3ds", label: "3DS" },
                          { value: "sketchup", label: "SketchUp" },
                          { value: "texture", label: "Texture" },
                          { value: "guide", label: "Guide" },
                        ]}
                      />
                    </Field>
                    <Field label={label("fileSize", "File size")}>
                      <Input
                        value={file.size ?? ""}
                        onChange={(e) => {
                          const downloads = [...form.downloads];
                          downloads[index] = { ...file, size: e.target.value };
                          update("downloads", downloads);
                        }}
                        className={adminFieldClass}
                        placeholder="1.2 MB"
                      />
                    </Field>
                  </div>
                  <FileUploadField
                    value={file.url}
                    accept=".pdf,.dwg,.zip,.doc,.docx,.skp,.ifc,.rfa,.3ds"
                    label={t("upload")}
                    onChange={(url, uploaded) => {
                      const downloads = [...form.downloads];
                      downloads[index] = {
                        ...file,
                        url,
                        size: uploaded ? formatBytes(uploaded.size) : file.size,
                        label: file.label.en.trim()
                          ? file.label
                          : {
                              en: uploaded?.name ?? file.label.en,
                              ru: file.label.ru,
                              am: file.label.am,
                            },
                      };
                      update("downloads", downloads);
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() =>
                      update(
                        "downloads",
                        form.downloads.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 />
                    {t("delete")}
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border text-foreground"
                onClick={() => update("downloads", [...form.downloads, emptyDownload()])}
              >
                <Plus />
                {label("addDownload", "Add download")}
              </Button>
            </div>
          </Section>

          <Section title={label("sectionCollections", "10. Collections")} collapsible defaultOpen={false}>
            <Field label={t("selectCollection")}>
              <AdminMultiSelect
                values={form.collectionIds ?? []}
                onChange={(collectionIds) => update("collectionIds", collectionIds)}
                placeholder={label("noCollection", "No collection")}
                options={collections.map((collection) => ({
                  value: collection.id,
                  label: getLocalized(collection.name, locale),
                }))}
              />
            </Field>
          </Section>

          <FormActions
            cancelHref="/admin/products"
            cancelLabel={t("cancel")}
            saveLabel={saving ? t("saving") : isEdit ? t("save") : t("create")}
            saving={saving}
            error={error}
          />
        </form>
      </AdminShell>
    </AuthGate>
  );
}
