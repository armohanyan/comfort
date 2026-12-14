"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { CatalogDownloadCard } from "@/components/molecules/catalog-download-card";
import { Reveal } from "@/components/molecules/reveal";
import { catalogApi } from "@/lib/api";
import { toPublicCatalogs, type ApiDownload, type PublicCatalog } from "@/lib/downloads";

/** Home page catalogs: same layout as the other home sections (heading, "view all", card grid). */
const HOME_LIMIT = 5;

export function CatalogCta() {
  const t = useTranslations("downloads");
  const locale = useLocale();
  const [items, setItems] = useState<PublicCatalog[]>([]);

  useEffect(() => {
    catalogApi.downloads(true).then((files) => setItems(toPublicCatalogs(files as ApiDownload[] | null)));
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="bg-secondary/50 py-10 sm:py-14 md:py-20">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 className="display text-2xl text-foreground md:text-3xl lg:text-4xl">
              {t("catalogs")}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground md:text-base">
              {t("subtitle")}
            </p>
          </div>
          <Link
            href="/downloads"
            className="group inline-flex shrink-0 items-center gap-2 text-sm tracking-wide text-muted-foreground transition hover:text-accent"
          >
            {t("viewAll")}
            <ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </Reveal>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-5">
          {items.slice(0, HOME_LIMIT).map((file, i) => (
            <Reveal key={file.id} delay={i * 0.06} className="h-full min-w-0">
              <CatalogDownloadCard file={file} locale={locale} downloadLabel={t("download")} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
