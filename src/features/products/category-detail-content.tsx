"use client";

import { useLocale } from "next-intl";
import { Reveal } from "@/components/molecules/reveal";
import { CategoryCard } from "@/components/molecules/category-card";
import { InfiniteProductGrid } from "@/components/molecules/infinite-product-grid";
import { getLocalized } from "@/data/catalog";
import { useCategories } from "@/hooks/use-catalog";
import { childCategories } from "@/lib/category-tree";
import { CategoryBreadcrumb } from "@/features/products/category-breadcrumb";
import { CategoryTreeNav } from "@/features/products/category-tree-nav";
import type { PaginatedProducts } from "@/lib/api";
import type { ProductCategory } from "@/types";

export function CategoryDetailContent({
  category,
  initialCategories,
  initialProducts,
}: {
  category: ProductCategory;
  initialCategories: ProductCategory[];
  initialProducts: PaginatedProducts;
}) {
  const locale = useLocale();
  const { data: categories = initialCategories } = useCategories(initialCategories);
  const children = childCategories(categories, category.id);
  const isLeaf = children.length === 0;
  const title = getLocalized(category.name, locale);
  const description = getLocalized(category.description, locale);

  return (
    <div>
      <CategoryBreadcrumb category={category} categories={categories} />

      <Reveal className="mb-8 md:mb-10">
        <h1 className="display text-3xl text-foreground md:text-4xl lg:text-5xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
            {description}
          </p>
        ) : null}
      </Reveal>

      <div className="grid items-start gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="hidden min-w-0 lg:block lg:sticky lg:top-28 lg:self-start lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto thin-scroll">
          <CategoryTreeNav
            categories={categories}
            activeCategoryId={category.id}
          />
        </aside>

        <div className="min-w-0">
          {!isLeaf && (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 lg:gap-6">
              {children.map((child) => (
                <CategoryCard key={child.id} category={child} />
              ))}
            </div>
          )}

          {isLeaf && (
            <InfiniteProductGrid
              filter={{ category: category.slug }}
              initial={initialProducts}
              path={`/products/${category.slug}`}
              className="lg:grid-cols-2 xl:grid-cols-3"
            />
          )}
        </div>
      </div>
    </div>
  );
}
