import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/molecules/reveal";
import { PartnersMarquee } from "@/features/about/partners-marquee";
import { ContactMap } from "@/features/contact/contact-details";
import { catalogApi } from "@/lib/api";
import { getLocalized } from "@/data/catalog";
import { buildPageMetadata } from "@/lib/seo";
import { resolveUploadSrc } from "@/lib/utils";
import { FileText } from "lucide-react";

const ABOUT_IMAGE = "/images/about/about_comf.jpg";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tAbout = await getTranslations({ locale, namespace: "about" });
  return buildPageMetadata({
    locale,
    path: "/about",
    title: t("aboutTitle"),
    description: t.has("aboutDescription")
      ? t("aboutDescription")
      : tAbout("subtitle"),
    images: ABOUT_IMAGE,
  });
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "about" });
  const [certificates, partners] = await Promise.all([
    catalogApi.certificates(),
    catalogApi.partners(),
  ]);
  const partnerList = partners ?? [];
  const certificateList = certificates ?? [];

  return (
    <>
      <section className="bg-background pt-28 pb-16 md:pt-36 md:pb-24">
        <div className="container-wide px-4 md:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <Reveal>
              <div className="relative aspect-[620/348] overflow-hidden rounded-[20px] shadow-soft">
                <Image
                  src={ABOUT_IMAGE}
                  alt={t("factoryImageAlt")}
                  fill
                  priority
                  className="object-cover"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                />
              </div>
            </Reveal>

            <Reveal delay={0.1}>
              <h1 className="display text-3xl text-foreground md:text-4xl">
                {t("title")}
              </h1>
              <p className="mt-6 font-montserratarm text-[13px] leading-relaxed text-muted-foreground md:text-base">
                {t("body")}
              </p>
            </Reveal>
          </div>
        </div>
      </section>

      {partnerList.length > 0 ? (
        <section className="border-t border-border bg-muted/30 py-10 md:py-20">
          <div className="container-wide px-4 md:px-8">
            <Reveal className="mb-6 text-center md:mb-12">
              <h2 className="display text-2xl text-foreground md:text-3xl">
                {t("ourPartners")}
              </h2>
            </Reveal>
            <PartnersMarquee partners={partnerList} />
          </div>
        </section>
      ) : null}

      {certificateList.length > 0 ? (
        <section className="py-10 md:py-28">
          <div className="container-wide px-4 md:px-8">
            <Reveal className="mb-6 md:mb-12">
              <h2 className="display text-2xl text-foreground md:text-3xl">
                {t("certificates")}
              </h2>
            </Reveal>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {certificateList.map((cert, i) => {
                const href = cert.fileUrl?.trim() ? resolveUploadSrc(cert.fileUrl.trim()) : "";
                const image = cert.image?.trim() ? resolveUploadSrc(cert.image.trim()) : "";
                const content = (
                  <>
                    <span className="flex w-full items-center justify-center overflow-hidden">
                      {image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={image}
                          alt={getLocalized(cert.title, locale)}
                          className="h-auto max-h-72 w-full object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <FileText className="my-8 h-8 w-8 text-accent" />
                      )}
                    </span>
                    <p className="display mt-3 text-sm text-foreground md:text-base">
                      {getLocalized(cert.title, locale)}
                    </p>
                    {cert.issuer && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {cert.issuer}
                        {cert.year ? ` · ${cert.year}` : ""}
                      </p>
                    )}
                  </>
                );
                const cardClass =
                  "flex h-full flex-col text-center";
                return (
                  <Reveal key={cert.id} delay={i * 0.06} className="h-full">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className={`${cardClass} transition hover:opacity-80`}
                      >
                        {content}
                      </a>
                    ) : (
                      <div className={cardClass}>{content}</div>
                    )}
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Same map as the contact page (address and pin come from admin contact settings). */}
      <section className="bg-background pb-12 md:pb-28">
        <div className="container-wide px-4 md:px-8">
          <ContactMap />
        </div>
      </section>
    </>
  );
}
