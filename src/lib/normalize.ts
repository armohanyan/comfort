import { asLocalized } from "@/lib/localized";
import { jsonArray, mediaList } from "@/lib/utils";
import type {
  Author,
  BlogPost,
  Collection,
  Product,
  ProductColor,
  ProductDownload,
  ProductGalleryVariant,
  ProductOption,
  ProductOptionValue,
  ProductSpec,
  ProductTexture,
  ProductVariant,
  Project,
} from "@/types";

function normalizeGalleryVariant(
  variant: ProductGalleryVariant & { thumbUrl?: string },
): ProductGalleryVariant {
  const imageUrl = (variant.imageUrl ?? "").trim();
  const thumbUrl = (variant.thumbUrl ?? "").trim() || imageUrl;
  return {
    id: variant.id,
    name: asLocalized(variant.name),
    thumbUrl,
    imageUrl,
    ...(typeof variant.colorId === "string" && variant.colorId ? { colorId: variant.colorId } : {}),
  };
}

function legacyGalleryFromColors(colors: ProductColor[]): ProductGalleryVariant[] {
  return jsonArray<ProductColor & { imageUrl?: string }>(colors)
    .filter((color) => color.imageUrl?.trim())
    .map((color) =>
      normalizeGalleryVariant({
        id: color.id,
        name: color.name,
        thumbUrl: color.imageUrl!.trim(),
        imageUrl: color.imageUrl!.trim(),
      }),
    );
}

function legacyGalleryFromImages(images: string[]): ProductGalleryVariant[] {
  return images
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url, index) =>
      normalizeGalleryVariant({
        id: `legacy-img-${index}`,
        name: { am: "", ru: "", en: "" },
        thumbUrl: url,
        imageUrl: url,
      }),
    );
}

function resolveGallery(
  images: string[],
  colors: ProductColor[],
  galleryVariants: ProductGalleryVariant[],
  inventFromImages = true,
) {
  if (galleryVariants.length > 0) {
    const validGallery = galleryVariants.filter(
      (variant) => variant.imageUrl || variant.thumbUrl,
    );
    return { images, galleryVariants: validGallery };
  }

  const fromColors = legacyGalleryFromColors(colors);
  if (fromColors.length > 0) {
    return { images, galleryVariants: fromColors };
  }

  if (!inventFromImages) {
    return { images, galleryVariants: [] };
  }

  const fromImages = legacyGalleryFromImages(images);
  return {
    images,
    galleryVariants: fromImages.filter((variant) => variant.imageUrl || variant.thumbUrl),
  };
}

function normalizeOptionValue(value: ProductOptionValue): ProductOptionValue {
  return {
    id: value.id,
    label: asLocalized(value.label),
    value: (value.value ?? "").trim(),
    hex: value.hex?.trim() || null,
    swatchUrl: value.swatchUrl?.trim() || null,
    sortOrder: Number(value.sortOrder) || 0,
  };
}

function normalizeOption(option: ProductOption): ProductOption {
  return {
    id: option.id,
    key: (option.key ?? "").trim(),
    label: asLocalized(option.label),
    uiType: option.uiType === "swatches" ? "swatches" : "buttons",
    sortOrder: Number(option.sortOrder) || 0,
    values: jsonArray<ProductOptionValue>(option.values)
      .map(normalizeOptionValue)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
  };
}

function normalizeVariant(variant: ProductVariant): ProductVariant {
  const imageUrl = (variant.imageUrl ?? "").trim() || null;
  const thumbUrl = (variant.thumbUrl ?? "").trim() || imageUrl;
  const storedImages = mediaList(variant.images)
    .map((src) => src.trim())
    .filter(Boolean);
  const images =
    storedImages.length > 0
      ? storedImages
      : [imageUrl, thumbUrl].filter((src): src is string => Boolean(src))
          .filter((src, index, list) => list.indexOf(src) === index);
  return {
    id: variant.id,
    sku: (variant.sku ?? "").trim(),
    optionValueIds: jsonArray<string>(variant.optionValueIds).filter(Boolean),
    imageUrl: images[0] || imageUrl,
    thumbUrl: thumbUrl || images[0] || null,
    images,
    textureMapUrl: variant.textureMapUrl?.trim() || null,
    texturePreviewUrl: variant.texturePreviewUrl?.trim() || null,
    price: variant.price == null ? null : Number(variant.price),
    availability: variant.availability ?? null,
    height: variant.height == null ? null : Number(variant.height),
    width: variant.width == null ? null : Number(variant.width),
    depth: variant.depth == null ? null : Number(variant.depth),
    length: variant.length == null ? null : Number(variant.length),
    isDefault: Boolean(variant.isDefault),
    sortOrder: Number(variant.sortOrder) || 0,
  };
}

