import trusteesMasterRaw from "@/data/trustees-master.json";

export interface TrusteeMasterItem {
  id: string;
  type: "TRUSTEE" | "ROOM_DONOR";
  trusteeNo: string;
  roomNo: string;
  surname: string;
  nameEn: string;
  nameGu: string;
  phone: string;
  isMukhya: boolean;
  searchKey: string;
}

export type TrusteeDiscountType = "TRUSTEE_SELF" | "TRUSTEE_REF" | "ROOM_DONOR";

export interface TrusteeRefMeta {
  trusteeId: string;
  trusteeName: string;
  trusteeNo?: string;
  roomNo?: string;
  isMukhya?: boolean;
  discountType: TrusteeDiscountType;
}

export const TRUSTEE_MASTER_LIST: TrusteeMasterItem[] =
  trusteesMasterRaw as TrusteeMasterItem[];

export const TRUSTEE_REF_ANNUAL_LIMIT = 3;

const HONORIFIC_PREFIXES = [
  "shri ",
  "smt. ",
  "smt ",
  "શ્રીમતી.",
  "શ્રીમતી ",
  "શ્રીમતિ ",
  "શ્રી ",
];

/**
 * Strips leading "Shri " (5 chars) / "Smt " / "શ્રી " so searching or adding names
 * skips common honorific prefixes cleanly.
 */
export function stripHonorificPrefix(input?: string | null): string {
  let s = String(input || "").trim();
  let changed = true;
  while (changed) {
    changed = false;
    const lower = s.toLowerCase();
    for (const p of HONORIFIC_PREFIXES) {
      if (lower.startsWith(p.toLowerCase())) {
        s = s.slice(p.length).trim();
        changed = true;
        break;
      }
    }
  }
  return s;
}

/**
 * Fast multi-token search across trustees & room donors, skipping "Shri " / "શ્રી ".
 */
export function searchTrustees(
  list: TrusteeMasterItem[],
  query: string,
  filterType: "ALL" | "TRUSTEE" | "MUKHYA" | "ROOM_DONOR" = "ALL"
): TrusteeMasterItem[] {
  const cleanedQuery = stripHonorificPrefix(query).toLowerCase();
  const tokens = cleanedQuery.split(/\s+/).filter(Boolean);

  return list.filter((item) => {
    if (filterType === "TRUSTEE" && item.type !== "TRUSTEE") return false;
    if (filterType === "MUKHYA" && !item.isMukhya) return false;
    if (filterType === "ROOM_DONOR" && item.type !== "ROOM_DONOR") return false;
    if (tokens.length === 0) return true;
    return tokens.every((tok) => item.searchKey.includes(tok));
  });
}

export function getTrusteeDisplayName(item: TrusteeMasterItem): string {
  const cleanEn = stripHonorificPrefix(item.nameEn);
  const cleanGu = stripHonorificPrefix(item.nameGu);
  if (cleanEn && cleanGu) return `${cleanEn} (${cleanGu})`;
  return cleanGu || cleanEn || item.nameGu || item.nameEn;
}

export function parseTrusteeRefFromNotes(notes?: string | null): TrusteeRefMeta | null {
  if (!notes) return null;
  const match = String(notes).match(/<!--TRUSTEE_REF:([\s\S]*?)-->/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && parsed.trusteeId) {
      return parsed as TrusteeRefMeta;
    }
  } catch {
    // Ignore malformed tag
  }
  return null;
}

export function setTrusteeRefInNotes(
  notes: string | null | undefined,
  meta: TrusteeRefMeta | null
): string {
  const base = String(notes || "")
    .replace(/<!--TRUSTEE_REF:[\s\S]*?-->/g, "")
    .trim();
  if (!meta) return base;
  const tag = `<!--TRUSTEE_REF:${JSON.stringify(meta)}-->`;
  return base ? `${base}\n${tag}` : tag;
}

export function classifyDiscountCategory(
  discountCode?: string | null,
  discountLabel?: string | null,
  trusteeMeta?: TrusteeRefMeta | null
): TrusteeDiscountType | "OTHER" {
  if (trusteeMeta?.discountType) return trusteeMeta.discountType;
  const combined = `${discountCode || ""} ${discountLabel || ""}`.toUpperCase();
  if (
    combined.includes("REF") ||
    combined.includes("REFERENCE") ||
    combined.includes("ભલામણ")
  ) {
    return "TRUSTEE_REF";
  }
  if (combined.includes("DONOR") || combined.includes("દાતા")) {
    return "ROOM_DONOR";
  }
  if (combined.includes("TRUSTEE") || combined.includes("ટ્રસ્ટી")) {
    return "TRUSTEE_SELF";
  }
  return "OTHER";
}

