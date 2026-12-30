"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AuthGate } from "@/features/admin/auth-gate";
import { AdminShell } from "@/features/admin/admin-shell";
import { PageHeader } from "@/features/admin/page-header";
import { DataTable, StatusBadge } from "@/features/admin/data-table";
import { useRouter } from "@/i18n/routing";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminDelete } from "@/features/admin/confirm-dialog";
import { adminApi } from "@/lib/api";
import { getLocalized } from "@/data/catalog";
import { AdminSelect } from "@/features/admin/admin-select";
import { AdminThumb, productThumb } from "@/features/admin/admin-thumb";
import { categorySelectOptions, childCategories } from "@/lib/category-tree";
import {
  OrderSaveStatus,
  moveId,
  reorderSubset,
  useOrderSaver,
} from "@/features/admin/sortable-rows";

const ALL = "__all__";
import type { Product, ProductCategory } from "@/types";

export default function AdminProductsPage() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState(ALL);
  const { deleteWithConfirm, dialog, error: deleteError } = useAdminDelete();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [products, nextCategories] = await Promise.all([
        adminApi.products(),
        adminApi.categories(),
      ]);
      setItems(products);
      setCategories(nextCategories);
    } catch {
      setError(t("apiUnavailable"));
      setItems([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  // Same set as the storefront's category page: the category and its direct subcategories.
  const visible = useMemo(() => {
    if (categoryFilter === ALL) return items;
    const ids = new Set([
      categoryFilter,
      ...childCategories(categories, categoryFilter).map((category) => category.id),
    ]);
    return items.filter((item) => ids.has(item.categoryId));
  }, [items, categories, categoryFilter]);

  const reloadQuietly = useCallback(async () => {
    try {
      setItems(await adminApi.products());
    } catch {
      /* keep what is shown; the error line says the save failed */
    }
  }, []);
  const order = useOrderSaver(adminApi.reorderProducts, reloadQuietly);
  const moveRow = (fromId: string, toId: string) => {
    const ids = moveId(visible.map((item) => item.id), fromId, toId);
    setItems((prev) => reorderSubset(prev, ids));
    void order.run(ids);
  };

  const thumbs = useMemo(
    () => new Map(items.map((item) => [item.id, productThumb(item)])),
    [items],
  );

  const categoryName = (id: string) => {
    const category = categories.find((item) => item.id === id);
    return category ? getLocalized(category.name, locale) : id;
  };

  return (
    <AuthGate>
      <AdminShell>
        <PageHeader
          title={t("products")}
          createLabel={t("create")}
          createHref="/admin/products/new"
        />
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-6 py-8 text-sm text-red-600">
            <p>{error}</p>
          </div>
        ) : (
          <>
            {deleteError && (
              <div className="mb-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {deleteError}
              </div>
            )}
            <div className="mb-4 max-w-md">
              <AdminSelect
                value={categoryFilter}
                onValueChange={setCategoryFilter}
                placeholder={t("allCategories")}
                options={[
                  { value: ALL, label: t("allCategories") },
                  ...categorySelectOptions(categories, (category) =>
                    getLocalized(category.name, locale),
                  ),
                ]}
              />
            </div>
            {visible.length > 1 && (
              <OrderSaveStatus
                state={order.state}
                hint={t("reorderProductsHint")}
                labels={{ saving: t("orderSaving"), saved: t("orderSaved"), failed: t("orderSaveFailed") }}
              />
            )}
            <DataTable
              data={visible}
              reorder={{ onMove: moveRow, handleLabel: t("dragToReorder") }}
              editLabel={t("edit")}
              deleteLabel={t("delete")}
              emptyLabel={t("noResults")}
              onEdit={(row) => router.push(`/admin/products/${row.id}`)}
              onDelete={async (row) => {
                const ok = await deleteWithConfirm(() => adminApi.deleteProduct(row.id));
                if (ok) {
                  setItems((prev) => prev.filter((item) => item.id !== row.id));
                  await queryClient.invalidateQueries({ queryKey: ["products"] });
                }
              }}
              columns={[
                {
                  key: "image",
                  header: t("images"),
                  className: "w-20",
                  render: (row) => (
                    <AdminThumb
                      src={thumbs.get(row.id)}
                      alt={getLocalized(row.name, locale)}
                      noImageLabel={t("noImage")}
                    />
                  ),
                },
                {
                  key: "name",
                  header: t("name"),
                  render: (row) => getLocalized(row.name, locale),
                },
                { key: "sku", header: "SKU" },
                {
                  key: "categoryId",
                  header: t("categories"),
                  render: (row) => categoryName(row.categoryId),
                },
                {
                  key: "availability",
                  header: t("status"),
                  render: (row) => (
                    <StatusBadge status={row.featured ? "published" : row.availability} />
                  ),
                },
                {
                  key: "price",
                  header: t("price"),
                  render: (row) => String(row.price),
                },
              ]}
            />
            {dialog}
          </>
        )}
      </AdminShell>
    </AuthGate>
  );
}
