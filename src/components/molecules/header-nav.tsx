"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type WheelEvent,
} from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/routing";
import { getLocalized } from "@/data/catalog";
import { useCategories } from "@/hooks/use-catalog";
import {
  childCategories,
  parentCategories,
} from "@/lib/category-tree";
import { cn, FALLBACK_MEDIA, mediaSrc } from "@/lib/utils";
import type { ProductCategory } from "@/types";

/** Keep wheel scroll inside nested overflow panels. */
function stopPageScroll(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export const navKeys = [
  "products",
  "collections",
  "about",
  "downloads",
  "calculator",
  "contact",
] as const;

export type NavKey = (typeof navKeys)[number];

export const hrefMap: Record<NavKey, string> = {
  products: "/products",
  collections: "/collections",
  about: "/about",
  downloads: "/downloads",
  calculator: "/calculator",
  contact: "/contact",
};

const submenuKeys = new Set<NavKey>(["products"]);

type HeaderNavProps = {
  solid: boolean;
  onNavigate?: () => void;
  variant?: "desktop" | "mobile";
};

function linkTone(solid: boolean, active: boolean) {
  if (solid) {
    return active
      ? "text-accent"
      : "text-foreground/90 hover:text-accent";
  }
  return active
    ? "text-white"
    : "text-white/90 hover:text-white";
}

function DesktopDropdown({
  solid,
  label,
  active,
  wide = false,
  children,
}: {
  solid: boolean;
  label: string;
  active: boolean;
  /** Viewport-centered panel, wide enough for subcategory columns. */
  wide?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [wideLayout, setWideLayout] = useState({ left: 0, bridge: 12 });
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const syncWideLayout = () => {
    const anchor = rootRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const anchorRect = anchor.getBoundingClientRect();
    const headerBottom =
      anchor.closest("header")?.getBoundingClientRect().bottom ?? anchorRect.bottom;
    const width = panel.getBoundingClientRect().width;
    const idealLeft = Math.max(16, (window.innerWidth - width) / 2);
    const left = idealLeft - anchorRect.left;
    const bridge = Math.max(headerBottom - anchorRect.bottom, 8) + 8;
    setWideLayout((current) =>
      Math.abs(current.left - left) < 0.5 && Math.abs(current.bridge - bridge) < 0.5
        ? current
        : { left, bridge },
    );
  };

  useLayoutEffect(() => {
    if (!open || !wide) return;
    syncWideLayout();
    const header = rootRef.current?.closest("header");
    const observer = new ResizeObserver(() => syncWideLayout());
    if (header) observer.observe(header);
    window.addEventListener("resize", syncWideLayout);
    window.addEventListener("scroll", syncWideLayout, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncWideLayout);
      window.removeEventListener("scroll", syncWideLayout);
    };
  }, [open, wide]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      onClickCapture={(event) => {
        if (!(event.target as HTMLElement).closest("a")) return;
        setOpen(false);
        // Otherwise focus stays inside and the hover/focus handlers keep the panel open.
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 text-[15px] tracking-wide transition-colors",
          linkTone(solid, active),
        )}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {label}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 opacity-70 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      <div
        ref={panelRef}
        className={cn(
          "absolute top-full z-50 transition duration-150",
          wide ? "w-[min(80rem,calc(100vw-2rem))]" : "left-1/2 -translate-x-1/2 pt-3",
          open
            ? "pointer-events-auto visible opacity-100"
            : "pointer-events-none invisible opacity-0",
          !wide && (open ? "translate-y-0" : "-translate-y-1"),
        )}
        style={wide ? { left: wideLayout.left, paddingTop: wideLayout.bridge } : undefined}
      >
        <div
          role="menu"
          onWheel={stopPageScroll}
          className={cn(
            "overflow-hidden rounded-xl border border-border bg-white text-[#2C333E] shadow-[0_16px_48px_rgba(44,51,62,0.12)] dark:bg-popover dark:text-popover-foreground dark:shadow-[0_16px_48px_rgba(0,0,0,0.45)]",
            !wide && "min-w-[16rem]",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function ViewAllProductsLink({
  onNavigate,
  className,
}: {
  onNavigate?: () => void;
  className?: string;
}) {
  const t = useTranslations("categories");
  const router = useRouter();

  return (
    <Link
      href="/products"
      role="menuitem"
      className={cn("cursor-pointer", className)}
      onMouseDown={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        onNavigate?.();
        router.push("/products");
      }}
      onClick={onNavigate}
    >
      {t("viewAll")}
    </Link>
  );
}

function CategoryThumbLink({
  category,
  onNavigate,
}: {
  category: ProductCategory;
  onNavigate?: () => void;
}) {
  const locale = useLocale();
  const title = getLocalized(category.name, locale);
  const resolved = mediaSrc(category.image, FALLBACK_MEDIA);
  const [src, setSrc] = useState(resolved);

  useEffect(() => {
    setSrc(resolved);
  }, [resolved]);

  const isBrandFallback = src === FALLBACK_MEDIA;

  return (
    <Link
      href={`/products/${category.slug}`}
      role="menuitem"
      onClick={onNavigate}
      className="group flex items-center gap-3.5 rounded-lg p-1.5 transition hover:bg-foreground/[0.04]"
    >
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-[#ecece8]">
        <Image
          src={src}
          alt=""
          fill
          quality={70}
          sizes="56px"
          unoptimized={isBrandFallback}
          className={cn(
            "object-cover object-center transition duration-200 group-hover:scale-[1.04]",
            isBrandFallback && "object-contain p-[18%]",
          )}
          onError={() => {
            if (src !== FALLBACK_MEDIA) setSrc(FALLBACK_MEDIA);
          }}
        />
      </span>
      <span className="min-w-0 text-[15px] font-semibold leading-snug text-[#2C333E] transition group-hover:text-accent dark:text-popover-foreground">
        {title}
      </span>
    </Link>
  );
}

function ProductsMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { data: categories = [] } = useCategories();
  const roots = parentCategories(categories);

  if (roots.length === 0) {
    return (
      <ViewAllProductsLink
        onNavigate={onNavigate}
        className="display block px-4 py-3 text-sm font-normal uppercase tracking-[0.06em] text-popover-foreground transition hover:text-accent"
      />
    );
  }

  return (
    <div
      className="display bg-white px-5 py-5 text-[#2C333E] dark:bg-popover dark:text-popover-foreground sm:px-6 sm:py-6"
      onWheel={stopPageScroll}
    >
      <ViewAllProductsLink
        onNavigate={onNavigate}
        className="mb-4 inline-block text-[13px] font-medium uppercase tracking-[0.08em] text-popover-foreground/55 transition hover:text-accent"
      />
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-4 lg:grid-cols-4">
        {roots.map((category) => (
          <CategoryThumbLink
            key={category.id}
            category={category}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  );
}

function MobileSubmenu({
  label,
  href,
  children,
  onNavigate,
}: {
  label: string;
  href: string;
  children: ReactNode;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div className="flex items-center gap-2">
        <Link href={href} className="flex-1 text-lg" onClick={onNavigate}>
          {label}
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Collapse" : "Expand"}
          onClick={() => setOpen((value) => !value)}
          className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
          />
        </button>
      </div>
      {open && <div className="mt-2 space-y-2 border-l border-border/60 pl-4">{children}</div>}
    </div>
  );
}

function MobileCategoryNode({
  category,
  categories,
  onNavigate,
  depth = 0,
}: {
  category: ProductCategory;
  categories: ProductCategory[];
  onNavigate?: () => void;
  depth?: number;
}) {
  const locale = useLocale();
  const kids = childCategories(categories, category.id);
  const [open, setOpen] = useState(false);
  const label = getLocalized(category.name, locale);

  return (
    <div>
      <div className="flex items-center gap-1">
        <Link
          href={`/products/${category.slug}`}
          onClick={onNavigate}
          className={cn(
            "display min-w-0 flex-1 py-1 uppercase leading-snug tracking-[0.05em]",
            depth === 0
              ? "text-base text-foreground/90"
              : "text-sm text-muted-foreground",
          )}
        >
          {label}
        </Link>
        {kids.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={label}
            onClick={() => setOpen((value) => !value)}
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <ChevronDown
              className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
            />
          </button>
        )}
      </div>
      {open && kids.length > 0 && (
        <div className="mt-1 space-y-1 border-l border-border/60 pl-3">
          {kids.map((child) => (
            <MobileCategoryNode
              key={child.id}
              category={child}
              categories={categories}
              onNavigate={onNavigate}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function MobileProductsLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("categories");
  const { data: categories = [] } = useCategories();
  const roots = parentCategories(categories);

  return (
    <>
      <Link
        href="/products"
        className="display block py-1 text-base uppercase tracking-[0.05em] text-muted-foreground"
        onClick={onNavigate}
      >
        {t("viewAll")}
      </Link>
      {roots.map((category) => (
        <MobileCategoryNode
          key={category.id}
          category={category}
          categories={categories}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}

export function HeaderNav({
  solid,
  onNavigate,
  variant = "desktop",
}: HeaderNavProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();

  if (variant === "mobile") {
    return (
      <>
        {navKeys.map((key) => {
          if (!submenuKeys.has(key)) {
            return (
              <Link
                key={key}
                href={hrefMap[key]}
                className="text-lg"
                onClick={onNavigate}
              >
                {t(key)}
              </Link>
            );
          }

          return (
            <MobileSubmenu
              key={key}
              label={t(key)}
              href={hrefMap[key]}
              onNavigate={onNavigate}
            >
              <MobileProductsLinks onNavigate={onNavigate} />
            </MobileSubmenu>
          );
        })}
      </>
    );
  }

  return (
    <>
      {navKeys.map((key) => {
        const href = hrefMap[key];
        const active = pathname.startsWith(href);

        if (!submenuKeys.has(key)) {
          return (
            <Link
              key={key}
              href={href}
              className={cn(
                "text-[15px] tracking-wide transition-colors",
                linkTone(solid, active),
              )}
            >
              {t(key)}
            </Link>
          );
        }

        return (
          <DesktopDropdown
            key={key}
            solid={solid}
            label={t(key)}
            active={active}
            wide
          >
            <ProductsMenu onNavigate={onNavigate} />
          </DesktopDropdown>
        );
      })}
    </>
  );
}
