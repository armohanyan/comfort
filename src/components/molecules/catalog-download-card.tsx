import Image from "next/image";
import { Download } from "lucide-react";
import { getLocalized } from "@/data/catalog";
import {
  catalogCover,
  catalogDownloadHref,
  catalogTitle,
  languageName,
  type PublicCatalog,
} from "@/lib/downloads";
import { cn, FALLBACK_MEDIA, resolveUploadSrc } from "@/lib/utils";

/**
 * Catalog PDF in the same card language as the product/category cards (catalog-card.tsx).
 * The card opens the PDF in a new tab (stretched link); only the round button downloads it.
 */
export function CatalogDownloadCard({
  file,
  locale,
  downloadLabel,
  headingLevel: Heading = "h3",
}: {
  file: PublicCatalog;
  locale: string;
  downloadLabel: string;
  headingLevel?: "h2" | "h3";
}) {
  const fullTitle = getLocalized(file.title, locale);
  const title = file.language ? catalogTitle(fullTitle) : fullTitle;
  const cover = catalogCover(file.language);
  const meta = [file.language ? languageName(file.language, locale) : null, "PDF", file.size]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="catalog-card-item catalog-panel catalog-shadow group relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-[5px] transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5">
      <div className="relative aspect-[5/4] w-full shrink-0 overflow-hidden bg-[#ecece8]">
        <Image
          src={cover ?? FALLBACK_MEDIA}
          alt={fullTitle}
          fill
          quality={80}
          className={cn(
            "object-contain object-center",
            cover
              ? "px-[24%] py-[7%] drop-shadow-[0_10px_18px_rgba(44,51,62,0.22)] transition-transform duration-500 group-hover:scale-[1.03]"
              : "p-[22%]",
          )}
          sizes="(max-width: 640px) 92vw, (max-width: 1024px) 30vw, 220px"
        />
      </div>

      <div className="flex flex-1 flex-col gap-2 px-3.5 py-3.5 sm:px-4 sm:py-4">
        <Heading className="text-[12px] font-medium uppercase leading-[1.25] tracking-tight text-foreground sm:text-[13px] md:text-[14px]">
          <a
            href={resolveUploadSrc(file.url)}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-visible:outline-none after:absolute after:inset-0 after:content-['']"
          >
            {title}
          </a>
        </Heading>

        <div className="mt-auto flex items-center justify-between gap-2">
          <p className="min-w-0 text-[11px] leading-[1.4] text-muted-foreground sm:text-[12px]">{meta}</p>
          <a
            href={catalogDownloadHref(file.id)}
            download={file.filename}
            aria-label={`${downloadLabel}: ${fullTitle}`}
            title={downloadLabel}
            className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-[opacity,transform] hover:scale-105 hover:opacity-90 focus-ring sm:h-9 sm:w-9"
          >
            <Download className="h-[14px] w-[14px]" strokeWidth={2} />
          </a>
        </div>
      </div>
    </article>
  );
}
