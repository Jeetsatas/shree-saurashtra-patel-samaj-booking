"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Building,
  Clock,
  Phone,
  CheckCircle,
  FileText,
  Filter,
  Layers,
  Check,
  CalendarDays,
  CalendarRange,
  View,
  MessageSquare,
  Printer,
  Edit3,
  X,
} from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { fetchAdminJson, getAdminCachedData, clearAdminClientCache, swrAdminFetcher } from "@/lib/admin-client-cache";
import {
  isFullDaySlot,
  formatSlotLabel,
  getSlotStartMinutes,
  getSlotPeriodInfo,
  sortBookingsFromMorningToNight,
  groupBookingsByParty,
  generateDynamicWhatsAppMessage,
  getWhatsAppHref,
  PartyBookingGroup,
  parseDateComponents,
  getFacilityCapacityText,
  getFacilityCapacityTextGu,
  getBookingDisplayFacilityName,
} from "@/lib/slotUtils";

export default function AdminCalendarPage() {
  const [facilities, setFacilities] = useState<any[]>(() => {
    return getAdminCachedData<any>("/api/facilities")?.facilities || [];
  });
  const [bookings, setBookings] = useState<any[]>(() => {
    return getAdminCachedData<any>("/api/bookings")?.bookings || [];
  });

  const { data: swrBookingsData } = useSWR<any>("/api/bookings", swrAdminFetcher, {
    fallbackData: getAdminCachedData<any>("/api/bookings"),
    revalidateOnFocus: true,
    keepPreviousData: true,
  });
  const { data: swrFacilitiesData } = useSWR<any>("/api/facilities", swrAdminFetcher, {
    fallbackData: getAdminCachedData<any>("/api/facilities"),
    revalidateOnFocus: false,
    keepPreviousData: true,
  });

  useEffect(() => {
    if (swrBookingsData?.bookings) setBookings(swrBookingsData.bookings);
  }, [swrBookingsData]);

  useEffect(() => {
    if (swrFacilitiesData?.facilities) setFacilities(swrFacilitiesData.facilities);
  }, [swrFacilitiesData]);
  const [currentUser, setCurrentUser] = useState<any | null>(() => {
    return getAdminCachedData<any>("/api/auth/me")?.user || null;
  });
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>("ALL");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [viewMode, setViewMode] = useState<"MONTH" | "WEEK" | "DAY">("MONTH");
  const [loading, setLoading] = useState(true);
  const bookingsRefresh = useRef<Promise<void> | null>(null);
  const facilitiesRefresh = useRef<Promise<void> | null>(null);

  // Group bookings by party session to sync live payment and caution deposit details
  const partyGroups = useMemo(() => groupBookingsByParty(bookings), [bookings]);

  const bookingPartyMap = useMemo(() => {
    const map = new Map<string, PartyBookingGroup>();
    for (const party of partyGroups) {
      for (const b of party.bookings) {
        map.set(b.id, party);
      }
    }
    return map;
  }, [partyGroups]);

  useEffect(() => {
    const url = "/api/bookings";
    const cachedUser = getAdminCachedData<any>("/api/auth/me");
    const cachedFacilities = getAdminCachedData<any>("/api/facilities");
    const cachedBookings = getAdminCachedData<any>(url);
    if (cachedUser?.user) setCurrentUser(cachedUser.user);
    if (cachedFacilities?.facilities) setFacilities(cachedFacilities.facilities);
    if (cachedBookings?.bookings) setBookings(cachedBookings.bookings);
    if (cachedFacilities || cachedBookings) setLoading(false);
    fetchData();
    let lastRefreshTime = 0;
    const refreshWhileVisible = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        // Smart Focus Revalidation: throttle to at most once every 5 seconds on tab focus
        if (now - lastRefreshTime > 5000) {
          lastRefreshTime = now;
          refreshBookings(true);
        }
      }
    };
    const refreshFacilitiesWhileVisible = () => {
      if (document.visibilityState === "visible") refreshFacilities();
    };

    // Cross-tab and local real-time auto-update on confirmed or cancelled booking
    const handleStorageUpdate = (e: StorageEvent) => {
      if (e.key === "ps_bookings_version") {
        clearAdminClientCache();
        refreshBookings(true);
      }
    };
    const handleLocalUpdate = () => {
      clearAdminClientCache();
      refreshBookings(true);
    };
    window.addEventListener("storage", handleStorageUpdate);
    window.addEventListener("ps_booking_changed", handleLocalUpdate);

    // Dynamic Real-time Background Polling: refresh every 10 seconds while tab is active
    const timer = window.setInterval(refreshWhileVisible, 10000);
    const facilitiesTimer = window.setInterval(refreshFacilitiesWhileVisible, 60000);
    window.addEventListener("focus", refreshWhileVisible);
    document.addEventListener("visibilitychange", refreshWhileVisible);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(facilitiesTimer);
      window.removeEventListener("focus", refreshWhileVisible);
      document.removeEventListener("visibilitychange", refreshWhileVisible);
      window.removeEventListener("storage", handleStorageUpdate);
      window.removeEventListener("ps_booking_changed", handleLocalUpdate);
    };
  }, []);

  const refreshBookings = async (force = false) => {
    const url = "/api/bookings";
    if (bookingsRefresh.current) return bookingsRefresh.current;
    bookingsRefresh.current = (async () => {
      try {
        const data = await fetchAdminJson<any>(url, { forceRefresh: force });
        if (data?.bookings) setBookings(data.bookings);
      } catch (err) {
        console.error("Calendar booking refresh error:", err);
      } finally {
        bookingsRefresh.current = null;
      }
    })();
    return bookingsRefresh.current;
  };

  const refreshFacilities = async () => {
    if (facilitiesRefresh.current) return facilitiesRefresh.current;
    facilitiesRefresh.current = (async () => {
      try {
        const data = await fetchAdminJson<any>("/api/facilities");
        if (data?.facilities) setFacilities(data.facilities);
      } catch (err) {
        console.error("Calendar facility refresh error:", err);
      } finally {
        facilitiesRefresh.current = null;
      }
    })();
    return facilitiesRefresh.current;
  };

  const fetchData = async () => {
    try {
      const url = "/api/bookings";
      if (!getAdminCachedData("/api/facilities") && !getAdminCachedData(url)) {
        setLoading(true);
      }
      const [facRes, bookRes, userRes] = await Promise.allSettled([
        fetchAdminJson<any>("/api/facilities"),
        fetchAdminJson<any>(url),
        fetchAdminJson<any>("/api/auth/me"),
      ]);

      if (facRes.status === "fulfilled" && facRes.value?.facilities) {
        setFacilities(facRes.value.facilities);
      }
      if (bookRes.status === "fulfilled" && bookRes.value?.bookings) {
        setBookings(bookRes.value.bookings);
      }
      if (userRes.status === "fulfilled" && userRes.value?.user) {
        setCurrentUser(userRes.value.user);
      }
    } catch (err) {
      console.error("Calendar fetchData error:", err);
    } finally {
      setLoading(false);
    }
  };

  const isSuper = currentUser?.role === "SUPER_ADMIN";

  const [miniCalFacility, setMiniCalFacility] = useState<any | null>(null);
  const [miniCalMonthDate, setMiniCalMonthDate] = useState<Date>(() => new Date());

  const isCustomFacilityBooking = (b: any) =>
    /\[Custom Facility:\s*[^\]]+\]/i.test(String(b?.notes || ""));

  const isFacilityAvailableOnDate = (fac: any, dateObj: Date) => {
    if (!fac || !dateObj) return false;
    const targetStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
    const targetGroup = fac.resourceGroup || fac.code;
    const hasActiveBooking = bookings.some((b) => {
      if (b.status === "CANCELLED") return false;
      if (isCustomFacilityBooking(b)) return false;
      const matchesFac = b.facilityId === fac.id;
      const matchesGroup = targetGroup && (b.resourceGroup === targetGroup || b.facility?.resourceGroup === targetGroup);
      if (!matchesFac && !matchesGroup) return false;

      const { y: sy, m: sm, d: sd } = parseDateComponents(b.startDate);
      const startStr = `${sy}-${String(sm + 1).padStart(2, "0")}-${String(sd).padStart(2, "0")}`;
      const { y: ey, m: em, d: ed } = parseDateComponents(b.endDate || b.startDate);
      const endStr = `${ey}-${String(em + 1).padStart(2, "0")}-${String(ed).padStart(2, "0")}`;

      const isFull = isFullDaySlot(b.slot);
      return (
        targetStr === startStr ||
        (targetStr > startStr && (isFull ? targetStr < endStr : targetStr <= endStr))
      );
    });
    return !hasActiveBooking;
  };

  const displayedFacilities = facilities.filter((f) => {
    if (filterType === "ALL") return true;
    return f.type === filterType;
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const prevMonth = () => {
    if (viewMode === "MONTH") {
      const newD = new Date(year, month - 1, 1);
      setCurrentDate(newD);
      setSelectedDate(newD);
    } else if (viewMode === "WEEK") {
      const d = new Date(currentDate);
      d.setDate(d.getDate() - 7);
      setCurrentDate(d);
      setSelectedDate(d);
    } else {
      const d = new Date(currentDate);
      d.setDate(d.getDate() - 1);
      setCurrentDate(d);
      setSelectedDate(d);
    }
  };

  const nextMonth = () => {
    if (viewMode === "MONTH") {
      const newD = new Date(year, month + 1, 1);
      setCurrentDate(newD);
      setSelectedDate(newD);
    } else if (viewMode === "WEEK") {
      const d = new Date(currentDate);
      d.setDate(d.getDate() + 7);
      setCurrentDate(d);
      setSelectedDate(d);
    } else {
      const d = new Date(currentDate);
      d.setDate(d.getDate() + 1);
      setCurrentDate(d);
      setSelectedDate(d);
    }
  };

  const goToToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDate(now);
  };

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const monthNamesGu = [
    "જાન્યુઆરી (January)",
    "ફેબ્રુઆરી (February)",
    "માર્ચ (March)",
    "એપ્રિલ (April)",
    "મે (May)",
    "જૂન (June)",
    "જુલાઈ (July)",
    "ઓગસ્ટ (August)",
    "સપ્ટેમ્બર (September)",
    "ઓક્ટોબર (October)",
    "નવેમ્બર (November)",
    "ડિસેમ્બર (December)",
  ];

  const getBookingsForDate = (dateObj: Date) => {
    const targetStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;

    return bookings.filter((b) => {
      if (selectedFacilityId !== "ALL") {
        if (isCustomFacilityBooking(b)) return false;
        const selectedFac = facilities.find((f) => f.id === selectedFacilityId);
        const targetGroup = selectedFac?.resourceGroup || selectedFac?.code;
        const matchesFac = b.facilityId === selectedFacilityId;
        const matchesGroup = targetGroup && b.resourceGroup === targetGroup;
        if (!matchesFac && !matchesGroup) return false;
      }

      const { y: sy, m: sm, d: sd } = parseDateComponents(b.startDate);
      const startStr = `${sy}-${String(sm + 1).padStart(2, "0")}-${String(sd).padStart(2, "0")}`;
      const { y: ey, m: em, d: ed } = parseDateComponents(b.endDate || b.startDate);
      const endStr = `${ey}-${String(em + 1).padStart(2, "0")}-${String(ed).padStart(2, "0")}`;

      const isFull = isFullDaySlot(b.slot);
      const matches =
        targetStr === startStr ||
        (targetStr > startStr && (isFull ? targetStr < endStr : targetStr <= endStr));
      return matches && b.status !== "CANCELLED";
    });
  };

  const getBookingsForDay = (dayNum: number) => {
    return getBookingsForDate(new Date(year, month, dayNum));
  };

  const selectedDayBookings = selectedDate ? getBookingsForDate(selectedDate) : [];

  // Bus Seat-Style Facility Availability Engine
  const [availabilityFilter, setAvailabilityFilter] = useState<"AVAILABLE_FIRST" | "ALL" | "ONLY_AVAILABLE" | "ONLY_BOOKED">("AVAILABLE_FIRST");

  const getFacilityAvailabilityForDate = (dateObj: Date | null) => {
    if (!dateObj || facilities.length === 0) return [];

    const targetStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;

    return facilities.map((fac) => {
      const targetGroup = fac.resourceGroup || fac.code;
      const facBookings = bookings.filter((b) => {
        if (isCustomFacilityBooking(b)) return false;
        const matchesFac = b.facilityId === fac.id;
        const matchesGroup = targetGroup && (b.resourceGroup === targetGroup || b.facility?.resourceGroup === targetGroup);
        if (!matchesFac && !matchesGroup) return false;

        const { y: sy, m: sm, d: sd } = parseDateComponents(b.startDate);
        const startStr = `${sy}-${String(sm + 1).padStart(2, "0")}-${String(sd).padStart(2, "0")}`;
        const { y: ey, m: em, d: ed } = parseDateComponents(b.endDate || b.startDate);
        const endStr = `${ey}-${String(em + 1).padStart(2, "0")}-${String(ed).padStart(2, "0")}`;

        const isFull = isFullDaySlot(b.slot);
        const matches =
          targetStr === startStr ||
          (targetStr > startStr && (isFull ? targetStr < endStr : targetStr <= endStr));
        return matches && b.status !== "CANCELLED";
      });

      const sortedFacBookings = sortBookingsFromMorningToNight(facBookings);
      const hasFullDay = sortedFacBookings.some((b) => isFullDaySlot(b.slot));
      const isCompletelyAvailable = sortedFacBookings.length === 0;
      const isPartiallyBooked = sortedFacBookings.length > 0 && !hasFullDay;
      const isFullyBooked = hasFullDay;

      return {
        facility: fac,
        isAvailable: isCompletelyAvailable,
        isPartiallyBooked,
        isFullyBooked,
        isBooked: sortedFacBookings.length > 0,
        bookings: sortedFacBookings,
      };
    });
  };

  const selectedDayFacilities = selectedDate ? getFacilityAvailabilityForDate(selectedDate) : [];
  const availableCount = selectedDayFacilities.filter((f) => f.isAvailable).length;
  const partialCount = selectedDayFacilities.filter((f) => f.isPartiallyBooked).length;
  const fullyBookedCount = selectedDayFacilities.filter((f) => f.isFullyBooked).length;
  const bookedCount = selectedDayFacilities.filter((f) => f.isBooked).length;

  /**
   * Dynamic Real-time Seat Availability Heatmap Tier Calculator
   * Determines color intensity and visual badges based on the percentage of remaining facilities
   * Used for both Super Admin and View-Only Admin sides
   */
  const getHeatmapTier = (remainingPct: number, availCount: number, isFullyBooked: boolean) => {
    if (isFullyBooked || availCount === 0 || remainingPct === 0) {
      // 0% Remaining: Fully Booked / Full Intensity Heat (Deep Rose / Red)
      return {
        level: "FULL_BOOKED",
        cardTheme: "bg-rose-100/90 border-2 border-rose-400 text-rose-950 hover:bg-rose-200 hover:border-rose-500",
        badge: (
          <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-rose-200 text-rose-950 border border-rose-400 shadow-2xs truncate block max-w-full">
            🔴 સંપૂર્ણ બુક
          </span>
        ),
        heatPill: "bg-rose-200 text-rose-900 border-rose-400 font-black",
        gaugeColor: "bg-rose-600",
        heatPctText: "0%",
        labelGu: "સંપૂર્ણ બુક (0% ઉપલબ્ધ - હાઉસફુલ)",
      };
    }
    if (remainingPct < 25) {
      // 1% - 24% Remaining: High Heat, Almost Full (Soft Crimson / Coral)
      return {
        level: "CRITICAL",
        cardTheme: "bg-rose-50/90 border-2 border-rose-300 text-rose-950 hover:bg-rose-100 hover:border-rose-400",
        badge: (
          <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 shadow-2xs truncate block max-w-full">
            🔥 માત્ર {availCount} ખાલી
          </span>
        ),
        heatPill: "bg-rose-100 text-rose-800 border-rose-200 font-extrabold",
        gaugeColor: "bg-rose-500",
        heatPctText: `${remainingPct}%`,
        labelGu: `માત્ર ${remainingPct}% ઉપલબ્ધ (છેલ્લી સુવિધા)`,
      };
    }
    if (remainingPct < 50) {
      // 25% - 49% Remaining: High Demand / Filling Fast (Warm Deep Orange)
      return {
        level: "LOW_AVAIL",
        cardTheme: "bg-orange-50/90 border-2 border-orange-300 text-orange-950 hover:bg-orange-100 hover:border-orange-400",
        badge: (
          <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-300 shadow-2xs truncate block max-w-full">
            🟠 {availCount} ખાલી
          </span>
        ),
        heatPill: "bg-orange-100 text-orange-800 border-orange-200 font-extrabold",
        gaugeColor: "bg-orange-500",
        heatPctText: `${remainingPct}%`,
        labelGu: `${remainingPct}% ઉપલબ્ધ (મર્યાદિત સુવિધા)`,
      };
    }
    if (remainingPct < 75) {
      // 50% - 74% Remaining: Moderate Availability (Warm Golden Amber)
      return {
        level: "MEDIUM_AVAIL",
        cardTheme: "bg-amber-50/90 border-2 border-amber-300 text-amber-950 hover:bg-amber-100 hover:border-amber-400",
        badge: (
          <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs truncate block max-w-full">
            🟡 {availCount} ખાલી
          </span>
        ),
        heatPill: "bg-amber-100 text-amber-800 border-amber-200 font-extrabold",
        gaugeColor: "bg-amber-500",
        heatPctText: `${remainingPct}%`,
        labelGu: `${remainingPct}% ઉપલબ્ધ (આંશિક બુક)`,
      };
    }
    if (remainingPct < 100) {
      // 75% - 99% Remaining: High Availability (Bright Leaf Green / Mint)
      return {
        level: "HIGH_AVAIL",
        cardTheme: "bg-emerald-50/90 border-2 border-emerald-300 text-emerald-950 hover:bg-emerald-100 hover:border-emerald-400",
        badge: (
          <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs truncate block max-w-full">
            🟢 {availCount} ખાલી
          </span>
        ),
        heatPill: "bg-emerald-100 text-emerald-800 border-emerald-200 font-extrabold",
        gaugeColor: "bg-emerald-500",
        heatPctText: `${remainingPct}%`,
        labelGu: `${remainingPct}% ઉપલબ્ધ (મોટાભાગે ખાલી)`,
      };
    }
    // 100% Remaining: All Free / Cool Emerald
    return {
      level: "ALL_AVAIL",
      cardTheme: "bg-emerald-50/60 border-2 border-emerald-200 text-emerald-950 hover:bg-emerald-100 hover:border-emerald-300",
      badge: (
        <span className="text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100/90 text-emerald-900 border border-emerald-300/80 shadow-2xs truncate block max-w-full">
          🟢 ખાલી
        </span>
      ),
      heatPill: "bg-emerald-100/80 text-emerald-800 border-emerald-200 font-extrabold",
      gaugeColor: "bg-emerald-500",
      heatPctText: "100%",
      labelGu: "૧૦૦% ઉપલબ્ધ (સંપૂર્ણ ખાલી)",
    };
  };

  const getFacilityEarliestStartMinutes = (item: any): number => {
    if (!item.bookings || item.bookings.length === 0) return 99999;
    return Math.min(...item.bookings.map((b: any) => getSlotStartMinutes(b.slot)));
  };

  const filteredDayFacilities = (() => {
    // Both Super Admin & View-Only Admin: Available (Green) first, then partial/booked sorted from Morning to Night!
    if (availabilityFilter === "ONLY_AVAILABLE") {
      return selectedDayFacilities.filter((f) => f.isAvailable || f.isPartiallyBooked);
    }
    if (availabilityFilter === "ONLY_BOOKED") {
      return selectedDayFacilities
        .filter((f) => f.isBooked)
        .sort((a, b) => getFacilityEarliestStartMinutes(a) - getFacilityEarliestStartMinutes(b));
    }
    if (availabilityFilter === "AVAILABLE_FIRST") {
      return [...selectedDayFacilities].sort((a, b) => {
        // Green slots first!
        if (a.isAvailable !== b.isAvailable) {
          return a.isAvailable ? -1 : 1;
        }
        if (a.isAvailable && b.isAvailable) {
          return 0;
        }
        // After green slots: sort from morning to night!
        return getFacilityEarliestStartMinutes(a) - getFacilityEarliestStartMinutes(b);
      });
    }
    return [...selectedDayFacilities].sort((a, b) => {
      if (a.isAvailable !== b.isAvailable) {
        return a.isAvailable ? -1 : 1;
      }
      return getFacilityEarliestStartMinutes(a) - getFacilityEarliestStartMinutes(b);
    });
  })();

  // Week calculation
  const getWeekDates = (baseDate: Date) => {
    const current = new Date(baseDate);
    const day = current.getDay();
    const diff = current.getDate() - day; // Sunday start
    const startOfWeek = new Date(current.setDate(diff));

    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      week.push(d);
    }
    return week;
  };

  const currentWeekDays = getWeekDates(currentDate);

  return (
    <div className="space-y-6">
      {/* Calendar Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-red-800 uppercase tracking-wide">
            {isSuper ? "Internal Availability System" : "Interactive Availability Calendar"}
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Booking & Availability Calendar
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSuper
              ? "Multi-view calendar for Outside Party Plot, Multipurpose Hall, Dormitories, and AC Suites."
              : "Click on any date to inspect booked facilities, applicant names, slots, and availability status."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* View Mode Switcher (Month, Week, Day) - iOS Segmented Control */}
          <div className="inline-flex items-center bg-slate-100/90 p-1 rounded-2xl border border-slate-200/90 shadow-inner">
            <button
              onClick={() => setViewMode("MONTH")}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs transition-all duration-200 min-h-[32px] flex items-center justify-center cursor-pointer ${
                viewMode === "MONTH"
                  ? "bg-white text-slate-900 shadow-xs font-black scale-[1.02]"
                  : "text-slate-600 hover:text-slate-900 font-semibold"
              }`}
            >
              Month (મહિનો)
            </button>
            <button
              onClick={() => setViewMode("WEEK")}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs transition-all duration-200 min-h-[32px] flex items-center justify-center cursor-pointer ${
                viewMode === "WEEK"
                  ? "bg-white text-slate-900 shadow-xs font-black scale-[1.02]"
                  : "text-slate-600 hover:text-slate-900 font-semibold"
              }`}
            >
              Week (અઠવાડિયું)
            </button>
            <button
              onClick={() => setViewMode("DAY")}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs transition-all duration-200 min-h-[32px] flex items-center justify-center cursor-pointer ${
                viewMode === "DAY"
                  ? "bg-white text-slate-900 shadow-xs font-black scale-[1.02]"
                  : "text-slate-600 hover:text-slate-900 font-semibold"
              }`}
            >
              Day (દિવસ)
            </button>
          </div>

          {/* Month / Date Navigation - Apple Style Secondary Controls */}
          <div className="flex items-center space-x-1 bg-slate-50 p-1 rounded-2xl border border-slate-200 shadow-2xs">
            <button
              onClick={prevMonth}
              aria-label="Previous Period"
              className="p-1.5 hover:bg-white rounded-xl text-slate-600 hover:text-slate-900 transition-all shadow-2xs hover:shadow-xs min-h-[34px] min-w-[34px] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={goToToday}
              className="px-3 py-1 text-xs font-bold text-slate-800 hover:bg-white rounded-xl transition-all shadow-2xs hover:shadow-xs whitespace-nowrap min-h-[34px] flex items-center justify-center cursor-pointer active:scale-95"
            >
              {viewMode === "MONTH" && `${monthNames[month]} ${year}`}
              {viewMode === "WEEK" && `Week of ${currentWeekDays[0].toLocaleDateString("en-IN", { month: "short", day: "numeric" })}`}
              {viewMode === "DAY" && currentDate.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}
            </button>
            <button
              onClick={nextMonth}
              aria-label="Next Period"
              className="p-1.5 hover:bg-white rounded-xl text-slate-600 hover:text-slate-900 transition-all shadow-2xs hover:shadow-xs min-h-[34px] min-w-[34px] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {isSuper && (
            <Link
              href="/admin/bookings?new=true"
              className="group bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 active:scale-[0.98] text-white text-xs sm:text-sm font-black px-3.5 sm:px-4 py-2 rounded-xl shadow-sm hover:shadow-lg hover:shadow-blue-500/25 border border-blue-400/30 transition-all duration-200 flex items-center min-h-[38px]"
            >
              <span className="w-5 h-5 rounded-full bg-white/20 group-hover:bg-white/30 flex items-center justify-center mr-2 shadow-2xs transition-all duration-200">
                <Plus className="w-3.5 h-3.5 text-white stroke-[3]" />
              </span>
              <span>+ નવું બુકિંગ (New Booking)</span>
            </Link>
          )}
        </div>
      </div>

      {/* Category Tabs & Direct Facility Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-5 shadow-sm space-y-3 sm:space-y-4">
        {/* Category Filter Tabs: Horizontal swipeable pill list */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 sm:pb-3 border-b border-slate-200">
          <div className="flex items-center overflow-x-auto no-scrollbar scroll-smooth gap-1.5 pb-1 max-w-full">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 flex items-center mr-1 flex-shrink-0">
              <Filter className="w-3.5 h-3.5 mr-1" />
              Category:
            </span>
            {[
              { id: "ALL", label: `All (${facilities.length})` },
              { id: "PLOT", label: "Outside Party Plot (1)" },
              { id: "HALL", label: "Halls (2)" },
              { id: "DORMITORY", label: "Dormitories (2)" },
              { id: "ROOM", label: "AC Guest Rooms (3)" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setFilterType(tab.id);
                  setSelectedFacilityId("ALL");
                }}
                className={`text-[11px] sm:text-xs font-bold px-3 py-1.5 rounded-full transition-all duration-150 whitespace-nowrap flex-shrink-0 min-h-[32px] cursor-pointer active:scale-95 ${
                  filterType === tab.id
                    ? "bg-gradient-to-r from-blue-600 to-indigo-700 text-white shadow-xs font-black"
                    : "bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 shadow-2xs"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {selectedFacilityId !== "ALL" && (
            <button
              onClick={() => {
                setSelectedFacilityId("ALL");
                setFilterType("ALL");
              }}
              className="inline-flex items-center text-[11px] sm:text-xs font-bold text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded-xl transition-all shadow-2xs active:scale-95 self-start sm:self-auto flex-shrink-0 cursor-pointer"
            >
              ✕ Show All Facilities
            </button>
          )}
        </div>

        {/* Direct Facility Cards Grid */}
        <div className="space-y-2">
          <div className="flex sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 overflow-x-auto no-scrollbar gap-1.5 sm:gap-2 pb-1 scroll-smooth">
            <button
              onClick={() => {
                setSelectedFacilityId("ALL");
                setFilterType("ALL");
              }}
              className={`p-2 sm:p-2.5 rounded-xl border text-left transition flex flex-col justify-between shrink-0 w-[130px] sm:w-auto ${
                selectedFacilityId === "ALL" && filterType === "ALL"
                  ? "bg-gradient-to-br from-red-800 to-amber-900 text-white border-red-900 shadow-md ring-2 ring-amber-400/50"
                  : "bg-white text-slate-800 hover:bg-slate-100 border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold uppercase tracking-wider opacity-85">
                  Overview
                </span>
                {selectedFacilityId === "ALL" && filterType === "ALL" && (
                  <Check className="w-3.5 h-3.5 text-amber-300" />
                )}
              </div>
              <div className="mt-1">
                <div className="font-extrabold text-[11px] sm:text-xs truncate">All Facilities</div>
                <div className="text-[9px] sm:text-[10px] opacity-75 truncate">Combined Master View</div>
              </div>
            </button>

            {displayedFacilities.map((f) => {
              const isSelected = selectedFacilityId === f.id;
              const isPlot = f.type === "PLOT";
              const isDorm = f.type === "DORMITORY";
              const isRoom = f.type === "ROOM";

              return (
                <button
                  key={f.id}
                  onClick={() => {
                    setSelectedFacilityId(f.id);
                    setFilterType(f.type);
                  }}
                  className={`p-2 sm:p-2.5 rounded-xl border text-left transition flex flex-col justify-between shrink-0 w-[130px] sm:w-auto ${
                    isSelected
                      ? "bg-red-800 text-white border-red-900 shadow-md ring-2 ring-red-600"
                      : "bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : isPlot
                          ? "bg-emerald-100 text-emerald-800"
                          : isDorm
                          ? "bg-blue-100 text-blue-800"
                          : isRoom
                          ? "bg-purple-100 text-purple-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {isPlot ? "Plot" : isDorm ? "Dorm" : isRoom ? "Room" : "Hall"}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-amber-300" />}
                  </div>

                  <div className="mt-1">
                    <div className="font-bold text-[11px] sm:text-xs leading-tight truncate">
                      {f.name.replace("Dormitory — ", "")}
                    </div>
                    <div className={`text-[9px] sm:text-[10px] mt-0.5 truncate ${isSelected ? "text-amber-200" : "text-slate-500"}`}>
                      {getFacilityCapacityText(f)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: MONTH VIEW */}
      {viewMode === "MONTH" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* Calendar Grid (2 Cols on Desktop, Full Width on Mobile) */}
          <div className="lg:col-span-2 bg-white rounded-3xl border-2 border-slate-200 shadow-sm p-2.5 sm:p-6">
            {/* MONTH NAVIGATION BAR DIRECTLY ABOVE DAYS */}
            <div className="mb-3.5 pb-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-100 text-red-900 flex items-center justify-center font-bold shadow-2xs shrink-0">
                  <CalendarDays className="w-5 h-5 text-red-800" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                      {monthNamesGu[month]} {year}
                    </h2>
                    {new Date().getMonth() === month && new Date().getFullYear() === year && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                        ચાલુ મહિનો (Current)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    તારીખ અને ઉપલબ્ધતા જોવા માટે મહિનો બદલો
                  </p>
                </div>
              </div>

              {/* Month Switcher Controls */}
              <div className="flex items-center space-x-1.5 self-start sm:self-auto bg-slate-50 p-1 rounded-2xl border border-slate-200 shadow-2xs flex-wrap gap-y-1">
                <button
                  type="button"
                  onClick={prevMonth}
                  aria-label="Previous Month"
                  title="અગાઉનો મહિનો"
                  className="px-2.5 py-1.5 hover:bg-white rounded-xl text-slate-700 hover:text-slate-900 transition-all shadow-2xs hover:shadow-xs min-h-[34px] flex items-center gap-1 cursor-pointer active:scale-95 text-xs font-bold"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-600" />
                  <span className="hidden sm:inline">અગાઉ (Prev)</span>
                </button>

                {/* Quick Month Dropdown */}
                <select
                  value={month}
                  onChange={(e) => {
                    const newD = new Date(year, Number(e.target.value), 1);
                    setCurrentDate(newD);
                    setSelectedDate(newD);
                  }}
                  className="bg-white border border-slate-200 text-slate-800 font-extrabold text-xs rounded-xl px-2.5 py-1.5 shadow-2xs cursor-pointer outline-none focus:ring-2 focus:ring-blue-500 min-h-[34px]"
                  title="મહિનો પસંદ કરો"
                >
                  {monthNamesGu.map((mName, idx) => (
                    <option key={idx} value={idx}>
                      {mName.split(" ")[0]} ({monthNames[idx].slice(0, 3)})
                    </option>
                  ))}
                </select>

                {/* Year Dropdown */}
                <select
                  value={year}
                  onChange={(e) => {
                    const newD = new Date(Number(e.target.value), month, 1);
                    setCurrentDate(newD);
                    setSelectedDate(newD);
                  }}
                  className="bg-white border border-slate-200 text-slate-800 font-extrabold text-xs rounded-xl px-2 py-1.5 shadow-2xs cursor-pointer outline-none focus:ring-2 focus:ring-blue-500 min-h-[34px]"
                  title="વર્ષ પસંદ કરો"
                >
                  {[year - 1, year, year + 1, year + 2].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={goToToday}
                  title="આજના દિવસ પર જાઓ"
                  className="px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-white rounded-xl transition-all shadow-2xs hover:shadow-xs whitespace-nowrap min-h-[34px] flex items-center justify-center cursor-pointer active:scale-95"
                >
                  આજે (Today)
                </button>

                <button
                  type="button"
                  onClick={nextMonth}
                  aria-label="Next Month"
                  title="આગામી મહિનો"
                  className="px-2.5 py-1.5 hover:bg-white rounded-xl text-slate-700 hover:text-slate-900 transition-all shadow-2xs hover:shadow-xs min-h-[34px] flex items-center gap-1 cursor-pointer active:scale-95 text-xs font-bold"
                >
                  <span className="hidden sm:inline">આગામી (Next)</span>
                  <ChevronRight className="w-4 h-4 text-slate-600" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] sm:text-xs font-black text-slate-500 pb-2 border-b border-slate-100 mb-2">
              <span className="text-red-700 font-black"><span className="sm:hidden">રવિ</span><span className="hidden sm:inline">રવિ (Sun)</span></span>
              <span><span className="sm:hidden">સોમ</span><span className="hidden sm:inline">સોમ (Mon)</span></span>
              <span><span className="sm:hidden">મંગળ</span><span className="hidden sm:inline">મંગળ (Tue)</span></span>
              <span><span className="sm:hidden">બુધ</span><span className="hidden sm:inline">બુધ (Wed)</span></span>
              <span><span className="sm:hidden">ગુરુ</span><span className="hidden sm:inline">ગુરુ (Thu)</span></span>
              <span><span className="sm:hidden">શુક્ર</span><span className="hidden sm:inline">શુક્ર (Fri)</span></span>
              <span><span className="sm:hidden">શનિ</span><span className="hidden sm:inline">શનિ (Sat)</span></span>
            </div>

            {/* MOBILE COMPACT LEGEND (Clean, uncluttered 2-line summary) */}
            <div className="sm:hidden mb-2.5 p-2 bg-slate-50/95 rounded-xl border border-slate-200 text-xs shadow-2xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-700">
                <div className="flex items-center gap-1.5 text-[11px] font-black">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>ઉપલબ્ધતા:</span>
                </div>
                <div className="flex items-center gap-1 text-[10px] font-bold">
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300">🟢 ખાલી</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">🟡 આંશિક</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-900 border border-rose-300">🔴 પૂર્ણ બુક</span>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 text-[9px] text-slate-500 font-bold">
                <span>સુવિધા:</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> પ્લોટ</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span> હોલ</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-purple-600"></span> ડોર્મિટરી</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> રૂમ</span>
              </div>
            </div>

            {/* DESKTOP FULL LEGEND */}
            <div className="hidden sm:flex mb-3 p-3 bg-white/90 backdrop-blur-sm rounded-2xl border border-slate-200/90 flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-bold text-slate-700 shadow-2xs">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 mr-1">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="text-[11px] font-black uppercase text-slate-700 tracking-wider">
                    હીટમેપ ઉપલબ્ધતા (Heatmap):
                  </span>
                </div>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs">
                  🟢 ૧૦૦% ખાલી
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-2xs">
                  🟢 ૭૫%-૯૯%
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                  🟡 ૫૦%-૭૪%
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-300 shadow-2xs">
                  🟠 ૨૫%-૪૯%
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 shadow-2xs">
                  🔥 ૧%-૨૪%
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-200 text-rose-950 border border-rose-400 shadow-2xs">
                  🔴 ૦% (સંપૂર્ણ બુક)
                </span>
              </div>

              {/* Facility Dots Legend */}
              <div className="flex items-center space-x-3 flex-wrap gap-y-1 text-[11px] text-slate-600 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                <span className="text-[11px] font-black uppercase text-slate-400">સુવિધાઓ:</span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> 🌳 પ્લોટ
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-blue-600" /> 🏛️ હોલ
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-purple-600" /> 🛏️ ડોર્મિટરી
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-amber-500" /> 🚪 રૂમ
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2.5">
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`blank-${i}`} className="min-h-[44px] sm:min-h-[78px] md:min-h-[92px] bg-slate-50/50 rounded-lg sm:rounded-2xl border border-dashed border-slate-200/70"></div>
              ))}

              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dayDate = new Date(year, month, dayNum);
                const dayBookings = getBookingsForDay(dayNum);
                const isBooked = dayBookings.length > 0;
                const isSelected = selectedDate && selectedDate.getDate() === dayNum && selectedDate.getMonth() === month && selectedDate.getFullYear() === year;
                const dayFacs = getFacilityAvailabilityForDate(dayDate);
                const totalFacs = dayFacs.length || facilities.length || 8;
                const dayAvail = dayFacs.filter((f) => f.isAvailable).length;
                const dayPartial = dayFacs.filter((f) => f.isPartiallyBooked).length;
                const dayIsFullyBooked = dayFacs.length > 0 && dayFacs.every((f) => f.isFullyBooked);

                // Calculate exact remaining facility percentage (with partial bookings weighted at 0.5)
                const effectiveRemaining = dayAvail + (dayPartial * 0.5);
                const remainingPct = totalFacs > 0 ? Math.round((effectiveRemaining / totalFacs) * 100) : 100;
                const heat = getHeatmapTier(remainingPct, dayAvail, dayIsFullyBooked);

                // Booked facility types for dots
                const bookedFacTypes = Array.from(
                  new Set(
                    dayBookings.map((b) => {
                      const fac = facilities.find((f) => f.id === b.facilityId) || b.facility;
                      return fac?.type || "";
                    }).filter(Boolean)
                  )
                );

                return (
                  <button
                    type="button"
                    key={`day-${dayNum}`}
                    aria-label={`${dayDate.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}: ${heat.labelGu}`}
                    aria-pressed={Boolean(isSelected)}
                    onClick={() => {
                      setSelectedDate(dayDate);
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        const el = document.getElementById("day-inspector-section");
                        if (el) {
                          el.scrollIntoView({ behavior: "smooth", block: "nearest" });
                        }
                      }
                    }}
                    className={`min-w-0 min-h-[46px] sm:min-h-[82px] md:min-h-[96px] p-1 sm:p-2 rounded-xl sm:rounded-2xl transition-all duration-200 cursor-pointer flex flex-col items-center justify-between shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:scale-95 text-center ${heat.cardTheme} ${
                      isSelected
                        ? "ring-3 sm:ring-4 ring-amber-400 border-amber-500 shadow-md scale-[1.03] z-10"
                        : ""
                    }`}
                  >
                    {/* Top: Day Number + Percentage Heat Tag */}
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs sm:text-base font-black leading-none text-slate-900 font-mono tabular-nums">
                        {dayNum}
                      </span>
                      {/* On mobile: only show badge if day is booked or partial; keep free days clean and airy! */}
                      <span
                        className={`text-[7px] sm:text-[9px] px-0.5 sm:px-1 py-0.2 rounded border tabular-nums shadow-2xs ${
                          remainingPct === 100 ? "hidden sm:inline-block" : "inline-block"
                        } ${heat.heatPill}`}
                        title={`${heat.labelGu}`}
                      >
                        {heat.heatPctText}
                      </span>
                    </div>

                    {/* Middle: Badge (ONLY for sm+ screens, hidden on mobile so "🟢 .." does not clutter) */}
                    <div className="w-full my-auto hidden sm:block">
                      {heat.badge}
                    </div>

                    {/* Mobile Middle: Compact clean dots indicator if booked or 100% free */}
                    <div className="sm:hidden w-full flex items-center justify-center my-auto min-h-[10px]">
                      {remainingPct === 100 ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/80 shadow-2xs" />
                      ) : (
                        <div className="flex items-center justify-center gap-0.5 flex-wrap">
                          {bookedFacTypes.includes("PLOT") && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          )}
                          {bookedFacTypes.includes("HALL") && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                          )}
                          {bookedFacTypes.includes("DORMITORY") && (
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-600" />
                          )}
                          {bookedFacTypes.includes("ROOM") && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom: Booked Facility Dots + Micro Availability Gauge Bar (Desktop Only) */}
                    <div className="w-full hidden sm:flex flex-col items-center gap-1 shrink-0 pt-0.5">
                      {bookedFacTypes.length > 0 && (
                        <div className="flex items-center gap-1">
                          {bookedFacTypes.includes("PLOT") && (
                            <span title="પાર્ટી પ્લોટ" className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 ring-1 ring-emerald-300 shadow-2xs" />
                          )}
                          {bookedFacTypes.includes("HALL") && (
                            <span title="કોમ્યુનિટી હોલ" className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-blue-600 ring-1 ring-blue-300 shadow-2xs" />
                          )}
                          {bookedFacTypes.includes("DORMITORY") && (
                            <span title="ડોર્મિટરી" className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-purple-600 ring-1 ring-purple-300 shadow-2xs" />
                          )}
                          {bookedFacTypes.includes("ROOM") && (
                            <span title="એસી ગેસ્ટ રૂમ" className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-500 ring-1 ring-amber-300 shadow-2xs" />
                          )}
                        </div>
                      )}

                      {/* Micro Availability Gauge Bar */}
                      <div
                        className="w-full bg-slate-200/80 rounded-full h-1 overflow-hidden"
                        title={`${heat.labelGu}`}
                      >
                        <div
                          className={`h-full transition-all duration-300 ${heat.gaugeColor}`}
                          style={{ width: `${Math.max(4, remainingPct)}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Inspector — Bus-Seat Style Facility Availability Engine */}
          <div
            id="day-inspector-section"
            className="bg-white rounded-3xl border-2 border-slate-200 shadow-md p-4 sm:p-6 space-y-4 flex flex-col scroll-mt-20"
          >
            {/* Header with Gujarati + English Date */}
            <div className="border-b-2 border-slate-100 pb-3.5 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-500 uppercase tracking-wider">
                  તારીખ વિગત (DAY DETAILS)
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-black px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                    🟢 {availableCount} સંપૂર્ણ ખાલી
                  </span>
                  {partialCount > 0 && (
                    <span className="text-xs font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                      🟡 {partialCount} આંશિક સ્લોટ
                    </span>
                  )}
                  <span className="text-xs font-black px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 shadow-2xs">
                    🔴 {fullyBookedCount} પૂર્ણ બુક
                  </span>
                </div>
              </div>

              <h3 className="text-xl sm:text-2xl font-black text-slate-900 leading-tight">
                {selectedDate
                  ? selectedDate.toLocaleDateString("en-IN", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })
                  : "તારીખ પસંદ કરો"}
              </h3>

              {/* Selected Day Availability Heat Gauge Meter */}
              {selectedDate && (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <span>હીટમેપ ઉપલબ્ધતા સ્કોર:</span>
                      <strong className="text-slate-900 font-mono">
                        {Math.round(((availableCount + partialCount * 0.5) / (selectedDayFacilities.length || 8)) * 100)}% બાકી
                      </strong>
                    </span>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      {availableCount} સુવિધા સંપૂર્ણ ખાલી
                    </span>
                  </div>
                  <div className="w-full bg-slate-200/90 rounded-full h-2 overflow-hidden shadow-inner">
                    <div
                      className={`h-full transition-all duration-300 ${
                        Math.round(((availableCount + partialCount * 0.5) / (selectedDayFacilities.length || 8)) * 100) >= 75
                          ? "bg-emerald-500"
                          : Math.round(((availableCount + partialCount * 0.5) / (selectedDayFacilities.length || 8)) * 100) >= 50
                          ? "bg-amber-500"
                          : Math.round(((availableCount + partialCount * 0.5) / (selectedDayFacilities.length || 8)) * 100) >= 25
                          ? "bg-orange-500"
                          : "bg-rose-500"
                      }`}
                      style={{
                        width: `${Math.max(
                          4,
                          Math.round(((availableCount + partialCount * 0.5) / (selectedDayFacilities.length || 8)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Bus Seat Layout Overview (Mini Map) */}
            <div className="bg-[#f5f5f7] p-3 sm:p-3.5 rounded-2xl border border-[#e5e5ea] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>સુવિધા સ્થિતિ (Seat Map)</span>
                </span>
                <span className="text-[10px] text-slate-400 font-medium">કુલ ૮ સુવિધાઓ</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {selectedDayFacilities.map((item) => {
                  const isGreen = item.isAvailable;
                  const showAsYellow = item.isPartiallyBooked;

                  let seatBg = "bg-rose-100 border-rose-300 text-rose-950 hover:bg-rose-200";
                  let dotBg = "#ef4444";
                  let badgeText = item.isFullyBooked ? "પૂર્ણ બુક" : "બુક";

                  if (isGreen) {
                    seatBg = "bg-emerald-100 border-emerald-300 text-emerald-950 hover:bg-emerald-200";
                    dotBg = "#10b981";
                    badgeText = "ખાલી";
                  } else if (showAsYellow) {
                    seatBg = "bg-amber-100 border-amber-300 text-amber-950 hover:bg-amber-200";
                    dotBg = "#f59e0b";
                    badgeText = "સમય બુક";
                  }

                  return (
                    <button
                      key={item.facility.id}
                      type="button"
                      onClick={() => {
                        const el = document.getElementById(`fac-seat-${item.facility.id}`);
                        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                      className={`p-2 rounded-xl text-left border transition text-[11px] font-bold flex flex-col justify-between active:scale-95 cursor-pointer ${seatBg}`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotBg }}
                        />
                        <span className="text-[9px] font-black uppercase">
                          {badgeText}
                        </span>
                      </div>
                      <span className="truncate mt-1 text-[10px] leading-tight block font-extrabold">
                        {item.facility.name.replace("Dormitory — ", "").replace("AC Room — ", "AC ")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter Tabs: Available First by Default (For both Super Admin and View-Only Admin) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
              {[
                { id: "AVAILABLE_FIRST", label: `🟢 ઉપલબ્ધ પ્રથમ (${availableCount + partialCount} ખાલી/આંશિક)` },
                { id: "ONLY_AVAILABLE", label: `🟢 ફક્ત સંપૂર્ણ ખાલી (${availableCount})` },
                { id: "ONLY_BOOKED", label: `🔴 બુક થયેલ (${bookedCount})` },
                { id: "ALL", label: `બધી સુવિધાઓ (${selectedDayFacilities.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAvailabilityFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    availabilityFilter === tab.id
                      ? "bg-[#0066cc] text-white shadow-xs"
                      : "bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e5e5ea]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Facilities Cards (Sorted: Available Facilities First!) */}
            <div className="flex-1 space-y-3 overflow-y-auto max-h-[580px] pr-1">
              {filteredDayFacilities.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-4">
                  આ ફિલ્ટર મુજબ કોઈ સુવિધા નથી.
                </div>
              ) : (
                filteredDayFacilities.map((item) => {
                  const fac = item.facility;
                  const isAvail = item.isAvailable;

                  if (isAvail) {
                    return (
                      <div
                        id={`fac-seat-${fac.id}`}
                        key={fac.id}
                        className="p-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 space-y-2.5 transition hover:shadow-sm scroll-mt-24 shadow-2xs"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-200 shrink-0"></span>
                            <h4 className="text-sm sm:text-base font-black text-emerald-950">
                              {fac.name}
                            </h4>
                          </div>
                          <span className="text-xs font-black px-2.5 py-1 rounded-full bg-emerald-200 text-emerald-900 border border-emerald-400">
                            🟢 ખાલી છે (Available)
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs text-emerald-900 pt-1 border-t border-emerald-200/60">
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-slate-600">
                              {fac.type === "PLOT" ? "🌳 પાર્ટી પ્લોટ" : fac.type === "HALL" ? "🏛️ હોલ" : fac.type === "DORMITORY" ? "🛏️ ડોર્મિટરી" : "🚪 એસી રૂમ"}
                            </span>
                            <span>•</span>
                            <span className="font-bold text-slate-800">
                              ક્ષમતા: {getFacilityCapacityTextGu(fac)}
                            </span>
                          </div>

                          {isSuper ? (
                            <Link
                              href={`/admin/bookings?new=true&date=${selectedDate ? selectedDate.toISOString().split("T")[0] : ""}&facilityId=${fac.id}`}
                              className="group inline-flex items-center px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 active:scale-[0.98] text-white font-bold text-xs shadow-sm hover:shadow-md hover:shadow-blue-500/20 transition-all duration-150 border border-blue-400/30"
                            >
                              <Plus className="w-3.5 h-3.5 mr-1 stroke-[2.5]" />
                              <span>બુક કરો</span>
                            </Link>
                          ) : (
                            <span className="text-xs font-bold text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-md">
                              ✓ ઉપલબ્ધ
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  // Booked Facility Card (Partially Booked OR Fully Booked)
                  const showAsYellow = isSuper && item.isPartiallyBooked;

                  return (
                    <div
                      id={`fac-seat-${fac.id}`}
                      key={fac.id}
                      className={`p-4 rounded-2xl border-2 space-y-3 transition hover:shadow-sm scroll-mt-24 shadow-2xs ${
                        showAsYellow
                          ? "border-amber-300 bg-amber-50/70"
                          : "border-rose-300 bg-rose-50/70"
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between pb-2 border-b flex-wrap gap-2 ${
                          showAsYellow ? "border-amber-200/80" : "border-rose-200/70"
                        }`}
                      >
                        <div className="flex items-center space-x-2">
                          <span
                            className={`w-3 h-3 rounded-full shrink-0 ${
                              showAsYellow
                                ? "bg-amber-500 ring-4 ring-amber-200"
                                : "bg-rose-500 ring-4 ring-rose-200"
                            }`}
                          ></span>
                          <h4
                            className={`text-sm sm:text-base font-black ${
                              showAsYellow ? "text-amber-950" : "text-rose-950"
                            }`}
                          >
                            {fac.name}
                          </h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-black px-2.5 py-1 rounded-full border ${
                              showAsYellow
                                ? "bg-amber-200 text-amber-900 border-amber-400"
                                : "bg-rose-200 text-rose-900 border-rose-400"
                            }`}
                          >
                            {showAsYellow
                              ? "🟡 સમય મુજબ બુક (બાકી સમય ખાલી)"
                              : isSuper && item.isFullyBooked
                              ? "🔴 આખો દિવસ બુક (Full Day)"
                              : "🔴 બુક થયેલ (Booked)"}
                          </span>
                          {showAsYellow && (
                            <Link
                              href={`/admin/bookings?new=true&date=${selectedDate ? selectedDate.toISOString().split("T")[0] : ""}&facilityId=${fac.id}`}
                              className="group inline-flex items-center px-3 py-1 rounded-xl bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 active:scale-[0.98] text-white font-bold text-xs shadow-sm hover:shadow-md hover:shadow-blue-500/20 transition-all duration-150 border border-blue-400/30"
                            >
                              <Plus className="w-3 h-3 mr-1 stroke-[2.5]" />
                              <span>+ અન્ય સમય બુક કરો</span>
                            </Link>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {item.bookings.map((b: any) => {
                          const party = bookingPartyMap.get(b.id);
                          const waMessage = generateDynamicWhatsAppMessage(b, party);
                          const pInfo = getSlotPeriodInfo(b.slot);

                          return (
                            <div key={b.id} className="bg-white rounded-xl p-3 sm:p-3.5 border border-rose-200 space-y-2.5 shadow-2xs">
                              <div className="flex items-center justify-between flex-wrap gap-1.5">
                                <div className="flex items-center space-x-1.5">
                                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${pInfo.badgeClass}`}>
                                    {pInfo.periodLabelGu.split(" ")[0]} {pInfo.periodName}
                                  </span>
                                  <span className="text-xs font-black text-rose-900 bg-rose-100 px-2.5 py-0.5 rounded font-mono border border-rose-200">
                                    {b.bookingNumber}
                                  </span>
                                </div>
                                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  {b.status}
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                                  અરજદારનું નામ (Applicant)
                                </span>
                                <h5 className="text-sm sm:text-base font-black text-slate-900">
                                  {b.customerName}
                                </h5>
                                <p className="text-xs font-bold text-rose-700 mt-0.5">
                                  🎉 {b.eventType} ({formatSlotLabel(b.slot)})
                                </p>
                              </div>

                              {b.customerPhone && (
                                <div className="flex items-center text-slate-900 pt-1 border-t border-slate-100 text-xs">
                                  <Phone className="w-3.5 h-3.5 mr-2 text-emerald-600 shrink-0" />
                                  <span className="text-slate-500 mr-1.5 font-semibold">મોબાઇલ:</span>
                                  <span className="font-mono font-black text-sm text-slate-950">{b.customerPhone}</span>
                                </div>
                              )}

                              {/* Action buttons (Call, WhatsApp, Slip, Edit) */}
                              <div className={`grid ${isSuper ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"} gap-1.5 pt-1`}>
                                {b.customerPhone && (
                                  <a
                                    href={`tel:${b.customerPhone}`}
                                    className="py-2 px-2 rounded-xl bg-[#0066cc] hover:bg-[#0071e3] active:bg-[#0077ed] text-white font-bold text-xs shadow-xs transition flex items-center justify-center space-x-1"
                                  >
                                    <Phone className="w-3.5 h-3.5" />
                                    <span>ફોન કરો</span>
                                  </a>
                                )}
                                <a
                                  href={getWhatsAppHref(b.customerPhone, waMessage)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs shadow-xs transition flex items-center justify-center space-x-1"
                                  title="ડાયનેમિક વોટ્સએપ મેસેજ મોકલો (પેમેન્ટ અને ડિપોઝિટ વિગત સાથે)"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>વોટ્સએપ</span>
                                </a>
                                <Link
                                  href={`/admin/bookings/${b.id}/receipt`}
                                  target="_blank"
                                  className="py-2 px-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold text-xs shadow-2xs transition flex items-center justify-center space-x-1"
                                >
                                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                                  <span>રસીદ</span>
                                </Link>
                                {isSuper && (
                                  <Link
                                    href={`/admin/bookings?edit=${b.id}`}
                                    className="py-2 px-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs shadow-2xs transition flex items-center justify-center space-x-1"
                                    title="સુવિધા, તારીખ, રકમ અને પાર્ટી સુધારો (Edit Facility, Date, Amount & Party)"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                                    <span>સુધારો</span>
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}

              {(() => {
                const customDayBookings = sortBookingsFromMorningToNight(
                  selectedDayBookings.filter((b) => isCustomFacilityBooking(b) && b.status !== "CANCELLED")
                );
                if (customDayBookings.length === 0) return null;
                return (
                  <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-black text-amber-950">
                          ⚡ કસ્ટમ સુવિધા / સપ્લીમેન્ટરી બુકિંગ્સ
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-950">
                          {customDayBookings.length} બુકિંગ
                        </span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {customDayBookings.map((b: any) => (
                        <div
                          key={`custom-day-${b.id}`}
                          className="bg-white rounded-xl p-3 border border-amber-200 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-1.5">
                            <span className="text-xs font-black text-amber-950 bg-amber-100 px-2.5 py-0.5 rounded border border-amber-300">
                              {getBookingDisplayFacilityName(b)}
                            </span>
                            <span className="text-[11px] font-mono font-black text-rose-900 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                              {b.bookingNumber}
                            </span>
                          </div>
                          <div>
                            <div className="text-sm font-black text-slate-900">{b.customerName}</div>
                            <div className="text-xs font-bold text-amber-900 mt-0.5">
                              {b.slot} • ₹{Number(b.totalAmount || 0).toLocaleString("en-IN")}
                            </div>
                            {b.customerPhone && b.customerPhone !== "0000000000" && (
                              <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                                📞 {b.customerPhone}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <Link
                              href={`/admin/bookings/${b.id}/receipt`}
                              target="_blank"
                              className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px]"
                            >
                              રસીદ
                            </Link>
                            {isSuper && (
                              <Link
                                href={`/admin/bookings?edit=${b.id}`}
                                className="py-1.5 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px]"
                              >
                                સુધારો
                              </Link>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ALL ADMINS: 8 Facilities Availability Table & Mini Calendar Trigger */}
      {currentUser && viewMode === "MONTH" && facilities.length > 0 && (
        <div className="bg-white rounded-3xl border-2 border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-slate-50 via-emerald-50/30 to-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <Building className="w-4 h-4 text-emerald-700" />
                <span>સુવિધા મુજબ ખાલી તારીખો ({currentDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" })})</span>
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                કોઈપણ સુવિધા પર ક્લિક કરો — માત્ર ખાલી (ઉપલબ્ધ) તારીખોનું મિની કેલેન્ડર ખુલશે.
              </p>
            </div>
            <span className="self-start sm:self-center text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200">
              કુલ {facilities.length} સુવિધાઓ
            </span>
          </div>

          {/* Desktop & Tablet Table View */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">સુવિધા (Facility)</th>
                  <th className="py-3 px-4">ક્ષમતા (Capacity)</th>
                  <th className="py-3 px-4 text-center">આ મહિનામાં ખાલી દિવસો</th>
                  <th className="py-3 px-4">પ્રથમ ઉપલબ્ધ તારીખ</th>
                  <th className="py-3 px-4 text-right">મિની કેલેન્ડર</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facilities.map((fac, idx) => {
                  const totalDaysInMonth = new Date(year, month + 1, 0).getDate();
                  const availableDatesInMonth: Date[] = [];
                  for (let d = 1; d <= totalDaysInMonth; d++) {
                    const dt = new Date(year, month, d);
                    if (isFacilityAvailableOnDate(fac, dt)) {
                      availableDatesInMonth.push(dt);
                    }
                  }
                  const firstAvail = availableDatesInMonth[0];

                  return (
                    <tr
                      key={fac.id}
                      onClick={() => {
                        setMiniCalFacility(fac);
                        setMiniCalMonthDate(new Date(year, month, 1));
                      }}
                      className="hover:bg-emerald-50/40 transition cursor-pointer group"
                    >
                      <td className="py-3 px-4 font-bold text-slate-400 font-mono">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 group-hover:text-emerald-900 transition">
                          {fac.name}
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase">{fac.type}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {getFacilityCapacityTextGu(fac)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border ${
                            availableDatesInMonth.length > 0
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {availableDatesInMonth.length} / {totalDaysInMonth} દિવસ ખાલી
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-700">
                        {firstAvail
                          ? firstAvail.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
                          : "સંપૂર્ણ બુક"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMiniCalFacility(fac);
                            setMiniCalMonthDate(new Date(year, month, 1));
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer"
                        >
                          <CalendarIcon className="w-3.5 h-3.5" />
                          <span>કેલેન્ડર જુઓ</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View */}
          <div className="sm:hidden divide-y divide-slate-100">
            {facilities.map((fac) => {
              const totalDaysInMonth = new Date(year, month + 1, 0).getDate();
              const availableDatesInMonth: Date[] = [];
              for (let d = 1; d <= totalDaysInMonth; d++) {
                const dt = new Date(year, month, d);
                if (isFacilityAvailableOnDate(fac, dt)) {
                  availableDatesInMonth.push(dt);
                }
              }
              const firstAvail = availableDatesInMonth[0];

              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => {
                    setMiniCalFacility(fac);
                    setMiniCalMonthDate(new Date(year, month, 1));
                  }}
                  className="w-full text-left p-3.5 hover:bg-emerald-50/40 active:bg-emerald-50 transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="font-extrabold text-sm text-slate-900 truncate">{fac.name}</div>
                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                      <span>{getFacilityCapacityTextGu(fac)}</span>
                      {firstAvail && (
                        <span className="text-emerald-700 font-bold">
                          • પ્રથમ ખાલી: {firstAvail.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                        availableDatesInMonth.length > 0
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {availableDatesInMonth.length} ખાલી
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-0.5">
                      <CalendarIcon className="w-3 h-3" />
                      <span>જુઓ →</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ALL ADMINS: Available-Only Mini Calendar Modal */}
      {miniCalFacility && (() => {
        const mYear = miniCalMonthDate.getFullYear();
        const mMonth = miniCalMonthDate.getMonth();
        const mDaysInMonth = new Date(mYear, mMonth + 1, 0).getDate();
        const mFirstDay = new Date(mYear, mMonth, 1).getDay();
        const mMonthLabel = miniCalMonthDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
        const miniWeekDays = ["રવિ", "સોમ", "મંગળ", "બુધ", "ગુરુ", "શુક્ર", "શનિ"];

        const dayStates = Array.from({ length: mDaysInMonth }, (_, i) => {
          const dNum = i + 1;
          const dObj = new Date(mYear, mMonth, dNum);
          return {
            dayNum: dNum,
            dateObj: dObj,
            isAvailable: isFacilityAvailableOnDate(miniCalFacility, dObj),
          };
        });
        const availableCountInMini = dayStates.filter((s) => s.isAvailable).length;

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            onClick={() => setMiniCalFacility(null)}
          >
            <div
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-emerald-50 via-white to-emerald-50 border-b border-slate-200 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">
                    ઉપલબ્ધ તારીખોનું મિની કેલેન્ડર
                  </span>
                  <h3 className="text-base font-black text-slate-900 truncate mt-0.5">
                    {miniCalFacility.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {getFacilityCapacityTextGu(miniCalFacility)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMiniCalFacility(null)}
                  className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 transition cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Month Navigator */}
              <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMiniCalMonthDate(new Date(mYear, mMonth - 1, 1))}
                  className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition cursor-pointer shadow-2xs"
                  title="પાછલો મહિનો"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-center">
                  <div className="text-sm font-black text-slate-900">{mMonthLabel}</div>
                  <div className="text-[11px] font-bold text-emerald-700">
                    🟢 {availableCountInMini} / {mDaysInMonth} દિવસ ખાલી (બુક તારીખો સ્કીપ કરેલ છે)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMiniCalMonthDate(new Date(mYear, mMonth + 1, 1))}
                  className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition cursor-pointer shadow-2xs"
                  title="આગામી મહિનો"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Mini Calendar Grid (Only Available Dates Shown; Occupied Dates Skipped) */}
              <div className="p-4 sm:p-5">
                {availableCountInMini === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <div className="text-sm font-bold text-slate-700">
                      આ મહિનામાં આ સુવિધા માટે કોઈ તારીખ ખાલી નથી.
                    </div>
                    <button
                      type="button"
                      onClick={() => setMiniCalMonthDate(new Date(mYear, mMonth + 1, 1))}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
                    >
                      આગામી મહિનો જુઓ →
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-7 gap-1.5 text-center mb-2">
                      {miniWeekDays.map((wd) => (
                        <div key={wd} className="text-[10px] font-black text-slate-400 uppercase">
                          {wd}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: mFirstDay }).map((_, padIdx) => (
                        <div key={`mini-pad-${padIdx}`} className="min-h-[44px]" />
                      ))}
                      {dayStates.map((st) =>
                        st.isAvailable ? (
                          <button
                            key={`mini-day-${st.dayNum}`}
                            type="button"
                            onClick={() => {
                              setCurrentDate(new Date(mYear, mMonth, 1));
                              setSelectedDate(st.dateObj);
                              setMiniCalFacility(null);
                              if (typeof window !== "undefined") {
                                setTimeout(() => {
                                  const el = document.getElementById("day-inspector-section");
                                  if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
                                }, 80);
                              }
                            }}
                            className="min-h-[44px] rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-950 hover:text-white border border-emerald-300 font-black flex flex-col items-center justify-center transition shadow-2xs active:scale-95 cursor-pointer group"
                            title={`${st.dayNum} ${mMonthLabel} - ખાલી છે`}
                          >
                            <span className="text-sm leading-none font-mono">{st.dayNum}</span>
                            <span className="text-[8px] font-bold text-emerald-700 group-hover:text-emerald-100 mt-0.5">
                              ખાલી
                            </span>
                          </button>
                        ) : (
                          <div
                            key={`mini-skip-${st.dayNum}`}
                            className="min-h-[44px] rounded-xl bg-slate-50/40 border border-dashed border-slate-200/50"
                            aria-hidden="true"
                          />
                        )
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                <span>કોઈપણ ખાલી તારીખ પર ક્લિક કરીને વિગત જુઓ</span>
                <button
                  type="button"
                  onClick={() => setMiniCalFacility(null)}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold cursor-pointer"
                >
                  બંધ કરો
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* VIEW MODE 2: WEEK VIEW */}
      {viewMode === "WEEK" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            Weekly Schedule ({currentWeekDays[0].toLocaleDateString("en-IN", { month: "short", day: "numeric" })} – {currentWeekDays[6].toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })})
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {currentWeekDays.map((dayDate, idx) => {
              const weekBookings = sortBookingsFromMorningToNight(getBookingsForDate(dayDate));
              const isToday = new Date().toDateString() === dayDate.toDateString();

              return (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex flex-col justify-between min-h-[160px] ${
                    isToday ? "border-amber-400 bg-amber-50/30" : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="border-b border-slate-200/80 pb-2">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">
                      {dayDate.toLocaleDateString("en-IN", { weekday: "short" })}
                    </span>
                    <span className="text-base font-black text-slate-900">
                      {dayDate.getDate()} {dayDate.toLocaleDateString("en-IN", { month: "short" })}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1.5 flex-1">
                    {weekBookings.length === 0 ? (
                      <span className="text-[10px] text-emerald-700 font-semibold block pt-2">
                        ✓ All Facilities Open
                      </span>
                    ) : (
                      weekBookings.map((wb) => {
                        const pInfo = getSlotPeriodInfo(wb.slot);
                        return (
                          <div
                            key={wb.id}
                            className="bg-white p-2 rounded-lg border border-slate-200 text-[10px] space-y-0.5 shadow-2xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900 truncate">{wb.customerName}</span>
                              <span className={`text-[8px] font-bold px-1 rounded border ${pInfo.badgeClass}`}>
                                {pInfo.periodLabelGu.split(" ")[0]}
                              </span>
                            </div>
                            <div className="text-rose-700 font-semibold truncate">{wb.eventType}</div>
                            <div className="text-slate-500 truncate">{wb.facility?.name}</div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW MODE 3: DAY VIEW */}
      {viewMode === "DAY" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <span className="text-xs font-bold text-slate-500 uppercase">Single Day Timeline</span>
              <h3 className="text-lg font-bold text-slate-900">
                {currentDate.toLocaleDateString("en-IN", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </h3>
            </div>
            {isSuper && (
              <Link
                href="/admin/bookings"
                className="bg-red-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center"
              >
                <Plus className="w-3 h-3 mr-1" />
                Book This Day
              </Link>
            )}
          </div>

          <div className="space-y-3">
            {facilities.map((fac) => {
              const facBookings = sortBookingsFromMorningToNight(
                getBookingsForDate(currentDate).filter(
                  (b) => !isCustomFacilityBooking(b) && b.facilityId === fac.id
                )
              );
              const isOccupied = facBookings.length > 0;

              return (
                <div
                  key={fac.id}
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isOccupied ? "border-rose-200 bg-rose-50/40" : "border-slate-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-slate-900">{fac.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                        {fac.type}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Capacity: {getFacilityCapacityText(fac)}
                    </p>
                  </div>

                  <div>
                    {isOccupied ? (
                      <div className="flex flex-col sm:items-end space-y-1">
                        {facBookings.map((b) => {
                          const pInfo = getSlotPeriodInfo(b.slot);
                          return (
                            <div key={b.id} className="text-xs text-rose-900 font-bold flex items-center gap-1.5">
                              <span className={`text-[9px] px-1.5 py-0.2 rounded border ${pInfo.badgeClass}`}>
                                {pInfo.periodLabelGu.split(" ")[0]} {pInfo.periodName}
                              </span>
                              <span>
                                Reserved: {b.customerName} ({b.eventType} • {formatSlotLabel(b.slot)})
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 font-bold px-3 py-1 rounded-lg inline-flex items-center">
                        <CheckCircle className="w-3.5 h-3.5 mr-1" />
                        Available for Reservation
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
