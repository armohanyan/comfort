"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Download, FileText } from "lucide-react";
import { Reveal } from "@/components/molecules/reveal";
import { Badge } from "@/components/atoms/badge";
import { getLocalized } from "@/data/catalog";
import { catalogApi } from "@/lib/api";
import type { DownloadFile } from "@/types";
import { resolveUploadSrc } from "@/lib/utils";

type ApiDownload = DownloadFile & { fileSize?: string | null };

export function DownloadsBrowser() {
  const t = useTranslations("downloads");
  const locale = useLocale();
  const [items, setItems] = useState<ApiDownload[]>([]);

  useEffect(() => {
    catalogApi.downloads(true).then((files) => {
      const catalogs = (files ?? []).filter(
        (item) => item.downloadable && (item.category || "catalogs") === "catalogs",
      ) as ApiDownload[];
      setItems(catalogs);
    });
  }, []);

  return (
    <>
      <Reveal className="mb-8">
        <Badge className="cursor-default px-4 py-2 text-sm">{t("catalogs")}</Badge>
      </Reveal>

      {items.length > 0 ? (
        <ul className="space-y-4">
          {items.map((file, i) => {
            const size = file.size || file.fileSize || undefined;
            return (
              <Reveal key={file.id} delay={i * 0.04}>
                <li>
                  <a
                    href={resolveUploadSrc(file.url)}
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
                        {size ? ` · ${size}` : ""}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2 text-sm text-accent">
                      <Download className="h-4 w-4" />
                      <Badge>{t("catalogs")}</Badge>
                    </span>
                  </a>
                </li>
              </Reveal>
            );
          })}
        </ul>
      ) : (
        <Reveal>
          <p className="text-muted-foreground">{t("empty")}</p>
        </Reveal>
      )}
    </>
  );
}
