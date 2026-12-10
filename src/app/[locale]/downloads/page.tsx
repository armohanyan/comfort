import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/molecules/reveal";
import { Badge } from "@/components/atoms/badge";
import { getLocalized } from "@/data/catalog";
import { catalogApi } from "@/lib/api";
import { buildPageMetadata } from "@/lib/seo";
import { resolveUploadSrc } from "@/lib/utils";
import type { DownloadFile, LocalizedString } from "@/types";
import { Download, FileText } from "lucide-react";

/** Keep the public download center focused on real catalog PDFs. */
const PUBLIC_CATEGORIES = ["catalogs"] as const;

type PublicDownload = {
  id: string;
  title: LocalizedString;
  filename: string;
  url: string;
  size?: string;
  category: string;
};

function normalizeDownload(file: DownloadFile & { fileSize?: string | null }): PublicDownload | null {
  if (!file.downloadable) return null;
  const category = (file.category || "catalogs").toLowerCase();
  if (!PUBLIC_CATEGORIES.includes(category as (typeof PUBLIC_CATEGORIES)[number])) {
    return null;
  }
  const size =
    file.size ||
    (typeof file.fileSize === "string" && file.fileSize.trim() ? file.fileSize : undefined);
  return {
    id: file.id,
    title: file.title,
    filename: file.filename,
    url: resolveUploadSrc(file.url),
    size,
    category,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  return buildPageMetadata({
    locale,
    path: "/downloads",
    title: t("downloadsTitle"),
    description: t("downloadsDescription"),
  });
}

export default async function DownloadsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "downloads" });

  const files = ((await catalogApi.downloads(true)) ?? [])
    .map((file) => normalizeDownload(file as DownloadFile & { fileSize?: string | null }))
    .filter((file): file is PublicDownload => Boolean(file));

  return (
    <section className="bg-background py-20 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-12 max-w-3xl md:mb-16">
          <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            {t("subtitle")}
          </p>
        </Reveal>

        <Reveal className="mb-8">
          <Badge className="cursor-default px-4 py-2 text-sm">{t("catalogs")}</Badge>
        </Reveal>

        {files.length > 0 ? (
          <ul className="space-y-4">
            {files.map((file, i) => (
              <Reveal key={file.id} delay={i * 0.04}>
                <li>
                  <a
                    href={file.url}
                    download={file.filename}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="catalog-panel catalog-shadow group flex items-center gap-5 rounded-3xl border px-6 py-5 transition hover:border-foreground/30"
                  >
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {getLocalized(file.title, locale)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        PDF
                        {file.size ? ` · ${file.size}` : ""}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2 text-sm text-accent">
                      <Download className="h-4 w-4" />
                      <Badge>{t("catalogs")}</Badge>
                    </span>
                  </a>
                </li>
              </Reveal>
            ))}
          </ul>
        ) : (
          <Reveal>
            <p className="text-muted-foreground">{t("empty")}</p>
          </Reveal>
        )}
      </div>
    </section>
  );
}
