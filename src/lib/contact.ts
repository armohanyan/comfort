import { getLocalized } from "@/data/catalog";
import type { ContactSettings } from "@/types";

export type PhoneEntry = {
  id: string;
  /** Department name in the current locale; empty for ungrouped phones. */
  label: string;
  phones: string[];
};

/** Labeled phone groups first, then any plain phones (older settings) as one unlabeled group. */
export function contactPhoneEntries(settings: ContactSettings | null | undefined, locale: string): PhoneEntry[] {
  if (!settings) return [];
  const groups: PhoneEntry[] = (settings.phoneGroups ?? [])
    .map((group) => ({
      id: group.id,
      label: getLocalized(group.label, locale).trim(),
      phones: (group.phones ?? []).map((phone) => phone.trim()).filter(Boolean),
    }))
    .filter((group) => group.phones.length > 0);

  const plain = (settings.phones ?? []).map((phone) => phone.trim()).filter(Boolean);
  if (plain.length > 0) groups.push({ id: "phones", label: "", phones: plain });
  return groups;
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