export interface TrusteeUsageEvent {
  partyKey: string;
  partyName: string;
  customerPhone: string;
  year: number;
  dateStr: string;
  bookingNumber: string;
  bookingIds: string[];
  discountAmount: number;
  discountType: TrusteeDiscountType;
  facilityNames: string[];
}

export interface TrusteeYearlyUsage {
  refEvents: TrusteeUsageEvent[];
  selfEvents: TrusteeUsageEvent[];
  donorEvents: TrusteeUsageEvent[];
}

/**
 * Computes annual usage per trustee, counting each distinct Party Event once per year
 * (so a multi-room/multi-day wedding under 1 Trustee Reference counts as 1 of 3 allowed).
 */
export function computeTrusteeUsageMap(
  bookings: any[],
  excludeBookingIds: string[] = []
): Record<string, Record<number, TrusteeYearlyUsage>> {
  const excludeSet = new Set(excludeBookingIds);
  const result: Record<string, Record<number, TrusteeYearlyUsage>> = {};
  const seenEventKeys = new Map<string, TrusteeUsageEvent>();

  for (const b of bookings || []) {
    if (!b || b.status === "CANCELLED") continue;
    if (excludeSet.has(b.id)) continue;

    const meta = parseTrusteeRefFromNotes(b.notes);
    if (!meta || !meta.trusteeId) continue;

    const dt = new Date(b.startDate);
    const year = !isNaN(dt.getTime()) ? dt.getFullYear() : new Date().getFullYear();
    const dateStr = !isNaN(dt.getTime()) ? dt.toISOString().split("T")[0] : "";

    const normName = String(b.customerName || "").trim().toLowerCase();
    const normPhone = String(b.customerPhone || "").replace(/\D/g, "").slice(-10);
    const partyKey = `${normName}__${normPhone}__${year}`;
    const eventDedupeKey = `${meta.trusteeId}__${meta.discountType}__${partyKey}`;

    if (!result[meta.trusteeId]) result[meta.trusteeId] = {};
    if (!result[meta.trusteeId][year]) {
      result[meta.trusteeId][year] = {
        refEvents: [],
        selfEvents: [],
        donorEvents: [],
      };
    }

    const facName = b.facility?.name || "";
    const existing = seenEventKeys.get(eventDedupeKey);
    if (existing) {
      existing.bookingIds.push(b.id);
      existing.discountAmount += Number(b.discountAmount || 0);
      if (facName && !existing.facilityNames.includes(facName)) {
        existing.facilityNames.push(facName);
      }
      continue;
    }

    const evt: TrusteeUsageEvent = {
      partyKey,
      partyName: b.customerName || "-",
      customerPhone: b.customerPhone || "",
      year,
      dateStr,
      bookingNumber: b.bookingNumber || "",
      bookingIds: [b.id],
      discountAmount: Number(b.discountAmount || 0),
      discountType: meta.discountType,
      facilityNames: facName ? [facName] : [],
    };
    seenEventKeys.set(eventDedupeKey, evt);

    if (meta.discountType === "TRUSTEE_REF") {
      result[meta.trusteeId][year].refEvents.push(evt);
    } else if (meta.discountType === "TRUSTEE_SELF") {
      result[meta.trusteeId][year].selfEvents.push(evt);
    } else if (meta.discountType === "ROOM_DONOR") {
      result[meta.trusteeId][year].donorEvents.push(evt);
    }
  }

  return result;
}

export function checkTrusteeRefLimit(
  bookings: any[],
  trusteeId: string,
  year: number,
  excludeBookingIds: string[] = []
): {
  allowed: boolean;
  usedCount: number;
  limit: number;
  remaining: number;
  usedEvents: TrusteeUsageEvent[];
} {
  const usageMap = computeTrusteeUsageMap(bookings, excludeBookingIds);
  const usedEvents = usageMap[trusteeId]?.[year]?.refEvents || [];
  const usedCount = usedEvents.length;
  return {
    allowed: usedCount < TRUSTEE_REF_ANNUAL_LIMIT,
    usedCount,
    limit: TRUSTEE_REF_ANNUAL_LIMIT,
    remaining: Math.max(0, TRUSTEE_REF_ANNUAL_LIMIT - usedCount),
    usedEvents,
  };
}
