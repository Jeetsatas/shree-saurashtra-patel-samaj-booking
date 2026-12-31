/**
 * Utility functions for booking slots and flexible timings management.
 * Supported 2 primary timing modes:
 *  1. Whole Day / 24 Hours:
 *     - Check-in: 09:00 AM (Booking day)
 *     - Check-out: 08:00 AM (Next day morning)
 *     - Example: 24 Nov Whole Day is booked from 09:00 AM 24 Nov to 08:00 AM 25 Nov.
 *  2. Custom Timings:
 *     - Specific hourly slot (e.g. 12:00 PM - 02:00 PM, 03:00 PM - 04:00 PM)
 */

export interface TimeRange {
  start: number; // minutes from midnight of day 1 (09:00 AM = 540)
  end: number;   // minutes (next day 08:00 AM = 1440 + 480 = 1920)
  label: string;
}

export const WHOLE_DAY_SLOT_LABEL = "Whole Day (09:00 AM - 08:00 AM Next Day)";
export const WHOLE_DAY_SLOT_GUJARATI = "Whole Day / 24 Hours (આખો દિવસ: 09:00 AM થી બીજા દિવસે 08:00 AM ચેકઆઉટ)";

export const AM_HOURS = [
  "12:00 AM", "12:30 AM", "01:00 AM", "01:30 AM", "02:00 AM", "02:30 AM",
  "03:00 AM", "03:30 AM", "04:00 AM", "04:30 AM", "05:00 AM", "05:30 AM",
  "06:00 AM", "06:30 AM", "07:00 AM", "07:30 AM", "08:00 AM", "08:30 AM",
  "09:00 AM", "09:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM"
];

export const PM_HOURS = [
  "12:00 PM", "12:30 PM", "01:00 PM", "01:30 PM", "02:00 PM", "02:30 PM",
  "03:00 PM", "03:30 PM", "04:00 PM", "04:30 PM", "05:00 PM", "05:30 PM",
  "06:00 PM", "06:30 PM", "07:00 PM", "07:30 PM", "08:00 PM", "08:30 PM",
  "09:00 PM", "09:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM"
];

export const STANDARD_HOURS = [...AM_HOURS, ...PM_HOURS];

export const TIMING_PRESETS = [
  { label: "01:00 AM - 02:00 PM (13 કલાક - સવાર)", from: "01:00 AM", to: "02:00 PM" },
  { label: "03:00 PM - 12:00 AM (9 કલાક - સાંજ)", from: "03:00 PM", to: "12:00 AM" },
  { label: "12:00 PM - 02:00 PM (2 કલાક)", from: "12:00 PM", to: "02:00 PM" },
  { label: "04:00 PM - 07:00 PM (3 કલાક)", from: "04:00 PM", to: "07:00 PM" },
  { label: "07:00 PM - 10:00 PM (3 કલાક)", from: "07:00 PM", to: "10:00 PM" },
  { label: "09:00 AM - 01:00 PM (4 કલાક)", from: "09:00 AM", to: "01:00 PM" },
];

export function parseTimeToMinutes(str: string, defaultMeridiem: "AM" | "PM" = "AM"): number | null {
  if (!str) return null;
  const match = str.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;
  let h = parseInt(match[1], 10);
  const m = match[2] ? parseInt(match[2], 10) : 0;
  let meridiem = match[3] ? (match[3].toUpperCase() as "AM" | "PM") : defaultMeridiem;

  if (meridiem === "PM" && h < 12) h += 12;
  if (meridiem === "AM" && h === 12) h = 0;
  return h * 60 + m;
}

/**
 * Check whether a slot string represents a full day booking.
 */
export function isFullDaySlot(slot: string | null | undefined): boolean {
  if (!slot) return true;
  const s = slot.toUpperCase().trim();
  return (
    s.includes("WHOLE") ||
    s.includes("FULL") ||
    s.includes("આખો દિવસ") ||
    s.includes("24 HOUR") ||
    s.includes("NIGHT_STAY") ||
    s.includes("NEXT DAY")
  );
}

/**
 * Parses date string or Date object into year, month (0-indexed), and day safely.
 * Avoids any timezone shift bugs across servers and clients.
 */
export function parseDateComponents(dateInput: string | Date): { y: number; m: number; d: number } {
  if (dateInput instanceof Date) {
    return {
      y: dateInput.getFullYear(),
      m: dateInput.getMonth(),
      d: dateInput.getDate(),
    };
  }
  const str = String(dateInput).split("T")[0];
  const parts = str.split("-");
  if (parts.length >= 3) {
    return {
      y: parseInt(parts[0], 10),
      m: parseInt(parts[1], 10) - 1,
      d: parseInt(parts[2], 10),
    };
  }
  const d = new Date(dateInput);
  return {
    y: d.getFullYear(),
    m: d.getMonth(),
    d: d.getDate(),
  };
}

/**
 * Returns exact start Date and end Date for any booking.
 * - Whole Day: Check-in 09:00 AM on booking day, check-out 08:00 AM on next day morning.
 * - Custom Timing: Exact start and end timestamps on the date.
 */
export function getBookingExactTimeRange(
  dateInput: string | Date,
  slot: string | null | undefined
): { start: Date; end: Date } {
  const { y, m, d } = parseDateComponents(dateInput);

  if (isFullDaySlot(slot)) {
    // 09:00 AM on booking day -> 08:00 AM next day
    const start = new Date(y, m, d, 9, 0, 0, 0);
    const end = new Date(y, m, d + 1, 8, 0, 0, 0);
    return { start, end };
  }

  // Custom timing, e.g. "12:00 PM - 02:00 PM"
  const rangeMatch = String(slot || "").match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to|–|—)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );

  if (rangeMatch) {
    const startPart = rangeMatch[1].trim();
    const endPart = rangeMatch[2].trim();
    const endHasPm = /pm/i.test(endPart);
    const startHasMeridiem = /am|pm/i.test(startPart);

    let defaultStartMeridiem: "AM" | "PM" = "AM";
    if (!startHasMeridiem && endHasPm) {
      const h = parseInt(startPart, 10);
      defaultStartMeridiem = h === 12 || h < 7 ? "PM" : "AM";
    }

    const startMin = parseTimeToMinutes(startPart, defaultStartMeridiem);
    const endMin = parseTimeToMinutes(endPart, endHasPm ? "PM" : "AM");

    if (startMin !== null && endMin !== null) {
      const start = new Date(y, m, d, Math.floor(startMin / 60), startMin % 60, 0, 0);
      let endDay = d;
      if (endMin <= startMin) endDay += 1;
      const end = new Date(y, m, endDay, Math.floor(endMin / 60), endMin % 60, 0, 0);
      return { start, end };
    }
  }

  // Fallback: Whole Day 09:00 AM to next day 08:00 AM
  return {
    start: new Date(y, m, d, 9, 0, 0, 0),
    end: new Date(y, m, d + 1, 8, 0, 0, 0),
  };
}

/**
 * Universal conflict checker for bookings.
 * Two bookings conflict if and only if their exact date-time ranges overlap:
 *   rangeA.start < rangeB.end AND rangeB.start < rangeA.end.
 *
 * Example:
 *  Booking 1: 24 Nov Whole Day (24 Nov 09:00 AM - 25 Nov 08:00 AM)
 *  Booking 2: 25 Nov Whole Day (25 Nov 09:00 AM - 26 Nov 08:00 AM)
 *  Result: NO CONFLICT! Consecutive whole-day bookings seamlessly chain with 1-hr turnover buffer.
 */
export function doBookingsConflict(
  a: { startDate: string | Date; slot: string | null | undefined },
  b: { startDate: string | Date; slot: string | null | undefined }
): boolean {
  if (!a || !b) return false;
  const rangeA = getBookingExactTimeRange(a.startDate, a.slot);
  const rangeB = getBookingExactTimeRange(b.startDate, b.slot);
  return rangeA.start.getTime() < rangeB.end.getTime() && rangeB.start.getTime() < rangeA.end.getTime();
}

/**
 * Same-day / legacy slot overlap checker.
 */
export function parseSlotTimeRange(slot: string | null | undefined): TimeRange {
  if (isFullDaySlot(slot)) {
    // 09:00 AM (540m) to next day 08:00 AM (1440 + 480 = 1920m)
    return { start: 540, end: 1920, label: WHOLE_DAY_SLOT_LABEL };
  }

  const rangeMatch = String(slot || "").match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to|–|—)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );
  if (rangeMatch) {
    const startPart = rangeMatch[1].trim();
    const endPart = rangeMatch[2].trim();
    const endHasPm = /pm/i.test(endPart);
    const startHasMeridiem = /am|pm/i.test(startPart);

    let defaultStartMeridiem: "AM" | "PM" = "AM";
    if (!startHasMeridiem && endHasPm) {
      const h = parseInt(startPart, 10);
      defaultStartMeridiem = h === 12 || h < 7 ? "PM" : "AM";
    }

    const startMin = parseTimeToMinutes(startPart, defaultStartMeridiem);
    const endMin = parseTimeToMinutes(endPart, endHasPm ? "PM" : "AM");

    if (startMin !== null && endMin !== null) {
      let finalEnd = endMin;
      if (finalEnd <= startMin) {
        finalEnd += 1440;
      }
      return { start: startMin, end: finalEnd, label: `${startPart} - ${endPart}` };
    }
  }

  return { start: 540, end: 1920, label: slot || WHOLE_DAY_SLOT_LABEL };
}

export function doSlotsOverlap(
  slotA: string | null | undefined,
  slotB: string | null | undefined
): boolean {
  if (isFullDaySlot(slotA) || isFullDaySlot(slotB)) {
    return true;
  }
  const rA = parseSlotTimeRange(slotA);
  const rB = parseSlotTimeRange(slotB);
  return Math.max(rA.start, rB.start) < Math.min(rA.end, rB.end);
}

/**
 * Returns clean human-readable slot display label.
 */
export function formatSlotLabel(slot: string | null | undefined): string {
  if (!slot || isFullDaySlot(slot)) {
    return WHOLE_DAY_SLOT_LABEL;
  }
  return slot.trim();
}

export type SlotPeriodKey = "MORNING" | "AFTERNOON" | "NIGHT";

