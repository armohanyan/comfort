import { getLocalized } from "@/data/catalog";
import type { DownloadFile } from "@/types";

/** Shape returned by the API (`fileSize`, `createdAt`) on top of the shared type. */
export type ApiDownload = DownloadFile & { fileSize?: string | null; createdAt?: string };

export type PublicCatalog = DownloadFile & {
  size?: string;
  /** ISO 639-1 code of the catalog's language, when it can be told from its name. */
  language?: string;
};

const LANGUAGES: [code: string, pattern: RegExp][] = [
  ["en", /english|anglais|\(en\)|[-_ ]en\b/i],
  ["fr", /french|français|francais|\(fr\)|[-_ ]fr\b/i],
  ["ru", /russian|русск|\(ru\)|[-_ ]ru\b/i],
  ["hy", /armenian|հայերեն|\(am\)|\(hy\)|[-_ ](am|hy)\b/i],
  ["de", /german|deutsch|\(de\)|[-_ ]de\b/i],
];

function detectLanguage(file: DownloadFile) {
  const haystack = `${file.filename} ${getLocalized(file.title, "en")}`;
  return LANGUAGES.find(([, pattern]) => pattern.test(haystack))?.[0];
}

/** Same-origin link that saves the PDF (see app/api/catalogs/[id]/download). */
export function catalogDownloadHref(id: string) {
  return `/api/catalogs/${encodeURIComponent(id)}/download`;
}

/** Cover images rendered from page 1 of each catalog PDF (public/images/catalogs). */
const COVERS: Record<string, string> = {
  en: "/images/catalogs/cover-en.webp",
  fr: "/images/catalogs/cover-fr.webp",
  ru: "/images/catalogs/cover-ru.webp",
  de: "/images/catalogs/cover-de.webp",
  hy: "/images/catalogs/cover-hy.webp",
};

export function catalogCover(language?: string) {
  return language ? COVERS[language] : undefined;
}

/** Title without a trailing "(English)"-style note, since the card shows the language itself. */
export function catalogTitle(title: string) {
  return title.replace(/\s*\((english|french|russian|armenian|german|en|fr|ru|am|hy|de)\)\s*$/i, "").trim();
}

/** Language name in the reader's locale, e.g. "English", "Français", "անգլերեն". */
const LANGUAGE_NAMES: Record<string, Record<string, string>> = {
  en: { en: "English", am: "Անգլերեն", ru: "Английский" },
  fr: { en: "French", am: "Ֆրանսերեն", ru: "Французский" },
  ru: { en: "Russian", am: "Ռուսերեն", ru: "Русский" },
  hy: { en: "Armenian", am: "Հայերեն", ru: "Армянский" },
  de: { en: "German", am: "Գերմաներեն", ru: "Немецкий" },
};

export function languageName(code: string, locale: string) {
  // Fixed names first: browsers without Armenian locale data would fall back to English.
  const fixed = LANGUAGE_NAMES[code]?.[locale];
  if (fixed) return fixed;
  const displayLocale = locale === "am" ? "hy" : locale;
  try {
    const name = new Intl.DisplayNames([displayLocale], { type: "language" }).of(code);
    return name ? name.charAt(0).toLocaleUpperCase(displayLocale) + name.slice(1) : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Catalogs pinned to the front of the list, in this order. */
const PINNED_LANGUAGES = ["hy", "en"];

function languageRank(language?: string) {
  const index = language ? PINNED_LANGUAGES.indexOf(language) : -1;
  return index === -1 ? PINNED_LANGUAGES.length : index;
}

/**
 * The download center only lists catalog PDFs: every downloadable file,
 * Armenian first, then English, then the order they were uploaded in.
 */
export function toPublicCatalogs(files: ApiDownload[] | null | undefined): PublicCatalog[] {
  return (files ?? [])
    .filter((file) => Boolean(file.downloadable) && Boolean(file.url))
    .map((file) => {
      const size =
        file.size || (typeof file.fileSize === "string" && file.fileSize.trim() ? file.fileSize : undefined);
      return { ...file, size, language: detectLanguage(file) };
    })
    .sort((a, b) => {
      const lang = languageRank(a.language) - languageRank(b.language);
      if (lang !== 0) return lang;
      const at = Date.parse((a as ApiDownload).createdAt ?? "") || 0;
      const bt = Date.parse((b as ApiDownload).createdAt ?? "") || 0;
      return at - bt;
    });
}
