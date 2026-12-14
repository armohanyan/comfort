"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { Award, Leaf, Ruler, Shield, ArrowUpRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/atoms/button";
import { Reveal } from "@/components/molecules/reveal";
import { useHeroSettings } from "@/hooks/use-catalog";
import { cn, mediaSrc } from "@/lib/utils";

const DEFAULT_HERO_IMAGE =
  "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=2400&q=80";

const trustItems = [
  { key: "quality" as const, icon: Award },
  { key: "design" as const, icon: Ruler },
  { key: "durable" as const, icon: Shield },
  { key: "eco" as const, icon: Leaf },
];

function resolveHeroImages(settings: { images?: string[]; image?: string } | null | undefined) {
  const fromArray = (settings?.images ?? [])
    .map((item) => mediaSrc(item, ""))
    .filter(Boolean);
  if (fromArray.length > 0) return fromArray;
  if (settings?.image) {
    const single = mediaSrc(settings.image, "");
    if (single) return [single];
  }
  return [DEFAULT_HERO_IMAGE];
}

export function HeroSection() {
  const t = useTranslations("hero");
  const tTrust = useTranslations("trust");
  const locale = useLocale();
  const { data: settings } = useHeroSettings();
  const slides = useMemo(() => resolveHeroImages(settings), [settings]);
  const [active, setActive] = useState(0);
  // EN/RU: larger 2-line hero title. AM stays single-line at the base scale.
  const stackTitle = locale === "en" || locale === "ru";
  const titleParts = t("title")
    .split(/\.\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  useEffect(() => {
    setActive(0);
  }, [slides.join("|")]);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setActive((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [slides.length]);

  const slideCount = slides.length;
  const current = String(active + 1).padStart(2, "0");
  const total = String(slideCount).padStart(2, "0");

  return (
    <section className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <div className="absolute inset-0">
        <AnimatePresence mode="sync">
          {slides.map((slide, i) =>
            i === active ? (
              <motion.div
                key={`${slide}-${i}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
              >
                <Image
                  src={slide}
                  alt=""
                  fill
                  priority={i === 0}
                  unoptimized={slide.startsWith("data:") || slide.startsWith("blob:")}
                  className="object-cover object-center"
                  sizes="100vw"
                />
              </motion.div>
            ) : null,
          )}
        </AnimatePresence>
        <div
          className="absolute inset-0"
          style={{ background: "var(--hero-overlay)" }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/30" />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-end pt-24 md:pt-28">
        <div className="container-wide px-4 pb-6 md:px-8 md:pb-10">
          <div className="max-w-3xl">
            <Reveal delay={0.1}>
              <h1 className="display text-white [text-shadow:0_2px_24px_rgba(0,0,0,0.45)]">
                {/* Mobile: two lines — "A. B." then "C." */}
                <span className="flex flex-col gap-1.5 text-[clamp(1.125rem,calc((100vw-4rem)/13.5),1.75rem)] leading-tight tracking-tight sm:hidden">
                  <span className="whitespace-nowrap">
                    {titleParts.slice(0, 2).map((part) => `${part}.`).join(" ")}
                  </span>
                  {titleParts.length > 2 ? (
                    <span>{titleParts.slice(2).map((part) => `${part}.`).join(" ")}</span>
                  ) : null}
                </span>
                {stackTitle ? (
                  <span className="hidden flex-col gap-1 text-4xl leading-[1.1] tracking-tight sm:flex md:gap-1.5 md:text-6xl lg:text-7xl">
                    <span>
                      {titleParts.slice(0, 2).map((part) => `${part}.`).join(" ")}
                    </span>
                    {titleParts[2] ? <span>{titleParts[2]}.</span> : null}
                  </span>
                ) : (
                  <span className="hidden text-balance text-3xl leading-[1.15] tracking-tight sm:inline md:text-5xl lg:text-6xl">
                    {t("title")}
                  </span>
                )}
              </h1>
            </Reveal>
            <Reveal delay={0.2}>
              <p className="mt-5 max-w-[20rem] text-sm leading-[1.55] text-white/85 [text-shadow:0_1px_12px_rgba(0,0,0,0.4)] sm:mt-5 sm:max-w-xl sm:text-base md:text-lg">
                {t("subtitle")}
              </p>
            </Reveal>

            <Reveal delay={0.3} className="mt-6 flex w-full max-w-sm flex-col items-stretch gap-2.5 sm:mt-8 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Button
                asChild
                variant="accent"
                size="lg"
                className="h-11 w-full px-5 text-sm sm:w-auto md:h-12 md:px-7"
              >
                <Link href="/products">
                  {t("explore")}
                  <ArrowUpRight />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-11 w-full border-white/80 bg-transparent px-5 text-sm text-white hover:bg-white/10 sm:w-auto md:h-12 md:px-7"
              >
                <Link href="/collections">
                  {t("exploreAccessories")}
                  <ArrowUpRight />
                </Link>
              </Button>
            </Reveal>
          </div>

          {slideCount > 1 ? (
            <Reveal delay={0.4} className="mt-8 flex items-center gap-3 md:mt-12 md:gap-4">
              <span className="display text-[13px] tabular-nums tracking-widest text-white md:text-sm">{current}</span>
              <div className="flex h-px max-w-[88px] flex-1 items-center gap-1 md:max-w-[120px]">
                {slides.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`${t("slide")} ${i + 1}`}
                    onClick={() => setActive(i)}
                    className={cn(
                      "h-px flex-1 transition-all duration-500",
                      i === active ? "bg-white" : "bg-white/30",
                    )}
                  />
                ))}
              </div>
              <span className="display text-[13px] tabular-nums tracking-widest text-white/50 md:text-sm">{total}</span>
            </Reveal>
          ) : null}
        </div>
      </div>

      <Reveal delay={0.5} className="relative z-10 shrink-0">
        <div className="border-t border-white/15 bg-black/45 backdrop-blur-md">
          <div className="container-wide grid grid-cols-2 gap-4 px-4 py-5 md:grid-cols-4 md:gap-6 md:px-8 md:py-8">
            {trustItems.map(({ key, icon: Icon }) => (
              <div key={key} className="flex items-center gap-3 text-white">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/35 bg-white/10 md:h-10 md:w-10">
                  <Icon className="h-4 w-4 text-white" strokeWidth={1.75} />
                </span>
                <span className="text-xs leading-snug tracking-wide sm:text-sm">
                  {tTrust(key)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}