export interface SlotPeriodInfo {
  periodKey: SlotPeriodKey;
  order: number; // 1: Morning, 2: Noon/Afternoon, 3: Night/Late Night
  periodLabelGu: string; // "🌅 સવાર (Morning)" / "☀️ બપોર (Afternoon)" / "🌙 સાંજ-રાત્રિ (Night)"
  periodName: string; // "સવાર" / "બપોર" / "સાંજ / રાત્રિ"
  badgeClass: string;
  dotColor: string;
  startMinutes: number;
  isWholeDay: boolean;
}

/**
 * Returns the start time of any slot in minutes from 00:00.
 * Whole Day check-in is 09:00 AM (540m).
 * Midnight to 05:00 AM is sorted as late night (1440+m).
 */
export function getSlotStartMinutes(slot: string | null | undefined): number {
  if (!slot || isFullDaySlot(slot)) {
    return 540; // 09:00 AM (Whole Day check-in is Morning 09:00 AM)
  }

  const s = String(slot).trim();
  const rangeMatch = s.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to|–|—)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );

  if (rangeMatch) {
    const startPart = rangeMatch[1].trim();
    const endPart = rangeMatch[2].trim();
    const endHasPm = /pm/i.test(endPart);
    const startHasMeridiem = /am|pm/i.test(startPart);

    let defaultStartMeridiem: "AM" | "PM" = "AM";
    if (!startHasMeridiem && endHasPm) {
      const h = parseInt(startPart, 10);
      defaultStartMeridiem = h === 12 || h < 7 ? "PM" : "AM";
    }

    const startMin = parseTimeToMinutes(startPart, defaultStartMeridiem);
    if (startMin !== null) {
      // Midnight to 04:59 AM is late night, sort after evening (1440+)
      if (startMin < 300) {
        return 1440 + startMin;
      }
      return startMin;
    }
  }

  const upper = s.toUpperCase();
  if (upper.includes("DAY_TIME") || upper.includes("MORNING")) return 360; // 06:00 AM
  if (upper.includes("AFTERNOON") || upper.includes("NOON")) return 720; // 12:00 PM
  if (upper.includes("NIGHT_TIME") || upper.includes("EVENING")) return 1080; // 06:00 PM
  if (upper.includes("NIGHT_HOLD") || upper.includes("DAY_REST")) return 1260; // 09:00 PM

  return 540;
}

export function getSlotPeriodInfo(slot: string | null | undefined): SlotPeriodInfo {
  const isWhole = isFullDaySlot(slot);
  if (isWhole) {
    return {
      periodKey: "MORNING",
      order: 1,
      periodLabelGu: "🌅 સવાર / આખો દિવસ (Morning / Whole Day)",
      periodName: "સવાર / આખો દિવસ",
      badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
      dotColor: "#d97706",
      startMinutes: 540,
      isWholeDay: true,
    };
  }

  const min = getSlotStartMinutes(slot);
  // Morning: 05:00 AM to 11:59 AM (300 to 719 min)
  if (min >= 300 && min < 720) {
    return {
      periodKey: "MORNING",
      order: 1,
      periodLabelGu: "🌅 સવાર (Morning Slot)",
      periodName: "સવાર",
      badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
      dotColor: "#d97706",
      startMinutes: min,
      isWholeDay: false,
    };
  }

  // Noon & Afternoon: 12:00 PM to 04:59 PM (720 to 1019 min)
  if (min >= 720 && min < 1020) {
    return {
      periodKey: "AFTERNOON",
      order: 2,
      periodLabelGu: "☀️ બપોર (Noon/Afternoon)",
      periodName: "બપોર",
      badgeClass: "bg-sky-100 text-sky-900 border-sky-300",
      dotColor: "#0284c7",
      startMinutes: min,
      isWholeDay: false,
    };
  }

  // Night & Late Night: 05:00 PM onwards (>= 1020 min)
  return {
    periodKey: "NIGHT",
    order: 3,
    periodLabelGu: "🌙 સાંજ / રાત્રિ (Night Slot)",
    periodName: "સાંજ / રાત્રિ",
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
    dotColor: "#6366f1",
    startMinutes: min,
    isWholeDay: false,
  };
}

/**
 * Sorts bookings chronologically from morning to night.
 */
export function sortBookingsFromMorningToNight(bookings: any[]): any[] {
  if (!bookings || bookings.length <= 1) return bookings || [];
  return [...bookings].sort((a, b) => getSlotStartMinutes(a.slot) - getSlotStartMinutes(b.slot));
}

/**
 * Checks whether a facility represents the Ground Floor Hall.
 */
export function isGroundFloorHall(
  facility?: { code?: string | null; name?: string | null } | null
): boolean {
  if (!facility) return false;
  const code = (facility.code || "").toUpperCase();
  const name = (facility.name || "").toLowerCase();
  return (
    code === "HALL-GROUND-FLOOR" ||
    code === "RESOURCE_HALL_GROUND" ||
    name.includes("ground floor") ||
    name.includes("ગ્રાઉન્ડ ફ્લોર")
  );
}

/**
 * Returns whether a Ground Floor Hall booking has AC or Non-AC selected.
 * Returns null if the booking is not for the Ground Floor Hall.
 */
export function getBookingGroundHallOption(b?: {
  facility?: { code?: string | null; name?: string | null } | null;
  facilityCode?: string | null;
  facilityName?: string | null;
  notes?: string | null;
  selectedServices?: string | null;
} | null): "AC" | "NON_AC" | null {
  if (!b) return null;
  const facCode = b.facility?.code || b.facilityCode;
  const facName = b.facility?.name || b.facilityName;
  const isGround = isGroundFloorHall({ code: facCode, name: facName });
  if (!isGround) return null;

  const notes = b.notes || "";
  const servStr = b.selectedServices || "";
  if (
    notes.includes("[Ground Floor Hall: AC]") ||
    notes.includes("Ground Floor Hall: AC") ||
    notes.includes("Ground Floor Hall (AC)") ||
    servStr.includes("HALL_OPTION_AC") ||
    servStr.includes("Ground Floor Hall (AC)")
  ) {
    return "AC";
  }
  return "NON_AC";
}

export interface JamaEntry {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  category?: "ADVANCE" | "DEPOSIT" | "DECORATION"; // Advance/Rent payment vs Deposit payment vs Decoration Charge
  method?: string; // CASH_AT_OFFICE | UPI_BANK_TRANSFER | CHEQUE | ONLINE
  refNo?: string;
  notes?: string;
  createdAt?: string;
}

export interface CancellationRecord {
  type: "FULL_REFUND" | "DEDUCTIBLE_REFUND";
  deductionAmount: number;
  refundAmount: number;
  totalPaidBefore: number;
  date: string; // YYYY-MM-DD
  remarks: string;
  performedBy?: string;
  createdAt?: string;
}

export function parseCancellationRecord(notesText?: string | null): CancellationRecord | null {
  if (!notesText) return null;
  const match = String(notesText).match(/<!--CANCELLATION_RECORD:([\s\S]*?)-->/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === "object") {
      return parsed as CancellationRecord;
    }
  } catch {
    // Ignore malformed tag
  }
  return null;
}

export function setCancellationRecordInNotes(
  notesText: string | null | undefined,
  record: CancellationRecord | null
): string {
  const base = String(notesText || "")
    .replace(/<!--CANCELLATION_RECORD:[\s\S]*?-->/g, "")
    .trim();
  if (!record) return base;
  const tag = `<!--CANCELLATION_RECORD:${JSON.stringify(record)}-->`;
  return base ? `${base}\n${tag}` : tag;
}

export type DepositStatus =
  | "HELD"
  | "REFUNDED"
  | "PARTIAL_DEDUCT_REFUND"
  | "FORFEITED_TO_INCOME"
  | "REVERSED_REFUND";

export interface DepositLedgerEntry {
  id: string;
  type: "COLLECTED" | "REFUND" | "PARTIAL_DEDUCT" | "ADD_TO_INCOME" | "REVERSE_TO_REFUND" | "RESET";
  status: DepositStatus;
  amount: number;
  deductedAmount?: number;
  refundedAmount?: number;
  deductionReason?: string;
  date: string; // YYYY-MM-DD
  paymentMode?: string; // CASH_AT_OFFICE | UPI_BANK_TRANSFER | CHEQUE
  refNo?: string;
  notes?: string;
  reverseRemark?: string; // Explicit remark for reverse entry
  performedByName?: string;
  createdAt: string;
}

export interface DepositRecord {
  status: DepositStatus;
  originalDeposit: number;
  refundedAmount: number;
  incomeRecognized: number;
  lastUpdatedDate: string;
  lastActionNote?: string;
  lastReverseRemark?: string; // Latest reverse entry remark
  history: DepositLedgerEntry[];
}

export function parseJamaEntries(notesText?: string | null): JamaEntry[] {
  if (!notesText) return [];
  const match = notesText.match(/<!--JAMA_ENTRIES:([\s\S]*?)-->/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[1]);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setJamaEntriesInNotes(
  notesText: string | null | undefined,
  entries: JamaEntry[]
): string {
  const current = (notesText || "").replace(/<!--JAMA_ENTRIES:[\s\S]*?-->/g, "").trim();
  if (!entries || entries.length === 0) return current;
  const tag = `<!--JAMA_ENTRIES:${JSON.stringify(entries)}-->`;
  return current ? `${current}\n${tag}` : tag;
}

export function parseDepositRecord(notesText?: string | null): DepositRecord | null {
  if (!notesText) return null;
  const match = notesText.match(/<!--DEPOSIT_RECORD:([\s\S]*?)-->/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function setDepositRecordInNotes(
  notesText: string | null | undefined,
  record: DepositRecord | null
): string {
  const current = (notesText || "").replace(/<!--DEPOSIT_RECORD:[\s\S]*?-->/g, "").trim();
  if (!record) return current;
  const tag = `<!--DEPOSIT_RECORD:${JSON.stringify(record)}-->`;
  return current ? `${current}\n${tag}` : tag;
}

export interface DecorationChargeRecord {
  label: string;
  amount: number;
}

export function parseDecorationCharge(notesText?: string | null): DecorationChargeRecord | null {
  if (!notesText) return null;
  const match = String(notesText).match(/<!--DECORATION_CHARGE:([\s\S]*?)-->/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === "object" && Number(parsed.amount || 0) > 0) {
      return {
        label: String(parsed.label || "Included decoration charges").trim() || "Included decoration charges",
        amount: Math.max(0, Number(parsed.amount || 0)),
      };
    }
  } catch {
    // Ignore malformed tag
  }
  return null;
}

export function setDecorationChargeInNotes(
  notesText: string | null | undefined,
  record: DecorationChargeRecord | null
): string {
  const current = String(notesText || "")
    .replace(/<!--DECORATION_CHARGE:[\s\S]*?-->/g, "")
    .trim();
  if (!record || Number(record.amount || 0) <= 0) return current;
  const payload: DecorationChargeRecord = {
    label: String(record.label || "Included decoration charges").trim() || "Included decoration charges",
    amount: Math.max(0, Number(record.amount || 0)),
  };
  const tag = `<!--DECORATION_CHARGE:${JSON.stringify(payload)}-->`;
  return current ? `${current}\n${tag}` : tag;
}

export interface ExtraChargeRecord {
  label: string;
  amount: number;
}

export function parseExtraChargeItems(notesText?: string | null): ExtraChargeRecord[] {
  if (!notesText) return [];
  const match = String(notesText).match(/<!--EXTRA_CHARGE:([\s\S]*?)-->/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[1]);
    const rawList = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.items)
        ? parsed.items
        : parsed && typeof parsed === "object"
          ? [parsed]
          : [];
    return rawList
      .filter((it: any) => it && Number(it.amount || 0) > 0)
      .map((it: any) => ({
        label: String(it.label || "Extra").trim() || "Extra",
        amount: Math.max(0, Number(it.amount || 0)),
      }));
  } catch {
    return [];
  }
}

