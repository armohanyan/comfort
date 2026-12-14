import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/molecules/reveal";
import { SmartCalculator } from "@/features/calculator/smart-calculator";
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
    path: "/calculator",
    title: t("calculatorTitle"),
    description: t("calculatorDescription"),
  });
}

export default async function CalculatorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "calculator" });

  return (
    <section className="bg-background pt-28 pb-12 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-6 max-w-3xl md:mb-16">
          <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground md:mt-5">
            {t("subtitle")}
          </p>
        </Reveal>
        <SmartCalculator />
      </div>
    </section>
  );
}
