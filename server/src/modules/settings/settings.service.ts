import { SiteSetting } from '../../shared/database/models';

const emptyLocalized = { en: '', ru: '', am: '' };

type Localized = { en: string; ru: string; am: string };

type ShowroomValue = {
  id: string;
  name: string;
  address: string;
  hours: string;
  phone?: string;
  mapEmbedUrl?: string;
};

type PhoneGroupValue = {
  id: string;
  label: Localized;
  phones: string[];
};

const DEFAULT_CONTACT = {
  title: { ...emptyLocalized },
  subtitle: { ...emptyLocalized },
  phones: [] as string[],
  phoneGroups: [] as PhoneGroupValue[],
  emails: [] as string[],
  address: { ...emptyLocalized },
  hours: { ...emptyLocalized },
  socials: [] as Array<{ id: string; label: string; href: string }>,
  showrooms: [] as ShowroomValue[],
  mapEmbedUrl: '',
};

const DEFAULT_HERO_IMAGES = [
  'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=2400&q=80',
];

type ContactValue = typeof DEFAULT_CONTACT & Record<string, unknown>;

type HeroValue = {
  images: string[];
  image: string;
};

function parseSettingValue(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return {};
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function asLocalized(value: unknown): Localized {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const raw = value as Record<string, unknown>;
    return {
      en: typeof raw.en === 'string' ? raw.en : '',
      ru: typeof raw.ru === 'string' ? raw.ru : '',
      am: typeof raw.am === 'string' ? raw.am : '',
    };
  }
  if (typeof value === 'string') {
    return { en: value, ru: value, am: value };
  }
  return { ...emptyLocalized };
}

function normalizeShowrooms(value: unknown): ShowroomValue[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const raw = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const id = typeof raw.id === 'string' && raw.id ? raw.id : `room-${index}`;
    return {
      id,
      name: typeof raw.name === 'string' ? raw.name : '',
      address: typeof raw.address === 'string' ? raw.address : '',
      hours: typeof raw.hours === 'string' ? raw.hours : '',
      phone: typeof raw.phone === 'string' ? raw.phone : '',
      mapEmbedUrl: typeof raw.mapEmbedUrl === 'string' ? raw.mapEmbedUrl.trim() : '',
    };
  });
}

/** Labeled phone groups (e.g. Reception, Sales). Drops groups without any number. */
function normalizePhoneGroups(value: unknown): PhoneGroupValue[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      const raw = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const phones = Array.isArray(raw.phones)
        ? raw.phones.filter((p): p is string => typeof p === 'string').map((p) => p.trim()).filter(Boolean)
        : [];
      return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : `phones-${index}`,
        label: asLocalized(raw.label),
        phones,
      };
    })
    .filter((group) => group.phones.length > 0);
}

function normalizeContact(value: Record<string, unknown> | null | undefined): ContactValue {
  const raw = parseSettingValue(value);
  const phones = Array.isArray(raw.phones)
    ? (raw.phones as string[])
    : typeof raw.phone === 'string' && raw.phone
      ? [raw.phone]
      : [];
  const emails = Array.isArray(raw.emails)
    ? (raw.emails as string[])
    : typeof raw.email === 'string' && raw.email
      ? [raw.email]
      : [];
  const address = asLocalized(raw.address);
  const hoursSource =
    raw.hours && typeof raw.hours === 'object'
      ? raw.hours
      : raw.workingHours && typeof raw.workingHours === 'object'
        ? raw.workingHours
        : emptyLocalized;
  const hours = asLocalized(hoursSource);
  const mapEmbedUrl =
    typeof raw.mapEmbedUrl === 'string'
      ? raw.mapEmbedUrl.trim()
      : typeof raw.mapUrl === 'string'
        ? raw.mapUrl.trim()
        : '';

  return {
    title: asLocalized(raw.title),
    subtitle: asLocalized(raw.subtitle),
    phones,
    phoneGroups: normalizePhoneGroups(raw.phoneGroups),
    emails,
    address,
    hours,
    socials: Array.isArray(raw.socials) ? (raw.socials as ContactValue['socials']) : [],
    showrooms: normalizeShowrooms(raw.showrooms),
    mapEmbedUrl,
  };
}

function normalizeHero(value: Record<string, unknown> | null | undefined): HeroValue {
  const raw = parseSettingValue(value);
  const fromArray = Array.isArray(raw.images)
    ? raw.images
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  const fromSingle = typeof raw.image === 'string' ? raw.image.trim() : '';
  const images =
    fromArray.length > 0
      ? fromArray
      : fromSingle
        ? [fromSingle]
        : [...DEFAULT_HERO_IMAGES];

  return {
    images,
    image: images[0],
  };
}

async function upsertSetting(key: string, value: Record<string, unknown>) {
  const existing = await SiteSetting.findByPk(key);
  if (existing) {
    await existing.update({ settingValue: value });
    return existing.settingValue;
  }
  const created = await SiteSetting.create({ settingKey: key, settingValue: value });
  return created.settingValue;
}

export class SettingsService {
  async getContact() {
    const row = await SiteSetting.findByPk('contact');
    return normalizeContact(row?.settingValue);
  }

  async updateContact(value: Record<string, unknown>) {
    const normalized = normalizeContact(value);
    await upsertSetting('contact', normalized);
    return this.getContact();
  }

  async getHero() {
    const row = await SiteSetting.findByPk('hero');
    return normalizeHero(row?.settingValue);
  }

  async updateHero(value: Record<string, unknown>) {
    const normalized = normalizeHero(value);
    await upsertSetting('hero', normalized);
    return this.getHero();
  }
}

export const settingsService = new SettingsService();