export function normalizeProduct(product: Product): Product {
  const colors = jsonArray<ProductColor>(product.colors);
  const images = mediaList(product.images);
  const galleryVariants = jsonArray<ProductGalleryVariant>(product.galleryVariants).map(
    normalizeGalleryVariant,
  );
  const gallery = resolveGallery(images, colors, galleryVariants);
  const raw = product as Product & { collection_ids?: string[] };
  const collectionIds =
    jsonArray<string>(product.collectionIds ?? raw.collection_ids).length > 0
      ? jsonArray<string>(product.collectionIds ?? raw.collection_ids)
      : product.collectionId
        ? [product.collectionId]
        : [];

  const options = jsonArray<ProductOption>(product.options)
    .map(normalizeOption)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const variants = jsonArray<ProductVariant>(product.variants)
    .map(normalizeVariant)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const defaultVariant =
    variants.find((variant) => variant.isDefault) ?? variants[0] ?? null;
  const resolvedImages =
    variants.length > 0 && defaultVariant?.imageUrl
      ? [
          defaultVariant.imageUrl,
          ...gallery.images.filter((url) => url !== defaultVariant.imageUrl),
        ]
      : gallery.images;

  return {
    ...product,
    ...gallery,
    images: resolvedImages,
    colors,
    options,
    variants,
    textures: jsonArray<ProductTexture>(product.textures),
    specs: jsonArray<ProductSpec>(product.specs),
    downloads: jsonArray<ProductDownload>(product.downloads),
    collectionIds,
  };
}

export function normalizeCollection(collection: Collection): Collection {
  const colors = jsonArray<ProductColor>(collection.colors);
  const images = mediaList(
    collection.images?.length
      ? collection.images
      : collection.image
        ? [collection.image]
        : [],
  );
  const galleryVariants = jsonArray<ProductGalleryVariant>(collection.galleryVariants).map(
    normalizeGalleryVariant,
  );
  const gallery = resolveGallery(images, colors, galleryVariants, false);
  const raw = collection as Collection & { product_count?: number };

  return {
    ...collection,
    ...gallery,
    image: collection.image || gallery.images[0] || "",
    colors,
    textures: jsonArray<ProductTexture>(collection.textures),
    specs: jsonArray<ProductSpec>(collection.specs),
    downloads: jsonArray<ProductDownload>(collection.downloads),
    productCount: collection.productCount ?? raw.product_count ?? 0,
    height: Number(collection.height) || 0,
    width: Number(collection.width) || 0,
    depth: Number(collection.depth) || 0,
    length: Number(collection.length) || 0,
    price: Number(collection.price) || 0,
    material: collection.material ?? "",
    finish: collection.finish ?? "",
    style: collection.style ?? "modern",
  };
}

export function normalizeProducts(products: Product[]): Product[] {
  return products.map(normalizeProduct);
}

export function normalizeCollections(collections: Collection[]): Collection[] {
  return collections.map(normalizeCollection);
}

export function normalizeProject(project: Project): Project {
  return {
    ...project,
    images: mediaList(project.images),
    products: jsonArray<string>(project.products),
  };
}

const emptyAuthor: Author = {
  id: "",
  name: "",
  avatar: "",
  role: { en: "", ru: "", am: "" },
};

function normalizeAuthor(value: unknown): Author {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const author = value as Partial<Author>;
    return {
      id: author.id ?? "",
      name: author.name ?? "",
      avatar: author.avatar ?? "",
      role: author.role ?? emptyAuthor.role,
    };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return emptyAuthor;
    try {
      return normalizeAuthor(JSON.parse(trimmed));
    } catch {
      return { ...emptyAuthor, name: trimmed };
    }
  }
  return emptyAuthor;
}

export function normalizePost(post: BlogPost): BlogPost {
  return {
    ...post,
    tags: jsonArray<string>(post.tags),
    author: normalizeAuthor(post.author),
  };
}

export function normalizePosts(posts: BlogPost[]): BlogPost[] {
  return posts.map(normalizePost);
}
