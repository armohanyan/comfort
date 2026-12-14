"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Reveal } from "@/components/molecules/reveal";
import { CollectionCardGrid } from "@/components/molecules/collection-card";
import { useCategories, useCollections } from "@/hooks/use-catalog";
import { productsInCategory } from "@/lib/category-tree";
import { CategoryTreeNav } from "@/features/products/category-tree-nav";
import type { Collection, ProductCategory } from "@/types";

/** Which accessories a product in a category links to (no other product data needed). */
export type ProductCollectionLink = { categoryId: string; collectionIds: string[] };

export function CollectionsGrid({
  initialCollections,
  initialCategories,
  productLinks = [],
}: {
  initialCollections?: Collection[];
  initialCategories?: ProductCategory[];
  productLinks?: ProductCollectionLink[];
}) {
  const t = useTranslations("collections");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const { data: collections = [] } = useCollections(initialCollections);
  const { data: categories = [] } = useCategories(initialCategories);

  const filtered = useMemo(() => {
    if (!activeCategoryId) return collections;

    const matchingCollectionIds = new Set<string>();
    for (const link of productLinks) {
      if (!productsInCategory(activeCategoryId, categories, link.categoryId)) continue;
      for (const id of link.collectionIds) matchingCollectionIds.add(id);
    }

    return collections.filter((col) => matchingCollectionIds.has(col.id));
  }, [activeCategoryId, categories, collections, productLinks]);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="hidden min-w-0 lg:block lg:sticky lg:top-28 lg:self-start lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto thin-scroll">
        <CategoryTreeNav
          categories={categories}
          activeCategoryId={activeCategoryId}
          defaultExpandFirst
          onSelect={setActiveCategoryId}
        />
      </aside>

      <div className="min-w-0">
        <Reveal className="mb-8">
          <p className="text-sm text-muted-foreground">
            {t("results", { count: filtered.length })}
          </p>
        </Reveal>

        <CollectionCardGrid collections={filtered} className="lg:grid-cols-2 xl:grid-cols-3" />
      </div>
    </div>
  );
}