export function parseExtraCharge(notesText?: string | null): ExtraChargeRecord | null {
  const items = parseExtraChargeItems(notesText);
  if (items.length === 0) return null;
  return {
    label: items.map((i) => i.label).join(", "),
    amount: items.reduce((s, i) => s + i.amount, 0),
  };
}

export function setExtraChargeItemsInNotes(
  notesText: string | null | undefined,
  items: ExtraChargeRecord[] | null
): string {
  const current = String(notesText || "")
    .replace(/<!--EXTRA_CHARGE:[\s\S]*?-->/g, "")
    .trim();
  const valid = (items || [])
    .filter((it) => it && Number(it.amount || 0) > 0)
    .map((it) => ({
      label: String(it.label || "Extra").trim() || "Extra",
      amount: Math.max(0, Number(it.amount || 0)),
    }));
  if (valid.length === 0) return current;
  const payload = valid.length === 1 ? valid[0] : { items: valid };
  const tag = `<!--EXTRA_CHARGE:${JSON.stringify(payload)}-->`;
  return current ? `${current}\n${tag}` : tag;
}

export function setExtraChargeInNotes(
  notesText: string | null | undefined,
  record: ExtraChargeRecord | null
): string {
  return setExtraChargeItemsInNotes(notesText, record ? [record] : null);
}

export function updateBookingNotesWithTags(
  currentNotes: string | null | undefined,
  updates: {
    jamaEntries?: JamaEntry[];
    depositRecord?: DepositRecord | null;
    decorationCharge?: DecorationChargeRecord | null;
    extraCharge?: ExtraChargeRecord | null;
    plainNotes?: string;
  }
): string {
  let base = currentNotes || "";

  // Extract or update plain notes & ground floor hall option tag
  if (updates.plainNotes !== undefined) {
    const gfMatch = base.match(/\[Ground Floor Hall: (?:AC|Non-AC)\]/);
    const hasSuppDeco = /<!--SUPP_DECORATION:true-->/.test(base);
    base = updates.plainNotes
      .replace(/<!--JAMA_ENTRIES:[\s\S]*?-->/g, "")
      .replace(/<!--DEPOSIT_RECORD:[\s\S]*?-->/g, "")
      .replace(/<!--DECORATION_CHARGE:[\s\S]*?-->/g, "")
      .replace(/<!--EXTRA_CHARGE:[\s\S]*?-->/g, "")
      .replace(/<!--SUPP_DECORATION:true-->/g, "")
      .trim();
    if (gfMatch && !base.includes(gfMatch[0])) {
      base = `${base}\n${gfMatch[0]}`.trim();
    }
    if (hasSuppDeco) {
      base = `${base}\n<!--SUPP_DECORATION:true-->`.trim();
    }
  } else {
    // Keep current plain notes by stripping tag metadata
    const hasSuppDeco = /<!--SUPP_DECORATION:true-->/.test(base);
    base = base
      .replace(/<!--JAMA_ENTRIES:[\s\S]*?-->/g, "")
      .replace(/<!--DEPOSIT_RECORD:[\s\S]*?-->/g, "")
      .replace(/<!--DECORATION_CHARGE:[\s\S]*?-->/g, "")
      .replace(/<!--EXTRA_CHARGE:[\s\S]*?-->/g, "")
      .replace(/<!--SUPP_DECORATION:true-->/g, "")
      .trim();
    if (hasSuppDeco) {
      base = `${base}\n<!--SUPP_DECORATION:true-->`.trim();
    }
  }

  // Handle Jama entries
  let jamaList = updates.jamaEntries;
  if (jamaList === undefined) {
    jamaList = parseJamaEntries(currentNotes);
  }
  if (jamaList && jamaList.length > 0) {
    base = `${base}\n<!--JAMA_ENTRIES:${JSON.stringify(jamaList)}-->`.trim();
  }

  // Handle Deposit record
  let depRec = updates.depositRecord;
  if (depRec === undefined) {
    depRec = parseDepositRecord(currentNotes);
  }
  if (depRec) {
    base = `${base}\n<!--DEPOSIT_RECORD:${JSON.stringify(depRec)}-->`.trim();
  }

  let decoRec = updates.decorationCharge;
  if (decoRec === undefined) {
    decoRec = parseDecorationCharge(currentNotes);
  }
  if (decoRec && decoRec.amount > 0) {
    base = `${base}\n<!--DECORATION_CHARGE:${JSON.stringify(decoRec)}-->`.trim();
  }

  let extraRec = updates.extraCharge;
  if (extraRec !== undefined) {
    if (extraRec && extraRec.amount > 0) {
      base = `${base}\n<!--EXTRA_CHARGE:${JSON.stringify(extraRec)}-->`.trim();
    }
  } else {
    const existingExtraItems = parseExtraChargeItems(currentNotes);
    if (existingExtraItems.length > 0) {
      const payload = existingExtraItems.length === 1 ? existingExtraItems[0] : { items: existingExtraItems };
      base = `${base}\n<!--EXTRA_CHARGE:${JSON.stringify(payload)}-->`.trim();
    }
  }

  return base;
}

export function isSupplementaryDecorationBooking(booking?: { notes?: string | null } | null): boolean {
  return String(booking?.notes || "").includes("<!--SUPP_DECORATION:true-->");
}

export function getCleanNotesWithoutTags(notesText?: string | null): string {
  if (!notesText) return "";
  return notesText
    .replace(/<!--JAMA_ENTRIES:[\s\S]*?-->/g, "")
    .replace(/<!--DEPOSIT_RECORD:[\s\S]*?-->/g, "")
    .replace(/<!--DECORATION_CHARGE:[\s\S]*?-->/g, "")
    .replace(/<!--EXTRA_CHARGE:[\s\S]*?-->/g, "")
    .replace(/<!--TRUSTEE_REF:[\s\S]*?-->/g, "")
    .replace(/<!--CANCELLATION_RECORD:[\s\S]*?-->/g, "")
    .replace(/<!--SUPP_DECORATION:true-->/g, "")
    .replace(/\[Ground Floor Hall: (AC|Non-AC)\]/g, "")
    .trim();
}

export function getBookingDisplayFacilityName(booking?: {
  notes?: string | null;
  facility?: { name?: string | null } | null;
  facilityName?: string | null;
} | null): string {
  if (!booking) return "-";
  const rawNotes = String(booking.notes || "");
  const match = rawNotes.match(/\[Custom Facility:\s*([^\]]+)\]/i);
  if (match && match[1]?.trim()) {
    return match[1].trim();
  }
  return booking.facility?.name || booking.facilityName || "-";
}

export function getDepositStatusInfo(status?: string | null) {
  const s = (status || "HELD").toUpperCase().trim();
  if (s === "REFUNDED") {
    return {
      status: "REFUNDED" as DepositStatus,
      label: "↩️ પાર્ટીને પરત કરેલ (Deposit Refunded)",
      shortLabel: "પરત / રિફંડ",
      badgeClass: "bg-blue-100 text-blue-900 border-blue-300",
      dotColor: "#2563eb",
      description: "કાર્યક્રમ પૂર્ણ થયા બાદ ડિપોઝિટ પાર્ટીને પરત કરી દીધેલ છે (આવક ગણાતી નથી).",
    };
  }
  if (s === "PARTIAL_DEDUCT_REFUND") {
    return {
      status: "PARTIAL_DEDUCT_REFUND" as DepositStatus,
      label: "✂️ આંશિક કપાત + બાકી પરત (Partial Deduct & Refund)",
      shortLabel: "આંશિક કપાત & પરત",
      badgeClass: "bg-teal-100 text-teal-950 border-teal-400 font-black",
      dotColor: "#0d9488",
      description: "ડિપોઝિટમાંથી નુકસાન/વધારાનો ખર્ચ કાપીને બાકીની રકમ પાર્ટીને પરત કરેલ છે.",
    };
  }
  if (s === "FORFEITED_TO_INCOME") {
    return {
      status: "FORFEITED_TO_INCOME" as DepositStatus,
      label: "💰 આવકમાં જમા લીધેલ (Added to Trust Income)",
      shortLabel: "આવકમાં જમા",
      badgeClass: "bg-emerald-100 text-emerald-950 border-emerald-400 font-black",
      dotColor: "#059669",
      description: "પાર્ટીનો કોઈ સંપર્ક કે દાવો ન હોવાથી ડિપોઝિટ ટ્રસ્ટ આવકમાં જમા કરેલ છે.",
    };
  }
  if (s === "REVERSED_REFUND") {
    return {
      status: "REVERSED_REFUND" as DepositStatus,
      label: "🔄 આવકમાંથી રિવર્સ રિફંડ (Reversed from Income & Refunded)",
      shortLabel: "રિવર્સ રિફંડ",
      badgeClass: "bg-purple-100 text-purple-950 border-purple-400 font-black",
      dotColor: "#7c3aed",
      description: "આવકમાંથી રિવર્સ એન્ટ્રી કરીને પાછળથી આવેલ અરજદારને ડિપોઝિટ પરત આપેલ.",
    };
  }
  return {
    status: "HELD" as DepositStatus,
    label: "🛡️ અનામત જમા (Caution Deposit Held)",
    shortLabel: "અનામત ચાલુ",
    badgeClass: "bg-amber-100 text-amber-950 border-amber-300",
    dotColor: "#d97706",
    description: "ડિપોઝિટ ટ્રસ્ટ પાસે સુરક્ષિત અનામત જમા છે.",
  };
}

