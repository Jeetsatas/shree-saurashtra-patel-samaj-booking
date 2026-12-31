"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { getAdminCachedData, swrAdminFetcher } from "@/lib/admin-client-cache";
import { TRUSTEE_MASTER_LIST } from "@/lib/trusteeUtils";
import { parseDecorationCharge, parseExtraCharge } from "@/lib/slotUtils";
import {
  toGujaratiDigits,
  transliterateEnglishToGujarati,
} from "@/lib/gujaratiTransliterate";
import {
  FileSpreadsheet,
  Download,
  Printer,
  Calendar,
  Building2,
  TrendingUp,
  BarChart3,
  ShieldCheck,
  Search,
  RefreshCw,
  FileText,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowLeft,
  ChevronRight,
  Flame,
  Wallet,
  Clock,
  ArrowRight,
  Receipt,
  Users,
  Building,
} from "lucide-react";

function AuditReportsContent() {
  const searchParams = useSearchParams();
  const partyParam = searchParams.get("party") || "";

  const [selectedYear, setSelectedYear] = useState<string>("ALL"); // Default ALL to sync with Payment Stithi
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState(partyParam);
  const [activeLedgerTab, setActiveLedgerTab] = useState<"PARTY_WISE" | "SINGLE_SLOTS" | "DEPOSIT_LEDGER" | "DEDUCTION_LEDGER" | "SUPPLEMENTARY" | "ARRANGER_PRINT" | "AGM_REPORT">("PARTY_WISE");
  const [arrangerFromDate, setArrangerFromDate] = useState<string>("");
  const [arrangerToDate, setArrangerToDate] = useState<string>("");
  const [arrangerPrintLang, setArrangerPrintLang] = useState<"EN" | "GU">("EN");
  const [arrangerFontSize, setArrangerFontSize] = useState<"SM" | "MD" | "LG" | "XL">("MD");
  const [agmPeriodMode, setAgmPeriodMode] = useState<"ALL" | "FY" | "CUSTOM">("FY");
  const [agmFyStartYear, setAgmFyStartYear] = useState<number>(() => {
    const now = new Date();
    // Indian Financial Year starts April 1: Jan-Mar belong to previous FY start year
    return now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
  });
  const [agmFromDate, setAgmFromDate] = useState<string>("");
  const [agmToDate, setAgmToDate] = useState<string>("");
  const [depositStatusFilter, setDepositStatusFilter] = useState<"ALL" | "HELD" | "REFUNDED" | "PARTIAL_DEDUCT_REFUND" | "FORFEITED_TO_INCOME" | "REVERSED_REFUND">("ALL");

  const auditUrl = useMemo(() => {
    const params = new URLSearchParams({
      year: selectedYear,
      month: selectedMonth,
      status: selectedStatus,
      format: "json",
    });
    return `/api/reports/audit?${params.toString()}`;
  }, [selectedYear, selectedMonth, selectedStatus]);

  const {
    data: swrData,
    error: swrError,
    isLoading,
    mutate: mutateAudit,
  } = useSWR<any>(auditUrl, swrAdminFetcher, {
    fallbackData: getAdminCachedData<any>(auditUrl),
    keepPreviousData: true,
    revalidateOnFocus: true,
  });

  const data = swrData ?? null;
  const loading = !data && isLoading;
  const error = swrError ? swrError?.message || "Failed to load audit reports" : null;

  const fetchAuditData = () => {
    mutateAudit();
  };

  useEffect(() => {
    if (partyParam) {
      setSearchQuery(partyParam);
    }
  }, [partyParam]);

  // Download CA or Tally CSV
  const handleDownloadCsv = (type: "ca" | "tally") => {
    const params = new URLSearchParams({
      year: selectedYear,
      month: selectedMonth,
      status: selectedStatus,
      format: type === "ca" ? "csv_ca" : "csv_tally",
    });
    window.open(`/api/reports/audit?${params.toString()}`, "_blank");
  };

  // Filtered party groups (matching Payment Stithi)
  const filteredParties = useMemo(() => {
    if (!data?.partyGroups) return [];
    if (!searchQuery.trim()) return data.partyGroups;
    const q = searchQuery.toLowerCase().trim();
    return data.partyGroups.filter((g: any) => {
      const name = (g.customerName || "").toLowerCase();
      const phone = (g.customerPhone || "").toLowerCase();
      const num = (g.primaryBookingNumber || "").toLowerCase();
      const bNums = (g.bookingNumbers || "").toLowerCase();
      const fac = (g.facilityNames || "").toLowerCase();
      const ev = (g.eventType || "").toLowerCase();
      return (
        name.includes(q) ||
        phone.includes(q) ||
        num.includes(q) ||
        bNums.includes(q) ||
        fac.includes(q) ||
        ev.includes(q)
      );
    });
  }, [data, searchQuery]);

  // Filtered single bookings
  const filteredBookings = useMemo(() => {
    if (!data?.bookings) return [];
    if (!searchQuery.trim()) return data.bookings;
    const q = searchQuery.toLowerCase().trim();
    return data.bookings.filter((b: any) => {
      const name = (b.customerName || "").toLowerCase();
      const phone = (b.customerPhone || "").toLowerCase();
      const num = (b.bookingNumber || "").toLowerCase();
      const fac = (b.facility?.name || "").toLowerCase();
      const ev = (b.eventType || "").toLowerCase();
      return (
        name.includes(q) ||
        phone.includes(q) ||
        num.includes(q) ||
        fac.includes(q) ||
        ev.includes(q)
      );
    });
  }, [data, searchQuery]);

  // Recalculated dynamic sums for Party Groups Table Footer
  const partyTotals = useMemo(() => {
    let gross = 0;
    let disc = 0;
    let income = 0;
    let dep = 0;
    let billed = 0;
    let jama = 0;
    let rem = 0;
    for (const g of filteredParties) {
      gross += Number(g.total || 0);
      disc += Number(g.discountAmount || 0);
      income += Number(g.incomeAmount ?? g.totalWithDiscount ?? 0);
      dep += Number(g.depositAmount ?? g.deposit ?? 0);
      billed += Number(g.net || 0);
      jama += Number(g.totalJama || 0);
      rem += Number(g.netRemaining || 0);
    }
    return { gross, disc, income, dep, billed, jama, rem };
  }, [filteredParties]);

  const supplementaryAuditRows = useMemo(() => {
    return filteredBookings.filter((b: any) => {
      const et = String(b?.eventType || "").toLowerCase();
      const nt = String(b?.notes || "").toLowerCase();
      return (
        et.includes("supplementary") ||
        nt.includes("સપ્લીમેન્ટરી") ||
        nt.includes("[supplementary")
      );
    });
  }, [filteredBookings]);

  const supplementaryAuditSummary = useMemo(() => {
    let totalAmount = 0;
    let paidAmount = 0;
    let pendingAmount = 0;
    for (const b of supplementaryAuditRows) {
      const amt = Number(b.incomeAmount ?? b.netAmount ?? b.totalAmount ?? 0);
      totalAmount += amt;
      if (b.paymentStatus === "PAID") {
        paidAmount += amt;
      } else {
        pendingAmount += amt;
      }
    }
    return { totalAmount, paidAmount, pendingAmount };
  }, [supplementaryAuditRows]);

  const agmDateBounds = useMemo(() => {
    if (agmPeriodMode === "FY") {
      return {
        from: `${agmFyStartYear}-04-01`,
        to: `${agmFyStartYear + 1}-03-31`,
      };
    }
    if (agmPeriodMode === "CUSTOM") {
      return {
        from: agmFromDate || "",
        to: agmToDate || "",
      };
    }
    return { from: "", to: "" };
  }, [agmPeriodMode, agmFyStartYear, agmFromDate, agmToDate]);

  const phoneToGuNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of TRUSTEE_MASTER_LIST) {
      if (t.phone && t.nameGu && /[\u0A80-\u0AFF]/.test(t.nameGu)) {
        map[t.phone] = t.nameGu;
      }
    }
    for (const b of data?.bookings || []) {
      const p = String(b.customerPhone || "").replace(/\D/g, "").slice(-10);
      const nm = String(b.customerName || "").trim();
      if (p.length === 10 && nm && /[\u0A80-\u0AFF]/.test(nm) && !/[a-zA-Z]/.test(nm)) {
        map[p] = nm;
      }
    }
    return map;
  }, [data]);

  const agmAvailableFys = useMemo(() => {
    const fySet = new Set<number>([2024, 2025, 2026, 2027]);
    for (const b of data?.bookings || []) {
      const dt = new Date(b.startDate);
      if (isNaN(dt.getTime())) continue;
      const fy = dt.getMonth() < 3 ? dt.getFullYear() - 1 : dt.getFullYear();
      if (fy >= 2020 && fy <= 2035) fySet.add(fy);
    }
    return Array.from(fySet).sort((a, b) => b - a);
  }, [data]);

  const agmSummary = useMemo(() => {
    const { from, to } = agmDateBounds;
    const inRangeDateStr = (dInput: any) => {
      if (!from && !to) return true;
      if (!dInput) return false;
      const dt = new Date(dInput);
      if (isNaN(dt.getTime())) return false;
      const ds = dt.toISOString().split("T")[0];
      if (from && ds < from) return false;
      if (to && ds > to) return false;
      return true;
    };

    const scopedParties = filteredParties.filter((g: any) =>
      inRangeDateStr(g.dateRange?.startDate || g.bookings?.[0]?.startDate)
    );
    const scopedBookings = filteredBookings.filter((b: any) =>
      inRangeDateStr(b.startDate)
    );

    let weddingCount = 0;
    let familyOtherCount = 0;
    let supplementaryCount = 0;
    let discountedPartiesCount = 0;
    let totalDiscountGiven = 0;
    let grossRent = 0;
    let decorationIncome = 0;
    let extraIncome = 0;
    let netBookingIncome = 0;
    let depositIncomeAdded = 0;
    let totalEffectiveIncome = 0;
    let totalJama = 0;
    let totalPending = 0;
    let heldDeposit = 0;
    let refundedDeposit = 0;
    let settledParties = 0;

    for (const g of scopedParties) {
      const ev = String(g.eventType || "").toLowerCase();
      if (ev.includes("supplementary") || ev.includes("temp")) {
        supplementaryCount++;
      } else if (ev.includes("wedding") || ev.includes("લગ્ન") || ev.includes("marriage")) {
        weddingCount++;
      } else {
        familyOtherCount++;
      }

      const disc = Number(g.discountAmount || 0);
      if (disc > 0) {
        discountedPartiesCount++;
        totalDiscountGiven += disc;
      }

      const partyDeco = Math.max(Number(g.decorationAmount || 0), Number(g.decorationJamaTotal || 0));
      const extraDecoFromJama = Math.max(0, Number(g.decorationJamaTotal || 0) - Number(g.decorationAmount || 0));
      grossRent += Number(g.total || 0);
      decorationIncome += partyDeco;
      extraIncome += Number(g.extraAmount || 0);
      netBookingIncome += Number(g.totalWithDiscount ?? Math.max(0, Number(g.total || 0) - disc)) + extraDecoFromJama;
      depositIncomeAdded += Number(g.depositIncomeRecognized || 0);
      totalEffectiveIncome += Number(g.incomeAmount ?? g.effectiveIncome ?? g.totalWithDiscount ?? 0) + extraDecoFromJama;
      totalJama += Number(g.totalJama || 0);
      totalPending += Number(g.netRemaining || 0);

      const dStatus = g.depositStatus || "HELD";
      const dep = Number(g.depositAmount ?? g.deposit ?? 0);
      if (dStatus === "REFUNDED" || dStatus === "REVERSED_REFUND") {
        refundedDeposit += Number(g.depositRefundedAmount || dep);
      } else if (dStatus === "PARTIAL_DEDUCT_REFUND") {
        refundedDeposit += Number(g.depositRefundedAmount || 0);
      } else if (dStatus === "HELD") {
        heldDeposit += dep;
      }

      if (g.paymentStatus === "PAID") settledParties++;
    }

    const eventGroups: Record<string, { count: number; income: number }> = {};
    for (const g of scopedParties) {
      const label = g.eventType || "અન્ય પ્રસંગ";
      if (!eventGroups[label]) eventGroups[label] = { count: 0, income: 0 };
      eventGroups[label].count += 1;
      eventGroups[label].income += Number(g.incomeAmount ?? g.totalWithDiscount ?? 0);
    }

    const facMap: Record<string, { id: string; name: string; bookingsCount: number; revenue: number }> = {};
    for (const b of scopedBookings) {
      if (b.status === "CANCELLED") continue;
      const fid = b.facilityId || b.facility?.id || b.facility?.name || "other";
      const fname = b.facility?.name || "-";
      if (!facMap[fid]) {
        facMap[fid] = { id: fid, name: fname, bookingsCount: 0, revenue: 0 };
      }
      facMap[fid].bookingsCount += 1;
      facMap[fid].revenue +=
        Number(b.netAmount ?? b.totalAmount ?? 0) +
        (parseDecorationCharge(b.notes)?.amount || 0) +
        (parseExtraCharge(b.notes)?.amount || 0);
    }
    const facTotalRev = Object.values(facMap).reduce((s, f) => s + f.revenue, 0);
    const facilityList = Object.values(facMap)
      .map((f) => ({
        ...f,
        sharePercent: facTotalRev > 0 ? Math.round((f.revenue / facTotalRev) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      totalParties: scopedParties.length,
      totalSlots: scopedBookings.length,
      weddingCount,
      familyOtherCount,
      supplementaryCount,
      discountedPartiesCount,
      totalDiscountGiven,
      grossRent,
      decorationIncome,
      extraIncome,
      netBookingIncome,
      depositIncomeAdded,
      totalEffectiveIncome,
      totalJama,
      totalPending,
      heldDeposit,
      refundedDeposit,
      settledParties,
      facilityList,
      eventList: Object.entries(eventGroups)
        .map(([name, val]) => ({ name, ...val }))
        .sort((a, b) => b.count - a.count),
    };
  }, [filteredParties, filteredBookings, agmDateBounds]);

  const arrangerScheduleRows = useMemo(() => {
    const activeList = filteredBookings.filter((b: any) => b.status !== "CANCELLED");
    const groupedMap = new Map<
      string,
      {
        dateStr: string;
        dateObj: Date;
        customerName: string;
        customerPhone: string;
        eventType: string;
        facilities: { name: string; slot: string }[];
      }
    >();

    for (const b of activeList) {
      const dt = new Date(b.startDate);
      if (isNaN(dt.getTime())) continue;
      const dateStr = dt.toISOString().split("T")[0];
      if (arrangerFromDate && dateStr < arrangerFromDate) continue;
      if (arrangerToDate && dateStr > arrangerToDate) continue;

      const rawNotes = String(b.notes || "");
      const customFacMatch = rawNotes.match(/\[Custom Facility:\s*([^\]]+)\]/i);
      const facName = customFacMatch?.[1]?.trim() || b.facility?.name || "-";

      const name = String(b.customerName || "").trim();
      const phone = String(b.customerPhone || "").trim();
      const key = `${dateStr}__${name.toLowerCase()}__${phone}`;

      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          dateStr,
          dateObj: dt,
          customerName: name,
          customerPhone: phone,
          eventType: b.eventType || "-",
          facilities: [],
        });
      }
      const entry = groupedMap.get(key)!;
      entry.facilities.push({
        name: facName,
        slot: b.slot || "",
      });
    }

    return Array.from(groupedMap.values()).sort((a, b) => {
      if (a.dateStr !== b.dateStr) return a.dateStr.localeCompare(b.dateStr);
      return a.customerName.localeCompare(b.customerName);
    });
  }, [filteredBookings, arrangerFromDate, arrangerToDate]);

  const depositLedgerRows = useMemo(() => {
    if (!data?.partyGroups) return [];
    const q = searchQuery.toLowerCase().trim();
    const statusLabelMap: Record<string, string> = {
      HELD: "બાકી અનામત ચાલુ held pending",
      REFUNDED: "પરત કરેલ રિફંડ refunded returned",
      PARTIAL_DEDUCT_REFUND: "આંશિક કપાત બાકી પરત partial deduct refund",
      FORFEITED_TO_INCOME: "જપ્ત આવકમાં જમા forfeited income",
      REVERSED_REFUND: "રિવર્સ રિફંડ reversed",
    };

    return data.partyGroups.filter((g: any) => {
      const status = g.depositStatus || "HELD";
      if (depositStatusFilter !== "ALL" && status !== depositStatusFilter) {
        return false;
      }
      if (!q) return true;

      const depAmt = String(g.depositAmount ?? g.deposit ?? 0);
      const historyText = Array.isArray(g.depositRecord?.history)
        ? g.depositRecord.history
            .map((h: any) =>
              `${h.type || h.action || ""} ${h.status || ""} ${h.amount || ""} ${h.deductedAmount || ""} ${h.refundedAmount || ""} ${h.deductionReason || ""} ${h.remark || h.notes || ""} ${h.date || (h.at ? new Date(h.at).toLocaleDateString("en-GB") : "")}`
            )
            .join(" ")
        : "";

      const searchable = [
        g.customerName,
        g.customerPhone,
        g.primaryBookingNumber,
        g.bookingNumbers,
        g.facilityNames,
        g.eventType,
        g.dateRange?.label,
        depAmt,
        status,
        statusLabelMap[status] || "",
        g.reverseRemark,
        historyText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchable.includes(q);
    });
  }, [data, searchQuery, depositStatusFilter]);

  const depositLedgerSummary = useMemo(() => {
    let totalExpected = 0;
    let totalHeld = 0;
    let totalRefunded = 0;
    let totalForfeited = 0;
    let heldCount = 0;
    let refundedCount = 0;
    let forfeitedCount = 0;
    let reversedCount = 0;

    for (const g of depositLedgerRows) {
      const dep = Number(g.depositAmount ?? g.deposit ?? 0);
      const status = g.depositStatus || "HELD";
      totalExpected += dep;
      if (status === "REFUNDED") {
        totalRefunded += Number(g.depositRefundedAmount || dep);
        refundedCount++;
      } else if (status === "PARTIAL_DEDUCT_REFUND") {
        const inc = Number(g.depositIncomeRecognized || 0);
        const ref = Number(g.depositRefundedAmount ?? Math.max(0, dep - inc));
        totalForfeited += inc;
        totalRefunded += ref;
        refundedCount++;
      } else if (status === "FORFEITED_TO_INCOME") {
        totalForfeited += Number(g.depositIncomeRecognized || dep);
        forfeitedCount++;
      } else if (status === "REVERSED_REFUND") {
        totalHeld += dep;
        reversedCount++;
      } else {
        totalHeld += dep;
        heldCount++;
      }
    }

    return {
      totalExpected,
      totalHeld,
      totalRefunded,
      totalForfeited,
      heldCount,
      refundedCount,
      forfeitedCount,
      reversedCount,
    };
  }, [depositLedgerRows]);

  const deductionLedgerRows = useMemo(() => {
    const rows: any[] = data?.deductionLedger || [];
    const q = searchQuery.toLowerCase().trim();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        (r.partyName || "").toLowerCase().includes(q) ||
        (r.customerPhone || "").toLowerCase().includes(q) ||
        (r.bookingNumber || "").toLowerCase().includes(q) ||
        (r.remarks || "").toLowerCase().includes(q) ||
        (r.cancelledAt || "").toLowerCase().includes(q)
    );
  }, [data, searchQuery]);

  // Recalculated dynamic sums for Single Bookings Table Footer
  const singleTotals = useMemo(() => {
    let gross = 0;
    let disc = 0;
    let income = 0;
    let dep = 0;
    for (const b of filteredBookings) {
      gross += Number(b.grossAmount || 0);
      disc += Number(b.discountAmount || 0);
      income += Number(b.incomeAmount ?? b.netAmount ?? 0);
      dep += Number(b.depositAmount || 0);
    }
    return { gross, disc, income, dep, total: income + dep };
  }, [filteredBookings]);

  const maxMonthlyRevenue = useMemo(() => {
    if (!data?.monthlyTrends) return 10000;
    return Math.max(...data.monthlyTrends.map((m: any) => m.revenue || 0), 10000);
  }, [data]);

  return (
    <div className="space-y-6 pb-12 print:p-0 print:space-y-4">
      {/* Top Breadcrumb & Controls (Hidden in Print) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold mb-1">
            <Link href="/admin" className="hover:text-blue-600 transition flex items-center">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              ડેશબોર્ડ (Dashboard)
            </Link>
            <ChevronRight className="w-3 h-3 text-slate-400" />
            <Link href="/admin/payments" className="hover:text-blue-600 transition">
              પેમેન્ટ સ્થિતિ (Payment Stithi)
            </Link>
            <ChevronRight className="w-3 h-3 text-slate-400" />
            <span className="text-slate-700 font-bold">ઓડિટ અને એનાલિટિક્સ</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-red-800" />
            વાર્ષિક ઓડિટ અને એનાલિટિક્સ રિપોર્ટ
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            શ્રી સૌરાષ્ટ્ર પટેલ સમાજ (નિકોલ - નરોડા) • આવક (Income) અને ડિપોઝિટ (Deposit) ઓડિટ રજિસ્ટર
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/payments"
            className="px-3 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 shadow-2xs transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
            title="પેમેન્ટ સ્થિતિ અને ખાતાવહી પેજ પર જાઓ"
          >
            <Wallet className="w-3.5 h-3.5 text-blue-600" />
            <span>પેમેન્ટ સ્થિતિ</span>
          </Link>

          <button
            type="button"
            onClick={fetchAuditData}
            disabled={loading}
            className="p-2 rounded-xl text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition active:scale-95 cursor-pointer disabled:opacity-50"
            title="રિપોર્ટ તાજો કરો"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-red-800" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => handleDownloadCsv("ca")}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
            title="CA / Auditor માટે આવક અને ડિપોઝિટ CSV એક્સપોર્ટ"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>CA ઓડિટ CSV</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadCsv("tally")}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white shadow-sm transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
            title="Tally Prime સુસંગત સેલ્સ રજિસ્ટર ડાઉનલોડ"
          >
            <Download className="w-4 h-4" />
            <span>Tally CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
            title="ટ્રસ્ટી મંડળ માટે પ્રિન્ટેબલ ઓડિટ શીટ"
          >
            <Printer className="w-4 h-4" />
            <span>પ્રિન્ટ શીટ</span>
          </button>
        </div>
      </div>

      {/* Trust Print Header (Only visible when printing) */}
      <div className="hidden print:block text-center border-b-2 border-red-900 pb-3 mb-4 space-y-1">
        <p className="text-[11px] font-bold text-red-900 tracking-wider">
          ॥ શ્રી ગણેશાય નમઃ ॥ ॥ શ્રી ખોડિયાર કૃપા ॥
        </p>
        <h1 className="text-xl font-black text-red-900">શ્રી સૌરાષ્ટ્ર પટેલ સમાજ</h1>
        <h2 className="text-xs font-bold text-slate-800 uppercase">
          Shree Saurashtra Patel Samaj, Nikol - Naroda, Ahmedabad
        </h2>
        <p className="text-[10px] text-slate-600">
          સત્તાવાર વાર્ષિક ઓડિટ, નાણાકીય હિસાબ અને ઓક્યુપન્સી રજિસ્ટર • નાણાકીય વર્ષ: {selectedYear === "ALL" ? "સમગ્ર રજિસ્ટર" : selectedYear}
        </p>
        <p className="text-[9px] text-slate-500 font-semibold">
          Registration No: E/15894/Ahmedabad (Public Charitable Trust) • GST Registration: Pending
        </p>
      </div>

      {/* LIVE SYNC STATUS WITH PAYMENT STITHI BANNER */}
      <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200/90 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-emerald-950 no-print">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0 mt-0.5 shadow-2xs">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="font-black text-sm flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>પેમેન્ટ સ્થિતિ (Payment Stithi) સાથે ૧૦૦% રિયલ-ટાઇમ સિંક</span>
              <span className="bg-emerald-200/80 text-emerald-900 text-[10px] px-2 py-0.5 rounded-full font-bold">
                લાઈવ હિસાબ સિંક
              </span>
            </div>
            <p className="text-[11px] text-emerald-900/90 mt-0.5 font-medium leading-relaxed">
              ઓડિટ પેજ અને પેમેન્ટ સ્થિતિ બંને એક જ સત્તાવાર ખાતાવહીનો ઉપયોગ કરે છે. તમામ <strong>{data?.summary?.totalParties || 0} પાર્ટીઓ</strong>, કુલ બુકિંગ આવક (Income), ડિપોઝિટ (Deposit), જમા અને બાકી રકમના આંકડા એકસમાન છે.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start md:self-center">
          <div className="bg-white/90 border border-emerald-200 rounded-xl px-3 py-1.5 text-right font-mono text-[11px]">
            <span className="text-slate-500 block text-[9px] font-sans">કુલ નેટ બિલિંગ</span>
            <span className="font-extrabold text-slate-900">₹{(data?.summary?.totalBilled || 0).toLocaleString("en-IN")}</span>
          </div>
          <Link
            href="/admin/payments"
            className="px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs transition flex items-center gap-1 shadow-2xs"
          >
            <span>ખાતાવહી જુઓ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Year & Period Filters (No Print) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs no-print flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-600 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            વર્ષ પસંદ કરો:
          </span>
          {["ALL", "2026", "2027", "2025"].map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setSelectedYear(yr)}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                selectedYear === yr
                  ? "bg-red-800 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {yr === "ALL" ? "બધા વર્ષો (All Years)" : yr}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-600">મહિનો:</span>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-800 rounded-xl px-2.5 py-1.5 font-bold focus:ring-2 focus:ring-red-800 focus:outline-none cursor-pointer"
          >
            <option value="ALL">આખું વર્ષ (12 Months)</option>
            <option value="1">1 - જાન્યુઆરી (Jan)</option>
            <option value="2">2 - ફેબ્રુઆરી (Feb)</option>
            <option value="3">3 - માર્ચ (Mar)</option>
            <option value="4">4 - એપ્રિલ (Apr)</option>
            <option value="5">5 - મે (May)</option>
            <option value="6">6 - જૂન (Jun)</option>
            <option value="7">7 - જુલાઈ (Jul)</option>
            <option value="8">8 - ઓગસ્ટ (Aug)</option>
            <option value="9">9 - સપ્ટેમ્બર (Sep)</option>
            <option value="10">10 - ઓક્ટોબર (Oct)</option>
            <option value="11">11 - નવેમ્બર (Nov)</option>
            <option value="12">12 - ડિસેમ્બર (Dec)</option>
          </select>

          <span className="font-bold text-slate-600 ml-2">સ્થિતિ:</span>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-800 rounded-xl px-2.5 py-1.5 font-bold focus:ring-2 focus:ring-red-800 focus:outline-none cursor-pointer"
          >
            <option value="ALL">બધી પાર્ટીઓ (All Parties)</option>
            <option value="CONFIRMED">કન્ફર્મ બુકિંગ્સ (Confirmed Only)</option>
          </select>
        </div>
      </div>

      {/* 6 TOP FINANCIAL KPI METRIC CARDS (FEATURING INCOME & DEPOSIT CLEARLY) */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 ${activeLedgerTab === "ARRANGER_PRINT" || activeLedgerTab === "AGM_REPORT" ? "no-print" : ""}`}>
        {/* 1. Total Booking Income (Revenue from bookings) */}
        <div className="bg-white p-3.5 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50/50 via-white to-white shadow-2xs">
          <div className="text-[11px] font-black text-emerald-900 uppercase tracking-wide flex items-center justify-between">
            <span>૧. કુલ બુકિંગ આવક (INCOME)</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-950 font-mono mt-1 tabular-nums">
            ₹{(data?.summary?.totalIncome ?? data?.summary?.netRevenue ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[10px] text-emerald-700 mt-1 font-bold">
            {data?.summary?.totalDepositsForfeited > 0 || data?.summary?.totalCancellationIncome > 0
              ? `(${data?.summary?.totalDepositsForfeited > 0 ? `ડિપોઝિટ: +₹${Number(data.summary.totalDepositsForfeited).toLocaleString("en-IN")}` : ""}${data?.summary?.totalDepositsForfeited > 0 && data?.summary?.totalCancellationIncome > 0 ? " • " : ""}${data?.summary?.totalCancellationIncome > 0 ? `રદ કપાત: +₹${Number(data.summary.totalCancellationIncome).toLocaleString("en-IN")}` : ""})`
              : "બધા બુકિંગ્સની ચોખ્ખી આવક"}
          </div>
        </div>

        {/* 2. Total Caution Deposit */}
        <div className="bg-white p-3.5 rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50/50 via-white to-white shadow-2xs">
          <div className="text-[11px] font-black text-amber-900 uppercase tracking-wide flex items-center justify-between">
            <span>૨. અનામત ડિપોઝિટ (DEPOSIT)</span>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-950 font-mono mt-1 tabular-nums">
            ₹{(data?.summary?.totalDepositsHeld || 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[10px] text-amber-800 mt-1 font-bold">
            {data?.summary?.totalDepositsRefunded > 0
              ? `રિફંડ થયેલ: ₹${Number(data.summary.totalDepositsRefunded).toLocaleString("en-IN")}`
              : "પરત મળવાપાત્ર અનામત"}
          </div>
        </div>

        {/* 3. Total Billed (Income + Deposit) */}
        <div className="bg-white p-3.5 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/30 to-white shadow-2xs">
          <div className="text-[11px] font-bold text-blue-900 uppercase tracking-wide flex items-center justify-between">
            <span>૩. કુલ બિલિંગ (NET BILLED)</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-blue-950 font-mono mt-1 tabular-nums">
            ₹{(data?.summary?.totalBilled || 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[10px] text-blue-700 mt-1 font-medium">
            આવક + ડિપોઝિટ
          </div>
        </div>

        {/* 4. Total Jama Collected */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wide flex items-center justify-between">
            <span>૪. જમા રકમ (JAMA PAID)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-900 font-mono mt-1 tabular-nums">
            ₹{(data?.summary?.totalReceivedJama || 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[10px] text-emerald-700 mt-1 font-medium">
            એડવાન્સ: ₹{(data?.summary?.totalAdvanceJama ?? data?.summary?.totalReceivedJama ?? 0).toLocaleString("en-IN")} • ડિપોઝિટ: ₹{(data?.summary?.totalDepositJama || 0).toLocaleString("en-IN")}{(data?.summary?.totalDecorationJama || 0) > 0 ? ` • ડેકોરેશન: ₹${Number(data.summary.totalDecorationJama).toLocaleString("en-IN")}` : ""}
          </div>
        </div>

        {/* 5. Total Net Remaining */}
        <div className="bg-white p-3.5 rounded-2xl border border-rose-200 shadow-2xs">
          <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wide flex items-center justify-between">
            <span>૫. બાકી રકમ (BALANCE)</span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-900 font-mono mt-1 tabular-nums">
            ₹{(data?.summary?.pendingBalance || 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[10px] text-rose-700 mt-1 font-bold">
            {(data?.summary?.pendingBalance || 0) === 0 ? "સંપૂર્ણ ચુકતે" : "વસૂલવાપાત્ર બાકી"}
          </div>
        </div>

        {/* 6. Total Parties */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide flex items-center justify-between">
            <span>૬. પાર્ટીઓ (PARTIES)</span>
            <Building className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono mt-1 tabular-nums">
            {data?.summary?.totalParties || 0}
          </div>
          <div className="text-[10px] text-slate-500 mt-1 truncate">
            {data?.summary?.totalBookings || 0} સુવિધા સ્લોટ્સ
          </div>
        </div>
      </div>

      {/* Analytics Visual Charts Section (2 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 no-print">
        {/* Left: Monthly Trend Histogram */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-red-800" />
                <h2 className="font-extrabold text-sm text-slate-900">
                  માસિક બુકિંગ આવક વલણ (Monthly Booking Revenue Trend)
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {selectedYear === "ALL" ? "સમગ્ર હિસાબ" : `FY ${selectedYear}`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mb-4 font-medium">
              કયા મહિનામાં સૌથી વધુ હોલ બુક રહ્યા અને લગ્ન સિઝન (Peak Season) નું આવક વિશ્લેષણ
            </p>

            {/* Histogram Bars */}
            <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-44 pt-6 pb-2 border-b border-slate-100">
              {data?.monthlyTrends?.map((m: any) => {
                const heightPercent = maxMonthlyRevenue > 0
                  ? Math.max(8, Math.round((m.revenue / maxMonthlyRevenue) * 100))
                  : 8;
                return (
                  <div
                    key={m.monthNumber}
                    className="flex flex-col items-center h-full justify-end group relative"
                  >
                    {/* Hover Tooltip */}
                    <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 text-white text-[9px] font-mono px-2 py-1 rounded shadow-lg pointer-events-none whitespace-nowrap z-20">
                      આવક: ₹{m.revenue.toLocaleString("en-IN")} ({m.bookingsCount} બુકિંગ્સ)
                    </div>

                    {/* Peak Season Flame Icon */}
                    {m.isPeakSeason && (
                      <Flame className="w-3 h-3 text-orange-500 mb-0.5 shrink-0 animate-pulse" />
                    )}

                    {/* Bar */}
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 relative group-hover:brightness-110 ${
                        m.isPeakSeason
                          ? "bg-gradient-to-t from-red-800 to-amber-500"
                          : "bg-gradient-to-t from-slate-400 to-slate-300"
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span className="text-[9px] font-bold text-slate-600 mt-1 truncate block w-full text-center">
                      {m.englishName}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 pt-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-t from-red-800 to-amber-500 inline-block" />
              <span>🔥 મુખ્ય લગ્ન/પ્રસંગ સિઝન (Peak Months)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" />
              <span>સામાન્ય મહિનાઓ</span>
            </div>
          </div>
        </div>

        {/* Right: Facility-wise Popularity & Income Share */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-700" />
                <h2 className="font-extrabold text-sm text-slate-900">
                  સુવિધા-વાઇઝ બુકિંગ આવક (Facility Income Share)
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {data?.facilityBreakdown?.length || 8} સુવિધાઓ
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mb-4 font-medium">
              દરેક હોલ, પ્લોટ અને રૂમની આવક અને બુકિંગ ટકાવારી
            </p>

            {/* Facility Progress List */}
            <div className="space-y-3">
              {data?.facilityBreakdown?.map((fac: any) => (
                <div key={fac.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 truncate max-w-[200px]">
                      {fac.name.replace("Dormitory — ", "").replace("AC Room — ", "AC ")}
                    </span>
                    <div className="text-right font-mono font-bold text-slate-900">
                      ₹{fac.revenue.toLocaleString("en-IN")}{" "}
                      <span className="text-[10px] text-slate-500 font-normal">
                        ({fac.sharePercent}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        fac.type === "PARTY_PLOT"
                          ? "bg-emerald-600"
                          : fac.type === "COMMUNITY_HALL"
                          ? "bg-blue-600"
                          : fac.type === "DORMITORY"
                          ? "bg-purple-600"
                          : "bg-amber-500"
                      }`}
                      style={{ width: `${Math.max(3, fac.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[10px] text-slate-500 font-medium flex items-center justify-between">
            <span>🟢 પ્લોટ • 🔵 હોલ • 🟣 ડોરમેટ્રી • 🟡 AC રૂમ</span>
            <span>ચોખ્ખી આવક પર આધારિત</span>
          </div>
        </div>
      </div>

      {/* SYNCHRONIZED AUDIT LEDGER TABLE WITH DEDICATED INCOME & DEPOSIT COLUMNS */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        {/* Table Header Controls */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3">
            <FileText className="w-4 h-4 text-red-800" />
            <h3 className="font-extrabold text-sm text-slate-900">
              સત્તાવાર ઓડિટ ખાતાવહી (Audit Register)
            </h3>

            {/* TAB SWITCHER: Party-Wise vs Single Slots */}
            <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold gap-1">
              <button
                type="button"
                onClick={() => setActiveLedgerTab("PARTY_WISE")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "PARTY_WISE"
                    ? "bg-white text-slate-900 shadow-2xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="w-3.5 h-3.5 text-blue-600" />
                <span>પાર્ટી-વાઇઝ એન્ટ્રી ({filteredParties.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveLedgerTab("SINGLE_SLOTS")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "SINGLE_SLOTS"
                    ? "bg-white text-slate-900 shadow-2xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-slate-600" />
                <span>સિંગલ-સિંગલ એન્ટ્રી ({filteredBookings.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveLedgerTab("DEPOSIT_LEDGER")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "DEPOSIT_LEDGER"
                    ? "bg-amber-50 text-amber-950 shadow-2xs border border-amber-300"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>ડિપોઝિટ ખાતાવહી ({depositLedgerRows.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveLedgerTab("DEDUCTION_LEDGER")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "DEDUCTION_LEDGER"
                    ? "bg-orange-600 text-white shadow-2xs border border-orange-700"
                    : "text-orange-900 bg-orange-50/70 hover:bg-orange-100"
                }`}
              >
                <span>✂️ કપાત ખાતાવહી ({deductionLedgerRows.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveLedgerTab("SUPPLEMENTARY")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "SUPPLEMENTARY"
                    ? "bg-amber-600 text-white shadow-2xs border border-amber-700"
                    : "text-amber-900 bg-amber-50/60 hover:bg-amber-100/70"
                }`}
              >
                <span>⚡ સપ્લીમેન્ટરી બુકિંગ ({supplementaryAuditRows.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveLedgerTab("ARRANGER_PRINT")}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "ARRANGER_PRINT"
                    ? "bg-slate-900 text-white shadow-2xs border border-slate-950"
                    : "text-slate-700 bg-white hover:bg-slate-100"
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>વ્યવસ્થાપક પ્રિન્ટ ({arrangerScheduleRows.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveLedgerTab("AGM_REPORT");
                  if (selectedYear !== "ALL") setSelectedYear("ALL");
                  if (selectedMonth !== "ALL") setSelectedMonth("ALL");
                }}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeLedgerTab === "AGM_REPORT"
                    ? "bg-red-800 text-white shadow-2xs border border-red-900"
                    : "text-red-900 bg-red-50/70 hover:bg-red-100"
                }`}
              >
                <Building className="w-3.5 h-3.5" />
                <span>વાર્ષિક અહેવાલ (AGM)</span>
              </button>
            </div>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="પાર્ટીનું નામ, ફોન, બુકિંગ નં..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-800"
            />
          </div>
        </div>

        {/* VIEW 1: PARTY-WISE AUDIT LEDGER (WITH DISTINCT INCOME & DEPOSIT COLUMNS) */}
        {activeLedgerTab === "PARTY_WISE" && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                <tr>
                  <th className="p-2.5 border-r border-slate-200 whitespace-nowrap">તારીખ ગાળો (Dates)</th>
                  <th className="p-2.5 border-r border-slate-200 whitespace-nowrap">મુખ્ય બુકિંગ નં</th>
                  <th className="p-2.5 border-r border-slate-200">અરજદાર અને ફોન (Party)</th>
                  <th className="p-2.5 border-r border-slate-200">સુવિધાઓ (Facilities)</th>
                  <th className="p-2.5 border-r border-slate-200">પ્રસંગ</th>
                  <th className="p-2.5 text-right border-r border-slate-200 whitespace-nowrap">ગ્રોસ ભાડું</th>
                  <th className="p-2.5 text-right border-r border-slate-200 whitespace-nowrap">ડિસ્કાઉન્ટ</th>

                  {/* 1. DISTINCT COLUMN: INCOME (TOTAL REVENUE FROM BOOKINGS) */}
                  <th className="p-2.5 text-right border-r-2 border-emerald-400 bg-emerald-100/80 text-emerald-950 font-black whitespace-nowrap">
                    💰 આવક (INCOME)
                  </th>

                  {/* 2. DISTINCT COLUMN: DEPOSIT (CAUTION DEPOSIT) */}
                  <th className="p-2.5 text-right border-r-2 border-amber-400 bg-amber-100/80 text-amber-950 font-black whitespace-nowrap">
                    🛡️ ડિપોઝિટ (DEPOSIT)
                  </th>

                  <th className="p-2.5 text-right border-r border-slate-200 bg-blue-50/70 text-blue-950 font-black whitespace-nowrap">
                    કુલ બિલિંગ (Net Billed)
                  </th>
                  <th className="p-2.5 text-right border-r border-slate-200 bg-emerald-50/40 whitespace-nowrap">જમા રકમ</th>
                  <th className="p-2.5 text-right border-r border-slate-200 bg-rose-50/30 whitespace-nowrap">બાકી રકમ</th>
                  <th className="p-2.5 text-center border-r border-slate-200 whitespace-nowrap">સ્થિતિ</th>
                  <th className="p-2.5 text-center no-print whitespace-nowrap">એક્શન્સ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredParties.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="p-8 text-center text-slate-500 font-medium">
                      કોઈ પાર્ટી રેકોર્ડ મળેલ નથી.
                    </td>
                  </tr>
                ) : (
                  filteredParties.map((g: any, idx: number) => (
                    <tr key={g.partyKey || idx} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-2.5 font-semibold text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {g.dateRange?.label}
                      </td>
                      <td className="p-2.5 font-mono font-bold text-red-900 border-r border-slate-100 whitespace-nowrap">
                        <Link
                          href={`/admin/bookings/${g.primaryBookingId}/receipt?mode=all`}
                          target="_blank"
                          className="hover:underline flex items-center gap-1"
                          title="સંયુક્ત સ્લિપ જુઓ"
                        >
                          {g.primaryBookingNumber}
                        </Link>
                      </td>
                      <td className="p-2.5 border-r border-slate-100">
                        <div className="font-bold text-slate-900 leading-tight">
                          {g.customerName}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {g.customerPhone}
                        </div>
                      </td>
                      <td className="p-2.5 font-medium text-slate-800 border-r border-slate-100 max-w-[220px]">
                        <div className="truncate font-bold" title={g.facilityNames}>
                          {g.facilityNames}
                        </div>
                        <span className="text-[10px] text-slate-500">
                          ({g.slotsCount} સુવિધાઓ)
                        </span>
                      </td>
                      <td className="p-2.5 font-medium text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {g.eventType || "Wedding"}
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        ₹{g.total.toLocaleString("en-IN")}
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-emerald-700 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        {g.discountAmount > 0 ? `- ₹${g.discountAmount.toLocaleString("en-IN")}` : "₹0"}
                      </td>

                      {/* 1. DISTINCT VALUE: INCOME (TOTAL REVENUE FROM BOOKINGS FOR PARTY) */}
                      <td className="p-2.5 text-right font-mono font-black text-emerald-950 bg-emerald-50/90 border-r-2 border-emerald-300 tabular-nums text-xs sm:text-[13px] whitespace-nowrap">
                        ₹{Number(g.incomeAmount ?? g.totalWithDiscount ?? 0).toLocaleString("en-IN")}
                        {g.depositStatus === "FORFEITED_TO_INCOME" && (
                          <span className="block text-[9px] font-sans font-bold text-emerald-700">
                            (+₹{(Number(g.deposit) || 0).toLocaleString("en-IN")} ડિપોઝિટ આવક)
                          </span>
                        )}
                      </td>

                      {/* 2. DISTINCT VALUE: DEPOSIT (CAUTION DEPOSIT FOR PARTY) */}
                      <td className="p-2.5 text-right font-mono font-black text-amber-950 bg-amber-50/90 border-r-2 border-amber-300 tabular-nums text-xs sm:text-[13px] whitespace-nowrap">
                        <div>₹{(Number(g.deposit) || 0).toLocaleString("en-IN")}</div>
                        <div className="mt-0.5">
                          <span
                            className={`text-[9px] font-sans font-bold px-1.5 py-0.2 rounded-full border inline-block ${
                              g.depositStatus === "REFUNDED"
                                ? "bg-blue-100 text-blue-900 border-blue-300"
                                : g.depositStatus === "FORFEITED_TO_INCOME"
                                ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                : g.depositStatus === "REVERSED_REFUND"
                                ? "bg-purple-100 text-purple-900 border-purple-300"
                                : "bg-amber-100 text-amber-900 border-amber-300"
                            }`}
                          >
                            {g.depositStatus === "REFUNDED"
                              ? "↩️ રિફંડ"
                              : g.depositStatus === "FORFEITED_TO_INCOME"
                              ? "💰 આવકમાં જમા"
                              : g.depositStatus === "REVERSED_REFUND"
                              ? "🔄 રિવર્સ રિફંડ"
                              : "🛡️ અનામત"}
                          </span>
                          {(g.reverseRemark || g.depositRecord?.lastReverseRemark) && (
                            <div
                              className="mt-1 text-[9px] font-medium text-purple-900 bg-purple-100/90 px-1.5 py-0.5 rounded border border-purple-200 text-left max-w-[140px] truncate"
                              title={g.reverseRemark || g.depositRecord?.lastReverseRemark}
                            >
                              રીમાર્ક: {g.reverseRemark || g.depositRecord?.lastReverseRemark}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* TOTAL BILLED (INCOME + DEPOSIT) */}
                      <td className="p-2.5 text-right font-mono font-black text-blue-950 border-r border-slate-100 tabular-nums bg-blue-50/30 whitespace-nowrap">
                        ₹{g.net.toLocaleString("en-IN")}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-emerald-800 border-r border-slate-100 tabular-nums bg-emerald-50/20 whitespace-nowrap">
                        ₹{g.totalJama.toLocaleString("en-IN")}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold border-r border-slate-100 tabular-nums bg-rose-50/20 whitespace-nowrap">
                        <span className={g.netRemaining > 0 ? "text-rose-700" : "text-emerald-700"}>
                          ₹{g.netRemaining.toLocaleString("en-IN")}
                        </span>
                      </td>
                      <td className="p-2.5 text-center whitespace-nowrap border-r border-slate-100">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            g.paymentStatus === "PAID"
                              ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                              : g.paymentStatus === "PARTIAL"
                              ? "bg-amber-100 text-amber-900 border border-amber-300"
                              : "bg-rose-100 text-rose-900 border border-rose-300"
                          }`}
                        >
                          {g.paymentStatus === "PAID"
                            ? "સંપૂર્ણ ચુકતે"
                            : g.paymentStatus === "PARTIAL"
                            ? "આંશિક જમા"
                            : "ચુકવણી બાકી"}
                        </span>
                      </td>
                      <td className="p-2 text-center whitespace-nowrap no-print space-x-1">
                        <Link
                          href={`/admin/payments?party=${encodeURIComponent(g.customerPhone || g.customerName)}`}
                          className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-0.5 transition"
                          title="આ પાર્ટીની ડિપોઝિટ રિફંડ / રિવર્સ એન્ટ્રી વ્યવસ્થાપન"
                        >
                          <span>↩️ ડિપોઝિટ</span>
                        </Link>
                        <Link
                          href={`/admin/payments?party=${encodeURIComponent(g.customerPhone || g.customerName)}`}
                          className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 text-[10px] font-bold inline-flex items-center gap-0.5 transition"
                          title="પેમેન્ટ સ્થિતિ ખાતાવહીમાં જુઓ"
                        >
                          <span>ખાતું</span>
                          <ArrowRight className="w-2.5 h-2.5" />
                        </Link>
                        <Link
                          href={`/admin/bookings/${g.primaryBookingId}/receipt?mode=all`}
                          target="_blank"
                          className="px-2 py-1 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5 transition"
                          title="સંયુક્ત રસીદ પ્રિન્ટ કરો"
                        >
                          <Receipt className="w-2.5 h-2.5" />
                          <span>સ્લિપ</span>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {/* Table Footer Totals */}
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                <tr>
                  <td colSpan={5} className="p-2.5 text-right border-r border-slate-200 font-black">
                    કુલ સરવાળો ({filteredParties.length} પાર્ટીઓ):
                  </td>
                  <td className="p-2.5 text-right font-mono font-black border-r border-slate-200 tabular-nums whitespace-nowrap">
                    ₹{partyTotals.gross.toLocaleString("en-IN")}
                  </td>
                  <td className="p-2.5 text-right font-mono font-black text-emerald-800 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    - ₹{partyTotals.disc.toLocaleString("en-IN")}
                  </td>

                  {/* 1. FOOTER TOTAL: INCOME */}
                  <td className="p-2.5 text-right font-mono font-black text-emerald-950 border-r-2 border-emerald-400 tabular-nums bg-emerald-100/90 whitespace-nowrap">
                    ₹{partyTotals.income.toLocaleString("en-IN")}
                  </td>

                  {/* 2. FOOTER TOTAL: DEPOSIT */}
                  <td className="p-2.5 text-right font-mono font-black text-amber-950 border-r-2 border-amber-400 tabular-nums bg-amber-100/90 whitespace-nowrap">
                    ₹{partyTotals.dep.toLocaleString("en-IN")}
                  </td>

                  {/* FOOTER TOTAL: BILLED (INCOME + DEPOSIT) */}
                  <td className="p-2.5 text-right font-mono font-black text-blue-950 border-r border-slate-200 tabular-nums bg-blue-100/60 whitespace-nowrap">
                    ₹{partyTotals.billed.toLocaleString("en-IN")}
                  </td>
                  <td className="p-2.5 text-right font-mono font-black text-emerald-800 border-r border-slate-200 tabular-nums bg-emerald-100/50 whitespace-nowrap">
                    ₹{partyTotals.jama.toLocaleString("en-IN")}
                  </td>
                  <td className="p-2.5 text-right font-mono font-black text-rose-800 border-r border-slate-200 tabular-nums bg-rose-100/50 whitespace-nowrap">
                    ₹{partyTotals.rem.toLocaleString("en-IN")}
                  </td>
                  <td></td>
                  <td className="no-print"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* VIEW 2: SINGLE FACILITY SLOTS TABLE (WITH DISTINCT INCOME & DEPOSIT COLUMNS) */}
        {activeLedgerTab === "SINGLE_SLOTS" && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                <tr>
                  <th className="p-2.5 border-r border-slate-200 whitespace-nowrap">બુકિંગ તારીખ</th>
                  <th className="p-2.5 border-r border-slate-200 whitespace-nowrap">વાઉચર નં</th>
                  <th className="p-2.5 border-r border-slate-200">અરજદાર અને ફોન</th>
                  <th className="p-2.5 border-r border-slate-200">સુવિધા / હોલ</th>
                  <th className="p-2.5 border-r border-slate-200">પ્રસંગ</th>
                  <th className="p-2.5 text-right border-r border-slate-200 whitespace-nowrap">મૂળ ભાડું</th>
                  <th className="p-2.5 text-right border-r border-slate-200 whitespace-nowrap">ડિસ્કાઉન્ટ</th>

                  {/* 1. DISTINCT COLUMN: INCOME (SINGLE BOOKING REVENUE) */}
                  <th className="p-2.5 text-right border-r-2 border-emerald-400 bg-emerald-100/80 text-emerald-950 font-black whitespace-nowrap">
                    💰 આવક (INCOME)
                  </th>

                  {/* 2. DISTINCT COLUMN: DEPOSIT (SINGLE BOOKING DEPOSIT) */}
                  <th className="p-2.5 text-right border-r-2 border-amber-400 bg-amber-100/80 text-amber-950 font-black whitespace-nowrap">
                    🛡️ ડિપોઝિટ (DEPOSIT)
                  </th>

                  <th className="p-2.5 text-right border-r border-slate-200 bg-blue-50/70 text-blue-950 font-black whitespace-nowrap">
                    કુલ રકમ (Total)
                  </th>
                  <th className="p-2.5 text-center border-r border-slate-200 whitespace-nowrap">GST</th>
                  <th className="p-2.5 text-center whitespace-nowrap">સ્થિતિ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-8 text-center text-slate-500 font-medium">
                      કોઈ સિંગલ સ્લોટ રેકોર્ડ મળેલ નથી.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b: any, idx: number) => (
                    <tr key={b.id || idx} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-2.5 font-semibold text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {new Date(b.startDate).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="p-2.5 font-mono font-bold text-red-900 border-r border-slate-100 whitespace-nowrap">
                        <Link
                          href={`/admin/bookings/${b.id}/receipt?mode=single`}
                          target="_blank"
                          className="hover:underline"
                          title="સિંગલ સ્લિપ જુઓ"
                        >
                          {b.bookingNumber}
                        </Link>
                      </td>
                      <td className="p-2.5 border-r border-slate-100">
                        <div className="font-bold text-slate-900 leading-tight">
                          {b.customerName}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {b.customerPhone}
                        </div>
                      </td>
                      <td className="p-2.5 font-medium text-slate-800 border-r border-slate-100 whitespace-nowrap">
                        {b.facility?.name}
                      </td>
                      <td className="p-2.5 font-medium text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {b.eventType}
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        ₹{b.grossAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-emerald-700 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        {b.discountAmount > 0 ? `- ₹${Number(b.discountAmount).toLocaleString("en-IN")}` : "₹0"}
                      </td>

                      {/* 1. DISTINCT VALUE: INCOME (SINGLE ENTRY REVENUE) */}
                      <td className="p-2.5 text-right font-mono font-black text-emerald-950 bg-emerald-50/90 border-r-2 border-emerald-300 tabular-nums text-xs sm:text-[13px] whitespace-nowrap">
                        ₹{Number(b.incomeAmount ?? b.netAmount ?? 0).toLocaleString("en-IN")}
                        {b.depositStatus === "FORFEITED_TO_INCOME" && (
                          <span className="block text-[9px] font-sans font-bold text-emerald-700">
                            (+₹{(Number(b.depositAmount) || 0).toLocaleString("en-IN")} ડિપોઝિટ આવક)
                          </span>
                        )}
                      </td>

                      {/* 2. DISTINCT VALUE: DEPOSIT (SINGLE ENTRY DEPOSIT) */}
                      <td className="p-2.5 text-right font-mono font-black text-amber-950 bg-amber-50/90 border-r-2 border-amber-300 tabular-nums text-xs sm:text-[13px] whitespace-nowrap">
                        <div>₹{(Number(b.depositAmount) || 0).toLocaleString("en-IN")}</div>
                        {b.depositStatus && b.depositStatus !== "HELD" && (
                          <span
                            className={`text-[9px] font-sans font-bold px-1.5 py-0.2 rounded-full border inline-block mt-0.5 ${
                              b.depositStatus === "REFUNDED"
                                ? "bg-blue-100 text-blue-900 border-blue-300"
                                : b.depositStatus === "FORFEITED_TO_INCOME"
                                ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                : "bg-purple-100 text-purple-900 border-purple-300"
                            }`}
                          >
                            {b.depositStatus === "REFUNDED"
                              ? "↩️ રિફંડ"
                              : b.depositStatus === "FORFEITED_TO_INCOME"
                              ? "💰 આવકમાં"
                              : "🔄 રિવર્સ"}
                          </span>
                        )}
                        {(b.reverseRemark || b.depositRecord?.lastReverseRemark) && (
                          <div
                            className="mt-1 text-[9px] font-medium text-purple-900 bg-purple-100/90 px-1.5 py-0.5 rounded border border-purple-200 text-left max-w-[130px] truncate"
                            title={b.reverseRemark || b.depositRecord?.lastReverseRemark}
                          >
                            રીમાર્ક: {b.reverseRemark || b.depositRecord?.lastReverseRemark}
                          </div>
                        )}
                      </td>

                      {/* TOTAL (INCOME + DEPOSIT) */}
                      <td className="p-2.5 text-right font-mono font-black text-blue-950 border-r border-slate-100 tabular-nums bg-blue-50/30 whitespace-nowrap">
                        ₹{(b.netAmount + (Number(b.depositAmount) || 0)).toLocaleString("en-IN")}
                      </td>

                      <td className="p-2.5 text-center font-mono text-[10px] text-slate-500 border-r border-slate-100 whitespace-nowrap">
                        0% (Pending)
                      </td>
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {/* Table Footer Totals for Single Slots */}
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                <tr>
                  <td colSpan={5} className="p-2.5 text-right border-r border-slate-200 font-black">
                    કુલ સરવાળો ({filteredBookings.length} સ્લોટ્સ):
                  </td>
                  <td className="p-2.5 text-right font-mono font-black border-r border-slate-200 tabular-nums whitespace-nowrap">
                    ₹{singleTotals.gross.toLocaleString("en-IN")}
                  </td>
                  <td className="p-2.5 text-right font-mono font-black text-emerald-800 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    - ₹{singleTotals.disc.toLocaleString("en-IN")}
                  </td>

                  {/* 1. FOOTER TOTAL: INCOME */}
                  <td className="p-2.5 text-right font-mono font-black text-emerald-950 border-r-2 border-emerald-400 tabular-nums bg-emerald-100/90 whitespace-nowrap">
                    ₹{singleTotals.income.toLocaleString("en-IN")}
                  </td>

                  {/* 2. FOOTER TOTAL: DEPOSIT */}
                  <td className="p-2.5 text-right font-mono font-black text-amber-950 border-r-2 border-amber-400 tabular-nums bg-amber-100/90 whitespace-nowrap">
                    ₹{singleTotals.dep.toLocaleString("en-IN")}
                  </td>

                  {/* FOOTER TOTAL: TOTAL BILLED */}
                  <td className="p-2.5 text-right font-mono font-black text-blue-950 border-r border-slate-200 tabular-nums bg-blue-100/60 whitespace-nowrap">
                    ₹{singleTotals.total.toLocaleString("en-IN")}
                  </td>
                  <td className="p-2.5 text-center font-mono text-[10px] text-slate-600 border-r border-slate-200">
                    ₹0.00
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* VIEW 3: DEPOSIT LEDGER (PARTY-WISE DEPOSIT REMAINING, DATES, ACTIONS & HISTORY) */}
        {activeLedgerTab === "DEPOSIT_LEDGER" && (
          <div className="space-y-4 p-4">
            {/* Smart Filter Pills + Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/70 border border-amber-200 rounded-xl p-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                {[
                  { key: "ALL", label: "બધી ડિપોઝિટ" },
                  { key: "HELD", label: "અનામત / બાકી (Held)" },
                  { key: "REFUNDED", label: "પરત કરેલ (Refunded)" },
                  { key: "PARTIAL_DEDUCT_REFUND", label: "આંશિક કપાત + પરત (Partial)" },
                  { key: "FORFEITED_TO_INCOME", label: "આવકમાં જમા (Forfeited)" },
                  { key: "REVERSED_REFUND", label: "રિવર્સ રિફંડ (Reversed)" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDepositStatusFilter(opt.key as any)}
                    className={`px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                      depositStatusFilter === opt.key
                        ? "bg-amber-700 text-white border-amber-800 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-amber-100/60"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="text-[11px] font-bold text-amber-900">
                સ્માર્ટ સર્ચ: નામ, ફોન, વાઉચર નં, તારીખ, રકમ કે રિમાર્ક્સથી શોધો
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-slate-500">કુલ અપેક્ષિત ડિપોઝિટ</div>
                <div className="text-lg font-black text-slate-900 font-mono mt-0.5">
                  ₹{depositLedgerSummary.totalExpected.toLocaleString("en-IN")}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {depositLedgerRows.length} પાર્ટીઓ
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3">
                <div className="text-[11px] font-bold text-amber-800">હાલ બાકી / અનામત ડિપોઝિટ</div>
                <div className="text-lg font-black text-amber-950 font-mono mt-0.5">
                  ₹{depositLedgerSummary.totalHeld.toLocaleString("en-IN")}
                </div>
                <div className="text-[10px] text-amber-800 mt-0.5">
                  {depositLedgerSummary.heldCount + depositLedgerSummary.reversedCount} પાર્ટી પાસે બાકી / હોલ્ડ
                </div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-emerald-800">પાર્ટીને પરત કરેલ (Refunded)</div>
                <div className="text-lg font-black text-emerald-900 font-mono mt-0.5">
                  ₹{depositLedgerSummary.totalRefunded.toLocaleString("en-IN")}
                </div>
                <div className="text-[10px] text-emerald-700 mt-0.5">
                  {depositLedgerSummary.refundedCount} પાર્ટીઓને પરત
                </div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-rose-800">સમાજ આવકમાં જમા (Forfeited)</div>
                <div className="text-lg font-black text-rose-900 font-mono mt-0.5">
                  ₹{depositLedgerSummary.totalForfeited.toLocaleString("en-IN")}
                </div>
                <div className="text-[10px] text-rose-700 mt-0.5">
                  {depositLedgerSummary.forfeitedCount} કેસમાં જપ્ત / આવક
                </div>
              </div>
            </div>

            {/* Deposit Ledger Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-amber-100/70 border-b border-amber-200 text-[11px] font-bold text-slate-800">
                  <tr>
                    <th className="p-2.5 border-r border-amber-200 text-center w-10">#</th>
                    <th className="p-2.5 border-r border-amber-200">પાર્ટી અને વાઉચર નં</th>
                    <th className="p-2.5 border-r border-amber-200">પ્રસંગ તારીખ અને સુવિધા</th>
                    <th className="p-2.5 text-right border-r border-amber-200 whitespace-nowrap">કુલ ડિપોઝિટ</th>
                    <th className="p-2.5 text-right border-r border-amber-200 whitespace-nowrap bg-amber-200/50 text-amber-950 font-black">
                      બાકી / અનામત
                    </th>
                    <th className="p-2.5 text-right border-r border-amber-200 whitespace-nowrap">પરત / આવક જમા</th>
                    <th className="p-2.5 text-center border-r border-amber-200 whitespace-nowrap">હાલની સ્થિતિ</th>
                    <th className="p-2.5 border-r border-amber-200 min-w-[260px]">ડિપોઝિટ એક્શન ઇતિહાસ (History)</th>
                    <th className="p-2.5 text-center whitespace-nowrap no-print">એક્શન</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {depositLedgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500 font-medium">
                        આ ફિલ્ટર કે સર્ચ મુજબ કોઈ ડિપોઝિટ ખાતાવહી રેકોર્ડ મળેલ નથી.
                      </td>
                    </tr>
                  ) : (
                    depositLedgerRows.map((g: any, idx: number) => {
                      const dep = Number(g.depositAmount ?? g.deposit ?? 0);
                      const status = g.depositStatus || "HELD";
                      const remainingHeld =
                        status === "HELD" || status === "REVERSED_REFUND" ? dep : 0;
                      const settledAmount =
                        status === "REFUNDED"
                          ? Number(g.depositRefundedAmount || dep)
                          : status === "FORFEITED_TO_INCOME"
                          ? Number(g.depositIncomeRecognized || dep)
                          : 0;
                      const historyList: any[] = Array.isArray(g.depositRecord?.history)
                        ? g.depositRecord.history
                        : [];

                      const statusBadge =
                        status === "REFUNDED" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            ✅ પરત કરેલ (Refunded)
                          </span>
                        ) : status === "PARTIAL_DEDUCT_REFUND" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-900 border border-teal-300">
                            ✂️ આંશિક કપાત + પરત
                          </span>
                        ) : status === "FORFEITED_TO_INCOME" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                            🏛️ આવકમાં જમા (Forfeited)
                          </span>
                        ) : status === "REVERSED_REFUND" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-300">
                            ↩️ રિવર્સ રિફંડ (Held)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            🛡️ અનામત ચાલુ (Held)
                          </span>
                        );

                      return (
                        <tr key={g.groupKey || idx} className="hover:bg-amber-50/30 align-top">
                          <td className="p-2.5 text-center border-r border-slate-100 font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 border-r border-slate-100">
                            <div className="font-bold text-slate-900">{g.customerName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{g.customerPhone}</div>
                            <div className="text-[10px] text-blue-700 font-mono mt-0.5">
                              {g.primaryBookingNumber}
                              {g.slotsCount > 1 ? ` (+${g.slotsCount - 1})` : ""}
                            </div>
                          </td>
                          <td className="p-2.5 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">
                              {g.dateRange?.label || "-"}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 max-w-[200px] truncate" title={g.facilityNames}>
                              {g.facilityNames || "-"}
                            </div>
                          </td>
                          <td className="p-2.5 text-right border-r border-slate-100 font-mono font-bold text-slate-800 tabular-nums whitespace-nowrap">
                            ₹{dep.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2.5 text-right border-r border-slate-100 font-mono font-black text-amber-900 bg-amber-50/60 tabular-nums whitespace-nowrap">
                            ₹{remainingHeld.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2.5 text-right border-r border-slate-100 font-mono font-bold tabular-nums whitespace-nowrap">
                            {status === "REFUNDED" ? (
                              <span className="text-emerald-700">₹{settledAmount.toLocaleString("en-IN")}</span>
                            ) : status === "PARTIAL_DEDUCT_REFUND" ? (
                              <div className="space-y-0.5">
                                <div className="text-emerald-700">
                                  પરત: ₹{Number(g.depositRefundedAmount ?? 0).toLocaleString("en-IN")}
                                </div>
                                <div className="text-rose-700 text-[10px]">
                                  કપાત: ₹{Number(g.depositIncomeRecognized ?? 0).toLocaleString("en-IN")}
                                </div>
                              </div>
                            ) : status === "FORFEITED_TO_INCOME" ? (
                              <span className="text-rose-700">₹{settledAmount.toLocaleString("en-IN")}</span>
                            ) : (
                              <span className="text-slate-400">₹0</span>
                            )}
                          </td>
                          <td className="p-2.5 text-center border-r border-slate-100 whitespace-nowrap">
                            {statusBadge}
                          </td>
                          <td className="p-2.5 border-r border-slate-100">
                            {historyList.length === 0 ? (
                              <div className="text-[11px] text-slate-400 italic">
                                હજી કોઈ રિફંડ/ફેરફાર એન્ટ્રી નથી (બુકિંગ સમયથી અનામત)
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {historyList.map((h: any, hIdx: number) => {
                                  const rawDt = h.date || h.at || h.createdAt;
                                  const dt = rawDt
                                    ? new Date(rawDt).toLocaleDateString("en-GB", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric",
                                      })
                                    : "-";
                                  const rawAction = h.type || h.action || "";
                                  const actionTitle =
                                    rawAction === "REFUND"
                                      ? "↩️ ડિપોઝિટ પરત"
                                      : rawAction === "PARTIAL_DEDUCT" || h.status === "PARTIAL_DEDUCT_REFUND"
                                      ? "✂️ આંશિક કપાત + પરત"
                                      : rawAction === "ADD_TO_INCOME" || rawAction === "FORFEIT"
                                      ? "💰 આવકમાં જમા"
                                      : rawAction === "REVERSE_TO_REFUND" || rawAction === "REVERSE"
                                      ? "🔄 રિફંડ રિવર્સ"
                                      : rawAction === "RESET"
                                      ? "🛡️ અનામત રીસેટ"
                                      : rawAction || "અપડેટ";
                                  return (
                                    <div
                                      key={hIdx}
                                      className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1"
                                    >
                                      <div className="flex items-center justify-between gap-2 font-bold text-slate-800">
                                        <span>{actionTitle}</span>
                                        <span className="font-mono text-slate-600">{dt}</span>
                                      </div>
                                      {(h.type === "PARTIAL_DEDUCT" || h.status === "PARTIAL_DEDUCT_REFUND") && (
                                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold mt-0.5">
                                          <span className="text-rose-700">
                                            કપાત: ₹{Number(h.deductedAmount || 0).toLocaleString("en-IN")}
                                          </span>
                                          <span className="text-emerald-700">
                                            પરત: ₹{Number(h.refundedAmount ?? h.amount ?? 0).toLocaleString("en-IN")}
                                          </span>
                                        </div>
                                      )}
                                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600 mt-0.5">
                                        <span className="truncate">
                                          {h.deductionReason || h.reverseRemark || h.notes || h.remark || "-"}
                                        </span>
                                        {h.amount !== undefined && h.amount !== null && h.type !== "PARTIAL_DEDUCT" && (
                                          <span className="font-mono font-bold text-slate-900 shrink-0">
                                            ₹{Number(h.amount).toLocaleString("en-IN")}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap no-print">
                            <Link
                              href={`/admin/payments?search=${encodeURIComponent(g.customerName || "")}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shadow-2xs"
                            >
                              મેનેજ કરો
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-amber-100/80 font-bold border-t-2 border-amber-300 text-slate-900">
                  <tr>
                    <td colSpan={3} className="p-2.5 text-right border-r border-amber-200 font-black">
                      કુલ ડિપોઝિટ સરવાળો ({depositLedgerRows.length} પાર્ટીઓ):
                    </td>
                    <td className="p-2.5 text-right font-mono font-black border-r border-amber-200 tabular-nums whitespace-nowrap">
                      ₹{depositLedgerSummary.totalExpected.toLocaleString("en-IN")}
                    </td>
                    <td className="p-2.5 text-right font-mono font-black text-amber-950 bg-amber-200/70 border-r border-amber-200 tabular-nums whitespace-nowrap">
                      ₹{depositLedgerSummary.totalHeld.toLocaleString("en-IN")}
                    </td>
                    <td className="p-2.5 text-right font-mono font-black border-r border-amber-200 tabular-nums whitespace-nowrap">
                      ₹{(depositLedgerSummary.totalRefunded + depositLedgerSummary.totalForfeited).toLocaleString("en-IN")}
                    </td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 4: SUPPLEMENTARY BOOKINGS AUDIT LEDGER */}
        {activeLedgerTab === "SUPPLEMENTARY" && (
          <div className="space-y-4 p-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-amber-800">કુલ સપ્લીમેન્ટરી બુકિંગ</div>
                <div className="text-lg font-black text-amber-950 font-mono mt-0.5">
                  {supplementaryAuditRows.length} બુકિંગ્સ
                </div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-emerald-800">કુલ સપ્લીમેન્ટરી આવક</div>
                <div className="text-lg font-black text-emerald-950 font-mono mt-0.5">
                  ₹{supplementaryAuditSummary.totalAmount.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-slate-600">જમા / બાકી વિગત</div>
                <div className="text-xs font-bold mt-1 flex items-center gap-3">
                  <span className="text-emerald-700 font-mono">
                    જમા: ₹{supplementaryAuditSummary.paidAmount.toLocaleString("en-IN")}
                  </span>
                  <span className="text-rose-700 font-mono">
                    બાકી: ₹{supplementaryAuditSummary.pendingAmount.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-amber-100/70 border-b border-amber-200 text-[11px] font-bold text-slate-800">
                  <tr>
                    <th className="p-2.5 border-r border-amber-200 text-center w-10">#</th>
                    <th className="p-2.5 border-r border-amber-200 whitespace-nowrap">વાઉચર નં</th>
                    <th className="p-2.5 border-r border-amber-200">નામ અને ફોન</th>
                    <th className="p-2.5 border-r border-amber-200">સુવિધા</th>
                    <th className="p-2.5 border-r border-amber-200 whitespace-nowrap">તારીખ અને સમય</th>
                    <th className="p-2.5 text-right border-r border-amber-200 whitespace-nowrap">રકમ (Amount)</th>
                    <th className="p-2.5 text-center border-r border-amber-200 whitespace-nowrap">પેમેન્ટ સ્થિતિ</th>
                    <th className="p-2.5">નોંધ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {supplementaryAuditRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-500 font-medium">
                        કોઈ સપ્લીમેન્ટરી બુકિંગ રેકોર્ડ મળેલ નથી.
                      </td>
                    </tr>
                  ) : (
                    supplementaryAuditRows.map((b: any, idx: number) => {
                      const amt = Number(b.incomeAmount ?? b.netAmount ?? b.totalAmount ?? 0);
                      const rawNotes = String(b.notes || "");
                      const customFacMatch = rawNotes.match(/\[Custom Facility:\s*([^\]]+)\]/i);
                      const displayFacility = customFacMatch?.[1]?.trim() || b.facility?.name || "-";
                      const cleanNote = rawNotes
                        .replace(/\[સપ્લીમેન્ટરી બુકિંગ \/ Supplementary\]\s*/i, "")
                        .replace(/\[Custom Facility:\s*[^\]]+\]\s*/i, "")
                        .trim();
                      return (
                        <tr key={b.id || idx} className="hover:bg-amber-50/30">
                          <td className="p-2.5 text-center border-r border-slate-100 font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 border-r border-slate-100 font-mono font-bold text-blue-700 whitespace-nowrap">
                            {b.bookingNumber}
                          </td>
                          <td className="p-2.5 border-r border-slate-100">
                            <div className="font-bold text-slate-900">{b.customerName}</div>
                            {b.customerPhone && b.customerPhone !== "0000000000" && (
                              <div className="text-[11px] text-slate-500 font-mono">{b.customerPhone}</div>
                            )}
                          </td>
                          <td className="p-2.5 border-r border-slate-100 font-semibold text-slate-800">
                            {displayFacility}
                            {customFacMatch && (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                કસ્ટમ
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 border-r border-slate-100 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">
                              {new Date(b.startDate).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </div>
                            <div className="text-[11px] font-mono text-amber-800">{b.slot}</div>
                          </td>
                          <td className="p-2.5 text-right border-r border-slate-100 font-mono font-black text-emerald-900 tabular-nums whitespace-nowrap">
                            ₹{amt.toLocaleString("en-IN")}
                          </td>
                          <td className="p-2.5 text-center border-r border-slate-100 whitespace-nowrap">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                b.paymentStatus === "PAID"
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : b.paymentStatus === "PARTIAL"
                                  ? "bg-amber-100 text-amber-800 border-amber-300"
                                  : "bg-rose-100 text-rose-800 border-rose-300"
                              }`}
                            >
                              {b.paymentStatus}
                            </span>
                          </td>
                          <td className="p-2.5 text-[11px] text-slate-600">
                            {cleanNote || "-"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-amber-100/80 font-bold border-t-2 border-amber-300 text-slate-900">
                  <tr>
                    <td colSpan={5} className="p-2.5 text-right border-r border-amber-200 font-black">
                      કુલ સપ્લીમેન્ટરી સરવાળો ({supplementaryAuditRows.length} બુકિંગ્સ):
                    </td>
                    <td className="p-2.5 text-right font-mono font-black text-emerald-950 border-r border-amber-200 tabular-nums whitespace-nowrap">
                      ₹{supplementaryAuditSummary.totalAmount.toLocaleString("en-IN")}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 3.5: DEDUCTION LEDGER (CANCELLED BOOKINGS PENALTY / REFUND HISTORY) */}
        {activeLedgerTab === "DEDUCTION_LEDGER" && (
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-orange-50 border border-orange-200 rounded-xl p-3">
              <div>
                <h3 className="text-sm font-black text-orange-950">
                  ✂️ રદ બુકિંગ કપાત ખાતાવહી (Cancellation Deduction Ledger)
                </h3>
                <p className="text-[11px] text-orange-800 font-medium">
                  રદ થયેલા બુકિંગ્સની પેનલ્ટી કપાત સમાજની આવકમાં ઉમેરાયેલ છે (રદ બુકિંગનું ભાડું આવકમાંથી બાદ કરેલ છે).
                </p>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold text-orange-800">કુલ કપાત આવક (Samaj Income)</div>
                <div className="text-lg font-black text-emerald-900 font-mono">
                  ₹{(data?.summary?.totalCancellationIncome || 0).toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-700">
                  <tr>
                    <th className="p-3 border-r border-slate-200 text-center w-10">#</th>
                    <th className="p-3 border-r border-slate-200 whitespace-nowrap">તારીખ (Date)</th>
                    <th className="p-3 border-r border-slate-200">પાર્ટીનું નામ (Party Name)</th>
                    <th className="p-3 border-r border-slate-200">રદ પ્રકાર (Type)</th>
                    <th className="p-3 border-r border-slate-200 text-right">કપાત / આવક (₹)</th>
                    <th className="p-3 border-r border-slate-200 text-right">રિફંડ રકમ (₹)</th>
                    <th className="p-3">રિમાર્ક્સ / કારણ (Remarks)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {deductionLedgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 font-medium">
                        હજુ સુધી કોઈ રદ / કપાત એન્ટ્રી નથી.
                      </td>
                    </tr>
                  ) : (
                    deductionLedgerRows.map((row, idx) => (
                      <tr key={row.id || idx} className="hover:bg-orange-50/30">
                        <td className="p-3 border-r border-slate-100 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="p-3 border-r border-slate-100 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{row.cancelledAt || "-"}</div>
                          {row.eventDate && (
                            <div className="text-[10px] text-slate-500">પ્રસંગ: {row.eventDate}</div>
                          )}
                        </td>
                        <td className="p-3 border-r border-slate-100">
                          <div className="font-black text-slate-900">{row.partyName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {row.bookingNumber}
                            {row.customerPhone && row.customerPhone !== "0000000000" ? ` • ${row.customerPhone}` : ""}
                          </div>
                        </td>
                        <td className="p-3 border-r border-slate-100 whitespace-nowrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                              row.type === "DEDUCTIBLE_REFUND"
                                ? "bg-orange-50 text-orange-900 border-orange-300"
                                : "bg-emerald-50 text-emerald-900 border-emerald-200"
                            }`}
                          >
                            {row.type === "DEDUCTIBLE_REFUND"
                              ? "✂️ કપાત સાથે રિફંડ"
                              : "✅ પૂર્ણ રિફંડ"}
                          </span>
                        </td>
                        <td className="p-3 border-r border-slate-100 text-right font-mono font-black text-emerald-800 whitespace-nowrap">
                          ₹{Number(row.deductionAmount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="p-3 border-r border-slate-100 text-right font-mono font-bold text-slate-700 whitespace-nowrap">
                          ₹{Number(row.refundAmount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="p-3 text-slate-700 font-medium">
                          {row.remarks || "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 5: DATE-WISE ARRANGER PRINT SCHEDULE (DATE, NAME, MOBILE, FACILITY, PRASANG) */}
        {activeLedgerTab === "ARRANGER_PRINT" && (
          <div className="space-y-4 p-4 print:p-0">
            {/* Date Range & Print Controls (Hidden on Print) */}
            <div className="flex flex-wrap items-end justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 no-print">
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    તારીખ થી (From Date):
                  </label>
                  <input
                    type="date"
                    value={arrangerFromDate}
                    onChange={(e) => setArrangerFromDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    તારીખ સુધી (To Date):
                  </label>
                  <input
                    type="date"
                    value={arrangerToDate}
                    onChange={(e) => setArrangerToDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-800"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const t = new Date();
                      const end = new Date();
                      end.setDate(t.getDate() + 15);
                      setArrangerFromDate(t.toISOString().split("T")[0]);
                      setArrangerToDate(end.toISOString().split("T")[0]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 font-bold text-slate-700 cursor-pointer"
                  >
                    આજથી ૧૫ દિવસ
                  </button>
                  {(arrangerFromDate || arrangerToDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setArrangerFromDate("");
                        setArrangerToDate("");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 font-bold text-rose-700 cursor-pointer"
                    >
                      સાફ કરો
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Font Size Selector for Arranger Print */}
                <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-300 text-xs font-bold gap-1">
                  <span className="px-2 text-[11px] font-extrabold text-slate-600">ફોન્ટ:</span>
                  {(
                    [
                      { id: "SM", label: "નાનું" },
                      { id: "MD", label: "મધ્યમ" },
                      { id: "LG", label: "મોટું" },
                      { id: "XL", label: "ખૂબ મોટું" },
                    ] as const
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => setArrangerFontSize(sz.id)}
                      className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                        arrangerFontSize === sz.id
                          ? "bg-blue-700 text-white shadow-2xs"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>

                {/* English (Default) vs Gujarati Print Tab Toggle */}
                <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-300 text-xs font-bold gap-1">
                  <button
                    type="button"
                    onClick={() => setArrangerPrintLang("EN")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      arrangerPrintLang === "EN"
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    🇬🇧 English Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrangerPrintLang("GU")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      arrangerPrintLang === "GU"
                        ? "bg-amber-600 text-white shadow-2xs"
                        : "text-amber-900 hover:bg-amber-50"
                    }`}
                  >
                    🇮🇳 ગુજરાતી પ્રિન્ટ
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    {arrangerPrintLang === "GU"
                      ? "ગુજરાતી શીટ પ્રિન્ટ કરો (Print)"
                      : "વ્યવસ્થાપક શીટ પ્રિન્ટ કરો (Print)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Printable Header */}
            <div className="flex items-center justify-between border-b-2 border-slate-300 pb-2">
              <div>
                <h3 className="text-base print:text-[15px] font-black text-slate-900">
                  {arrangerPrintLang === "GU"
                    ? "તારીખ વાઇઝ બુકિંગ વ્યવસ્થાપક યાદી"
                    : "તારીખ વાઇઝ બુકિંગ વ્યવસ્થાપક યાદી (Date-Wise Arranger Schedule)"}
                </h3>
                <p className="text-xs print:text-[12px] text-slate-600 font-semibold">
                  {arrangerFromDate || arrangerToDate
                    ? `સમયગાળો: ${arrangerFromDate ? new Date(arrangerFromDate + "T00:00:00").toLocaleDateString("en-GB") : "શરૂઆતથી"} થી ${arrangerToDate ? new Date(arrangerToDate + "T00:00:00").toLocaleDateString("en-GB") : "આગળ સુધી"}`
                    : "તમામ તારીખો મુજબ ક્રમબદ્ધ યાદી"}
                </p>
              </div>
              <div className="text-sm print:text-[13px] font-bold text-slate-700 font-mono">
                કુલ એન્ટ્રી: {arrangerScheduleRows.length}
              </div>
            </div>

            {/* Clean Arranger Table: Date, Name, Mobile, Facility, Prasang */}
            {(() => {
              const fontMap = {
                SM: { table: "text-[11px]", head: "text-[10.5px]", sub: "text-[10px]", chip: "text-[10.5px]", slot: "text-[10px]" },
                MD: { table: "text-[13px]", head: "text-[12px]", sub: "text-[11.5px]", chip: "text-[12.5px]", slot: "text-[11.5px]" },
                LG: { table: "text-[15px]", head: "text-[13.5px]", sub: "text-[13px]", chip: "text-[14px]", slot: "text-[12.5px]" },
                XL: { table: "text-[17px]", head: "text-[15px]", sub: "text-[14px]", chip: "text-[15.5px]", slot: "text-[14px]" },
              } as const;
              const pf = fontMap[arrangerFontSize];
              return (
            <div className="overflow-x-auto print:overflow-visible border border-slate-400 rounded-xl print:rounded-none">
              <table className={`w-full ${pf.table} text-left border-collapse`}>
                <thead className={`bg-slate-100 border-b-2 border-slate-400 ${pf.head} font-black text-slate-900`}>
                  <tr>
                    <th className="p-2.5 border-r border-slate-300 text-center w-10">
                      {arrangerPrintLang === "GU" ? "ક્રમ" : "#"}
                    </th>
                    <th className="p-2.5 border-r border-slate-300 whitespace-nowrap">
                      {arrangerPrintLang === "GU" ? "તારીખ અને વાર" : "તારીખ અને વાર (Date)"}
                    </th>
                    <th className="p-2.5 border-r border-slate-300">
                      {arrangerPrintLang === "GU" ? "પાર્ટીનું નામ" : "પાર્ટીનું નામ (Name)"}
                    </th>
                    <th className="p-2.5 border-r border-slate-300 whitespace-nowrap">
                      {arrangerPrintLang === "GU" ? "મોબાઈલ નંબર" : "મોબાઈલ (Mobile)"}
                    </th>
                    <th className="p-2.5 border-r border-slate-300">
                      {arrangerPrintLang === "GU" ? "સુવિધા અને સમય" : "સુવિધા અને સમય (Facility)"}
                    </th>
                    <th className="p-2.5">
                      {arrangerPrintLang === "GU" ? "પ્રસંગ" : "પ્રસંગ (Prasang)"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 bg-white">
                  {arrangerScheduleRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500 font-medium">
                        પસંદ કરેલ તારીખ રેન્જમાં કોઈ બુકિંગ મળેલ નથી.
                      </td>
                    </tr>
                  ) : (
                    arrangerScheduleRows.map((row, idx) => {
                      const dFormatted = row.dateObj.toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      });
                      const dayNameEn = row.dateObj.toLocaleDateString("en-US", {
                        weekday: "long",
                      });
                      const dayMapGu: Record<string, string> = {
                        Sunday: "રવિવાર",
                        Monday: "સોમવાર",
                        Tuesday: "મંગળવાર",
                        Wednesday: "બુધવાર",
                        Thursday: "ગુરુવાર",
                        Friday: "શુક્રવાર",
                        Saturday: "શનિવાર",
                      };
                      const toGuFac = (n: string) => {
                        const s = String(n || "").toLowerCase();
                        if (s.includes("outside party plot")) return "બહારનું મેદાન (પાર્ટી પ્લોટ)";
                        if (s.includes("multipurpose hall")) return "મલ્ટીપર્પઝ હોલ";
                        if (s.includes("ground floor hall")) return "ગ્રાઉન્ડ ફ્લોર હોલ";
                        if (s.includes("28 beds")) return "ડોરમેટરી — ૨૮ બેડ";
                        if (s.includes("42 beds")) return "ડોરમેટરી — ૪૨ બેડ";
                        if (s.includes("ac room") && s.includes("1")) return "એસી રૂમ — ૧";
                        if (s.includes("ac room") && s.includes("2")) return "એસી રૂમ — ૨";
                        if (s.includes("ac room") && s.includes("3")) return "એસી રૂમ — ૩";
                        return n;
                      };
                      const formatSlotTo24Hour = (sl: string) => {
                        const raw = String(sl || "").trim();
                        if (!raw) return "";
                        if (raw.toLowerCase().includes("whole day") || raw === "FULL_DAY") {
                          return "Whole Day (09:00 - 08:00 Next Day)";
                        }
                        return raw.replace(
                          /(\d{1,2}):(\d{2})\s*(AM|PM)/gi,
                          (_m, hStr, minStr, ap) => {
                            let h = parseInt(hStr, 10);
                            const upper = ap.toUpperCase();
                            if (upper === "PM" && h < 12) h += 12;
                            if (upper === "AM" && h === 12) h = 0;
                            return `${String(h).padStart(2, "0")}:${minStr}`;
                          }
                        );
                      };
                      const toGuSlot = (sl: string) => {
                        const s = formatSlotTo24Hour(sl);
                        if (!s) return "";
                        if (s.toLowerCase().includes("whole day")) {
                          return "આખો દિવસ (09:00 થી બીજા દિવસે 08:00)";
                        }
                        return s
                          .replace(/\s*-\s*/g, " થી ")
                          .replace(/Next Day/gi, "બીજા દિવસે");
                      };
                      const toGuEvent = (ev: string) => {
                        const s = String(ev || "").trim().toLowerCase();
                        if (s === "wedding" || s === "marriage") return "લગ્ન પ્રસંગ";
                        if (s === "engagement") return "સગાઈ પ્રસંગ";
                        if (s === "reception") return "રિસેપ્શન";
                        if (s === "besnu") return "બેસણું";
                        if (s.includes("supplementary") || s.includes("temp")) return "સપ્લીમેન્ટરી બુકિંગ";
                        if (s === "family function" || s === "general function") return "કૌટુંબિક પ્રસંગ";
                        if (s === "other") return "અન્ય પ્રસંગ";
                        if (s.includes("guest room")) return "મહેમાનોના ઉતારા માટે";
                        return /[a-zA-Z]/.test(ev) ? transliterateEnglishToGujarati(ev) : ev;
                      };

                      const normPh = String(row.customerPhone || "").replace(/\D/g, "").slice(-10);
                      const resolvedGuName = /[a-zA-Z]/.test(row.customerName || "")
                        ? phoneToGuNameMap[normPh] || transliterateEnglishToGujarati(row.customerName)
                        : row.customerName;

                      const displayName =
                        arrangerPrintLang === "GU" ? resolvedGuName : row.customerName;
                      const displayIndex =
                        arrangerPrintLang === "GU" ? toGujaratiDigits(idx + 1) : idx + 1;
                      const displayDate =
                        arrangerPrintLang === "GU" ? toGujaratiDigits(dFormatted) : dFormatted;
                      const rawPhoneDisplay =
                        row.customerPhone && row.customerPhone !== "0000000000" ? row.customerPhone : "-";
                      const displayPhone =
                        arrangerPrintLang === "GU" ? toGujaratiDigits(rawPhoneDisplay) : rawPhoneDisplay;
                      const displayDay = arrangerPrintLang === "GU" ? dayMapGu[dayNameEn] || dayNameEn : dayNameEn;
                      const displayEvent =
                        arrangerPrintLang === "GU"
                          ? toGujaratiDigits(toGuEvent(row.eventType))
                          : row.eventType;

                      return (
                        <tr key={`${row.dateStr}-${idx}`} className="align-top hover:bg-slate-50/70 print:break-inside-avoid">
                          <td className="p-2.5 border-r border-slate-300 text-center font-mono font-bold text-slate-600">
                            {displayIndex}
                          </td>
                          <td className="p-2.5 border-r border-slate-300 whitespace-nowrap">
                            <div className="font-mono font-black text-slate-900">{displayDate}</div>
                            <div className={`${pf.sub} font-bold text-slate-600`}>{displayDay}</div>
                          </td>
                          <td className="p-2.5 border-r border-slate-300 font-black text-slate-900">
                            {displayName}
                          </td>
                          <td className="p-2.5 border-r border-slate-300 font-mono font-bold text-slate-800 whitespace-nowrap">
                            {displayPhone}
                          </td>
                          <td className="p-2.5 border-r border-slate-300">
                            <div className="flex flex-wrap gap-1.5">
                              {row.facilities.map((f, fIdx) => {
                                const guFacRaw = toGuFac(f.name);
                                const facText =
                                  arrangerPrintLang === "GU"
                                    ? toGujaratiDigits(
                                        /[a-zA-Z]/.test(guFacRaw)
                                          ? transliterateEnglishToGujarati(guFacRaw)
                                          : guFacRaw
                                      )
                                    : f.name;
                                const slotText =
                                  arrangerPrintLang === "GU"
                                    ? toGujaratiDigits(toGuSlot(f.slot))
                                    : formatSlotTo24Hour(f.slot);
                                return (
                                  <div
                                    key={fIdx}
                                    className={`px-2 py-1 rounded bg-slate-100 border border-slate-300 ${pf.chip} leading-snug font-bold text-slate-900`}
                                  >
                                    <span>{facText}</span>
                                    {slotText && (
                                      <span className={`ml-1 ${pf.slot} font-semibold text-slate-700`}>
                                        ({slotText})
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                          <td className="p-2.5 font-bold text-slate-800">
                            {displayEvent}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
              );
            })()}
          </div>
        )}

        {/* VIEW 6: 1-PAGE PRINTABLE ANNUAL TRUST REPORT CARD (AGM REPORT) */}
        {activeLedgerTab === "AGM_REPORT" && (
          <div className="p-4 sm:p-6 print:p-0 space-y-4">
            {/* Top Action Bar with Financial Year (FY) & Date Range Filter (No Print) */}
            <div className="space-y-3 bg-red-50/70 border border-red-200 rounded-xl p-3.5 no-print">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-red-950">
                    🏛️ વાર્ષિક સાધારણ સભા (AGM) — ૧-પેજ પ્રગતિ પત્રક
                  </div>
                  <p className="text-[11px] text-red-800 mt-0.5">
                    નાણાકીય વર્ષ (1 એપ્રિલ થી 31 માર્ચ) અથવા તારીખ રેન્જ પસંદ કરીને ૧-પેજ અહેવાલ પ્રિન્ટ કરો.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>૧-પેજ AGM અહેવાલ પ્રિન્ટ કરો</span>
                </button>
              </div>

              {/* FY Selector + Date Range Controls */}
              <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-red-200/80 text-xs">
                <div className="inline-flex items-center bg-white p-1 rounded-xl border border-red-200 font-bold gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAgmPeriodMode("FY");
                      if (selectedYear !== "ALL") setSelectedYear("ALL");
                      if (selectedMonth !== "ALL") setSelectedMonth("ALL");
                    }}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      agmPeriodMode === "FY"
                        ? "bg-red-800 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    નાણાકીય વર્ષ (FY)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAgmPeriodMode("CUSTOM");
                      if (selectedYear !== "ALL") setSelectedYear("ALL");
                      if (selectedMonth !== "ALL") setSelectedMonth("ALL");
                    }}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      agmPeriodMode === "CUSTOM"
                        ? "bg-red-800 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    તારીખ રેન્જ (Date Wise)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgmPeriodMode("ALL")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      agmPeriodMode === "ALL"
                        ? "bg-red-800 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    સમગ્ર હિસાબ (All)
                  </button>
                </div>

                {agmPeriodMode === "FY" && (
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-red-950">FY પસંદ કરો:</span>
                    <select
                      value={agmFyStartYear}
                      onChange={(e) => {
                        setAgmFyStartYear(Number(e.target.value));
                        if (selectedYear !== "ALL") setSelectedYear("ALL");
                        if (selectedMonth !== "ALL") setSelectedMonth("ALL");
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white border border-red-300 font-black text-slate-900 focus:outline-none cursor-pointer"
                    >
                      {agmAvailableFys.map((fy) => {
                        const shortNext = String(fy + 1).slice(-2);
                        return (
                          <option key={fy} value={fy}>
                            FY {String(fy).slice(-2)}-{shortNext} (01 Apr {fy} – 31 Mar {fy + 1})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {agmPeriodMode === "CUSTOM" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-slate-600 block">તારીખ થી:</span>
                      <input
                        type="date"
                        value={agmFromDate}
                        onChange={(e) => setAgmFromDate(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-red-300 font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-600 block">તારીખ સુધી:</span>
                      <input
                        type="date"
                        value={agmToDate}
                        onChange={(e) => setAgmToDate(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-red-300 font-bold text-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 1-Page Report Card Body */}
            <div className="bg-white border-2 border-red-900/80 rounded-2xl print:rounded-none p-5 sm:p-7 space-y-5 shadow-sm print:shadow-none">
              {/* Royal Banner Header */}
              <div className="text-center border-b-2 border-red-800 pb-3 space-y-1">
                <div className="text-[11px] font-bold text-amber-800 tracking-wider">
                  ॥ શ્રી ગણેશાય નમઃ ॥ • ॥ શ્રી ખોડિયાર કૃપા ॥
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-red-950">
                  શ્રી સૌરાષ્ટ્ર પટેલ સમાજ, નિકોલ - નરોડા, અમદાવાદ
                </h2>
                <div className="text-xs font-extrabold text-slate-700">
                  વાર્ષિક સાધારણ સભા (AGM) — વહીવટી અને સેવા પ્રગતિ પત્રક (Annual Trust Report Card)
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-bold text-slate-600 pt-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-950">
                    {agmPeriodMode === "FY"
                      ? `નાણાકીય વર્ષ: FY ${String(agmFyStartYear).slice(-2)}-${String(agmFyStartYear + 1).slice(-2)} (01/04/${agmFyStartYear} થી 31/03/${agmFyStartYear + 1})`
                      : agmPeriodMode === "CUSTOM"
                      ? `સમયગાળો: ${agmFromDate ? new Date(agmFromDate + "T00:00:00").toLocaleDateString("en-GB") : "શરૂઆતથી"} થી ${agmToDate ? new Date(agmToDate + "T00:00:00").toLocaleDateString("en-GB") : "આજ સુધી"}`
                      : "સમયગાળો: સમગ્ર હિસાબ (All Years)"}
                  </span>
                  <span>રજી. નં: E/15894/Ahmedabad (Public Charitable Trust)</span>
                </div>
              </div>

              {/* 4 Headline KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
                  <div className="text-[11px] font-bold text-blue-900">૧. કુલ પરિવારો / પ્રસંગો</div>
                  <div className="text-2xl font-black text-blue-950 font-mono mt-0.5">
                    {agmSummary.totalParties}
                  </div>
                  <div className="text-[10px] font-bold text-blue-800 mt-0.5">
                    {agmSummary.totalSlots} સુવિધા બુકિંગ સ્લોટ્સ
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-300">
                  <div className="text-[11px] font-bold text-amber-900">૨. લગ્ન અને અન્ય પ્રસંગો</div>
                  <div className="text-2xl font-black text-amber-950 font-mono mt-0.5">
                    {agmSummary.weddingCount} <span className="text-xs font-bold">લગ્ન</span>
                  </div>
                  <div className="text-[10px] font-bold text-amber-800 mt-0.5">
                    {agmSummary.familyOtherCount} કૌટુંબિક • {agmSummary.supplementaryCount} સપ્લીમેન્ટરી
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-300">
                  <div className="text-[11px] font-bold text-emerald-900">૩. સમાજ રાહત (Discount)</div>
                  <div className="text-2xl font-black text-emerald-950 font-mono mt-0.5">
                    ₹{agmSummary.totalDiscountGiven.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[10px] font-bold text-emerald-800 mt-0.5">
                    {agmSummary.discountedPartiesCount} પરિવારોને રાહત અપાઈ
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-red-50/80 border border-red-300">
                  <div className="text-[11px] font-bold text-red-900">૪. કુલ ટ્રસ્ટ આવક (Income)</div>
                  <div className="text-2xl font-black text-red-950 font-mono mt-0.5">
                    ₹{agmSummary.totalEffectiveIncome.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[10px] font-bold text-red-800 mt-0.5">
                    {agmSummary.settledParties} / {agmSummary.totalParties} પાર્ટી પૂર્ણ ચુકતે
                  </div>
                </div>
              </div>

              {/* 2-Column Compact Executive Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {/* Left: Financial & Deposit Summary */}
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 font-black text-slate-900">
                    💰 નાણાકીય અને ડિપોઝિટ વહીવટ સારાંશ
                  </div>
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="p-2.5 font-semibold text-slate-700">કુલ મૂળ સુવિધા ભાડું (Gross Rent)</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          ₹{agmSummary.grossRent.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-emerald-800">
                          બાદ: ટ્રસ્ટી / દાતા / સમાજ રાહત ({agmSummary.discountedPartiesCount} પરિવાર)
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-emerald-700">
                          - ₹{agmSummary.totalDiscountGiven.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-pink-900">
                          વત્તા: ડેકોરેશન ચાર્જ આવક (Decoration Income)
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-pink-800">
                          + ₹{agmSummary.decorationIncome.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-purple-900">
                          વત્તા: Extra આવક (Supplementary Extra)
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-purple-800">
                          + ₹{agmSummary.extraIncome.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900">ચોખ્ખી બુકિંગ આવક</td>
                        <td className="p-2.5 text-right font-mono font-black text-slate-900">
                          ₹{agmSummary.netBookingIncome.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-slate-700">
                          વત્તા: ડિપોઝિટ કપાત / બિન-દાવો આવક
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          + ₹{agmSummary.depositIncomeAdded.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr className="bg-emerald-50 font-black">
                        <td className="p-2.5 text-emerald-950">કુલ ટ્રસ્ટ આવક (Total Trust Income)</td>
                        <td className="p-2.5 text-right font-mono text-emerald-950">
                          ₹{agmSummary.totalEffectiveIncome.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-slate-700">કુલ જમા મળેલ રકમ (Total Jama)</td>
                        <td className="p-2.5 text-right font-mono font-bold text-blue-800">
                          ₹{agmSummary.totalJama.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-semibold text-slate-700">પાર્ટીઓ પાસે વસૂલવાપાત્ર બાકી</td>
                        <td className="p-2.5 text-right font-mono font-bold text-rose-700">
                          ₹{agmSummary.totalPending.toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr className="bg-amber-50/70">
                        <td className="p-2.5 font-semibold text-amber-950">
                          ડિપોઝિટ: હાલ અનામત / પાર્ટીને પરત
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-amber-950">
                          અનામત ₹{agmSummary.heldDeposit.toLocaleString("en-IN")} • પરત ₹{agmSummary.refundedDeposit.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Right: Facility Utilization & Event Types */}
                <div className="space-y-4">
                  <div className="border border-slate-300 rounded-xl overflow-hidden">
                    <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 font-black text-slate-900">
                      🏢 સુવિધા-વાઇઝ ઉપયોગ અને આવક હિસ્સો
                    </div>
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                        <tr>
                          <th className="p-2 text-left">સુવિધા (Facility)</th>
                          <th className="p-2 text-center">બુકિંગ્સ</th>
                          <th className="p-2 text-right">આવક (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {agmSummary.facilityList.map((fac: any) => (
                          <tr key={fac.id || fac.name}>
                            <td className="p-2 font-bold text-slate-800">{fac.name}</td>
                            <td className="p-2 text-center font-mono text-slate-700">
                              {fac.bookingsCount || 0} ({fac.sharePercent || 0}%)
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-slate-900">
                              ₹{Number(fac.revenue || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {agmSummary.eventList.length > 0 && (
                    <div className="border border-slate-300 rounded-xl overflow-hidden">
                      <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 font-black text-slate-900">
                        🎉 પ્રસંગ પ્રકાર મુજબ સંખ્યા
                      </div>
                      <div className="p-2.5 flex flex-wrap gap-2">
                        {agmSummary.eventList.map((ev) => (
                          <div
                            key={ev.name}
                            className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-800"
                          >
                            <span>{ev.name}:</span>{" "}
                            <span className="font-mono text-red-800">{ev.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Statement */}
              <div className="text-[11px] text-slate-600 text-center border-t border-dashed border-slate-300 pt-3">
                આ અહેવાલ શ્રી સૌરાષ્ટ્ર પટેલ સમાજની સત્તાવાર ડિજિટલ બુકિંગ અને ઓડિટ સિસ્ટમમાંથી તા.{" "}
                {new Date().toLocaleDateString("en-GB")} ના રોજ જનરેટ કરવામાં આવેલ છે.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Formal Printable Audit Signatures (Visible on Print) */}
      <div className={`hidden ${activeLedgerTab === "ARRANGER_PRINT" ? "" : "print:grid"} grid-cols-3 gap-8 text-xs pt-12 mt-8 border-t border-dashed border-slate-300`}>
        <div className="text-center">
          <div className="h-12"></div>
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
            મુખ્ય ટ્રસ્ટીશ્રી (Managing Trustee)
          </div>
          <span className="text-[10px] text-slate-500">શ્રી સૌરાષ્ટ્ર પટેલ સમાજ</span>
        </div>

        <div className="text-center">
          <div className="h-12"></div>
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
            ખજાનચીશ્રી / હિસાબનીશ (Treasurer / Accountant)
          </div>
          <span className="text-[10px] text-slate-500">શ્રી સૌરાષ્ટ્ર પટેલ સમાજ</span>
        </div>

        <div className="text-center">
          <div className="h-12"></div>
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
            ઓડિટરશ્રી / સીએ (Internal Auditor / CA)
          </div>
          <span className="text-[10px] text-slate-500">ચાર્ટર્ડ એકાઉન્ટન્ટ</span>
        </div>
      </div>
    </div>
  );
}

export default function AuditReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[50vh] flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-800"></div>
        </div>
      }
    >
      <AuditReportsContent />
    </Suspense>
  );
}
