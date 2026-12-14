"use client";

import { useTranslations } from "next-intl";
import { Reveal } from "@/components/molecules/reveal";
import { CategoryCard } from "@/components/molecules/category-card";
import { useCategories } from "@/hooks/use-catalog";
import { parentCategories } from "@/lib/category-tree";
import type { ProductCategory } from "@/types";

export function CategoriesSection({
  initialCategories,
}: {
  initialCategories?: ProductCategory[];
}) {
  const t = useTranslations("categories");
  const { data: categories = [], isLoading } = useCategories(initialCategories);
  const parents = parentCategories(categories);

  if ((!initialCategories?.length && isLoading) || parents.length === 0) return null;

  return (
    <section className="catalog-surface py-10 sm:py-20 md:py-28">
      <div className="container-wide px-4 md:px-8">
        <Reveal className="mb-6 sm:mb-12">
          <h2 className="display text-2xl text-foreground md:text-3xl lg:text-4xl">
            {t("title")}
          </h2>
        </Reveal>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {parents.map((category, i) => (
            <Reveal key={category.id} delay={i * 0.06} className="min-w-0">
              <CategoryCard category={category} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
