import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogDownloadCard } from "@/components/molecules/catalog-download-card";
import { Reveal } from "@/components/molecules/reveal";
import { catalogApi } from "@/lib/api";
import { toPublicCatalogs, type ApiDownload } from "@/lib/downloads";
import { buildPageMetadata } from "@/lib/seo";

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

  const files = toPublicCatalogs((await catalogApi.downloads(true)) as ApiDownload[] | null);

  return (
    <section className="bg-background pt-28 pb-12 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-8 max-w-3xl md:mb-16">
          <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            {t("subtitle")}
          </p>
        </Reveal>

        {files.length > 0 ? (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-5 *:min-w-0">
            {files.map((file, i) => (
              <li key={file.id} className="h-full">
                <Reveal delay={i * 0.06} className="h-full">
                  <CatalogDownloadCard
                    file={file}
                    locale={locale}
                    downloadLabel={t("download")}
                    headingLevel="h2"
                  />
                </Reveal>
              </li>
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