/**
 * Applicant tariff category: Samaj Member / Trustee (Standard) vs Non-Samaj (+20% surcharge)
 */
export type ApplicantCategory = "SAMAJ" | "NON_SAMAJ";

export interface RateItemOption {
  id: string;
  label: string;
  gujarati: string;
  samajRate: number;
  nonSamajRate: number;
  description?: string;
}

// 1. Outside Party Plot (બહારનો પાર્ટી પ્લોટ - PLOT-OUTSIDE)
export const PARTY_PLOT_SUB_OPTIONS: RateItemOption[] = [
  {
    id: "WEDDING",
    label: "Wedding (ડેકોરેશન અલગ)",
    gujarati: "લગ્ન માટે (ડેકોરેશન અલગ)",
    samajRate: 51000,
    nonSamajRate: 61200,
    description: "લગ્ન પ્રસંગ (ડેકોરેશન અલગ)",
  },
  {
    id: "FAMILY",
    label: "Family Function (ડેકોરેશન અલગ)",
    gujarati: "પરિવાર ફંક્શન માટે (ડેકોરેશન અલગ)",
    samajRate: 21000,
    nonSamajRate: 25200,
    description: "પારિવારિક પ્રસંગ / સગાઈ વગેરે",
  },
  {
    id: "BESNU",
    label: "Besnu (ડેકોરેશન અલગ)",
    gujarati: "બેસણા માટે (ડેકોરેશન અલગ)",
    samajRate: 11000,
    nonSamajRate: 13200,
    description: "શોક સભા / બેસણું (ડેકોરેશન અલગ)",
  },
  {
    id: "OTHER",
    label: "Other Function (અન્ય પ્રસંગ)",
    gujarati: "અન્ય પ્રસંગ માટે (ડેકોરેશન અલગ)",
    samajRate: 21000,
    nonSamajRate: 25200,
    description: "અન્ય સામાજિક પ્રસંગ",
  },
];

// 2. Multipurpose Hall (મલ્ટીપર્પઝ હોલ - HALL-MULTIPURPOSE)
export const MULTIPURPOSE_HALL_SUB_OPTIONS: RateItemOption[] = [
  {
    id: "WHOLE_DAY",
    label: "આખો દિવસ રસોડા સાથે (ડેકોરેશન અલગ)",
    gujarati: "આખો દિવસ રસોડા સાથે (ડેકોરેશન અલગ)",
    samajRate: 31000,
    nonSamajRate: 37200,
    description: "સવાર થી રાત્રિ આખો દિવસ રસોડા સહિત",
  },
  {
    id: "MORNING",
    label: "સવારે ૬.૦૦ થી બપોરે ૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    gujarati: "સવારે ૬.૦૦ થી બપોરે ૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    samajRate: 21000,
    nonSamajRate: 25200,
    description: "સવારનો સ્લોટ (૦૬:૦૦ AM થી ૦૨:૦૦ PM)",
  },
  {
    id: "AFTERNOON",
    label: "બપોરે ૩.૦૦ થી રાત્રે ૧૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    gujarati: "બપોરે ૩.૦૦ થી રાત્રે ૧૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    samajRate: 21000,
    nonSamajRate: 25200,
    description: "બપોર/સાંજનો સ્લોટ (૦૩:૦૦ PM થી ૧૨:૦૦ Midnight)",
  },
  {
    id: "BESNU_WITH_DECORATION",
    label: "બેસણા માટે (ડેકોરેશન સાથે)",
    gujarati: "બેસણા માટે (ડેકોરેશન સાથે)",
    samajRate: 21000,
    nonSamajRate: 25200,
    description: "શોક સભા / પ્રાર્થના સભા (ડેકોરેશન સાથે)",
  },
];

// 3. Ground Floor Hall (ગ્રાઉન્ડ ફ્લોર હોલ - HALL-GROUND-FLOOR)
export const GROUND_FLOOR_HALL_SUB_OPTIONS: RateItemOption[] = [
  {
    id: "WEDDING_FULL_DAY",
    label: "લગ્ન માટે આખો દિવસ (ડેકોરેશન અલગ)",
    gujarati: "લગ્ન માટે આખો દિવસ (ડેકોરેશન અલગ)",
    samajRate: 150000,
    nonSamajRate: 180000,
    description: "લગ્ન માટે આખો દિવસ સંપૂર્ણ સુવિધા સાથે",
  },
  {
    id: "SLOT_MORNING",
    label: "સવારે ૬.૦૦ થી બપોરે ૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    gujarati: "સવારે ૬.૦૦ થી બપોરે ૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    samajRate: 100000,
    nonSamajRate: 120000,
    description: "સવારનો સ્લોટ (૬:૦૦ AM થી ૨:૦૦ PM)",
  },
  {
    id: "SLOT_AFTERNOON",
    label: "બપોરે ૩.૦૦ થી રાત્રે ૧૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    gujarati: "બપોરે ૩.૦૦ થી રાત્રે ૧૨.૦૦ સુધી (ડેકોરેશન અલગ)",
    samajRate: 100000,
    nonSamajRate: 120000,
    description: "બપોર/રાત્રિનો સ્લોટ (૩:૦૦ PM થી ૧૨:૦૦ Midnight)",
  },
  {
    id: "JAAN_UTARO_4HR",
    label: "જાનના ઉતારા માટે ૪.૦૦ કલાક ગાદલા ખુરશી સાથે",
    gujarati: "જાનના ઉતારા માટે ૪.૦૦ કલાક ગાદલા ખુરશી સાથે",
    samajRate: 11000,
    nonSamajRate: 13200,
    description: "૪ કલાક ઉતારો ગાદલા અને ખુરશી સહિત",
  },
  {
    id: "DINING_FRONT_NON_AC",
    label: "હોલ આગળનો ભાગ નોન એસી (ફક્ત જમણવાર માટે) (ડેકોરેશન અલગ)",
    gujarati: "હોલ આગળનો ભાગ નોન એસી (ફક્ત જમણવાર માટે) (ડેકોરેશન અલગ)",
    samajRate: 25000,
    nonSamajRate: 30000,
    description: "ફક્ત જમણવાર હેતુ માટે આગળનો નોન એસી ભાગ",
  },
  {
    id: "BESNU_AC_INSIDE",
    label: "એસી હોલ (અંદરનો ભાગ) બેસણા માટે (ડેકોરેશન અલગ)",
    gujarati: "એસી હોલ (અંદરનો ભાગ) બેસણા માટે (ડેકોરેશન અલગ)",
    samajRate: 25000,
    nonSamajRate: 30000,
    description: "એસી હોલ અંદરનો ભાગ શોક સભા / બેસણા માટે",
  },
  {
    id: "BESNU_FRONT_NON_AC",
    label: "હોલ આગળનો ભાગ નોન એસી બેસણા માટે (ડેકોરેશન અલગ)",
    gujarati: "હોલ આગળનો ભાગ નોન એસી બેસણા માટે (ડેકોરેશન અલગ)",
    samajRate: 15000,
    nonSamajRate: 18000,
    description: "આગળનો નોન એસી ભાગ બેસણા માટે",
  },
];

// 4. Dormitories (ડોર્મેટ્રી - ૪૨ બેડ અને ૨૮ બેડ)
export const DORMITORY_SUB_OPTIONS: RateItemOption[] = [
  {
    id: "GUEST_STAY",
    label: "મહેમાનોના ઉતારા માટે (Guest Stay)",
    gujarati: "મહેમાનોના ઉતારા માટે",
    samajRate: 16000, // 42 bed = 16k, 28 bed = 11k
    nonSamajRate: 19200,
    description: "મહેમાનોના રાત્રિ રોકાણ હેતુ",
  },
  {
    id: "JAAN_UTARO_4HR",
    label: "જાનના ઉતારા માટે ૪.૦૦ કલાક (Jaan Utaro 4 Hrs)",
    gujarati: "જાનના ઉતારા માટે ૪.૦૦ કલાક (ગાદલા ખુરશી સાથે)",
    samajRate: 11000,
    nonSamajRate: 13200,
    description: "૪ કલાક જાન ઉતારો",
  },
];

// 5. AC Rooms (એ સી રૂમ)
export const AC_ROOMS_RATES: Record<string, { name: string; beds: number; samaj: number; nonSamaj: number }> = {
  "ROOM-8BED-UNIT1": { name: "એ સી રૂમ-૧ (૮ બેડ)", beds: 8, samaj: 3000, nonSamaj: 3600 },
  "ROOM-6BED": { name: "એ સી રૂમ - ૨ (૬ બેડ)", beds: 6, samaj: 2500, nonSamaj: 3000 },
  "ROOM-8BED-UNIT2": { name: "એ સી રૂમ- ૩ (૮ બેડ)", beds: 8, samaj: 3000, nonSamaj: 3600 },
};

/**
 * Returns dynamic or fallback sub-options configured for any facility.
 * Allows Super Admin to dynamically edit and add sub-options per facility from UI.
 */
