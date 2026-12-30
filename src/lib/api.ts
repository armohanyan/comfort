import type {
  BlogPost,
  Certificate,
  Collection,
  ContactMessage,
  ContactSettings,
  DownloadFile,
  HeroSettings,
  Partner,
  Product,
  ProductCategory,
  Project,
  Role,
} from "@/types";
import { getApiBaseUrl } from "@/lib/api-base-url";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatar?: string;
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function getToken() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("comfort-auth");
    if (!raw) return null;
    type StoredAuth = { state?: { token?: string }; token?: string } | null;
    const parsed = JSON.parse(raw) as StoredAuth;
    return parsed?.state?.token ?? parsed?.token ?? null;
  } catch {
    return null;
  }
}

type ApiFetchInit = RequestInit & {
  next?: { revalidate?: number | false; tags?: string[] };
};

/** Public catalog GETs are cached on the server; auth/mutations stay fresh. */
function resolveFetchCache(init: ApiFetchInit, hasAuth: boolean) {
  const method = (init.method ?? "GET").toUpperCase();
  const isGet = method === "GET" || method === "HEAD";
  const onServer = typeof window === "undefined";

  if (init.cache || init.next) {
    return { cache: init.cache, next: init.next };
  }

  if (!isGet || hasAuth || !onServer) {
    return { cache: "no-store" as RequestCache };
  }

  return {
    next: { revalidate: 120, tags: ["catalog"] as string[] },
  };
}

