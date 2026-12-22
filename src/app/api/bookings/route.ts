import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  doSlotsOverlap,
  parseSlotTimeRange,
  doBookingsConflict,
  isFullDaySlot,
  WHOLE_DAY_SLOT_LABEL,
  isGroundFloorHall,
  parseJamaEntries,
  setJamaEntriesInNotes,
  parseDepositRecord,
  setDepositRecordInNotes,
  updateBookingNotesWithTags,
  calculateEventDeposit,
  getStandardFacilityRate,
  setCancellationRecordInNotes,
  parseDecorationCharge,
  setDecorationChargeInNotes,
  parseExtraCharge,
  setExtraChargeItemsInNotes,
} from "@/lib/slotUtils";
import {
  getNextAvailableBookingNumbers,
  executeWithBookingNumberRetry,
} from "@/lib/bookingSequence";
import {
  parseTrusteeRefFromNotes,
  setTrusteeRefInNotes,
  checkTrusteeRefLimit,
  classifyDiscountCategory,
} from "@/lib/trusteeUtils";

async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkRes = await Promise.all(chunk.map(fn));
    results.push(...chunkRes);
  }
  return results;
}

async function validateTrusteeRefQuota(
  notesStr: string | null | undefined,
  eventDateInput: string | Date,
  excludeIds: string[] = []
): Promise<string | null> {
  const meta = parseTrusteeRefFromNotes(notesStr);
  if (!meta || meta.discountType !== "TRUSTEE_REF") return null;

  const dt = new Date(eventDateInput);
  const year = !isNaN(dt.getTime()) ? dt.getFullYear() : new Date().getFullYear();
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

  const existingYearBookings = await prisma.booking.findMany({
    where: {
      status: { not: "CANCELLED" },
      startDate: { gte: yearStart, lte: yearEnd },
      notes: { contains: "TRUSTEE_REF" },
    },
    select: {
      id: true,
      customerName: true,
      customerPhone: true,
      startDate: true,
      bookingNumber: true,
      discountAmount: true,
      notes: true,
      status: true,
      facility: { select: { name: true } },
    },
  });

  const check = checkTrusteeRefLimit(
    existingYearBookings,
    meta.trusteeId,
    year,
    excludeIds
  );
  if (!check.allowed) {
    return `ટ્રસ્ટી રેફરન્સ મર્યાદા પૂર્ણ (Limit Reached): ${meta.trusteeName} ના વર્ષ ${year} ના ${check.usedCount}/${check.limit} રેફરન્સ ડિસ્કાઉન્ટ વપરાઈ ગયા છે. ૪થી વખત રેફરન્સ ડિસ્કાઉન્ટ આપી શકાશે નહીં.`;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const facilityId = searchParams.get("facilityId");
    const resourceGroup = searchParams.get("resourceGroup");
    const month = searchParams.get("month"); // 1-12
    const year = searchParams.get("year");
    const status = searchParams.get("status");
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const limit = searchParams.get("limit");
    const offset = searchParams.get("offset");
    const view = searchParams.get("view");

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Private system restricted to administrators." },
        { status: 401 }
      );
    }

    const where: any = {};
    if (facilityId && facilityId !== "ALL") {
      where.facilityId = facilityId;
    }
    if (status && status !== "ALL") {
      where.status = status;
    }

    if (month && year) {
      // Month-scoped: pad by 2 days on each side to cleanly cover 24-hr checkouts spanning the 1st or last day of the month
      const startWindow = new Date(Number(year), Number(month) - 1, -1, 0, 0, 0);
      const endWindow = new Date(Number(year), Number(month), 2, 23, 59, 59);
      where.startDate = {
        gte: startWindow,
        lte: endWindow,
      };
    } else if (startDateParam || endDateParam) {
      const dateFilter: any = {};
      if (startDateParam) {
        dateFilter.gte = new Date(startDateParam);
      }
      if (endDateParam) {
        const endDt = new Date(endDateParam);
        endDt.setHours(23, 59, 59, 999);
        dateFilter.lte = endDt;
      }
      where.startDate = dateFilter;
    }

    const take = limit ? Math.min(Math.max(1, parseInt(limit, 10)), 500) : undefined;
    const skip = offset ? Math.max(0, parseInt(offset, 10)) : undefined;

    if (view === "calendar") {
      const calendarRows = await withDbRetry(() =>
        prisma.booking.findMany({
          where,
          take,
          skip,
          orderBy: { startDate: "asc" },
          select: {
            id: true,
            bookingNumber: true,
            facilityId: true,
            customerName: true,
            customerPhone: true,
            eventType: true,
            startDate: true,
            endDate: true,
            slot: true,
            status: true,
            facilityAmount: true,
            discountAmount: true,
            servicesAmount: true,
            totalAmount: true,
            depositAmount: true,
            paymentStatus: true,
            facility: {
              select: {
                id: true,
                name: true,
                code: true,
                type: true,
                resourceGroup: true,
              },
            },
          },
        })
      );

      const calendarBookings = calendarRows.map((b) => ({
        ...b,
        facilityName: b.facility?.name || "",
        facilityCode: b.facility?.code || "",
        resourceGroup: b.facility?.resourceGroup || "",
      }));

      return NextResponse.json(
        { bookings: calendarBookings, isAdmin: true, role: user.role, view: "calendar" },
        { headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    const bookings = await withDbRetry(() =>
      prisma.booking.findMany({
        where,
        take,
        skip,
        orderBy: { startDate: "asc" },
        include: {
          facility: {
            select: {
              id: true,
              name: true,
              code: true,
              type: true,
              resourceGroup: true,
            },
          },
        },
      })
    );

    const isSuperAdmin = user.role === "SUPER_ADMIN";
    const adminBookings = bookings.map((b) => ({
      ...b,
      ...(!isSuperAdmin
        ? {
            customerEmail: null,
            customerAddress: null,
            customerAadhar: null,
          }
        : {}),
      facilityName: b.facility?.name || "",
      facilityCode: b.facility?.code || "",
      resourceGroup: b.facility?.resourceGroup || "",
      jamaEntries: parseJamaEntries(b.notes),
    }));

    return NextResponse.json(
      { bookings: adminBookings, isAdmin: true, role: user.role },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (error: any) {
    console.error("Bookings GET error:", error);
    return NextResponse.json({ error: "Failed to fetch bookings" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }
    if (user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can create bookings. View-only administrators cannot perform modifications." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      items, // Optional array for multi-facility / multi-date / multi-slot batch creation!
      facilityId,
      customerName,
      customerPhone,
      customerEmail,
      customerAddress,
      customerAadhar,
      eventType,
      startDate,
      endDate,
      slot,
      status,
      facilityAmount,
      discountCode,
      discountPercent,
      discountAmount,
      discountOverridden,
      discountOverrideReason,
      selectedServices,
      servicesAmount,
      perBookingServices,
      totalAmount,
      depositAmount,
      paymentStatus,
      paymentMethod,
      paymentRefNo,
      notes,
      groundHallOption,
      jamaEntries,
      depositRecord,
    } = body;

    if (!customerName || !customerPhone) {
      return NextResponse.json(
        { error: "Applicant name and phone number are required." },
        { status: 400 }
      );
    }

    // =========================================================================
    // BRANCH A: MULTI-FACILITY / MULTI-DATE / MULTI-TIMING BATCH CREATION
    // =========================================================================
    if (items && Array.isArray(items) && items.length > 0) {
      // 1. Fetch facilities and optional discount rule in parallel
      const [allFacilities, discountRule] = await Promise.all([
        prisma.facility.findMany(),
        discountCode && discountCode !== "NONE" && !discountOverridden
          ? prisma.discountRule.findUnique({ where: { code: discountCode } })
          : Promise.resolve(null),
      ]);
      const facMap = new Map(allFacilities.map((f) => [f.id, f]));
      const currentYear = new Date().getFullYear();

      // 2. Fetch active bookings for conflict checking (scoped by facility/group and bounded date range)
      const targetFacilityIds = Array.from(new Set(items.map((it: any) => it.facilityId)));
      const targetGroups = Array.from(
        new Set(
          targetFacilityIds.map((id) => {
            const f = facMap.get(id);
            return f?.resourceGroup || f?.code || id;
          })
        )
      );

      // Precompute in memory: all facility IDs matching target facilities or their resource groups
      // This completely avoids slow SQL joins/subqueries across the Facility table
      const matchingFacilityIds = allFacilities
        .filter(
          (f) =>
            targetFacilityIds.includes(f.id) ||
            (f.resourceGroup && targetGroups.includes(f.resourceGroup))
        )
        .map((f) => f.id);

      // Calculate bounded date range for index-optimized conflict query
      let minStartMs = Infinity;
      let maxEndMs = -Infinity;
      for (const it of items) {
        const sTime = new Date(it.startDate).getTime();
        if (!isNaN(sTime)) {
          if (sTime < minStartMs) minStartMs = sTime;
          const eTime = it.endDate ? new Date(it.endDate).getTime() : sTime + 86400000;
          if (eTime > maxEndMs) maxEndMs = eTime;
        }
      }

      const boundStartDate = isFinite(minStartMs) ? new Date(minStartMs - 36 * 3600 * 1000) : undefined;
      const boundEndDate = isFinite(maxEndMs) ? new Date(maxEndMs + 36 * 3600 * 1000) : undefined;

      const activeDbBookings = await prisma.booking.findMany({
        where: {
          facilityId: { in: matchingFacilityIds },
          status: { in: ["CONFIRMED", "BLOCKED_BY_TRUST"] },
          ...(boundStartDate && boundEndDate
            ? {
                startDate: { lte: boundEndDate },
                endDate: { gte: boundStartDate },
              }
            : {}),
        },
        select: {
          id: true,
          facilityId: true,
          slot: true,
          startDate: true,
          endDate: true,
          customerName: true,
        },
      });

      // 3. Validate every item for facility existence and conflicts
      const preparedItems: any[] = [];
      const discPct = discountRule ? discountRule.percentage : Number(discountPercent) || 0;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const fac = facMap.get(it.facilityId);
        if (!fac) {
          return NextResponse.json(
            { error: `Facility with ID ${it.facilityId} not found.` },
            { status: 404 }
          );
        }

        const itStart = new Date(it.startDate);
        const itSlot = (it.slot || WHOLE_DAY_SLOT_LABEL).trim();
        let itEnd = new Date(it.endDate || it.startDate);
        if (isFullDaySlot(itSlot)) {
          itEnd = new Date(itStart.getTime() + 86400000);
        }

        const facGroup = fac.resourceGroup || fac.code;

        // Conflict check against database (RAM precomputed groups, zero joins)
        const dbConflict = activeDbBookings.find((existing) => {
          const facMatches = existing.facilityId === fac.id;
          const existingFac = facMap.get(existing.facilityId);
          const existingGroup = existingFac?.resourceGroup || existingFac?.code;
          const groupMatches = facGroup && existingGroup && facGroup === existingGroup;
          if (!facMatches && !groupMatches) return false;

          return doBookingsConflict(
            { startDate: existing.startDate, slot: existing.slot },
            { startDate: itStart, slot: itSlot }
          );
        });

        if (dbConflict) {
          return NextResponse.json(
            {
              error: `સમય ટકરાવ (Time Conflict): ${fac.name} [${new Date(it.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} - ${itSlot}] માટે પહેલેથી બુક થયેલ છે (${dbConflict.customerName}).`,
            },
            { status: 409 }
          );
        }

        // Conflict check against previous items in the same batch
        const batchConflict = preparedItems.find((prev) => {
          const facMatches = prev.facilityId === fac.id;
          const prevFac = facMap.get(prev.facilityId);
          const prevGroup = prevFac?.resourceGroup || prevFac?.code;
          const groupMatches = facGroup && prevGroup && facGroup === prevGroup;
          if (!facMatches && !groupMatches) return false;

          return doBookingsConflict(
            { startDate: prev.startDate, slot: prev.slot },
            { startDate: itStart, slot: itSlot }
          );
        });

        if (batchConflict) {
          return NextResponse.json(
            {
              error: `આ જ બુકિંગમાં ટકરાવ: ${fac.name} [${new Date(it.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} - ${itSlot}] બે વાર પસંદ થયેલ છે.`,
            },
            { status: 409 }
          );
        }

        // Calculate item pricing matching Samaj Rate Sheet
        let itemBaseRent = getStandardFacilityRate(
          fac,
          itSlot,
          (it as any).eventType || eventType,
          (body as any).applicantCategory,
          (it as any).subOption || (it as any).groundHallOption
        );

        if (it.facilityAmount !== undefined && it.facilityAmount !== null && !isNaN(Number(it.facilityAmount)) && Number(it.facilityAmount) > 0) {
          itemBaseRent = Number(it.facilityAmount);
        }

        const itemDiscAmt = (itemBaseRent * discPct) / 100;
        const isFirstItem = i === 0;
        const itemServCost =
          it.servicesAmount !== undefined && it.servicesAmount !== null && !isNaN(Number(it.servicesAmount))
            ? Number(it.servicesAmount)
            : isFirstItem
              ? Number(servicesAmount) || 0
              : 0;

        const eventDeposit = depositAmount !== undefined && depositAmount !== null && !isNaN(Number(depositAmount))
          ? Number(depositAmount)
          : (fac.cautionDeposit || 0);
        const itemDeposit = isFirstItem ? eventDeposit : 0;
        const itemTotal = Math.max(0, itemBaseRent - itemDiscAmt) + itemServCost;

        preparedItems.push({
          facilityId: fac.id,
          facilityName: fac.name,
          startDate: itStart,
          endDate: itEnd,
          slot: itSlot,
          facilityAmount: itemBaseRent,
          discountAmount: itemDiscAmt,
          servicesAmount: itemServCost,
          depositAmount: itemDeposit,
          totalAmount: itemTotal,
          groundHallOption: it.groundHallOption,
          itemSelectedServices: it.selectedServices,
          decorationCharge: it.decorationCharge || null,
        });
      }

      if (preparedItems.length > 0) {
        const refError = await validateTrusteeRefQuota(notes, preparedItems[0].startDate);
        if (refError) {
          return NextResponse.json({ error: refError }, { status: 400 });
        }
      }

      // 4. Create all bookings in a single ultra-fast bulk insert with collision-proof sequence allocation
      const createdBookings = await executeWithBookingNumberRetry(
        async (bookingNumbers) => {
          const insertData = preparedItems.map((item, idx) => {
            const fac = facMap.get(item.facilityId);
            const isGround = isGroundFloorHall(fac);
            let itemNotes = notes || "";
            if (item.decorationCharge && Number(item.decorationCharge.amount || 0) > 0) {
              itemNotes = setDecorationChargeInNotes(itemNotes, item.decorationCharge);
            }
            let itemServices: any[] = [];
            try {
              if (item.itemSelectedServices !== undefined) {
                itemServices =
                  typeof item.itemSelectedServices === "string"
                    ? JSON.parse(item.itemSelectedServices)
                    : Array.isArray(item.itemSelectedServices)
                      ? [...item.itemSelectedServices]
                      : [];
              } else if (selectedServices) {
                itemServices = typeof selectedServices === "string" ? JSON.parse(selectedServices) : [...selectedServices];
              }
            } catch {
              itemServices = [];
            }

            if (isGround) {
              const opt = item.groundHallOption === "AC" ? "AC" : "Non-AC";
              const tag = `[Ground Floor Hall: ${opt}]`;
              if (!itemNotes.includes(tag)) {
                itemNotes = itemNotes ? `${tag} ${itemNotes}` : tag;
              }
              const sCode = opt === "AC" ? "HALL_OPTION_AC" : "HALL_OPTION_NON_AC";
              const sName = opt === "AC" ? "Ground Floor Hall (AC)" : "Ground Floor Hall (Non-AC)";
              if (!itemServices.some((s: any) => s.code === sCode)) {
                itemServices.push({ code: sCode, name: sName, price: 0 });
              }
            }

            return {
              bookingNumber: bookingNumbers[idx],
              facilityId: item.facilityId,
              customerName,
              customerPhone,
              customerEmail: customerEmail || null,
              customerAddress: customerAddress || null,
              customerAadhar: customerAadhar || null,
              eventType: (item as any).eventType || eventType || "General Function",
              startDate: item.startDate,
              endDate: item.endDate,
              slot: item.slot,
              status: status || "CONFIRMED",
              facilityAmount: item.facilityAmount,
              discountCode: discountCode || null,
              discountPercent: discPct,
              discountAmount: item.discountAmount,
              discountOverridden: !!discountOverridden,
              discountOverrideReason: discountOverrideReason || null,
              selectedServices: itemServices.length > 0 ? JSON.stringify(itemServices) : null,
              servicesAmount: item.servicesAmount,
              totalAmount: item.totalAmount,
              depositAmount: item.depositAmount,
              paymentStatus: paymentStatus || "PENDING",
              paymentMethod: paymentMethod || "OFFLINE_CASH",
              paymentRefNo: paymentRefNo || null,
              notes: itemNotes || null,
              bookedByUserId: user.id,
              createdByName: user.name,
              lastUpdatedByName: user.name,
            };
          });

          try {
            // PostgreSQL native single-query bulk insert returning all created rows (1 network round-trip)
            const bulkCreated = await prisma.booking.createManyAndReturn({
              data: insertData,
            });
            return bulkCreated.map((b) => ({
              ...b,
              facility: facMap.get(b.facilityId) || null,
            }));
          } catch (bulkErr) {
            // Fallback for environments without createManyAndReturn
            const createOperations = insertData.map((data) =>
              prisma.booking.create({
                data,
                include: { facility: true },
              })
            );
            return await prisma.$transaction(createOperations);
          }
        },
        preparedItems.length,
        currentYear
      );

      // 5. Fire-and-forget non-blocking audit logging using createMany
      // Executes asynchronously in the background so the HTTP response returns immediately
      prisma.activityLog
        .createMany({
          data: createdBookings.map((created, idx) => ({
            userId: user.id,
            userName: user.name,
            userEmail: user.email,
            userRole: user.role,
            action: "CREATE_BOOKING",
            details: `Created batch booking ${created.bookingNumber} (${idx + 1}/${createdBookings.length}) for ${created.customerName} (${created.eventType}) at ${created.facility?.name || facMap.get(created.facilityId)?.name || "Facility"}`,
            recordId: created.id,
            recordType: "BOOKING",
          })),
        })
        .catch((err) => console.error("Batch activity log error:", err));

      return NextResponse.json({
        success: true,
        bookings: createdBookings,
        booking: createdBookings[0],
        count: createdBookings.length,
      });
    }

    // =========================================================================
    // BRANCH B: SINGLE BOOKING CREATION (LEGACY FALLBACK)
    // =========================================================================
    if (!facilityId || !startDate || !endDate) {
      return NextResponse.json(
        { error: "Required fields missing: facility, customer name, phone, dates" },
        { status: 400 }
      );
    }

    const start = new Date(startDate);
    let end = new Date(endDate);
    const requestedSlot = (slot || WHOLE_DAY_SLOT_LABEL).trim();

    if (isFullDaySlot(requestedSlot)) {
      // Ensure checkout is next day
      end = new Date(start.getTime() + 86400000);
    }

    // 1. Fetch Target Facility and optional Discount Rule in parallel
    const [targetFacility, discountRule] = await Promise.all([
      prisma.facility.findUnique({
        where: { id: facilityId },
      }),
      discountCode && discountCode !== "NONE" && !discountOverridden
        ? prisma.discountRule.findUnique({ where: { code: discountCode } })
        : Promise.resolve(null),
    ]);

    if (!targetFacility) {
      return NextResponse.json({ error: "Facility not found" }, { status: 404 });
    }

    const resourceGroup = targetFacility.resourceGroup || targetFacility.code;

    // 2. Direct single-query conflict check matching either this facility or shared resource group
    const activeConflicts = await prisma.booking.findMany({
      where: {
        facility: {
          OR: [{ id: targetFacility.id }, { resourceGroup: resourceGroup }],
        },
        status: { in: ["CONFIRMED", "BLOCKED_BY_TRUST"] },
        startDate: { lte: end },
        endDate: { gte: new Date(start.getTime() - 86400000) },
      },
      select: {
        id: true,
        slot: true,
        startDate: true,
        endDate: true,
        customerName: true,
        facility: { select: { name: true, code: true, resourceGroup: true } },
      },
    });

    // Check if slots overlap using exact timestamp ranges (skip for custom-named supplementary facilities)
    const conflictingBooking = body.skipConflictCheck
      ? undefined
      : activeConflicts.find((existing) =>
          doBookingsConflict(
            { startDate: existing.startDate, slot: existing.slot },
            { startDate: start, slot: requestedSlot }
          )
        );

    if (conflictingBooking) {
      return NextResponse.json(
        {
          error: `સમય અથવા તારીખ ટકરાવ (Time / Date Takrav): ${conflictingBooking.facility?.name || "આ સુવિધા"} આ તારીખ અને સમયે (${conflictingBooking.slot}) પહેલેથી બુક થયેલ છે${conflictingBooking.customerName ? ` (${conflictingBooking.customerName})` : ""}.`,
          conflicts: activeConflicts,
        },
        { status: 409 }
      );
    }

    // 3. Financial & Discount Validation
    const defaultFacilityRent = getStandardFacilityRate(
      targetFacility,
      slot,
      eventType,
      (body as any).applicantCategory,
      body.groundHallOption
    );
    const baseFacilityCost = facilityAmount !== undefined && facilityAmount !== null && !isNaN(Number(facilityAmount))
      ? Number(facilityAmount)
      : defaultFacilityRent;

    let finalDiscountPercent = Number(discountPercent) || 0;
    let finalDiscountAmount = Number(discountAmount) || 0;

    // If discountRule was fetched and valid, compute standard discount
    if (discountRule && discountRule.isActive) {
      finalDiscountPercent = discountRule.percentage;
      finalDiscountAmount = (baseFacilityCost * discountRule.percentage) / 100;
    }

    const finalServicesCost = Number(servicesAmount) || 0;
    const calculatedTotal = Math.max(
      0,
      baseFacilityCost - finalDiscountAmount
    ) + finalServicesCost;

    const finalTotalAmount =
      totalAmount !== undefined ? Number(totalAmount) : calculatedTotal;

    // Generate unique booking number using collision-proof allocator with automatic retry
    const currentYear = new Date().getFullYear();
    const isGroundSingle = isGroundFloorHall(targetFacility);
    let singleNotes = notes || "";
    let singleServices: any[] = [];
    try {
      if (selectedServices) {
        singleServices = typeof selectedServices === "string" ? JSON.parse(selectedServices) : [...selectedServices];
      }
    } catch {
      singleServices = [];
    }

    if (isGroundSingle) {
      const opt = body.groundHallOption === "AC" ? "AC" : "Non-AC";
      const tag = `[Ground Floor Hall: ${opt}]`;
      if (!singleNotes.includes(tag)) {
        singleNotes = singleNotes ? `${tag} ${singleNotes}` : tag;
      }
      const sCode = opt === "AC" ? "HALL_OPTION_AC" : "HALL_OPTION_NON_AC";
      const sName = opt === "AC" ? "Ground Floor Hall (AC)" : "Ground Floor Hall (Non-AC)";
      if (!singleServices.some((s: any) => s.code === sCode)) {
        singleServices.push({ code: sCode, name: sName, price: 0 });
      }
    }

    const singleRefError = await validateTrusteeRefQuota(notes, start);
    if (singleRefError) {
      return NextResponse.json({ error: singleRefError }, { status: 400 });
    }

    const newBooking = await executeWithBookingNumberRetry(
      async ([bookingNumber]) => {
        return await prisma.booking.create({
          data: {
            bookingNumber,
            facilityId,
            customerName,
            customerPhone,
            customerEmail: customerEmail || null,
            customerAddress: customerAddress || null,
            customerAadhar: customerAadhar || null,
            eventType: eventType || "General Function",
            startDate: start,
            endDate: end,
            slot: requestedSlot,
            status: status || "CONFIRMED",
            facilityAmount: baseFacilityCost,
            discountCode: discountCode || null,
            discountPercent: finalDiscountPercent,
            discountAmount: finalDiscountAmount,
            discountOverridden: !!discountOverridden,
            discountOverrideReason: discountOverrideReason || null,
            selectedServices: singleServices.length > 0 ? JSON.stringify(singleServices) : null,
            servicesAmount: finalServicesCost,
            totalAmount: finalTotalAmount,
            depositAmount: Number(depositAmount ?? targetFacility.cautionDeposit) || 0,
            paymentStatus: paymentStatus || "PENDING",
            paymentMethod: paymentMethod || "OFFLINE_CASH",
            paymentRefNo: paymentRefNo || null,
            notes: singleNotes || null,
            bookedByUserId: user.id,
            createdByName: user.name,
            lastUpdatedByName: user.name,
          },
          include: {
            facility: true,
          },
        });
      },
      1,
      currentYear
    );

    // Record activity non-blocking so client receives response immediately
    prisma.activityLog
      .create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "CREATE_BOOKING",
          details: `Created booking ${newBooking.bookingNumber} for ${newBooking.customerName} (${newBooking.eventType}) at ${newBooking.facility.name}`,
          recordId: newBooking.id,
          recordType: "BOOKING",
        },
      })
      .catch((err) => console.error("Activity log non-blocking error:", err));

    return NextResponse.json({ success: true, booking: newBooking });
  } catch (error: any) {
    console.error("Booking POST error:", error);
    return NextResponse.json({ error: error.message || "Failed to create booking" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can edit or update bookings. View-only administrators cannot modify records." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      id,
      ids,
      updateAllRelated,
      customerName,
      customerPhone,
      customerEmail,
      customerAddress,
      customerAadhar,
      eventType,
      status,
      slot,
      facilityId,
      startDate,
      endDate,
      facilityAmount,
      discountCode,
      discountPercent,
      discountAmount,
      discountOverridden,
      discountOverrideReason,
      selectedServices,
      servicesAmount,
      perBookingServices,
      totalAmount,
      depositAmount,
      paymentStatus,
      paymentMethod,
      paymentRefNo,
      notes,
      groundHallOption,
      jamaEntries,
      depositRecord,
    } = body;

    let targetIds: string[] = [];
    if (Array.isArray(ids) && ids.length > 0) {
      targetIds = ids.filter((item: any) => typeof item === "string" && item.trim().length > 0);
    } else if (id && typeof id === "string") {
      targetIds = [id.trim()];
    }

    if (targetIds.length === 0) {
      return NextResponse.json({ error: "Booking ID or IDs list is required" }, { status: 400 });
    }

    if (customerName !== undefined && !customerName.trim()) {
      return NextResponse.json({ error: "અરજદાર / પાર્ટીનું નામ જરૂરી છે (Party name is required)" }, { status: 400 });
    }

    if (customerPhone !== undefined && !customerPhone.trim()) {
      return NextResponse.json({ error: "સંપર્ક નંબર જરૂરી છે (Contact phone is required)" }, { status: 400 });
    }

    // Smart auto-detection: If updateAllRelated is requested and caller only passed a single ID,
    // look up all other bookings linked to this party by customerPhone / customerName.
    // If caller already passed the full array of target IDs, skip these extra queries for instant speed.
    if (updateAllRelated && targetIds.length === 1) {
      const baseBooking = await prisma.booking.findUnique({
        where: { id: targetIds[0] },
        select: { customerPhone: true, customerName: true },
      });
      if (baseBooking) {
        const related = await prisma.booking.findMany({
          where: {
            OR: [
              ...(baseBooking.customerPhone ? [{ customerPhone: baseBooking.customerPhone }] : []),
              ...(baseBooking.customerName ? [{ customerName: baseBooking.customerName }] : []),
            ],
          },
          select: { id: true },
        });
        targetIds = Array.from(new Set([...targetIds, ...related.map((r) => r.id)]));
      }
    }

    if (notes !== undefined) {
      const putRefDate = startDate || new Date();
      const putRefError = await validateTrusteeRefQuota(notes, putRefDate, targetIds);
      if (putRefError) {
        return NextResponse.json({ error: putRefError }, { status: 400 });
      }
    }

    const updateData: any = {
      ...(customerName !== undefined && { customerName: customerName.trim() }),
      ...(customerPhone !== undefined && { customerPhone: customerPhone.trim() }),
      ...(customerEmail !== undefined && { customerEmail: customerEmail?.trim() || null }),
      ...(customerAddress !== undefined && { customerAddress: customerAddress?.trim() || null }),
      ...(customerAadhar !== undefined && { customerAadhar: customerAadhar?.trim() || null }),
      ...(eventType !== undefined && { eventType: eventType.trim() }),
      ...(status && { status }),
      ...(paymentStatus && { paymentStatus }),
      ...(paymentMethod !== undefined && { paymentMethod }),
      ...(paymentRefNo !== undefined && { paymentRefNo }),
      ...(notes !== undefined && { notes: notes?.trim() || null }),
      lastUpdatedByName: user.name,
    };

    // Primary booking specific fields (Facility, Tariff Amount, Dates & Slots)
    const primaryId = id || targetIds[0];
    const primarySpecificData: any = {};

    const hasPrimaryFieldUpdates = Boolean(
      facilityId !== undefined ||
      startDate !== undefined ||
      endDate !== undefined ||
      slot !== undefined ||
      facilityAmount !== undefined ||
      discountCode !== undefined ||
      discountPercent !== undefined ||
      discountAmount !== undefined ||
      discountOverridden !== undefined ||
      discountOverrideReason !== undefined ||
      selectedServices !== undefined ||
      servicesAmount !== undefined ||
      depositAmount !== undefined ||
      totalAmount !== undefined
    );

    if (hasPrimaryFieldUpdates && primaryId) {
      const primaryBooking = await prisma.booking.findUnique({
        where: { id: primaryId },
        include: { facility: true },
      });

      if (primaryBooking) {
        const newFacilityId = facilityId || primaryBooking.facilityId;
        const newSlot = slot ? slot.trim() : primaryBooking.slot;
        const newStartDate = startDate ? new Date(startDate) : primaryBooking.startDate;
        const newEndDate = endDate
          ? new Date(endDate)
          : startDate
          ? new Date(startDate)
          : primaryBooking.endDate;

        const facilityChanged = Boolean(facilityId && facilityId !== primaryBooking.facilityId);
        const dateChanged = Boolean(
          startDate &&
            new Date(startDate).toISOString().slice(0, 10) !==
              new Date(primaryBooking.startDate).toISOString().slice(0, 10)
        );
        const slotChanged = Boolean(slot && slot.trim() !== primaryBooking.slot);

        if (facilityChanged || dateChanged || slotChanged) {
          const targetFac = await prisma.facility.findUnique({
            where: { id: newFacilityId },
          });
          if (!targetFac) {
            return NextResponse.json({ error: "પસંદ કરેલ સુવિધા ઉપલબ્ધ નથી (Selected facility not found)" }, { status: 400 });
          }

          const facGroup = targetFac.resourceGroup || targetFac.code;

          // Check for conflicts with existing confirmed bookings (excluding this booking and cancelled ones)
          const potentialConflicts = await prisma.booking.findMany({
            where: {
              id: { not: primaryBooking.id },
              status: { notIn: ["CANCELLED"] },
              OR: [
                { facilityId: newFacilityId },
                ...(facGroup ? [{ facility: { resourceGroup: facGroup } }] : []),
                ...(facGroup ? [{ facility: { code: facGroup } }] : []),
              ],
            },
            include: { facility: true },
          });

          const conflict = potentialConflicts.find((existing) =>
            doBookingsConflict(
              { startDate: existing.startDate, slot: existing.slot },
              { startDate: newStartDate, slot: newSlot }
            )
          );

          if (conflict) {
            const cDate = new Date(conflict.startDate).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            });
            return NextResponse.json(
              {
                error: `વિરોધાભાસ (Conflict): આ તારીખે (${cDate}) ${targetFac.name} સુવિધા સ્લોટ "${conflict.slot}" પર પહેલેથી બુક થયેલ છે (બુકિંગ #${conflict.bookingNumber} - ${conflict.customerName}). કૃપા કરીને અન્ય તારીખ, સમય અથવા સુવિધા પસંદ કરો.`,
              },
              { status: 409 }
            );
          }

          primarySpecificData.facilityId = newFacilityId;
          primarySpecificData.startDate = newStartDate;
          primarySpecificData.endDate = newEndDate;
          primarySpecificData.slot = newSlot;
        }

        if (facilityAmount !== undefined) {
          const fAmt = Number(facilityAmount);
          primarySpecificData.facilityAmount = fAmt;
          if (totalAmount === undefined) {
            const sAmt = Number(primaryBooking.servicesAmount || 0);
            const dAmt = Number(primaryBooking.discountAmount || 0);
            primarySpecificData.totalAmount = Math.max(0, fAmt + sAmt - dAmt);
          }
        }
        if (totalAmount !== undefined) {
          primarySpecificData.totalAmount = Number(totalAmount);
        }
        if (slot && !primarySpecificData.slot) {
          primarySpecificData.slot = slot.trim();
        }
        if (discountCode !== undefined) primarySpecificData.discountCode = discountCode;
        if (discountPercent !== undefined) primarySpecificData.discountPercent = Number(discountPercent);
        if (discountAmount !== undefined) primarySpecificData.discountAmount = Number(discountAmount);
        if (discountOverridden !== undefined) primarySpecificData.discountOverridden = Boolean(discountOverridden);
        if (discountOverrideReason !== undefined) primarySpecificData.discountOverrideReason = discountOverrideReason;
        if (selectedServices !== undefined) {
          primarySpecificData.selectedServices =
            typeof selectedServices === "string" ? selectedServices : JSON.stringify(selectedServices);
        }
        if (servicesAmount !== undefined) primarySpecificData.servicesAmount = Number(servicesAmount);
        if (depositAmount !== undefined) primarySpecificData.depositAmount = Number(depositAmount);
      }
    }

    // If groundHallOption is provided, update notes and selectedServices for Ground Floor Hall bookings
    if (groundHallOption === "AC" || groundHallOption === "NON_AC") {
      const optLabel = groundHallOption === "AC" ? "AC" : "Non-AC";
      const newTag = `[Ground Floor Hall: ${optLabel}]`;
      const sCode = groundHallOption === "AC" ? "HALL_OPTION_AC" : "HALL_OPTION_NON_AC";
      const sName = groundHallOption === "AC" ? "Ground Floor Hall (AC)" : "Ground Floor Hall (Non-AC)";

      const targetBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        include: { facility: true },
      });

      for (const tb of targetBookings) {
        if (isGroundFloorHall(tb.facility)) {
          let bNotes = (notes !== undefined ? (notes?.trim() || "") : (tb.notes || ""))
            .replace(/\[Ground Floor Hall: (AC|Non-AC)\]/g, "")
            .trim();
          bNotes = bNotes ? `${newTag} ${bNotes}` : newTag;

          let bServices: any[] = [];
          try {
            if (tb.selectedServices) {
              bServices = JSON.parse(tb.selectedServices);
            }
          } catch {}
          bServices = bServices.filter((s: any) => s.code !== "HALL_OPTION_AC" && s.code !== "HALL_OPTION_NON_AC");
          bServices.push({ code: sCode, name: sName, price: 0 });

          await prisma.booking.update({
            where: { id: tb.id },
            data: {
              notes: bNotes,
              selectedServices: JSON.stringify(bServices),
            },
          });
        }
      }

      if (
        updateData.notes !== undefined &&
        targetBookings.length > 0 &&
        targetBookings.every((tb) => isGroundFloorHall(tb.facility))
      ) {
        delete updateData.notes;
      }
    }

    let cachedResultBookings: any[] | null = null;

    // Handle Jama Entries (જમા ખાતાવહી) updates across target bookings
    if (Array.isArray(jamaEntries)) {
      const targetBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        include: { facility: true },
      });

      const totalJama = jamaEntries.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);

      // Automated Net Calculation for this party
      let sumBase = 0;
      let sumDisc = 0;
      const facsList: any[] = [];
      for (const tb of targetBookings) {
        sumBase +=
          Number(tb.facilityAmount ?? tb.totalAmount ?? 0) +
          Number(tb.servicesAmount ?? 0) +
          (parseDecorationCharge(tb.notes)?.amount || 0) +
          (parseExtraCharge(tb.notes)?.amount || 0);
        sumDisc += Number(tb.discountAmount ?? 0);
        if (tb.facility) facsList.push(tb.facility);
      }
      const hasExplicitDep = targetBookings.some(
        (tb) => tb.depositAmount !== undefined && tb.depositAmount !== null && !isNaN(Number(tb.depositAmount))
      );
      const explicitDep = targetBookings.reduce((max, tb) => Math.max(max, Number(tb.depositAmount ?? 0)), 0);
      const eventDeposit = hasExplicitDep ? explicitDep : calculateEventDeposit(facsList);
      const partyNet = Math.max(0, sumBase - sumDisc) + eventDeposit;

      // Automated status evaluation:
      // If Net is 1 Lakh and Jama is 1 Lakh (totalJama >= partyNet) -> AUTOMATICALLY PAID!
      // If Jama is 50k (totalJama > 0 && totalJama < partyNet) -> AUTOMATICALLY PARTIAL!
      // If Jama is 0 -> PENDING!
      const isAutoFullPaid = partyNet > 0 ? totalJama >= partyNet : totalJama > 0;
      const autoStatus = isAutoFullPaid ? "PAID" : totalJama > 0 ? "PARTIAL" : "PENDING";

      // If manual paymentStatus was explicitly provided by manual audit, keep it; otherwise use autoStatus
      const finalStatus = paymentStatus || (body.isFullPaid ? "PAID" : autoStatus);
      updateData.paymentStatus = finalStatus;

      const lastEntry = jamaEntries[0] || jamaEntries[jamaEntries.length - 1];
      if (lastEntry?.method && !updateData.paymentMethod) {
        updateData.paymentMethod = lastEntry.method;
      }
      if (lastEntry?.refNo && !updateData.paymentRefNo) {
        updateData.paymentRefNo = lastEntry.refNo;
      }

      // Batched updates across party bookings (max 4 concurrent to avoid Neon pool exhaustion)
      const parallelUpdated = await runInBatches(targetBookings, 4, (tb) => {
        const updatedNotes = updateBookingNotesWithTags(tb.notes, {
          jamaEntries,
          ...(depositRecord !== undefined ? { depositRecord } : {}),
        });
        return withDbRetry(() =>
          prisma.booking.update({
            where: { id: tb.id },
            data: {
              notes: updatedNotes,
              paymentStatus: finalStatus,
              ...(updateData.paymentMethod ? { paymentMethod: updateData.paymentMethod } : {}),
              ...(updateData.paymentRefNo ? { paymentRefNo: updateData.paymentRefNo } : {}),
              lastUpdatedByName: user.name,
            },
            include: { facility: true },
          })
        );
      });

      cachedResultBookings = parallelUpdated;
      delete updateData.notes;
      delete updateData.paymentStatus;
      delete updateData.paymentMethod;
      delete updateData.paymentRefNo;
    } else if (depositRecord !== undefined && targetIds.length > 0) {
      // Standalone deposit action update (Refund / Forfeit / Reverse to Refund)
      const targetBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, notes: true },
      });

      // High-performance parallel updates for deposit actions
      const parallelUpdated = await Promise.all(
        targetBookings.map((tb) => {
          const updatedNotes = updateBookingNotesWithTags(tb.notes, { depositRecord });
          return prisma.booking.update({
            where: { id: tb.id },
            data: {
              notes: updatedNotes,
              lastUpdatedByName: user.name,
            },
            include: { facility: true },
          });
        })
      );

      cachedResultBookings = parallelUpdated;
      delete updateData.notes;
    } else if (notes !== undefined && targetIds.length > 0) {
      // If updating plain notes, preserve any existing Jama entries & Deposit tags
      const targetBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, notes: true },
      });
      const parallelUpdated = await Promise.all(
        targetBookings.map((tb) => {
          const updatedNotes = updateBookingNotesWithTags(tb.notes, { plainNotes: notes });
          return prisma.booking.update({
            where: { id: tb.id },
            data: {
              notes: updatedNotes,
              lastUpdatedByName: user.name,
            },
            include: { facility: true },
          });
        })
      );
      cachedResultBookings = parallelUpdated;
      delete updateData.notes;
    }

      // Execute atomic batch update across all target bookings (shared party fields)
    if (Object.keys(updateData).length > 0) {
      await withDbRetry(() =>
        prisma.booking.updateMany({
          where: { id: { in: targetIds } },
          data: updateData,
        })
      );
    }

    // Explicitly apply trusteeMeta (and its matching active DiscountRule if not yet applied) across ALL targetIds
    if (body.trusteeMeta !== undefined && targetIds.length > 0) {
      const refBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        select: {
          id: true,
          notes: true,
          facilityAmount: true,
          servicesAmount: true,
          discountCode: true,
          discountPercent: true,
          discountAmount: true,
          discountOverridden: true,
        },
      });
      let matchedRule: { code: string; percentage: number } | null = null;
      if (body.trusteeMeta && body.trusteeMeta.discountType) {
        const activeRules = await prisma.discountRule.findMany({
          where: { isActive: true },
          select: { code: true, name: true, percentage: true },
        });
        matchedRule =
          activeRules.find(
            (r) => classifyDiscountCategory(r.code, r.name) === body.trusteeMeta.discountType
          ) || null;
      }
      await runInBatches(refBookings, 4, (rb) => {
        const shouldApplyDiscount =
          Boolean(matchedRule) &&
          !rb.discountOverridden &&
          (Number(rb.discountPercent || 0) === 0 ||
            classifyDiscountCategory(rb.discountCode, null) !== body.trusteeMeta?.discountType);

        let discountUpdate: Record<string, any> = {};
        if (shouldApplyDiscount && matchedRule) {
          const fAmt =
            rb.id === primaryId && primarySpecificData.facilityAmount !== undefined
              ? Number(primarySpecificData.facilityAmount)
              : Number(rb.facilityAmount || 0);
          const sAmt = Number(rb.servicesAmount || 0);
          const newDiscAmt = Math.round((fAmt * matchedRule.percentage) / 100);
          const newTotal = Math.max(0, fAmt + sAmt - newDiscAmt);
          discountUpdate = {
            discountCode: matchedRule.code,
            discountPercent: matchedRule.percentage,
            discountAmount: newDiscAmt,
            totalAmount: newTotal,
          };
          if (rb.id === primaryId) {
            primarySpecificData.discountCode = matchedRule.code;
            primarySpecificData.discountPercent = matchedRule.percentage;
            primarySpecificData.discountAmount = newDiscAmt;
            primarySpecificData.totalAmount = newTotal;
          }
        }

        const nextNotes = setTrusteeRefInNotes(rb.notes, body.trusteeMeta);
        if (nextNotes === (rb.notes || "") && Object.keys(discountUpdate).length === 0) {
          return Promise.resolve(rb);
        }

        return withDbRetry(() =>
          prisma.booking.update({
            where: { id: rb.id },
            data: {
              notes: nextNotes,
              ...discountUpdate,
            },
          })
        );
      });
      cachedResultBookings = null;
    }

    // Explicitly apply cancellationRecord across ALL targetIds if provided
    if (body.cancellationRecord && targetIds.length > 0) {
      const cancelBookings = await prisma.booking.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, notes: true },
      });
      await runInBatches(cancelBookings, 4, (cb) =>
        withDbRetry(() =>
          prisma.booking.update({
            where: { id: cb.id },
            data: {
              status: "CANCELLED",
              notes: setCancellationRecordInNotes(cb.notes, body.cancellationRecord),
              lastUpdatedByName: user.name,
            },
          })
        )
      );
      cachedResultBookings = null;
    }

    // Apply per-booking decorationCharge ONLY to primaryId (never duplicated onto sibling bookings)
    if (body.decorationCharge !== undefined && primaryId) {
      const primBooking = await prisma.booking.findUnique({
        where: { id: primaryId },
        select: { id: true, notes: true },
      });
      if (primBooking) {
        await prisma.booking.update({
          where: { id: primaryId },
          data: {
            notes: setDecorationChargeInNotes(primBooking.notes, body.decorationCharge),
          },
        });
        cachedResultBookings = null;
      }
    }

    // Apply per-booking extraChargeItems ONLY to primaryId (never duplicated onto sibling bookings)
    if (body.extraChargeItems !== undefined && primaryId) {
      const primBooking = await prisma.booking.findUnique({
        where: { id: primaryId },
        select: { id: true, notes: true },
      });
      if (primBooking) {
        await prisma.booking.update({
          where: { id: primaryId },
          data: {
            notes: setExtraChargeItemsInNotes(primBooking.notes, body.extraChargeItems),
          },
        });
        cachedResultBookings = null;
      }
    }

    // Apply primary booking specific fields (facilityId, amount, date, slot)
    if (primaryId && Object.keys(primarySpecificData).length > 0) {
      await withDbRetry(() =>
        prisma.booking.update({
          where: { id: primaryId },
          data: primarySpecificData,
        })
      );
      cachedResultBookings = null;
    }

    // Apply per-booking day-wise cleaning/optional services and waiver updates
    if (Array.isArray(perBookingServices) && perBookingServices.length > 0) {
      const servIds = perBookingServices.map((p: any) => p.id).filter(Boolean);
      const existingServBookings = await withDbRetry(() =>
        prisma.booking.findMany({
          where: { id: { in: servIds } },
          select: { id: true, facilityAmount: true, discountAmount: true, selectedServices: true },
        })
      );
      const existingMap = new Map(existingServBookings.map((b) => [b.id, b]));

      await runInBatches(perBookingServices, 4, async (entry: any) => {
          const ex = existingMap.get(entry.id);
          if (!ex) return;

          // Preserve HALL_OPTION_AC / HALL_OPTION_NON_AC if present
          let preservedHallOpts: any[] = [];
          try {
            const raw = typeof ex.selectedServices === "string" ? JSON.parse(ex.selectedServices) : ex.selectedServices;
            if (Array.isArray(raw)) {
              preservedHallOpts = raw.filter(
                (s: any) => s && (s.code === "HALL_OPTION_AC" || s.code === "HALL_OPTION_NON_AC")
              );
            }
          } catch {}

          const entryServices = Array.isArray(entry.selectedServices) ? entry.selectedServices : [];
          const mergedServices = [
            ...entryServices.filter(
              (s: any) => s && s.code !== "HALL_OPTION_AC" && s.code !== "HALL_OPTION_NON_AC"
            ),
            ...preservedHallOpts,
          ];
          const sAmt = Number(entry.servicesAmount || 0);
          const fAmt = Number(ex.facilityAmount || 0);
          const dAmt = Number(ex.discountAmount || 0);

          await withDbRetry(() =>
            prisma.booking.update({
              where: { id: entry.id },
              data: {
                selectedServices: mergedServices.length > 0 ? JSON.stringify(mergedServices) : null,
                servicesAmount: sAmt,
                totalAmount: Math.max(0, fAmt + sAmt - dAmt),
              },
            })
          );
      });
      cachedResultBookings = null;
    }

    // Use cachedResultBookings if already fetched during parallel updates, otherwise fetch once
    const updatedBookings =
      cachedResultBookings ||
      (await withDbRetry(() =>
        prisma.booking.findMany({
          where: { id: { in: targetIds } },
          include: {
            facility: true,
          },
        })
      ));

    // Record activity log non-blockingly so response returns instantly
    prisma.activityLog
      .create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "UPDATE_BOOKING",
          details: `Updated ${targetIds.length} booking(s) for ${customerName || updatedBookings[0]?.customerName} (${updatedBookings.map((b: any) => b.bookingNumber).join(", ")})`,
          recordId: targetIds[0],
          recordType: "BOOKING",
        },
      })
      .catch((logErr) => {
        console.error("Activity log error:", logErr);
      });

    return NextResponse.json({
      success: true,
      booking: updatedBookings[0],
      bookings: updatedBookings,
      count: updatedBookings.length,
      updatedIds: targetIds,
    });
  } catch (error: any) {
    console.error("Booking PUT error:", error);
    return NextResponse.json({ error: "Failed to update booking" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can delete or cancel bookings." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    let idsToDelete: string[] = [];

    // 1. Try reading JSON body if available ({ ids: string[] } or { id: string })
    try {
      const body = await req.json();
      if (body?.ids && Array.isArray(body.ids)) {
        idsToDelete = body.ids.map((x: any) => String(x).trim()).filter(Boolean);
      } else if (body?.id) {
        idsToDelete = [String(body.id).trim()];
      }
    } catch {
      // Body not present or not JSON, fallback to query parameters
    }

    // 2. Fallback to URL search parameters (?ids=id1,id2 or ?id=id1)
    if (idsToDelete.length === 0) {
      const idsParam = searchParams.get("ids");
      const idParam = searchParams.get("id");
      if (idsParam) {
        idsToDelete = idsParam.split(",").map((s) => s.trim()).filter(Boolean);
      } else if (idParam) {
        idsToDelete = [idParam.trim()];
      }
    }

    if (idsToDelete.length === 0) {
      return NextResponse.json({ error: "Booking ID(s) required" }, { status: 400 });
    }

    // Fetch details for activity logging
    const targetBookings = await prisma.booking.findMany({
      where: { id: { in: idsToDelete } },
      select: { id: true, bookingNumber: true, customerName: true },
    });

    if (targetBookings.length === 0) {
      return NextResponse.json(
        { error: "Booking(s) not found or already deleted" },
        { status: 404 }
      );
    }

    // Batch delete records
    await prisma.booking.deleteMany({
      where: { id: { in: idsToDelete } },
    });

    // Record activity non-blocking
    const summaryList = targetBookings
      .map((b) => `${b.bookingNumber} (${b.customerName})`)
      .join(", ");
    prisma.activityLog
      .create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "CANCEL_BOOKING",
          details: `Cancelled and removed ${targetBookings.length} booking record(s): ${summaryList.slice(
            0,
            450
          )}`,
          recordId: idsToDelete[0],
          recordType: "BOOKING",
        },
      })
      .catch((logErr) => console.error("Activity log error:", logErr));

    return NextResponse.json({
      success: true,
      message: `Successfully removed ${targetBookings.length} booking(s)`,
      count: targetBookings.length,
    });
  } catch (error: any) {
    console.error("Booking DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete booking(s)" }, { status: 500 });
  }
}
