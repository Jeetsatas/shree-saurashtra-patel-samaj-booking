"use client";

import React, { useMemo, useState } from "react";
import { Search, Star, CheckCircle2, AlertCircle, X } from "lucide-react";
import {
  TRUSTEE_MASTER_LIST,
  TRUSTEE_REF_ANNUAL_LIMIT,
  TrusteeDiscountType,
  TrusteeMasterItem,
  checkTrusteeRefLimit,
  computeTrusteeUsageMap,
  searchTrustees,
  stripHonorificPrefix,
} from "@/lib/trusteeUtils";

interface TrusteePickerProps {
  mode: TrusteeDiscountType;
  selectedTrusteeId: string;
  bookings: any[];
  eventYear: number;
  excludeBookingIds?: string[];
  onSelect: (
    item: TrusteeMasterItem | null,
    limitInfo: { allowed: boolean; usedCount: number; remaining: number }
  ) => void;
}

export default function TrusteePicker({
  mode,
  selectedTrusteeId,
  bookings,
  eventYear,
  excludeBookingIds = [],
  onSelect,
}: TrusteePickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const usageMap = useMemo(
    () => computeTrusteeUsageMap(bookings, excludeBookingIds),
    [bookings, excludeBookingIds]
  );

  // Real usage map (including currently edited booking) for accurate 1/3, 2/3, 3/3 display
  const displayUsageMap = useMemo(
    () => computeTrusteeUsageMap(bookings, []),
    [bookings]
  );

  const selectedItem = useMemo(
    () => TRUSTEE_MASTER_LIST.find((t) => t.id === selectedTrusteeId) || null,
    [selectedTrusteeId]
  );

  const selectedLimitInfo = useMemo(() => {
    if (!selectedItem) {
      return { allowed: true, usedCount: 0, displayUsedCount: 0, remaining: TRUSTEE_REF_ANNUAL_LIMIT };
    }
    if (mode !== "TRUSTEE_REF") {
      return { allowed: true, usedCount: 0, displayUsedCount: 0, remaining: 999 };
    }
    const info = checkTrusteeRefLimit(
      bookings,
      selectedItem.id,
      eventYear,
      excludeBookingIds
    );
    const displayUsedCount = displayUsageMap[selectedItem.id]?.[eventYear]?.refEvents?.length || 0;
    return {
      allowed: info.allowed,
      usedCount: info.usedCount,
      displayUsedCount,
      remaining: info.remaining,
    };
  }, [selectedItem, mode, bookings, eventYear, excludeBookingIds, displayUsageMap]);

  const filteredResults = useMemo(() => {
    const filterType = mode === "ROOM_DONOR" ? "ROOM_DONOR" : "TRUSTEE";
    return searchTrustees(TRUSTEE_MASTER_LIST, query, filterType).slice(0, 30);
  }, [query, mode]);

  const handlePick = (item: TrusteeMasterItem) => {
    let limitInfo = { allowed: true, usedCount: 0, remaining: 999 };
    if (mode === "TRUSTEE_REF") {
      const info = checkTrusteeRefLimit(
        bookings,
        item.id,
        eventYear,
        excludeBookingIds
      );
      limitInfo = {
        allowed: info.allowed,
        usedCount: info.usedCount,
        remaining: info.remaining,
      };
    }
    onSelect(item, limitInfo);
    setOpen(false);
    setQuery("");
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-[11px] font-black text-amber-950">
          {mode === "ROOM_DONOR"
            ? "🏠 રૂમ દાતાનું નામ પસંદ કરો (Select Room Donor) *"
            : mode === "TRUSTEE_REF"
            ? "🤝 ટ્રસ્ટી રેફરન્સનું નામ પસંદ કરો (Select Reference Trustee - Max 3/Year) *"
            : "🛡️ ટ્રસ્ટીનું નામ પસંદ કરો (Select Trustee Self) *"}
        </label>
        {selectedItem && (
          <button
            type="button"
            onClick={() => {
              onSelect(null, { allowed: true, usedCount: 0, remaining: TRUSTEE_REF_ANNUAL_LIMIT });
              setOpen(true);
            }}
            className="text-[10px] font-bold text-rose-700 hover:text-rose-900 flex items-center gap-0.5 cursor-pointer"
          >
            <X className="w-3 h-3" /> બદલો (Change)
          </button>
        )}
      </div>

      {selectedItem ? (
        <div
          className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            mode === "TRUSTEE_REF" && !selectedLimitInfo.allowed
              ? "bg-rose-50 border-rose-400 text-rose-950"
              : "bg-white border-amber-300 text-slate-900"
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap font-black">
              {selectedItem.isMukhya && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px]">
                  <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
                  મુખ્ય
                </span>
              )}
              <span className="truncate">
                {stripHonorificPrefix(selectedItem.nameGu) ||
                  stripHonorificPrefix(selectedItem.nameEn)}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5">
              {selectedItem.type === "ROOM_DONOR"
                ? `રૂમ દાતા ${selectedItem.roomNo ? `#${selectedItem.roomNo}` : ""}`
                : `ટ્રસ્ટી #${selectedItem.trusteeNo}`}
              {selectedItem.phone ? ` • 📞 ${selectedItem.phone}` : ""}
            </div>
          </div>

          <div className="shrink-0">
            {mode === "TRUSTEE_REF" ? (
              selectedLimitInfo.allowed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-black">
                  <CheckCircle2 className="w-3 h-3" />
                  {selectedLimitInfo.displayUsedCount}/{TRUSTEE_REF_ANNUAL_LIMIT} વપરાયેલ
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                  <AlertCircle className="w-3 h-3" />
                  ૩/૩ પૂર્ણ (Blocked)
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-black">
                અમર્યાદિત ✓
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              placeholder='નામ, ફોન કે ટ્રસ્ટી નં લખો ("Shri " વગર સીધું શોધો)...'
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {open && (
            <div className="mt-1.5 max-h-52 overflow-y-auto bg-white border border-amber-300 rounded-xl shadow-lg divide-y divide-slate-100 z-30">
              {filteredResults.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-slate-500">
                  કોઈ ટ્રસ્ટી કે દાતા મળ્યા નથી.
                </div>
              ) : (
                filteredResults.map((item) => {
                  const used =
                    mode === "TRUSTEE_REF"
                      ? displayUsageMap[item.id]?.[eventYear]?.refEvents?.length || 0
                      : 0;
                  const limitUsed =
                    mode === "TRUSTEE_REF"
                      ? usageMap[item.id]?.[eventYear]?.refEvents?.length || 0
                      : 0;
                  const isFull =
                    mode === "TRUSTEE_REF" && limitUsed >= TRUSTEE_REF_ANNUAL_LIMIT;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePick(item)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                        isFull
                          ? "bg-rose-50/70 hover:bg-rose-100/70"
                          : "hover:bg-amber-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-bold text-slate-900 truncate">
                          {item.isMukhya && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[9px] font-black shrink-0">
                              <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
                              મુખ્ય
                            </span>
                          )}
                          <span className="truncate">
                            {stripHonorificPrefix(item.nameGu) ||
                              stripHonorificPrefix(item.nameEn)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {item.type === "ROOM_DONOR"
                            ? `રૂમ દાતા ${item.roomNo ? `#${item.roomNo}` : ""}`
                            : `#${item.trusteeNo}`}
                          {item.nameEn && item.nameGu
                            ? ` • ${stripHonorificPrefix(item.nameEn)}`
                            : ""}
                          {item.phone ? ` • ${item.phone}` : ""}
                        </div>
                      </div>

                      {mode === "TRUSTEE_REF" ? (
                        <span
                          className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-full shrink-0 ${
                            isFull
                              ? "bg-rose-600 text-white"
                              : used > 0
                              ? "bg-amber-100 text-amber-900"
                              : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {used}/{TRUSTEE_REF_ANNUAL_LIMIT}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                          અમર્યાદિત
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {selectedItem && mode === "TRUSTEE_REF" && !selectedLimitInfo.allowed && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-[11px] font-bold text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>
            🚫 આ ટ્રસ્ટીના વર્ષ {eventYear} ના {TRUSTEE_REF_ANNUAL_LIMIT}/{TRUSTEE_REF_ANNUAL_LIMIT} રેફરન્સ ડિસ્કાઉન્ટ પૂર્ણ થઈ ગયા છે! ૪થી વખત રેફરન્સ ડિસ્કાઉન્ટ મળશે નહીં.
          </span>
        </div>
      )}
    </div>
  );
}
