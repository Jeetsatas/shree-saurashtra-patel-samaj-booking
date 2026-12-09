"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Search,
  Star,
  Shield,
  Users,
  Phone,
  MessageSquare,
  Award,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Sparkles,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import {
  getAdminCachedData,
  swrAdminFetcher,
  clearAdminClientCache,
  notifyBookingsUpdated,
} from "@/lib/admin-client-cache";
import {
  TRUSTEE_MASTER_LIST,
  TRUSTEE_REF_ANNUAL_LIMIT,
  TrusteeMasterItem,
  computeTrusteeUsageMap,
  searchTrustees,
  stripHonorificPrefix,
} from "@/lib/trusteeUtils";

type CrmFilter =
  | "ALL"
  | "MUKHYA"
  | "TRUSTEE"
  | "ROOM_DONOR"
  | "USED_ANY"
  | "LIMIT_REACHED";

export default function TrusteeCrmPage() {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterMode, setFilterMode] = useState<CrmFilter>("ALL");
  const [page, setPage] = useState<number>(1);
  const [resettingQuota, setResettingQuota] = useState<boolean>(false);
  const pageSize = 40;

  const { data: swrBookingsData, isLoading, mutate: mutateBookings } = useSWR<any>(
    "/api/bookings",
    swrAdminFetcher,
    {
      fallbackData: getAdminCachedData<any>("/api/bookings"),
      revalidateOnFocus: true,
      keepPreviousData: true,
    }
  );

  const bookings = useMemo(
    () => swrBookingsData?.bookings || [],
    [swrBookingsData]
  );

  const usageMap = useMemo(() => computeTrusteeUsageMap(bookings), [bookings]);

  const handleResetTrusteeQuota = async (trusteeId: string, trusteeName: string, year: number) => {
    const events = usageMap[trusteeId]?.[year]?.refEvents || [];
    const bookingIds = Array.from(new Set(events.flatMap((ev) => ev.bookingIds || [])));
    if (bookingIds.length === 0) return;

    const ok = window.confirm(
      `શું તમે "${trusteeName}" ના વર્ષ ${year} ના તમામ ${events.length} રેફરન્સ રીસેટ કરીને 0/${TRUSTEE_REF_ANNUAL_LIMIT} કરવા માંગો છો?`
    );
    if (!ok) return;

    setResettingQuota(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: bookingIds[0],
          ids: bookingIds,
          trusteeMeta: null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "રીસેટ કરવામાં નિષ્ફળ");
      }
      clearAdminClientCache();
      notifyBookingsUpdated();
      await mutateBookings();
    } catch (err: any) {
      alert(err.message || "Error resetting trustee quota");
    } finally {
      setResettingQuota(false);
    }
  };

  const counts = useMemo(() => {
    let trustees = 0;
    let mukhya = 0;
    let donors = 0;
    let limitReached = 0;
    let usedAny = 0;
    let totalRefsUsed = 0;

    for (const item of TRUSTEE_MASTER_LIST) {
      if (item.type === "ROOM_DONOR") {
        donors++;
      } else {
        trustees++;
        if (item.isMukhya) mukhya++;
        const u = usageMap[item.id]?.[selectedYear];
        const refCount = u?.refEvents?.length || 0;
        const selfCount = u?.selfEvents?.length || 0;
        totalRefsUsed += refCount;
        if (refCount >= TRUSTEE_REF_ANNUAL_LIMIT) limitReached++;
        if (refCount > 0 || selfCount > 0) usedAny++;
      }
      if (item.type === "ROOM_DONOR") {
        const dCount = usageMap[item.id]?.[selectedYear]?.donorEvents?.length || 0;
        if (dCount > 0) usedAny++;
      }
    }

    return {
      total: TRUSTEE_MASTER_LIST.length,
      trustees,
      mukhya,
      donors,
      limitReached,
      usedAny,
      totalRefsUsed,
    };
  }, [usageMap, selectedYear]);

  const filteredList = useMemo(() => {
    const baseFilter: "ALL" | "TRUSTEE" | "MUKHYA" | "ROOM_DONOR" =
      filterMode === "MUKHYA"
        ? "MUKHYA"
        : filterMode === "TRUSTEE"
        ? "TRUSTEE"
        : filterMode === "ROOM_DONOR"
        ? "ROOM_DONOR"
        : "ALL";

    const searched = searchTrustees(TRUSTEE_MASTER_LIST, searchQuery, baseFilter);

    if (filterMode === "LIMIT_REACHED") {
      return searched.filter((item) => {
        if (item.type !== "TRUSTEE") return false;
        const refCount = usageMap[item.id]?.[selectedYear]?.refEvents?.length || 0;
        return refCount >= TRUSTEE_REF_ANNUAL_LIMIT;
      });
    }

    if (filterMode === "USED_ANY") {
      return searched.filter((item) => {
        const u = usageMap[item.id]?.[selectedYear];
        if (!u) return false;
        return (
          u.refEvents.length + u.selfEvents.length + u.donorEvents.length > 0
        );
      });
    }

    return searched;
  }, [searchQuery, filterMode, usageMap, selectedYear]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedList = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, safePage]);

  const [selectedId, setSelectedId] = useState<string>(
    TRUSTEE_MASTER_LIST[0]?.id || ""
  );

  const selectedTrustee: TrusteeMasterItem | null = useMemo(() => {
    return (
      filteredList.find((x) => x.id === selectedId) ||
      TRUSTEE_MASTER_LIST.find((x) => x.id === selectedId) ||
      filteredList[0] ||
      null
    );
  }, [filteredList, selectedId]);

  const selectedUsage = useMemo(() => {
    if (!selectedTrustee) {
      return { refEvents: [], selfEvents: [], donorEvents: [] };
    }
    return (
      usageMap[selectedTrustee.id]?.[selectedYear] || {
        refEvents: [],
        selfEvents: [],
        donorEvents: [],
      }
    );
  }, [selectedTrustee, usageMap, selectedYear]);

  const otherYearRefs = useMemo(() => {
    if (!selectedTrustee) return [];
    const byYear = usageMap[selectedTrustee.id] || {};
    return Object.entries(byYear)
      .filter(([yr, val]) => Number(yr) !== selectedYear && (val?.refEvents?.length || 0) > 0)
      .map(([yr, val]) => ({ year: Number(yr), events: val.refEvents }))
      .sort((a, b) => b.year - a.year);
  }, [selectedTrustee, usageMap, selectedYear]);

  const activeQuotaYear =
    selectedUsage.refEvents.length > 0
      ? selectedYear
      : otherYearRefs.length > 0
      ? otherYearRefs[0].year
      : selectedYear;

  const activeQuotaRefEvents =
    selectedUsage.refEvents.length > 0
      ? selectedUsage.refEvents
      : otherYearRefs.length > 0
      ? otherYearRefs[0].events
      : [];

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const b of bookings) {
      const y = new Date(b.startDate).getFullYear();
      if (!isNaN(y) && y >= 2020 && y <= 2035) yrs.add(y);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [bookings, currentYear]);

  return (
    <div className="space-y-5 pb-12">
      {/* CRM Top Hero Header */}
      <div className="bg-gradient-to-r from-red-900 via-red-800 to-amber-900 rounded-2xl p-5 sm:p-6 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-300 text-xs font-black uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            <span>Shree Saurashtra Patel Samaj • Trustee & Donor CRM</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black mt-1 flex items-center gap-2">
            <span>🤝 ટ્રસ્ટી અને રૂમ દાતા CRM (Trustee CRM)</span>
          </h1>
          <p className="text-xs text-amber-100/90 mt-1">
            ૫૯૪ ટ્રસ્ટીઓ (⭐ {counts.mukhya} મુખ્ય ટ્રસ્ટી) અને {counts.donors} રૂમ દાતાઓ • ટ્રસ્ટી રેફરન્સ વર્ષમાં મહત્તમ ૩ વખત | સ્વ-બુકિંગ & રૂમ દાતા અમર્યાદિત
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-white/10 px-3.5 py-2 rounded-xl border border-white/20 shrink-0">
          <Calendar className="w-4 h-4 text-amber-300" />
          <span className="text-xs font-bold text-amber-100">વર્ષ (Year):</span>
          <div className="flex items-center gap-1">
            {availableYears.map((y) => {
              let yrRefCount = 0;
              for (const tid of Object.keys(usageMap)) {
                yrRefCount += usageMap[tid]?.[y]?.refEvents?.length || 0;
              }
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => setSelectedYear(y)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1 ${
                    selectedYear === y
                      ? "bg-amber-400 text-red-950 shadow-xs"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  <span>{y}</span>
                  {yrRefCount > 0 && (
                    <span
                      className={`text-[10px] px-1 rounded-full font-mono ${
                        selectedYear === y
                          ? "bg-red-900 text-white"
                          : "bg-amber-300 text-red-950"
                      }`}
                    >
                      {yrRefCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4 KPI Cards */}
      {counts.totalRefsUsed === 0 &&
        availableYears.some((y) => {
          if (y === selectedYear) return false;
          return Object.values(usageMap).some(
            (u) => (u[y]?.refEvents?.length || 0) > 0
          );
        }) && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-xs font-bold text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              💡 વર્ષ {selectedYear} માં હજુ 0 રેફરન્સ છે, પરંતુ અન્ય વર્ષની તારીખો માટે રેફરન્સ નોંધાયેલા છે:
            </span>
            <div className="flex items-center gap-1.5">
              {availableYears
                .filter((y) => y !== selectedYear)
                .map((y) => {
                  let cnt = 0;
                  for (const tid of Object.keys(usageMap)) {
                    cnt += usageMap[tid]?.[y]?.refEvents?.length || 0;
                  }
                  if (cnt === 0) return null;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => setSelectedYear(y)}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black cursor-pointer"
                    >
                      {y} જુઓ ({cnt} રેફરન્સ)
                    </button>
                  );
                })}
            </div>
          </div>
        )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>કુલ ટ્રસ્ટીઓ (Trustees)</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {counts.trustees}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            કુલ માસ્ટર લિસ્ટ: {counts.total}
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-50 to-amber-50/70 rounded-2xl border-2 border-emerald-300 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-black text-emerald-900">
            <span>⭐ મુખ્ય ટ્રસ્ટી (Main)</span>
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          </div>
          <div className="text-2xl font-black text-emerald-950 font-mono mt-1">
            {counts.mukhya}
          </div>
          <div className="text-[11px] text-emerald-800 font-semibold mt-0.5">
            ગ્રીન હાઇલાઇટ કરેલ મુખ્ય ટ્રસ્ટીઓ
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-amber-900">
            <span>🏠 રૂમ દાતા (Room Donors)</span>
            <Award className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-950 font-mono mt-1">
            {counts.donors}
          </div>
          <div className="text-[11px] text-amber-800 mt-0.5">
            અમર્યાદિત ડિસ્કાઉન્ટ પાત્ર
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-rose-800">
            <span>🚫 ૩/૩ લિમિટ પૂર્ણ ({selectedYear})</span>
            <Shield className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-900 font-mono mt-1">
            {counts.limitReached}
          </div>
          <div className="text-[11px] text-rose-700 mt-0.5">
            કુલ વપરાયેલ રેફરન્સ: {counts.totalRefsUsed}
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder='ટ્રસ્ટી કે દાતાનું નામ, ફોન, નંબર લખો... ("Shri " વગર સીધું નામ લખી શકો)'
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-800"
            />
          </div>

          <div className="text-[11px] font-bold text-slate-500 shrink-0">
            મળેલા રેકોર્ડ્સ: <span className="text-slate-900 font-black">{filteredList.length}</span>
            {isLoading && <span className="ml-2 text-amber-700">અપડેટ થઈ રહ્યું છે...</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
          {[
            { key: "ALL", label: `બધા (${counts.total})` },
            { key: "MUKHYA", label: `⭐ મુખ્ય ટ્રસ્ટી (${counts.mukhya})` },
            { key: "TRUSTEE", label: `બધા ટ્રસ્ટી (${counts.trustees})` },
            { key: "ROOM_DONOR", label: `🏠 રૂમ દાતા (${counts.donors})` },
            { key: "USED_ANY", label: `ડિસ્કાઉન્ટ વપરાયેલ (${counts.usedAny})` },
            { key: "LIMIT_REACHED", label: `🚫 ૩/૩ લિમિટ પૂર્ણ (${counts.limitReached})` },
          ].map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => {
                setFilterMode(pill.key as CrmFilter);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl border transition cursor-pointer ${
                filterMode === pill.key
                  ? "bg-red-800 text-white border-red-900 shadow-xs"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail CRM Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Trustee Directory List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
            <span>ટ્રસ્ટી / દાતા યાદી</span>
            <span className="font-mono text-[11px] text-slate-500">
              પેજ {safePage} / {totalPages}
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {paginatedList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 font-medium">
                કોઈ ટ્રસ્ટી કે રૂમ દાતા મળેલ નથી.
              </div>
            ) : (
              paginatedList.map((item) => {
                const u = usageMap[item.id]?.[selectedYear];
                const refUsed = u?.refEvents?.length || 0;
                const isLimit = item.type === "TRUSTEE" && refUsed >= TRUSTEE_REF_ANNUAL_LIMIT;
                const isSelected = selectedTrustee?.id === item.id;
                const cleanGu = stripHonorificPrefix(item.nameGu);
                const cleanEn = stripHonorificPrefix(item.nameEn);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left p-3 transition flex items-start justify-between gap-2.5 cursor-pointer ${
                      isSelected
                        ? "bg-amber-50/90 border-l-4 border-red-800"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {item.isMukhya && (
                          <span
                            title="મુખ્ય ટ્રસ્ટી (Main Trustee)"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-black shrink-0"
                          >
                            <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
                            <span>મુખ્ય</span>
                          </span>
                        )}
                        <span className="text-xs font-black text-slate-900 truncate">
                          {cleanGu || cleanEn}
                        </span>
                      </div>
                      {cleanEn && cleanGu && (
                        <div className="text-[11px] text-slate-500 truncate">{cleanEn}</div>
                      )}
                      <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 pt-0.5">
                        {item.type === "TRUSTEE" ? (
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-bold">
                            ટ્રસ્ટી #{item.trusteeNo}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-bold">
                            રૂમ દાતા {item.roomNo ? `#${item.roomNo}` : ""}
                          </span>
                        )}
                        {item.phone && <span>📞 {item.phone}</span>}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {item.type === "ROOM_DONOR" ? (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                          અમર્યાદિત
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-0.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black font-mono ${
                              isLimit
                                ? "bg-rose-100 text-rose-800 border border-rose-300"
                                : refUsed > 0
                                ? "bg-amber-100 text-amber-900 border border-amber-300"
                                : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            }`}
                          >
                            Ref: {refUsed}/{TRUSTEE_REF_ANNUAL_LIMIT}
                          </span>
                          {refUsed === 0 &&
                            Object.entries(usageMap[item.id] || {})
                              .filter(([yr, val]) => Number(yr) !== selectedYear && (val?.refEvents?.length || 0) > 0)
                              .slice(0, 1)
                              .map(([yr, val]) => (
                                <span
                                  key={yr}
                                  className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200"
                                >
                                  {yr}: {val.refEvents.length}/{TRUSTEE_REF_ANNUAL_LIMIT}
                                </span>
                              ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="p-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> પાછળ
              </button>
              <span className="font-mono font-bold text-slate-600">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                આગળ <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right: Selected Trustee CRM Profile & Quota Details */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-5 lg:sticky lg:top-4">
          {!selectedTrustee ? (
            <div className="p-10 text-center text-sm text-slate-500">
              વિગત જોવા માટે ડાબી બાજુથી ટ્રસ્ટી કે દાતા પસંદ કરો.
            </div>
          ) : (
            <>
              {/* Profile Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedTrustee.isMukhya && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-950 border border-emerald-400 text-xs font-black">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                        <span>⭐ મુખ્ય ટ્રસ્ટી (Main Trustee)</span>
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 text-xs font-bold">
                      {selectedTrustee.type === "ROOM_DONOR"
                        ? `🏠 રૂમ દાતા ${selectedTrustee.roomNo ? `(રૂમ #${selectedTrustee.roomNo})` : ""}`
                        : `ટ્રસ્ટી નં: #${selectedTrustee.trusteeNo}`}
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {selectedTrustee.nameGu || selectedTrustee.nameEn}
                  </h2>
                  {selectedTrustee.nameEn && selectedTrustee.nameGu && (
                    <div className="text-xs font-semibold text-slate-500">
                      {selectedTrustee.nameEn}
                    </div>
                  )}
                </div>

                {selectedTrustee.phone && (
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`tel:${selectedTrustee.phone}`}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-blue-600" />
                      <span>{selectedTrustee.phone}</span>
                    </a>
                    <a
                      href={`https://wa.me/91${selectedTrustee.phone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Discount Eligibility & Quota Rules Card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedTrustee.type === "TRUSTEE" && (
                  <div
                    className={`p-4 rounded-2xl border-2 space-y-2 ${
                      activeQuotaRefEvents.length >= TRUSTEE_REF_ANNUAL_LIMIT
                        ? "bg-rose-50 border-rose-300"
                        : "bg-amber-50/70 border-amber-300"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-black gap-2">
                      <span className="text-slate-900">
                        ટ્રસ્ટી રેફરન્સ ક્વોટા ({activeQuotaYear})
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm">
                          {activeQuotaRefEvents.length} / {TRUSTEE_REF_ANNUAL_LIMIT}
                        </span>
                        <button
                          type="button"
                          disabled={resettingQuota || activeQuotaRefEvents.length === 0}
                          onClick={() =>
                            handleResetTrusteeQuota(
                              selectedTrustee.id,
                              stripHonorificPrefix(selectedTrustee.nameGu || selectedTrustee.nameEn),
                              activeQuotaYear
                            )
                          }
                          title="ટેસ્ટિંગ માટે આ ટ્રસ્ટીનો રેફરન્સ ક્વોટા 0/3 પર રીસેટ કરો (Reset to 0/3)"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{resettingQuota ? "..." : "રીસેટ (0/3)"}</span>
                        </button>
                      </div>
                    </div>

                    {/* 3-slot visual bar */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={idx}
                          className={`h-2.5 rounded-full ${
                            idx < activeQuotaRefEvents.length
                              ? activeQuotaRefEvents.length >= TRUSTEE_REF_ANNUAL_LIMIT
                                ? "bg-rose-600"
                                : "bg-amber-500"
                              : "bg-white border border-slate-300"
                          }`}
                        />
                      ))}
                    </div>

                    <div className="text-[11px] font-bold flex items-center justify-between gap-2 flex-wrap">
                      {activeQuotaRefEvents.length >= TRUSTEE_REF_ANNUAL_LIMIT ? (
                        <span className="text-rose-800 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          વર્ષ {activeQuotaYear} ના ૩/૩ રેફરન્સ પૂર્ણ — વધુ રેફરન્સ ડિસ્કાઉન્ટ બંધ
                        </span>
                      ) : (
                        <span className="text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          બાકી રેફરન્સ: {TRUSTEE_REF_ANNUAL_LIMIT - activeQuotaRefEvents.length} વખત ઉપલબ્ધ
                        </span>
                      )}
                      {activeQuotaYear !== selectedYear && (
                        <button
                          type="button"
                          onClick={() => setSelectedYear(activeQuotaYear)}
                          className="px-2 py-0.5 rounded-md bg-amber-200/80 hover:bg-amber-300 text-amber-950 text-[10px] font-black cursor-pointer"
                        >
                          વર્ષ {activeQuotaYear} પર જાઓ
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 space-y-1.5">
                  <div className="text-xs font-black text-emerald-950">
                    {selectedTrustee.type === "ROOM_DONOR"
                      ? "🏠 રૂમ દાતા સ્વ-ડિસ્કાઉન્ટ"
                      : "🛡️ ટ્રસ્ટી સ્વ-ડિસ્કાઉન્ટ (Self)"}
                  </div>
                  <div className="text-lg font-black text-emerald-800">
                    અમર્યાદિત (Unlimited)
                  </div>
                  <div className="text-[11px] text-emerald-800 font-semibold">
                    વર્ષ {selectedYear} માં વપરાયેલ:{" "}
                    <span className="font-mono font-black">
                      {selectedTrustee.type === "ROOM_DONOR"
                        ? selectedUsage.donorEvents.length
                        : selectedUsage.selfEvents.length}
                    </span>{" "}
                    વખત
                  </div>
                </div>
              </div>

              {/* Reference Usage History Table */}
              {selectedTrustee.type === "TRUSTEE" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-black text-slate-800">
                    <span>
                      વર્ષ {activeQuotaYear} માં રેફરન્સથી થયેલ બુકિંગ્સ ({activeQuotaRefEvents.length}/3)
                    </span>
                  </div>
                  {activeQuotaRefEvents.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                      વર્ષ {selectedYear} માં હજુ સુધી કોઈ ટ્રસ્ટી રેફરન્સ ડિસ્કાઉન્ટ વપરાયું નથી.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeQuotaRefEvents.map((ev, idx) => (
                        <div
                          key={ev.partyKey || idx}
                          className="p-3 rounded-xl bg-amber-50/50 border border-amber-200 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-black text-slate-900">
                              #{idx + 1}. {ev.partyName}
                            </div>
                            <div className="text-[11px] text-slate-600 font-mono">
                              📅 {ev.dateStr} • {ev.bookingNumber} • 📞 {ev.customerPhone}
                            </div>
                            {ev.facilityNames.length > 0 && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {ev.facilityNames.join(" + ")}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <div className="font-mono font-black text-emerald-800">
                              રાહત: ₹{ev.discountAmount.toLocaleString("en-IN")}
                            </div>
                            <Link
                              href={`/admin/bookings?search=${encodeURIComponent(ev.partyName)}`}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline"
                            >
                              જુઓ <ExternalLink className="w-2.5 h-2.5" />
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Self / Donor Usage History */}
              {(selectedUsage.selfEvents.length > 0 ||
                selectedUsage.donorEvents.length > 0) && (
                <div className="space-y-2">
                  <div className="text-xs font-black text-slate-800">
                    સ્વ-બુકિંગ / દાતા બુકિંગ્સ ({selectedYear})
                  </div>
                  <div className="space-y-2">
                    {[...selectedUsage.selfEvents, ...selectedUsage.donorEvents].map(
                      (ev, idx) => (
                        <div
                          key={ev.partyKey || idx}
                          className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-black text-slate-900">{ev.partyName}</div>
                            <div className="text-[11px] text-slate-600 font-mono">
                              📅 {ev.dateStr} • {ev.bookingNumber}
                            </div>
                          </div>
                          <div className="font-mono font-black text-emerald-800">
                            રાહત: ₹{ev.discountAmount.toLocaleString("en-IN")}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