export function getFacilitySubOptions(
  facility: { code?: string | null; subOptions?: string | null | any[] } | null | undefined
): RateItemOption[] {
  if (!facility) return [];
  if (facility.subOptions) {
    try {
      const parsed = Array.isArray(facility.subOptions)
        ? facility.subOptions
        : typeof facility.subOptions === "string"
        ? JSON.parse(facility.subOptions)
        : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (e) {
      console.error("Error parsing facility subOptions:", e);
    }
  }

  // Fallback defaults from code constants
  const code = facility.code || "";
  if (code === "PLOT-OUTSIDE") return PARTY_PLOT_SUB_OPTIONS;
  if (code === "HALL-MULTIPURPOSE") return MULTIPURPOSE_HALL_SUB_OPTIONS;
  if (code === "HALL-GROUND-FLOOR") return GROUND_FLOOR_HALL_SUB_OPTIONS;
  if (code === "DORM-42-BEDS") return DORMITORY_SUB_OPTIONS;
  if (code === "DORM-28-BEDS") {
    return DORMITORY_SUB_OPTIONS.map((d) =>
      d.id === "GUEST_STAY" ? { ...d, samajRate: 11000, nonSamajRate: 13200 } : d
    );
  }
  if (code === "ROOM-8BED-UNIT1" || code === "ROOM-8BED-UNIT2") {
    return [
      { id: "ROOM_TARIFF", label: "એ સી રૂમ (૮ બેડ)", gujarati: "એ સી રૂમ (૮ બેડ)", samajRate: 3000, nonSamajRate: 3600, description: "૮ બેડ ફેમિલી રૂમ" }
    ];
  }
  if (code === "ROOM-6BED") {
    return [
      { id: "ROOM_TARIFF", label: "એ સી રૂમ (૬ બેડ)", gujarati: "એ સી રૂમ (૬ બેડ)", samajRate: 2500, nonSamajRate: 3000, description: "૬ બેડ ફેમિલી રૂમ" }
    ];
  }
  return [];
}

/**
 * Standard facility rate calculation matching the official Samaj Rate Sheet (શ્રી સૌરાષ્ટ્ર પટેલ સમાજ, નિકોલ - ભાવ).
 * Supports all 5 physical facility groups, dynamic database sub-options, and 20% Non-Samaj surcharge.
 */
export function getStandardFacilityRate(
  facility: { code?: string | null; baseRent?: number | null; weddingRent?: number | null; familyRent?: number | null; subOptions?: string | null | any[] } | null | undefined,
  slot?: string | null,
  eventType?: string | null,
  applicantCategory?: ApplicantCategory | null,
  subOption?: string | null
): number {
  if (!facility) return 0;
  const code = facility.code || "";
  const isFull = isFullDaySlot(slot);
  const isNonSamaj = applicantCategory === "NON_SAMAJ";

  // Check dynamically configured sub-options first if subOption is specified
  const dynamicOptions = getFacilitySubOptions(facility);
  if (dynamicOptions.length > 0 && subOption) {
    const matched = dynamicOptions.find((o) => o.id === subOption);
    if (matched) {
      const base = matched.samajRate;
      return isNonSamaj ? (matched.nonSamajRate || Math.round(base * 1.2)) : base;
    }
  }

  let rate = 0;

  if (code === "PLOT-OUTSIDE") {
    const ev = (subOption || eventType || "").toLowerCase();
    if (ev.includes("besnu") || ev.includes("shok") || ev.includes("prarthana")) {
      rate = 11000;
    } else if (ev.includes("wedding") || ev.includes("lagna") || ev.includes("reception") || ev.includes("mandap") || ev.includes("wedd")) {
      rate = facility.weddingRent || 51000;
    } else {
      rate = facility.familyRent || 21000;
    }
  } else if (code === "HALL-MULTIPURPOSE") {
    const ev = (subOption || eventType || "").toLowerCase();
    if (subOption === "BESNU_WITH_DECORATION" || ev.includes("besnu") || ev.includes("shok") || ev.includes("prarthana")) {
      rate = 21000;
    } else if (subOption === "MORNING" || (slot && slot.includes("06:00") && slot.includes("14:00"))) {
      rate = 21000;
    } else if (subOption === "AFTERNOON" || (slot && slot.includes("15:00") && slot.includes("24:00"))) {
      rate = 21000;
    } else if (subOption === "WHOLE_DAY") {
      rate = 31000;
    } else {
      rate = isFull ? 31000 : 21000;
    }
  } else if (code === "HALL-GROUND-FLOOR") {
    if (subOption === "JAAN_UTARO_4HR" || (eventType || "").toLowerCase().includes("jaan")) {
      rate = 11000;
    } else if (subOption === "DINING_FRONT_NON_AC" || (eventType || "").toLowerCase().includes("dining") || (eventType || "").toLowerCase().includes("jamanvar")) {
      rate = 25000;
    } else if (subOption === "BESNU_AC_INSIDE") {
      rate = 25000;
    } else if (subOption === "BESNU_FRONT_NON_AC") {
      rate = 15000;
    } else if (subOption === "SLOT_MORNING" || subOption === "SLOT_AFTERNOON") {
      rate = 100000;
    } else if (subOption === "WEDDING_FULL_DAY") {
      rate = 150000;
    } else {
      // Automatic fallback by slot or eventType
      const ev = (eventType || "").toLowerCase();
      if (ev.includes("besnu")) {
        rate = 25000;
      } else {
        rate = isFull ? 150000 : 100000;
      }
    }
  } else if (code === "DORM-42-BEDS") {
    if (subOption === "JAAN_UTARO_4HR" || (eventType || "").toLowerCase().includes("jaan")) {
      rate = 11000;
    } else {
      rate = 16000;
    }
  } else if (code === "DORM-28-BEDS") {
    rate = 11000;
  } else if (code === "ROOM-8BED-UNIT1") {
    rate = 3000;
  } else if (code === "ROOM-6BED") {
    rate = 2500;
  } else if (code === "ROOM-8BED-UNIT2") {
    rate = 3000;
  } else {
    rate = facility.baseRent || 0;
  }

  // 20% tariff surcharge for Non-Samaj applicants across all facilities
  if (isNonSamaj) {
    return Math.round(rate * 1.2);
  }

  return rate;
}

export function isCleaningServiceEligibleFacility(
  fac?: { code?: string | null; name?: string | null } | null
): boolean {
  if (!fac) return false;
  const code = (fac.code || "").toUpperCase();
  const name = (fac.name || "").toLowerCase();
  return (
    code === "PLOT-OUTSIDE" ||
    code === "HALL-MULTIPURPOSE" ||
    code === "HALL-GROUND-FLOOR" ||
    name.includes("outside party plot") ||
    name.includes("multipurpose hall") ||
    name.includes("ground floor hall")
  );
}

export function getBookingCleaningStatus(b: any): {
  hasCleaning: boolean;
  isWaived: boolean;
  chargedAmount: number;
  originalAmount: number;
  serviceNames: string[];
  serviceCodes: string[];
} {
  let parsedServices: any[] = [];
  if (b?.selectedServices) {
    try {
      const raw = typeof b.selectedServices === "string" ? JSON.parse(b.selectedServices) : b.selectedServices;
      if (Array.isArray(raw)) {
        parsedServices = raw.filter(
          (s: any) => s && s.code !== "HALL_OPTION_AC" && s.code !== "HALL_OPTION_NON_AC"
        );
      }
    } catch {}
  }

  const chargedAmount = Number(b?.servicesAmount ?? 0);
  const hasExplicitWaive = parsedServices.some((s: any) => s?.waived === true);
  const isWaived = hasExplicitWaive && chargedAmount === 0;
  const hasCleaning = chargedAmount > 0 || isWaived;
  const originalAmount = parsedServices.reduce(
    (sum: number, s: any) => sum + Number(s?.originalPrice ?? s?.price ?? 0),
    0
  );

  return {
    hasCleaning,
    isWaived,
    chargedAmount,
    originalAmount: originalAmount > 0 ? originalAmount : chargedAmount,
    serviceNames: parsedServices.map((s: any) => s?.name || s?.code).filter(Boolean),
    serviceCodes: parsedServices.map((s: any) => s?.code).filter(Boolean),
  };
}

/**
 * Calculates standard event deposit. If major facility (Halls, Party Plot, Dormitories)
 * is booked, event caution deposit is standard ₹25,000.
 */
export function calculateEventDeposit(
  facilitiesList: Array<{ code?: string | null; cautionDeposit?: number | null }>
): number {
  return Math.max(0, ...facilitiesList.map((f) => Number(f?.cautionDeposit || 0)));
}

export interface PartyBookingGroup {
  partyKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  customerAadhar?: string;
  eventType?: string;
  dateRange: {
    startDate: string;
    endDate: string;
    daysCount: number;
    label: string;
  };
  bookings: any[];
  bookingIds: string[];
  facilityRentTotal: number;
  servicesAmount: number;
  waivedServicesAmount: number;
  cleaningDaysCount: number;
  waivedCleaningDaysCount: number;
  selectedServicesList: Array<{ code?: string; name: string; price: number }>;
  decorationLabel?: string;
  decorationAmount: number;
  decorationItems: Array<{ bookingId: string; facilityName: string; dateStr: string; label: string; amount: number }>;
  extraAmount: number;
  extraItems: Array<{ bookingId: string; facilityName: string; dateStr: string; label: string; amount: number }>;
  total: number;
  discountAmount: number;
  totalWithDiscount: number;
  deposit: number;
  depositStatus: DepositStatus;
  depositRecord?: DepositRecord | null;
  depositIncomeRecognized: number;
  depositRefundedAmount: number;
  effectiveIncome: number;
  net: number;
  jamaEntries: JamaEntry[];
  totalJama: number;
  advanceJamaTotal: number;
  depositJamaTotal: number;
  decorationJamaTotal: number;
  netRemaining: number;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  latestJamaDate?: string;
}

/**
 * Converts Gujarati numerals (૦-૯) to standard ASCII digits (0-9)
 */
export function normalizeGujaratiDigits(str?: string | null): string {
  if (!str) return "";
  return str.replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6));
}

/**
 * Groups bookings by Party (Customer & Event Dates session) for comprehensive
 * financial accounting in પેમેન્ટ સ્થિતિ (Payment Status) and Party-Wise views.
 */
