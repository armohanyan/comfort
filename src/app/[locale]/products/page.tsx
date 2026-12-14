import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/molecules/reveal";
import { ProductsCatalog } from "@/features/products/products-catalog";
import { loadCategories } from "@/lib/catalog-source";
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
    path: "/products",
    title: t("productsTitle"),
    description: t("productsDescription"),
  });
}

export default async function ProductsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "categories" });
  const categories = await loadCategories();

  return (
    <section className="catalog-surface min-h-screen pt-28 pb-14 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-6 max-w-3xl md:mb-16">
          <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
            {t("title")}
          </h1>
        </Reveal>
        <ProductsCatalog initialCategories={categories} />
      </div>
    </section>
  );
}
