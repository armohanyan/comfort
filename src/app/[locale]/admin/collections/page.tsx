"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AuthGate } from "@/features/admin/auth-gate";
import { AdminShell } from "@/features/admin/admin-shell";
import { PageHeader } from "@/features/admin/page-header";
import { DataTable } from "@/features/admin/data-table";
import { useAdminDelete } from "@/features/admin/confirm-dialog";
import { useRouter } from "@/i18n/routing";
import { adminApi, catalogApi } from "@/lib/api";
import { getLocalized } from "@/data/catalog";
import { AdminThumb, collectionThumb } from "@/features/admin/admin-thumb";
import {
  OrderSaveStatus,
  moveId,
  useOrderSaver,
} from "@/features/admin/sortable-rows";
import type { Collection } from "@/types";

export default function AdminCollectionsPage() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState<Collection[]>([]);
  const { deleteWithConfirm, dialog, error } = useAdminDelete();

  const load = useCallback(async () => {
    setItems((await catalogApi.collections()) ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const thumbs = useMemo(
    () => new Map(items.map((item) => [item.id, collectionThumb(item)])),
    [items],
  );

  const order = useOrderSaver(adminApi.reorderCollections, load);
  const moveRow = (fromId: string, toId: string) => {
    const ids = moveId(items.map((item) => item.id), fromId, toId);
    const byId = new Map(items.map((item) => [item.id, item]));
    setItems(ids.map((id) => byId.get(id)!));
    void order.run(ids);
  };

  return (
    <AuthGate>
      <AdminShell>
        <PageHeader
          title={t("collections")}
          createLabel={t("create")}
          createHref="/admin/collections/new"
        />
        {error && (
          <div className="mb-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {items.length > 1 && (
          <OrderSaveStatus
            state={order.state}
            hint={t("reorderHint")}
            labels={{ saving: t("orderSaving"), saved: t("orderSaved"), failed: t("orderSaveFailed") }}
          />
        )}
        <DataTable
          data={items}
          reorder={{ onMove: moveRow, handleLabel: t("dragToReorder") }}
          editLabel={t("edit")}
          deleteLabel={t("delete")}
          emptyLabel={t("noResults")}
          onEdit={(row) => router.push(`/admin/collections/${row.id}`)}
          onDelete={async (row) => {
            const ok = await deleteWithConfirm(() => adminApi.deleteCollection(row.id));
            if (ok) setItems((prev) => prev.filter((item) => item.id !== row.id));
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
            { key: "name", header: t("name"), render: (row) => getLocalized(row.name, locale) },
            { key: "slug", header: "Slug" },
            { key: "style", header: "Style" },
            { key: "productCount", header: t("products") },
          ]}
        />
        {dialog}
      </AdminShell>
    </AuthGate>
  );
}
