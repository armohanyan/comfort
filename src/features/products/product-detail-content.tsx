"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Reveal } from "@/components/molecules/reveal";
import { ProductCardGrid } from "@/components/molecules/product-card";
import { CollectionCardGrid } from "@/components/molecules/collection-card";
import { getLocalized } from "@/data/catalog";
import { useQuery } from "@tanstack/react-query";
import { useCategories, useCollections } from "@/hooks/use-catalog";
import { catalogApi } from "@/lib/api";
import { normalizeProducts } from "@/lib/normalize";
import { categoryTitleName } from "@/lib/product-title";
import { CatalogDetailContent } from "@/features/products/catalog-detail-content";
import { CategoryBreadcrumb } from "@/features/products/category-breadcrumb";
import type { Product } from "@/types";

export function ProductDetailContent({ product }: { product: Product }) {
  const t = useTranslations("product");
  const tAdmin = useTranslations("admin");
  const locale = useLocale();
  const { data: categories = [] } = useCategories();
  const { data: collections = [] } = useCollections();

  const productCollectionIds = product.collectionIds?.length
    ? product.collectionIds
    : product.collectionId
      ? [product.collectionId]
      : [];

  const linkedCollections = collections.filter((collection) =>
    productCollectionIds.includes(collection.id),
  );
  const category = categories.find((c) => c.id === product.categoryId);
  const productName = getLocalized(product.name, locale);
  // Category (or nearest parent) title name from admin; empty keeps the plain product title.
  const titleCategoryName = categoryTitleName(product.categoryId, categories, (value) =>
    getLocalized(value, locale),
  );

  // Related products come from the same category only (a small paginated request),
  // instead of downloading the whole catalog on every product page.
  const { data: categoryProducts } = useQuery({
    queryKey: ["related-products", category?.slug],
    queryFn: () => catalogApi.productsPage({ category: category!.slug, limit: 8, page: 1 }),
    enabled: Boolean(category?.slug),
    staleTime: 120_000,
  });
  const related = useMemo(
    () =>
      normalizeProducts(categoryProducts?.items ?? [])
        .filter((p) => p.id !== product.id)
        .slice(0, 4),
    [categoryProducts, product.id],
  );

  const collectionsTitle = tAdmin.has("collections")
    ? tAdmin("collections")
    : locale === "am"
      ? "Աքսեսուարներ"
      : locale === "ru"
        ? "Аксессуары"
        : "Accessories";

  return (
    <div>
      <CategoryBreadcrumb
        category={category ?? null}
        categories={categories}
        currentLabel={productName}
      />
      <CatalogDetailContent
        item={product}
        titleCategoryName={titleCategoryName}
        footer={
          <>
            {linkedCollections.length > 0 && (
              <section className="mt-24 border-t border-border pt-24">
                <Reveal>
                  <h2 className="display mb-12 text-2xl text-foreground md:text-3xl">
                    {collectionsTitle}
                  </h2>
                </Reveal>
                <CollectionCardGrid
                  collections={linkedCollections}
                  fromProductSlug={product.slug}
                />
              </section>
            )}

            {related.length > 0 && (
              <section className="mt-24 border-t border-border pt-24">
                <Reveal>
                  <h2 className="display mb-12 text-2xl text-foreground md:text-3xl">
                    {t("related")}
                  </h2>
                </Reveal>
                <ProductCardGrid products={related} />
              </section>
            )}
          </>
        }
      />
    </div>
  );
}
