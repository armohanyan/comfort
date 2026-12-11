/**
 * Automatic product title:
 *   {category title name} {sizes…} "{product name}", {colour/decor}
 * e.g. Skirting board 80mm 2,2m "Ideal Standart", 341 Alder
 *
 * Sizes are the selected option values in option order; colour-like options
 * (swatches, or keys/labels mentioning colour/decor) go last after a comma.
 */

export type TitlePart = {
  /** Option key, e.g. "height", "color". */
  key: string;
  /** Option label in the current locale (used to recognise colour options). */
  optionLabel?: string;
  /** Selected value label in the current locale, e.g. "80 mm". */
  value: string;
  uiType?: string;
};

const COLOR_OPTION = /colou?r|decor|shade|finish|цвет|декор|оттен|գույն|դեկոր/i;

export function isColorPart(part: TitlePart): boolean {
  return part.uiType === "swatches" || COLOR_OPTION.test(part.key) || COLOR_OPTION.test(part.optionLabel ?? "");
}

function quote(name: string, locale: string) {
  return locale === "en" ? `"${name}"` : `«${name}»`;
}

export function buildProductTitle({
  categoryName,
  productName,
  parts,
  locale,
}: {
  categoryName: string;
  productName: string;
  parts: TitlePart[];
  locale: string;
}): string {
  const values = parts.filter((part) => part.value.trim());
  const sizes = values.filter((part) => !isColorPart(part)).map((part) => part.value.trim());
  const colors = values.filter(isColorPart).map((part) => part.value.trim());
  const head = [categoryName.trim(), ...sizes].filter(Boolean).join(" ");
  const name = productName.trim();
  const main = name ? `${head} ${quote(name, locale)}` : head;
  return colors.length ? `${main}, ${colors.join(", ")}` : main;
}

/** Title name of the product's category, or of the nearest parent that has one. */
export function categoryTitleName<
  C extends { id: string; parentId?: string | null; titleName?: { en: string; ru: string; am: string } | null },
>(categoryId: string | null | undefined, categories: C[], pick: (value: NonNullable<C["titleName"]>) => string): string {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const seen = new Set<string>();
  let current = categoryId ? byId.get(categoryId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    const name = current.titleName ? pick(current.titleName).trim() : "";
    if (name) return name;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return "";
}
