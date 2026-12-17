export type Locale = "am" | "ru" | "en";

export type Role =
  | "admin"
  | "manager"
  | "editor"
  | "translator"
  | "dealer";

export interface LocalizedString {
  am: string;
  ru: string;
  en: string;
}

export interface ProductCategory {
  id: string;
  slug: string;
  name: LocalizedString;
  description: LocalizedString;
  image: string;
  parentId?: string | null;
  /** Singular name for product titles ("Skirting board"); empty = no automatic title. */
  titleName?: LocalizedString | null;
  productCount: number;
}

export interface Certificate {
  id: string;
  title: LocalizedString;
  issuer?: string;
  year?: number;
  fileUrl: string;
  image?: string;
}

export interface Partner {
  id: string;
  title: LocalizedString;
  logo: string;
  websiteUrl?: string | null;
  sortOrder: number;
}

export type DownloadCategory =
  | "catalogs"
  | "templates"
  | "collections"
  | "pdf"
  | "cad"
  | "bim"
  | "guides"
  | "other";

export interface DownloadFile {
  id: string;
  filename: string;
  title: LocalizedString;
  category?: string | null;
  url: string;
  size?: string;
  downloadable: boolean;
}

export interface ContactShowroom {
  id: string;
  name: string;
  address: string;
  hours: string;
  phone?: string;
  /** Optional place hint (legacy Google embed URL or OSM). Used to locate BrandMap. */
  mapEmbedUrl?: string;
}

export interface ContactSocial {
  id: string;
  label: string;
  href: string;
}

/** Phones grouped under a heading, e.g. "Reception", "Sales department". */
export interface ContactPhoneGroup {
  id: string;
  label: LocalizedString;
  phones: string[];
}

export interface ContactSettings {
  /** Optional overrides; empty locales fall back to i18n `contact.title`. */
  title?: LocalizedString;
  /** Optional overrides; empty locales fall back to i18n `contact.subtitle`. */
  subtitle?: LocalizedString;
  phones: string[];
  /** Labeled phone groups (departments). Shown before the plain `phones` list. */
  phoneGroups?: ContactPhoneGroup[];
  emails: string[];
  address: LocalizedString;
  hours: LocalizedString;
  socials: ContactSocial[];
  showrooms: ContactShowroom[];
  /** Primary map location hint (legacy Google embed URL still supported). */
  mapEmbedUrl?: string;
}

export interface HeroSettings {
  /** Ordered hero slider images (local `/uploads/...` or absolute URLs). */
  images: string[];
  /** @deprecated Prefer `images[0]` - kept for older payloads. */
  image?: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message: string;
  created_at?: string;
}

export interface Collection {
  id: string;
  slug: string;
  sku?: string;
  name: LocalizedString;
  description: LocalizedString;
  image: string;
  style: string;
  images: string[];
  modelUrl?: string;
  videoUrl?: string;
  height: number;
  width: number;
  depth: number;
  length: number;
  material: string;
  finish: string;
  colors: ProductColor[];
  galleryVariants?: ProductGalleryVariant[];
  textures: ProductTexture[];
  specs: ProductSpec[];
  downloads: ProductDownload[];
  price: number;
  featured?: boolean;
  availability: "in_stock" | "limited" | "preorder";
  productCount: number;
}

export interface ProductSpec {
  key: string;
  label: LocalizedString;
  value: string;
  unit?: string;
  /** Translated value (catalog import). Used only while `en` still equals `value`. */
  valueLocalized?: LocalizedString;
}

export interface ProductDownload {
  id: string;
  type: "pdf" | "dwg" | "bim" | "3ds" | "sketchup" | "texture" | "guide";
  label: LocalizedString;
  url: string;
  size?: string;
}

export interface ProductOptionValue {
  id: string;
  label: LocalizedString;
  value: string;
  hex?: string | null;
  swatchUrl?: string | null;
  sortOrder?: number;
}

export interface ProductOption {
  id: string;
  key: string;
  label: LocalizedString;
  uiType: "buttons" | "swatches";
  sortOrder?: number;
  values: ProductOptionValue[];
}

export interface ProductVariant {
  id: string;
  sku: string;
  optionValueIds: string[];
  imageUrl?: string | null;
  thumbUrl?: string | null;
  images?: string[];
  textureMapUrl?: string | null;
  texturePreviewUrl?: string | null;
  price?: number | null;
  availability?: "in_stock" | "limited" | "preorder" | null;
  height?: number | null;
  width?: number | null;
  depth?: number | null;
  length?: number | null;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: LocalizedString;
  description: LocalizedString;
  categoryId: string;
  collectionId: string;
  collectionIds?: string[];
  images: string[];
  modelUrl?: string;
  videoUrl?: string;
  height: number;
  width: number;
  depth: number;
  length: number;
  material: string;
  finish: string;
  colors: ProductColor[];
  /** Color variants for the product gallery image (separate from 3D viewer colors). */
  galleryVariants?: ProductGalleryVariant[];
  /** Multi-axis option definitions (height, type, color, etc.). */
  options?: ProductOption[];
  /** Sellable combos with per-variant article, image, and texture. */
  variants?: ProductVariant[];
  textures: ProductTexture[];
  specs: ProductSpec[];
  downloads: ProductDownload[];
  price: number;
  featured?: boolean;
  availability: "in_stock" | "limited" | "preorder";
}

export interface ProductGalleryVariant {
  id: string;
  name: LocalizedString;
  /** Small swatch shown in the variants strip. */
  thumbUrl: string;
  /** Large image shown in the main gallery when the swatch is selected. */
  imageUrl: string;
  /** Colour option value this photo shows (set pieces), used to match the viewed board colour. */
  colorId?: string;
}

export interface ProductColor {
  id: string;
  name: LocalizedString;
  hex: string;
}

export interface ProductTexture {
  id: string;
  name: LocalizedString;
  mapUrl: string;
  previewUrl: string;
}

export interface Project {
  id: string;
  slug: string;
  title: LocalizedString;
  description: LocalizedString;
  location: LocalizedString;
  year: number;
  images: string[];
  beforeImage?: string;
  afterImage?: string;
  videoUrl?: string;
  products: string[];
  category: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: LocalizedString;
  excerpt: LocalizedString;
  content: LocalizedString;
  coverImage: string;
  category: string;
  tags: string[];
  author: Author;
  publishedAt: string;
}

export interface Author {
  id: string;
  name: string;
  avatar: string;
  role: LocalizedString;
}

export interface CalculatorInput {
  perimeter: number;
  wallHeight: number;
  doorCount: number;
  windowCount: number;
  profileType: string;
  cornerType: string;
  includeAdhesive: boolean;
  wastePercent: number;
}

export interface CalculatorResult {
  pieces: number;
  connectors: number;
  innerCorners: number;
  outerCorners: number;
  adhesiveKg: number;
  totalLength: number;
  estimatedPrice: number;
  wasteMeters: number;
}

export interface ConfiguratorState {
  collectionId: string | null;
  modelId: string | null;
  colorId: string | null;
  finishId: string | null;
  materialId: string | null;
  textureId: string | null;
  ledProfile: boolean;
  cornerAccessories: string[];
  connectors: string[];
}

export interface VisualizerState {
  roomImage: string | null;
  presetId: string | null;
  baseboardId: string | null;
  panelId: string | null;
  moldingId: string | null;
  wallColor: string;
  floorId: string | null;
  lighting: "day" | "evening" | "warm" | "cool";
  showBefore: boolean;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: "image" | "video" | "pdf" | "glb" | "usdz" | "texture";
  url: string;
  folder: string;
  size: number;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatar?: string;
}
