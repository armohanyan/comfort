import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/molecules/reveal";
import { CollectionsGrid } from "@/features/collections/collections-grid";
import { loadCategories, loadCollections, loadProducts } from "@/lib/catalog-source";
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
    path: "/collections",
    title: t("collectionsTitle"),
    description: t("collectionsDescription"),
  });
}

export default async function CollectionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "collections" });
  const [collections, categories, products] = await Promise.all([
    loadCollections(),
    loadCategories(),
    loadProducts(),
  ]);
  // Only the category → accessory links are needed on this page; sending whole products
  // (variants, specs, descriptions) made the HTML ~650 KB.
  const productLinks = products
    .map((product) => ({
      categoryId: product.categoryId,
      collectionIds: product.collectionIds?.length
        ? product.collectionIds
        : product.collectionId
          ? [product.collectionId]
          : [],
    }))
    .filter((link) => link.collectionIds.length > 0);

  return (
    <section className="catalog-surface min-h-screen pt-28 pb-14 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-6 max-w-3xl md:mb-16">
          <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
            {t("title")}
          </h1>
        </Reveal>
        <CollectionsGrid
          initialCollections={collections}
          initialCategories={categories}
          productLinks={productLinks}
        />
      </div>
    </section>
  );
}