export async function apiFetch<T>(
  path: string,
  init: ApiFetchInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const { cache, next } = resolveFetchCache(init, Boolean(token));
  const { next: _omitNext, cache: _omitCache, ...rest } = init;

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...rest,
    headers,
    ...(cache ? { cache } : {}),
    ...(next ? { next } : {}),
  });

  if (response.status === 204) return undefined as T;

  const data = (await response.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    const serverMessage = data.error || data.message;
    const message =
      typeof serverMessage === "string" && serverMessage.trim()
        ? serverMessage
        : response.status === 401 || response.status === 403
          ? "Unauthorized"
          : response.status === 404
            ? "Not found"
            : response.status >= 500
              ? "Service unavailable"
              : "Request failed";
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export async function apiGet<T>(path: string): Promise<T | null> {
  try {
    return await apiFetch<T>(path);
  } catch {
    return null;
  }
}

export type ProductListQuery = {
  page?: number;
  limit?: number;
  category?: string;
  collection?: string;
  q?: string;
  featured?: boolean;
  /** `key:value` pairs forwarded as repeated `option` query params */
  options?: Array<{ key: string; value: string }>;
};

export type PaginatedProducts = {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

function productsQueryString(query: ProductListQuery = {}) {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.category) params.set("category", query.category);
  if (query.collection) params.set("collection", query.collection);
  if (query.q) params.set("q", query.q);
  if (query.featured) params.set("featured", "true");
  for (const option of query.options ?? []) {
    if (option.key && option.value) {
      params.append("option", `${option.key}:${option.value}`);
    }
  }
  if (query.page != null || query.limit != null) {
    params.set("paginated", "true");
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const catalogApi = {
  products: () => apiGet<Product[]>("/products"),
  productsPage: (query: ProductListQuery = {}) =>
    apiGet<PaginatedProducts>(`/products${productsQueryString({ limit: 24, page: 1, ...query })}`),
  product: (slug: string) => apiGet<Product>(`/products/${slug}`),
  categories: () => apiGet<ProductCategory[]>("/categories"),
  category: (slug: string) => apiGet<ProductCategory>(`/categories/${slug}`),
  collections: () => apiGet<Collection[]>("/collections"),
  collection: (slug: string) => apiGet<Collection>(`/collections/${slug}`),
  projects: () => apiGet<Project[]>("/projects"),
  project: (slug: string) => apiGet<Project>(`/projects/${slug}`),
  posts: () => apiGet<BlogPost[]>("/blog"),
  post: (slug: string) => apiGet<BlogPost>(`/blog/${slug}`),
  certificates: () => apiGet<Certificate[]>("/certificates"),
  certificate: (id: string) => apiGet<Certificate>(`/certificates/${id}`),
  partners: () => apiGet<Partner[]>("/partners"),
  partner: (id: string) => apiGet<Partner>(`/partners/${id}`),
  downloads: (publicOnly = false) =>
    apiGet<DownloadFile[]>(`/downloads${publicOnly ? "?public=true" : ""}`),
  download: (id: string) => apiGet<DownloadFile>(`/downloads/${id}`),
  contactSettings: () => apiGet<ContactSettings>("/settings/contact"),
  heroSettings: () => apiGet<HeroSettings>("/settings/hero"),
};

export const adminApi = {
  products: () => apiFetch<Product[]>("/products"),
  product: (id: string) => apiFetch<Product>(`/products/${id}`),
  categories: () => apiFetch<ProductCategory[]>("/categories"),
  collections: () => apiFetch<Collection[]>("/collections"),
  createProduct: (payload: Partial<Product>) =>
    apiFetch<Product>("/products", { method: "POST", body: JSON.stringify(payload) }),
  updateProduct: (id: string, payload: Partial<Product>) =>
    apiFetch<Product>(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteProduct: (id: string) =>
    apiFetch<void>(`/products/${id}`, { method: "DELETE" }),
  createCategory: (payload: Partial<ProductCategory>) =>
    apiFetch<ProductCategory>("/categories", { method: "POST", body: JSON.stringify(payload) }),
  updateCategory: (id: string, payload: Partial<ProductCategory>) =>
    apiFetch<ProductCategory>(`/categories/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCategory: (id: string) =>
    apiFetch<void>(`/categories/${id}`, { method: "DELETE" }),
  createCollection: (payload: Partial<Collection>) =>
    apiFetch<Collection>("/collections", { method: "POST", body: JSON.stringify(payload) }),
  updateCollection: (id: string, payload: Partial<Collection>) =>
    apiFetch<Collection>(`/collections/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCollection: (id: string) =>
    apiFetch<void>(`/collections/${id}`, { method: "DELETE" }),
  /** Save a display order (first to last); may be part of the list, e.g. one category's products. */
  reorderCategories: (ids: string[]) =>
    apiFetch<void>("/categories/reorder", { method: "POST", body: JSON.stringify({ ids }) }),
  reorderProducts: (ids: string[]) =>
    apiFetch<void>("/products/reorder", { method: "POST", body: JSON.stringify({ ids }) }),
  reorderCollections: (ids: string[]) =>
    apiFetch<void>("/collections/reorder", { method: "POST", body: JSON.stringify({ ids }) }),
  createProject: (payload: Partial<Project>) =>
    apiFetch<Project>("/projects", { method: "POST", body: JSON.stringify(payload) }),
  updateProject: (id: string, payload: Partial<Project>) =>
    apiFetch<Project>(`/projects/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteProject: (id: string) =>
    apiFetch<void>(`/projects/${id}`, { method: "DELETE" }),
  createPost: (payload: Partial<BlogPost>) =>
    apiFetch<BlogPost>("/blog", { method: "POST", body: JSON.stringify(payload) }),
  updatePost: (id: string, payload: Partial<BlogPost>) =>
    apiFetch<BlogPost>(`/blog/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deletePost: (id: string) =>
    apiFetch<void>(`/blog/${id}`, { method: "DELETE" }),
  users: () => apiFetch<AuthUser[]>("/users"),
  createCertificate: (payload: Partial<Certificate>) =>
    apiFetch<Certificate>("/certificates", { method: "POST", body: JSON.stringify(payload) }),
  updateCertificate: (id: string, payload: Partial<Certificate>) =>
    apiFetch<Certificate>(`/certificates/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCertificate: (id: string) =>
    apiFetch<void>(`/certificates/${id}`, { method: "DELETE" }),
  createPartner: (payload: Partial<Partner>) =>
    apiFetch<Partner>("/partners", { method: "POST", body: JSON.stringify(payload) }),
  updatePartner: (id: string, payload: Partial<Partner>) =>
    apiFetch<Partner>(`/partners/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deletePartner: (id: string) =>
    apiFetch<void>(`/partners/${id}`, { method: "DELETE" }),
  createDownload: (payload: Partial<DownloadFile>) =>
    apiFetch<DownloadFile>("/downloads", { method: "POST", body: JSON.stringify(payload) }),
  updateDownload: (id: string, payload: Partial<DownloadFile>) =>
    apiFetch<DownloadFile>(`/downloads/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteDownload: (id: string) =>
    apiFetch<void>(`/downloads/${id}`, { method: "DELETE" }),
  contactMessages: () => apiFetch<ContactMessage[]>("/contact"),
  updateContactSettings: (payload: ContactSettings) =>
    apiFetch<ContactSettings>("/settings/contact", { method: "PUT", body: JSON.stringify(payload) }),
  updateHeroSettings: (payload: HeroSettings) =>
    apiFetch<HeroSettings>("/settings/hero", { method: "PUT", body: JSON.stringify(payload) }),
};

export async function uploadFile(file: File) {
  const { optimizeImageForUpload } = await import("@/lib/optimize-image");
  const optimized = await optimizeImageForUpload(file);
  const body = new FormData();
  body.append("file", optimized);
  return apiFetch<{ id: string; name: string; url: string; size: number; type: string }>("/media", {
    method: "POST",
    body,
  });
}

export function loginRequest(email: string, password: string) {
  return apiFetch<{ token: string; user: AuthUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function sendContact(payload: {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message: string;
}) {
  return apiFetch<{ ok: boolean; id: string }>("/contact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveCalculator(payload: {
  email?: string;
  input: unknown;
  result: unknown;
}) {
  return apiFetch<{ ok: boolean; id: string }>("/calculator", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