export function groupBookingsByParty(allBookings: any[]): PartyBookingGroup[] {
  const activeBookings = (allBookings || []).filter((b) => b.status !== "CANCELLED");

  // Helper to normalize phone (converting Gujarati numerals ૦-૯ to 0-9 first)
  const cleanPhone = (p?: string | null) => normalizeGujaratiDigits(p).replace(/\D/g, "");

  // Helper to normalize name (removing honorific prefixes like શ્રી/Shree)
  const cleanName = (n?: string | null) =>
    (n || "")
      .replace(/^(શ્રી|shree|mr\.?|mrs\.?)\s+/i, "")
      .trim()
      .toLowerCase();

  // Sort chronologically
  const sorted = [...activeBookings].sort(
    (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
  );

  const groups: PartyBookingGroup[] = [];

  for (const b of sorted) {
    const phone = cleanPhone(b.customerPhone);
    const bCleanName = cleanName(b.customerName);
    const bStart = new Date(b.startDate).getTime();

    // Find an existing group where phone matches OR name matches
    // and event start is within 14 days of the group's range
    let targetGroup = groups.find((g) => {
      const gPhone = cleanPhone(g.customerPhone);
      const gCleanName = cleanName(g.customerName);
      const phoneMatch = Boolean(phone && gPhone && phone === gPhone);
      const nameMatch = Boolean(bCleanName && gCleanName && bCleanName === gCleanName);

      if (!phoneMatch && !nameMatch) return false;

      const groupStart = new Date(g.dateRange.startDate).getTime();
      const groupEnd = new Date(g.dateRange.endDate).getTime();
      const diffStart = Math.abs(bStart - groupStart) / (1000 * 60 * 60 * 24);
      const diffEnd = Math.abs(bStart - groupEnd) / (1000 * 60 * 60 * 24);

      // Same phone within 30 days or same name within 14 days
      if (phoneMatch && (diffStart <= 30 || diffEnd <= 30)) return true;
      if (nameMatch && (diffStart <= 14 || diffEnd <= 14)) return true;

      return false;
    });

    if (!targetGroup) {
      targetGroup = {
        partyKey: `${phone || name || b.id}-${b.startDate}`,
        customerName: b.customerName || "અજ્ઞાત અરજદાર",
        customerPhone: b.customerPhone || "",
        customerEmail: b.customerEmail || "",
        customerAddress: b.customerAddress || "",
        customerAadhar: b.customerAadhar || "",
        eventType: b.eventType || "Event",
        dateRange: {
          startDate: b.startDate,
          endDate: b.endDate || b.startDate,
          daysCount: 1,
          label: "",
        },
        bookings: [],
        bookingIds: [],
        facilityRentTotal: 0,
        servicesAmount: 0,
        waivedServicesAmount: 0,
        cleaningDaysCount: 0,
        waivedCleaningDaysCount: 0,
        selectedServicesList: [],
        decorationLabel: undefined,
        decorationAmount: 0,
        decorationItems: [],
        extraAmount: 0,
        extraItems: [],
        total: 0,
        discountAmount: 0,
        totalWithDiscount: 0,
        deposit: 0,
        depositStatus: "HELD",
        depositRecord: null,
        depositIncomeRecognized: 0,
        depositRefundedAmount: 0,
        effectiveIncome: 0,
        net: 0,
        jamaEntries: [],
        totalJama: 0,
        advanceJamaTotal: 0,
        depositJamaTotal: 0,
        decorationJamaTotal: 0,
        netRemaining: 0,
        paymentStatus: "PENDING",
      };
      groups.push(targetGroup);
    }

    targetGroup.bookings.push(b);
    targetGroup.bookingIds.push(b.id);

    // Expand date range if needed
    if (new Date(b.startDate) < new Date(targetGroup.dateRange.startDate)) {
      targetGroup.dateRange.startDate = b.startDate;
    }
    const bEnd = b.endDate || b.startDate;
    if (new Date(bEnd) > new Date(targetGroup.dateRange.endDate)) {
      targetGroup.dateRange.endDate = bEnd;
    }
  }

  // Second pass: Calculate financials and format for each group
  for (const g of groups) {
    const sDate = new Date(g.dateRange.startDate);
    const eDate = new Date(g.dateRange.endDate);
    const dayMs = 1000 * 60 * 60 * 24;
    const diffDays = Math.max(1, Math.round((eDate.getTime() - sDate.getTime()) / dayMs) + 1);
    g.dateRange.daysCount = diffDays;

    const sFmt = sDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    const eFmt = eDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    g.dateRange.label = sFmt === eFmt ? sFmt : `${sFmt} થી ${eFmt} (${diffDays} દિવસ)`;

    // Calculate total base rent & services
    let sumFacilityRent = 0;
    let sumServicesAmount = 0;
    let sumWaivedServicesAmount = 0;
    let cleaningDaysCount = 0;
    let waivedCleaningDaysCount = 0;
    let sumBase = 0;
    let sumDiscounts = 0;
    const facilitiesList: any[] = [];
    const servicesList: Array<{ code?: string; name: string; price: number }> = [];

    for (const b of g.bookings) {
      const bFacAmt = Number(b.facilityAmount ?? b.totalAmount ?? 0);
      const bServAmt = Number(b.servicesAmount ?? 0);
      const isSuppDeco = isSupplementaryDecorationBooking(b);
      const cleanInfo = getBookingCleaningStatus(b);
      if (cleanInfo.hasCleaning) {
        cleaningDaysCount += 1;
        if (cleanInfo.isWaived) {
          waivedCleaningDaysCount += 1;
          sumWaivedServicesAmount += cleanInfo.originalAmount;
        }
      }
      if (!isSuppDeco) {
        sumFacilityRent += bFacAmt;
        sumBase += bFacAmt + bServAmt;
      } else {
        sumBase += bServAmt;
      }
      sumServicesAmount += bServAmt;
      sumDiscounts += Number(b.discountAmount ?? 0);
      if (b.facility) facilitiesList.push(b.facility);

      if (b.selectedServices) {
        try {
          const parsed = typeof b.selectedServices === "string" ? JSON.parse(b.selectedServices) : b.selectedServices;
          if (Array.isArray(parsed)) {
            for (const s of parsed) {
              if (!s) continue;
              if (s.code === "HALL_OPTION_AC" || s.code === "HALL_OPTION_NON_AC") continue;
              const priceNum = Number(s.price || 0);
              if (priceNum <= 0 && !s.name) continue;
              if (!servicesList.some((item) => (s.code && item.code === s.code) || item.name === s.name)) {
                servicesList.push({
                  code: s.code,
                  name: s.name || s.code || "Additional Service",
                  price: priceNum,
                });
              }
            }
          }
        } catch {}
      }
    }

    // Per-facility Decoration Charges (stored per booking in notes via <!--DECORATION_CHARGE:...--> or <!--SUPP_DECORATION:true-->)
    const decorationItems: Array<{ bookingId: string; facilityName: string; dateStr: string; label: string; amount: number }> = [];
    let sumDecoration = 0;
    for (const b of g.bookings) {
      if (isSupplementaryDecorationBooking(b)) {
        const suppDecoAmt = Number(b.facilityAmount ?? b.totalAmount ?? 0);
        if (suppDecoAmt > 0) {
          decorationItems.push({
            bookingId: b.id,
            facilityName: "Decoration Charges",
            dateStr: b.startDate
              ? new Date(b.startDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
              : "",
            label: "Decoration Charges",
            amount: suppDecoAmt,
          });
          sumDecoration += suppDecoAmt;
        }
      }
      const dec = parseDecorationCharge(b.notes);
      if (dec && dec.amount > 0) {
        decorationItems.push({
          bookingId: b.id,
          facilityName: getBookingDisplayFacilityName(b),
          dateStr: b.startDate
            ? new Date(b.startDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
            : "",
          label: dec.label,
          amount: dec.amount,
        });
        sumDecoration += dec.amount;
      }
    }

    // Per-facility Extra Charges (stored per booking in notes via <!--EXTRA_CHARGE:...-->)
    const extraItems: Array<{ bookingId: string; facilityName: string; dateStr: string; label: string; amount: number }> = [];
    let sumExtra = 0;
    for (const b of g.bookings) {
      const extList = parseExtraChargeItems(b.notes);
      for (const ext of extList) {
        if (ext && ext.amount > 0) {
          extraItems.push({
            bookingId: b.id,
            facilityName: getBookingDisplayFacilityName(b),
            dateStr: b.startDate
              ? new Date(b.startDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
              : "",
            label: ext.label,
            amount: ext.amount,
          });
          sumExtra += ext.amount;
        }
      }
    }

    g.facilityRentTotal = sumFacilityRent;
    g.servicesAmount = sumServicesAmount;
    g.waivedServicesAmount = sumWaivedServicesAmount;
    g.cleaningDaysCount = cleaningDaysCount;
    g.waivedCleaningDaysCount = waivedCleaningDaysCount;
    g.selectedServicesList = servicesList;
    g.decorationItems = decorationItems;
    g.decorationLabel =
      decorationItems.length === 1
        ? decorationItems[0].label
        : decorationItems.length > 1
          ? "Included decoration charges"
          : undefined;
    g.decorationAmount = sumDecoration;
    g.extraItems = extraItems;
    g.extraAmount = sumExtra;
    g.total = sumBase;
    g.discountAmount = sumDiscounts;
    g.totalWithDiscount = Math.max(0, g.total - g.discountAmount) + g.decorationAmount + g.extraAmount;

    // Calculate caution deposit (Use explicit booking deposit if set by trustee, including 0)
    const hasExplicitDep = g.bookings.some(
      (b) => b.depositAmount !== undefined && b.depositAmount !== null && !isNaN(Number(b.depositAmount))
    );
    const explicitDep = g.bookings.reduce((max, b) => Math.max(max, Number(b.depositAmount ?? 0)), 0);
    g.deposit = hasExplicitDep ? explicitDep : calculateEventDeposit(facilitiesList);

    // Look for deposit record in notes across party bookings
    let foundDepRecord: DepositRecord | null = null;
    for (const b of g.bookings) {
      const rec = parseDepositRecord(b.notes);
      if (rec) {
        foundDepRecord = rec;
        break;
      }
    }

    g.depositRecord = foundDepRecord;
    g.depositStatus = (foundDepRecord?.status as DepositStatus) || "HELD";

    if (g.depositStatus === "FORFEITED_TO_INCOME") {
      g.depositIncomeRecognized = Number(foundDepRecord?.incomeRecognized ?? g.deposit);
      g.depositRefundedAmount = 0;
    } else if (g.depositStatus === "PARTIAL_DEDUCT_REFUND") {
      g.depositIncomeRecognized = Number(foundDepRecord?.incomeRecognized ?? 0);
      g.depositRefundedAmount = Number(
        foundDepRecord?.refundedAmount ?? Math.max(0, g.deposit - g.depositIncomeRecognized)
      );
    } else if (g.depositStatus === "REFUNDED" || g.depositStatus === "REVERSED_REFUND") {
      g.depositIncomeRecognized = 0;
      g.depositRefundedAmount = Number(foundDepRecord?.refundedAmount ?? g.deposit);
    } else {
      g.depositIncomeRecognized = 0;
      g.depositRefundedAmount = 0;
    }

    // Effective income recognized for trust:
    // If deposit forfeited to income, effectiveIncome = totalWithDiscount + deposit
    // If refunded or reversed to refund, deposit is REMOVED from income: effectiveIncome = totalWithDiscount
    g.effectiveIncome = g.totalWithDiscount + g.depositIncomeRecognized;

    // Net = Total with discount + Deposit
    g.net = g.totalWithDiscount + g.deposit;

    // Collect all unique Jama entries from notes across party bookings
    const jamaMap = new Map<string, JamaEntry>();
    for (const b of g.bookings) {
      const entries = parseJamaEntries(b.notes);
      for (const ent of entries) {
        if (ent && ent.id) {
          jamaMap.set(ent.id, ent);
        }
      }
    }

    const jamaList = Array.from(jamaMap.values()).sort(
      (a, b) => new Date(b.date || "").getTime() - new Date(a.date || "").getTime()
    );
    g.jamaEntries = jamaList;

    const advanceJama = jamaList
      .filter((ent) => ent.category !== "DEPOSIT" && ent.category !== "DECORATION")
      .reduce((acc, ent) => acc + (Number(ent.amount) || 0), 0);
    const depositJama = jamaList
      .filter((ent) => ent.category === "DEPOSIT")
      .reduce((acc, ent) => acc + (Number(ent.amount) || 0), 0);
    const decorationJama = jamaList
      .filter((ent) => ent.category === "DECORATION")
      .reduce((acc, ent) => acc + (Number(ent.amount) || 0), 0);
    const totalJama = advanceJama + depositJama + decorationJama;
    g.advanceJamaTotal = advanceJama;
    g.depositJamaTotal = depositJama;
    g.decorationJamaTotal = decorationJama;
    g.totalJama = totalJama;

    // Net Remaining = Net - Total Jama
    g.netRemaining = Math.max(0, g.net - totalJama);

    if (jamaList.length > 0) {
      g.latestJamaDate = jamaList[0].date;
    }

    // Status evaluation (honors manual trustee audit and automated jama calculation)
    const anyBookingHasManualPaid = g.bookings.some((b) => {
      const s = (b.paymentStatus || "").toUpperCase().trim();
      return (
        s === "PAID" ||
        s === "PAID_FULL" ||
        s === "PAID_CASH" ||
        s === "PAID_ONLINE" ||
        s === "COMPLETED"
      );
    });
    const anyBookingHasManualPartial = g.bookings.some(
      (b) => (b.paymentStatus || "").toUpperCase().trim() === "PARTIAL"
    );

    if (anyBookingHasManualPaid || (g.netRemaining <= 0 && g.net > 0)) {
      g.paymentStatus = "PAID";
    } else if (anyBookingHasManualPartial || totalJama > 0) {
      g.paymentStatus = "PARTIAL";
    } else {
      g.paymentStatus = "PENDING";
    }
  }

  // Sort groups: newest events first
  return groups.sort(
    (a, b) => new Date(b.dateRange.startDate).getTime() - new Date(a.dateRange.startDate).getTime()
  );
}

/**
 * Strips common honorific prefixes like "શ્રી", "શ્રીમતી", "કુમારી", "Shree", "Shri", "Mr.", etc.
 * to extract the actual root name for phone diary alphabetical indexing.
 */
export function getCleanPartyName(fullName: string): string {
  if (!fullName) return "";
  return fullName
    .replace(/^(\s*(?:શ્રી|શ્રીમતી|કુમારી|shree|shri|smt|mr\.?|mrs\.?|ms\.?|dr\.?)\s+)/i, "")
    .trim();
}

export const GUJARATI_TO_ENGLISH_LETTER_MAP: Record<string, string> = {
  // Vowels
  "અ": "A", "આ": "A", "ઇ": "I", "ઈ": "I", "ઉ": "U", "ઊ": "U", "ઋ": "R", "એ": "E", "ઐ": "AI", "ઓ": "O", "ઔ": "AU",
  // Consonants
  "ક": "K", "ખ": "KH", "ગ": "G", "ઘ": "GH", "ઙ": "N",
  "ચ": "CH", "છ": "CH", "જ": "J", "ઝ": "Z", "ઞ": "N",
  "ટ": "T", "ઠ": "TH", "ડ": "D", "ઢ": "DH", "ણ": "N",
  "ત": "T", "થ": "TH", "દ": "D", "ધ": "DH", "ન": "N",
  "પ": "P", "ફ": "F", "બ": "B", "ભ": "BH", "મ": "M",
  "ય": "Y", "ર": "R", "લ": "L", "ળ": "L", "વ": "V",
  "શ": "SH", "ષ": "SH", "સ": "S", "હ": "H",
};

/**
 * Returns the primary sorting/indexing letter info for phone diary navigation.
 */
export function getPartyIndexLetter(fullName: string): {
  gujarati: string;
  english: string;
  displayLabel: string;
  primaryKey: string;
} {
  const clean = getCleanPartyName(fullName);
  if (!clean) return { gujarati: "#", english: "#", displayLabel: "#", primaryKey: "#" };

  const firstChar = clean.charAt(0);
  const upper = firstChar.toUpperCase();

  // If English letter
  if (upper >= "A" && upper <= "Z") {
    return {
      gujarati: upper,
      english: upper,
      displayLabel: upper,
      primaryKey: upper,
    };
  }

  // If Gujarati letter
  if (GUJARATI_TO_ENGLISH_LETTER_MAP[firstChar]) {
    const eng = GUJARATI_TO_ENGLISH_LETTER_MAP[firstChar];
    return {
      gujarati: firstChar,
      english: eng,
      displayLabel: `${firstChar} (${eng})`,
      primaryKey: firstChar,
    };
  }

  return {
    gujarati: firstChar,
    english: firstChar,
    displayLabel: firstChar,
    primaryKey: firstChar,
  };
}

export function getWhatsAppHref(phone?: string | null, message?: string): string {
  const rawPhone = normalizeGujaratiDigits(phone).replace(/\D/g, "");
  const cleanPhone =
    rawPhone.startsWith("91") && rawPhone.length === 12
      ? rawPhone
      : rawPhone.length === 10
        ? `91${rawPhone}`
        : rawPhone.length >= 11 && rawPhone.length <= 15
          ? rawPhone
          : "";
  const encodedMsg = message ? `?text=${encodeURIComponent(message)}` : "";
  return cleanPhone ? `https://wa.me/${cleanPhone}${encodedMsg}` : `https://wa.me/${encodedMsg}`;
}

/**
 * Generates an official, dynamic WhatsApp confirmation & financial status message
 * synced with પેમેન્ટ સ્થિતિ (Payment Status), Cleaning Services, and Caution Deposit states.
 */
export function generateDynamicWhatsAppMessage(
  booking: any,
  partyGroup?: PartyBookingGroup | null
): string {
  const bNumber = booking.bookingNumber || "-";
  const applicantName = booking.customerName || "-";
  const facilityName = getBookingDisplayFacilityName(booking) || "સુવિધા";
  const eventType = booking.eventType || "પ્રસંગ";

  const eventDate = booking.startDate
    ? new Date(booking.startDate).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "-";

  const slotStr = formatSlotLabel(booking.slot);

  // Financial details synced with Payment Stithi
  let netRent = 0;
  let servicesAmt = 0;
  let cleaningLine = "";
  let depositAmt = 0;
  let totalBilled = 0;
  let paidAmt = 0;
  let remainingAmt = 0;
  let depositStatus: DepositStatus = "HELD";
  let facilityLabel = facilityName;

  if (partyGroup) {
    netRent = partyGroup.totalWithDiscount;
    servicesAmt = partyGroup.servicesAmount || 0;
    depositAmt = partyGroup.deposit;
    totalBilled = partyGroup.net;
    paidAmt = partyGroup.totalJama;
    remainingAmt = partyGroup.netRemaining;
    depositStatus = partyGroup.depositStatus || "HELD";

    if (servicesAmt > 0 || partyGroup.cleaningDaysCount > 0) {
      if (partyGroup.waivedCleaningDaysCount > 0) {
        cleaningLine = `• સફાઈ / વધારાની સેવાઓ: ₹${servicesAmt.toLocaleString("en-IN")} (${partyGroup.cleaningDaysCount} દિવસ, ${partyGroup.waivedCleaningDaysCount} દિવસ માફી)`;
      } else if (partyGroup.cleaningDaysCount > 0) {
        cleaningLine = `• સફાઈ / વધારાની સેવાઓ: ₹${servicesAmt.toLocaleString("en-IN")} (${partyGroup.cleaningDaysCount} દિવસ)`;
      } else {
        cleaningLine = `• સફાઈ / વધારાની સેવાઓ: ₹${servicesAmt.toLocaleString("en-IN")}`;
      }
    }
    if (partyGroup.decorationItems && partyGroup.decorationItems.length > 0) {
      const decoLines = partyGroup.decorationItems
        .map((d) => `• 🎀 ${d.facilityName} — ${d.label}: ₹${d.amount.toLocaleString("en-IN")}`)
        .join("\n");
      cleaningLine = cleaningLine ? `${cleaningLine}\n${decoLines}` : decoLines;
    } else if (partyGroup.decorationAmount > 0) {
      const decoTxt = `• ${partyGroup.decorationLabel || "Included decoration charges"}: ₹${partyGroup.decorationAmount.toLocaleString("en-IN")}`;
      cleaningLine = cleaningLine ? `${cleaningLine}\n${decoTxt}` : decoTxt;
    }
    if (partyGroup.extraItems && partyGroup.extraItems.length > 0) {
      const extraLines = partyGroup.extraItems
        .map((ex) => `• ⚡ Extra (${ex.label}): ₹${ex.amount.toLocaleString("en-IN")}`)
        .join("\n");
      cleaningLine = cleaningLine ? `${cleaningLine}\n${extraLines}` : extraLines;
    }

    if (partyGroup.bookings.length > 1) {
      const allFacNames = Array.from(
        new Set(partyGroup.bookings.map((b) => getBookingDisplayFacilityName(b)).filter((n) => n && n !== "-"))
      );
      facilityLabel = `${allFacNames.join(" + ")} (${partyGroup.bookings.length} સુવિધાઓ)`;
    }
  } else {
    const cleanInfo = getBookingCleaningStatus(booking);
    servicesAmt = cleanInfo.chargedAmount;
    if (cleanInfo.isWaived) {
      cleaningLine = `• સફાઈ / વધારાની સેવાઓ: ₹0 (માફી / Waived)`;
    } else if (servicesAmt > 0) {
      cleaningLine = `• સફાઈ / વધારાની સેવાઓ: ₹${servicesAmt.toLocaleString("en-IN")}`;
    }

    const decoRec = parseDecorationCharge(booking.notes);
    if (decoRec && decoRec.amount > 0) {
      const decoTxt = `• ${decoRec.label}: ₹${decoRec.amount.toLocaleString("en-IN")}`;
      cleaningLine = cleaningLine ? `${cleaningLine}\n${decoTxt}` : decoTxt;
    }
    const extraList = parseExtraChargeItems(booking.notes);
    for (const extraRec of extraList) {
      const extraTxt = `• ⚡ Extra (${extraRec.label}): ₹${extraRec.amount.toLocaleString("en-IN")}`;
      cleaningLine = cleaningLine ? `${cleaningLine}\n${extraTxt}` : extraTxt;
    }
    const extraSum = extraList.reduce((s, e) => s + e.amount, 0);

    const gross =
      Number(booking.facilityAmount ?? booking.totalAmount ?? 0) +
      Number(booking.servicesAmount ?? 0);
    const disc = Number(booking.discountAmount ?? 0);
    netRent = Math.max(0, gross - disc) + (decoRec?.amount || 0) + extraSum;
    depositAmt = Number(booking.depositAmount ?? 0);
    totalBilled = netRent + depositAmt;

    const jamaEntries = parseJamaEntries(booking.notes);
    paidAmt = jamaEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    remainingAmt = Math.max(0, totalBilled - paidAmt);

    const depRec = parseDepositRecord(booking.notes);
    depositStatus = depRec?.status || "HELD";
  }

  // Dynamic Deposit Status Line
  let depositStatusLine = "";
  if (depositStatus === "REFUNDED") {
    depositStatusLine = `• ડિપોઝિટ સ્થિતિ: ₹${depositAmt.toLocaleString("en-IN")} પાર્ટીને પરત (Refunded) કરેલ છે`;
  } else if (depositStatus === "REVERSED_REFUND") {
    depositStatusLine = `• ડિપોઝિટ સ્થિતિ: ₹${depositAmt.toLocaleString("en-IN")} આવકમાંથી રિવર્સ એન્ટ્રી કરી રિફંડ આપેલ છે`;
  } else if (depositStatus === "FORFEITED_TO_INCOME") {
    depositStatusLine = `• ડિપોઝિટ સ્થિતિ: મુદત વીતી જવાથી ટ્રસ્ટ આવકમાં જમા લીધેલ છે`;
  } else {
    depositStatusLine = `• ડિપોઝિટ સ્થિતિ: ₹${depositAmt.toLocaleString("en-IN")} અનામત જમા (કાર્યક્રમ પૂર્ણ થયા બાદ નિયમ મુજબ પરતપાત્ર)`;
  }

  // Dynamic Payment Status Line
  let paymentStatusLine = "";
  if (remainingAmt <= 0 && paidAmt > 0) {
    paymentStatusLine = `• બાકી ચૂકવવાની રકમ: ₹0 (સંપૂર્ણ ચુકતે - PAID)`;
  } else if (paidAmt > 0 && remainingAmt > 0) {
    paymentStatusLine = `• બાકી ચૂકવવાની રકમ: ₹${remainingAmt.toLocaleString("en-IN")} (આંશિક જમા - PARTIAL)`;
  } else {
    paymentStatusLine = `• બાકી ચૂકવવાની રકમ: ₹${remainingAmt.toLocaleString("en-IN")} (ચુકવણી બાકી - PENDING)`;
  }

  // Dynamic Thank you note
  let thankYouNote = "";
  if (depositStatus === "REFUNDED" || depositStatus === "REVERSED_REFUND") {
    thankYouNote = `✨ આપનો કાર્યક્રમ સફળતાપૂર્વક સંપન્ન થયેલ છે અને ડિપોઝિટ પણ પરત કરી દેવામાં આવી છે. શ્રી સૌરાષ્ટ્ર પટેલ સમાજ (નિકોલ-નરોડા) ની સુવિધાઓ પસંદ કરવા બદલ આપનો ખૂબ ખૂબ આભાર!`;
  } else if (remainingAmt <= 0) {
    thankYouNote = `✨ આપનું પેમેન્ટ સંપૂર્ણ ચુકતે થઈ ગયેલ છે. શ્રી સૌરાષ્ટ્ર પટેલ સમાજ (નિકોલ-નરોડા) માં બુકિંગ કરવા બદલ આપનો ખૂબ ખૂબ આભાર!`;
  } else {
    thankYouNote = `✨ શ્રી સૌરાષ્ટ્ર પટેલ સમાજ (નિકોલ-નરોડા) માં બુકિંગ કરવા બદલ આપનો આભાર! કૃપા કરીને બાકી રહેતી રકમ ₹${remainingAmt.toLocaleString("en-IN")} કાર્યક્રમ પહેલાં કાર્યાલયે જમા કરાવી જવા વિનંતી છે.`;
  }

  const lines = [
    `શ્રી સૌરાષ્ટ્ર પટેલ સમાજ (નિકોલ-નરોડા)`,
    `જય શ્રી ખોડિયાર 🙏`,
    ``,
    `આપનું બુકિંગ કન્ફર્મ થયેલ છે:`,
    `• બુકિંગ નંબર: ${bNumber}`,
    `• અરજદાર: ${applicantName}`,
    `• સુવિધા: ${facilityLabel}`,
    `• પ્રસંગ: ${eventType}`,
    `• તારીખ: ${eventDate}`,
    `• સમય: ${slotStr}`,
    ``,
    `💰 પેમેન્ટ અને હિસાબ વિગત:`,
    ...(cleaningLine ? [cleaningLine] : []),
    `• ચોખ્ખું ભાડું${cleaningLine ? " (સફાઈ સહિત)" : ""} (Net Rent): ₹${netRent.toLocaleString("en-IN")}`,
    `• ડિપોઝિટ (Caution Deposit): ₹${depositAmt.toLocaleString("en-IN")}`,
    `• કુલ નેટ રકમ (Total Billed): ₹${totalBilled.toLocaleString("en-IN")}`,
    `• અત્યાર સુધી જમા રકમ (Paid): ₹${paidAmt.toLocaleString("en-IN")}`,
    paymentStatusLine,
    depositStatusLine,
    ``,
    thankYouNote,
    ``,
    `શ્રી સૌરાષ્ટ્ર પટેલ સમાજ ટ્રસ્ટ, નિકોલ-નરોડા, અમદાવાદ.`,
    `સંપર્ક: +91 98250 12345 / 079-22985600`,
  ];

  return lines.join("\n");
}

/**
 * Returns the official capacity text (including person ranges or bed counts) for each facility.
 * 1. Outside Party Plot: 1500 - 2500 Persons
 * 2. Multipurpose Hall: 200 - 300 Persons
 * 3. Ground Floor Hall: 1000 - 1200 Persons
 * 4. Dormitories & Rooms: Beds
 */
export function getFacilityCapacityText(
  facility: { code?: string; name?: string; capacity?: number; bookingUnit?: string } | null | undefined
): string {
  if (!facility) return "";
  const code = (facility.code || "").toUpperCase();
  const name = (facility.name || "").toLowerCase();

  if (code === "PLOT-OUTSIDE" || name.includes("party plot") || name.includes("પ્લોટ")) {
    return "1500 - 2500 Persons";
  }
  if (code === "HALL-MULTIPURPOSE" || name.includes("multipurpose") || name.includes("મલ્ટીપર્પઝ")) {
    return "200 - 300 Persons";
  }
  if (code === "HALL-GROUND-FLOOR" || name.includes("ground floor") || name.includes("ગ્રાઉન્ડ ફ્લોર")) {
    return "1000 - 1200 Persons";
  }
  if (code === "DORM-28-BEDS" || name.includes("28") || name.includes("૨૮")) {
    return "28 Beds";
  }
  if (code === "DORM-42-BEDS" || name.includes("42") || name.includes("૪૨")) {
    return "42 Beds";
  }
  if (
    code === "ROOM-8BED-UNIT1" ||
    code === "ROOM-8BED-UNIT2" ||
    name.includes("room — 1") ||
    name.includes("room — 3") ||
    name.includes("રૂમ-૧") ||
    name.includes("રૂમ- ૩")
  ) {
    return "8 Beds";
  }
  if (code === "ROOM-6BED" || name.includes("room — 2") || name.includes("રૂમ-૨")) {
    return "6 Beds";
  }
  if (facility.bookingUnit === "PER_BED") {
    return `${facility.capacity || 0} Beds`;
  }
  return `${facility.capacity || 0} Persons`;
}

/**
 * Gujarati version of official facility capacity display.
 */
export function getFacilityCapacityTextGu(
  facility: { code?: string; name?: string; capacity?: number; bookingUnit?: string } | null | undefined
): string {
  if (!facility) return "";
  const code = (facility.code || "").toUpperCase();
  const name = (facility.name || "").toLowerCase();

  if (code === "PLOT-OUTSIDE" || name.includes("party plot") || name.includes("પ્લોટ")) {
    return "૧૫૦૦ - ૨૫૦૦ માણસો";
  }
  if (code === "HALL-MULTIPURPOSE" || name.includes("multipurpose") || name.includes("મલ્ટીપર્પઝ")) {
    return "૨૦૦ - ૩૦૦ માણસો";
  }
  if (code === "HALL-GROUND-FLOOR" || name.includes("ground floor") || name.includes("ગ્રાઉન્ડ ફ્લોર")) {
    return "૧૦૦૦ - ૧૨૦૦ માણસો";
  }
  if (code === "DORM-28-BEDS" || name.includes("28") || name.includes("૨૮")) {
    return "૨૮ બેડ";
  }
  if (code === "DORM-42-BEDS" || name.includes("42") || name.includes("૪૨")) {
    return "૪૨ બેડ";
  }
  if (
    code === "ROOM-8BED-UNIT1" ||
    code === "ROOM-8BED-UNIT2" ||
    name.includes("room — 1") ||
    name.includes("room — 3") ||
    name.includes("રૂમ-૧") ||
    name.includes("રૂમ- ૩")
  ) {
    return "૮ બેડ";
  }
  if (code === "ROOM-6BED" || name.includes("room — 2") || name.includes("રૂમ-૨")) {
    return "૬ બેડ";
  }
  if (facility.bookingUnit === "PER_BED") {
    return `${facility.capacity || 0} બેડ`;
  }
  return `${facility.capacity || 0} માણસો`;
}



