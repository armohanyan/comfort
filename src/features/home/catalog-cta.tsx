"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Download, ArrowUpRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/atoms/button";
import { Reveal } from "@/components/molecules/reveal";
import { getLocalized, siteImages } from "@/data/catalog";
import { catalogApi } from "@/lib/api";
import { resolveUploadSrc } from "@/lib/utils";
import type { DownloadFile } from "@/types";

type ApiDownload = DownloadFile & { fileSize?: string | null };

export function CatalogCta() {
  const hero = useTranslations("hero");
  const downloads = useTranslations("downloads");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const [items, setItems] = useState<ApiDownload[]>([]);

  useEffect(() => {
    catalogApi.downloads(true).then((files) => {
      const catalogs = ((files ?? []) as ApiDownload[]).filter(
        (item) => item.downloadable && (item.category || "catalogs") === "catalogs",
      );
      setItems(catalogs);
    });
  }, []);

  const primary = useMemo(() => {
    if (items.length === 0) return null;
    const preferred =
      items.find((item) => /english/i.test(item.filename) || /english/i.test(getLocalized(item.title, "en"))) ??
      items[0];
    return preferred;
  }, [items]);

  return (
    <section className="bg-secondary/50 py-12 md:py-16">
      <div className="container-comfort px-4 md:px-8">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-card shadow-soft">
            <div className="grid lg:grid-cols-[minmax(0,280px)_1fr]">
              <div className="relative hidden min-h-[220px] lg:block">
                <Image
                  src={siteImages.living}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="280px"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-transparent to-card/80" />
              </div>

              <div className="flex flex-col justify-center px-6 py-8 md:px-8 md:py-10">
                <p className="text-[11px] font-medium tracking-[0.2em] uppercase text-accent">
                  {downloads("catalogs")}
                </p>
                <h2 className="display mt-2 text-balance text-2xl text-foreground md:text-3xl">
                  {downloads("title")}
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                  {downloads("subtitle")}
                </p>

                <div className="mt-5 flex flex-wrap gap-2.5">
                  {primary ? (
                    <Button asChild variant="accent">
                      <a
                        href={resolveUploadSrc(primary.url)}
                        download={primary.filename}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download />
                        {hero("downloadCatalog")}
                      </a>
                    </Button>
                  ) : (
                    <Button asChild variant="accent">
                      <Link href="/downloads">
                        <Download />
                        {hero("downloadCatalog")}
                      </Link>
                    </Button>
                  )}
                  <Button asChild variant="outline">
                    <Link href="/downloads">
                      {nav("downloads")}
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </div>

                {items.length > 1 ? (
                  <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {items.map((item) => (
                      <a
                        key={item.id}
                        href={resolveUploadSrc(item.url)}
                        download={item.filename}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline-offset-4 transition hover:text-accent hover:underline"
                      >
                        {getLocalized(item.title, locale)}
                        {item.fileSize || item.size ? ` · ${item.fileSize || item.size}` : ""}
                      </a>
                    ))}
                  </div>
                ) : null}

                <p className="mt-4 text-xs text-muted-foreground">
                  <Link href="/contact" className="underline-offset-4 hover:text-accent hover:underline">
                    {nav("requestCatalog")}
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
