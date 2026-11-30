const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Patel Samaj Private Admin Booking Database...");

  // 1. Create / Upsert the 3 Authorized Admin Accounts with bcrypt Hashing
  const superAdminPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD || "";
  const admin2Password = process.env.INITIAL_ADMIN2_PASSWORD || "";
  const admin3Password = process.env.INITIAL_ADMIN3_PASSWORD || "";

  const superAdminHash = await bcrypt.hash(superAdminPassword, 10);
  const admin2Hash = await bcrypt.hash(admin2Password, 10);
  const admin3Hash = await bcrypt.hash(admin3Password, 10);

  const adminUsers = [
    {
      name: "J N Patel",
      email: "jnpatel@patelsamaj.com",
      legacyEmails: ["superadmin@patelsamaj.com"],
      passwordHash: superAdminHash,
      role: "SUPER_ADMIN",
      canExport: true,
      phone: "+91 98250 12345",
      isActive: true,
    },
    {
      name: "Hareshbhai Ramani",
      email: "hareshbhai@patelsamaj.com",
      legacyEmails: ["admin2@patelsamaj.com"],
      passwordHash: admin2Hash,
      role: "VIEW_ONLY_ADMIN",
      canExport: false,
      phone: "+91 98251 67890",
      isActive: true,
    },
    {
      name: "Shaileshbhai Kathriya",
      email: "shaileshbhai@patelsamaj.com",
      legacyEmails: ["admin3@patelsamaj.com"],
      passwordHash: admin3Hash,
      role: "VIEW_ONLY_ADMIN",
      canExport: false,
      phone: "+91 98252 54321",
      isActive: true,
    },
  ];

  for (const u of adminUsers) {
    // Migrate legacy email if exists
    for (const legEmail of u.legacyEmails) {
      const legacyUser = await prisma.user.findUnique({ where: { email: legEmail } });
      const targetUser = await prisma.user.findUnique({ where: { email: u.email } });
      if (legacyUser && !targetUser) {
        await prisma.user.update({
          where: { id: legacyUser.id },
          data: { email: u.email },
        });
      }
    }

    await prisma.user.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        role: u.role,
        canExport: u.canExport,
        passwordHash: u.passwordHash,
        isActive: u.isActive,
      },
      create: {
        name: u.name,
        email: u.email,
        passwordHash: u.passwordHash,
        role: u.role,
        canExport: u.canExport,
        phone: u.phone,
        isActive: u.isActive,
      },
    });
  }

  // Remove any legacy admin emails
  await prisma.user.deleteMany({
    where: {
      email: {
        in: [
          "superadmin@patelsamaj.com",
          "admin2@patelsamaj.com",
          "admin3@patelsamaj.com",
          "manager@patelsamaj.com",
          "staff@patelsamaj.com",
        ],
      },
    },
  });

  console.log("✓ Admin accounts initialized with bcrypt hashing.");

  // 2. Multipurpose Hall configurable time slots
  const multipurposeSlots = JSON.stringify([
    {
      id: "WHOLE_DAY",
      name: "Whole Day",
      startTime: "06:00",
      endTime: "24:00",
      description: "6:00 AM to 12:00 Midnight",
    },
    {
      id: "MORNING",
      name: "Morning Slot",
      startTime: "06:00",
      endTime: "14:00",
      description: "6:00 AM to 2:00 PM",
    },
    {
      id: "AFTERNOON",
      name: "Afternoon Slot",
      startTime: "15:00",
      endTime: "24:00",
      description: "3:00 PM to 12:00 Midnight",
    },
  ]);

  // Actual Facility Inventory (8 Physical Facilities)
  const facilities = [
    {
      name: "Outside Party Plot",
      code: "PLOT-OUTSIDE",
      type: "PLOT",
      resourceGroup: "RESOURCE_PARTY_PLOT",
      capacity: 2500,
      floor: "Open Ground Lawn",
      description: "Grand open-air landscaped party plot for wedding celebrations and family functions with lawn lighting, stage setup, and catering area.",
      amenities: "Lawn Area, High Mast Lighting, Stage Setup Area, Separate Catering Entry, Water Points, Power Backup Generator",
      baseRent: 51000,
      weddingRent: 51000,
      familyRent: 21000,
      cautionDeposit: 25000,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Full Day / Event Date (Wedding & Family Functions)",
      bookingUnit: "ENTIRE_FACILITY",
      order: 1,
    },
    {
      name: "Multipurpose Hall",
      code: "HALL-MULTIPURPOSE",
      type: "HALL",
      resourceGroup: "RESOURCE_MULTIPURPOSE_HALL",
      capacity: 300,
      floor: "1st Floor",
      description: "Spacious air-conditioned multipurpose hall suitable for community gatherings, exhibitions, engagements, and meetings. Available in Whole Day, Morning, or Afternoon slots.",
      amenities: "Central Air Conditioning, Audio Sound System, Stage, 400 Chairs, Changing Rooms, Elevator Access",
      baseRent: 31000,
      cautionDeposit: 25000,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Configurable Slot (Whole Day, Morning 6AM-2PM, Afternoon 3PM-12AM)",
      availableSlots: multipurposeSlots,
      bookingUnit: "ENTIRE_FACILITY",
      order: 2,
    },
    {
      name: "Ground Floor Hall",
      code: "HALL-GROUND-FLOOR",
      type: "HALL",
      resourceGroup: "RESOURCE_HALL_GROUND",
      capacity: 1200,
      floor: "Ground Floor",
      description: "Independent multi-purpose ground floor community hall with direct entry and kitchen access.",
      amenities: "High Ceiling Fans, Attached Kitchen Facility, Handwash Area, Chairs, Easy Ground-Level Access",
      baseRent: 150000,
      weddingRent: 150000,
      familyRent: 100000,
      cautionDeposit: 25000,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Full Day / Slot Basis",
      bookingUnit: "ENTIRE_FACILITY",
      order: 3,
    },
    {
      name: "Dormitory — 28 Beds",
      code: "DORM-28-BEDS",
      type: "DORMITORY",
      resourceGroup: "RESOURCE_DORM_28",
      capacity: 28,
      floor: "3rd Floor",
      description: "Hygienic AC dormitory equipped with 28 individual beds and mattresses, personal lockers, and attached washrooms.",
      amenities: "28 Single Beds, Air Conditioning, Personal Lockers, Geysers & Hot Water, Filtered Water Cooler",
      baseRent: 11000,
      weddingRent: 0,
      familyRent: 0,
      cautionDeposit: 25000,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Per Night Stay (Check-in 11 AM / Check-out 10 AM)",
      bookingUnit: "PER_BED",
      order: 4,
    },
    {
      name: "Dormitory — 42 Beds",
      code: "DORM-42-BEDS",
      type: "DORMITORY",
      resourceGroup: "RESOURCE_DORM_42",
      capacity: 42,
      floor: "3rd Floor",
      description: "Spacious AC dormitory equipped with 42 individual beds and mattresses for outstation community guests and marriage parties.",
      amenities: "42 Single Beds, Air Conditioning, Individual Lockers, 8 Restrooms with Hot Water, RO Water",
      baseRent: 16000,
      weddingRent: 0,
      familyRent: 0,
      cautionDeposit: 25000,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Per Night Stay",
      bookingUnit: "PER_BED",
      order: 5,
    },
    {
      name: "AC Room — 8 Beds (Unit 1)",
      code: "ROOM-8BED-UNIT1",
      type: "ROOM",
      resourceGroup: "RESOURCE_ROOM_8BED_U1",
      capacity: 8,
      floor: "2nd Floor",
      description: "Unit 1: Fully air-conditioned family suite with 8 beds and attached private bathroom. Independent from Unit 2.",
      amenities: "8 Beds, Split AC, Attached Modern Bathroom with Geyser, Wardrobe, Intercom",
      baseRent: 3000,
      weddingRent: 0,
      familyRent: 0,
      cautionDeposit: 0,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Per Night Stay",
      bookingUnit: "ENTIRE_ROOM",
      order: 6,
    },
    {
      name: "AC Room — 6 Beds",
      code: "ROOM-6BED",
      type: "ROOM",
      resourceGroup: "RESOURCE_ROOM_6BED",
      capacity: 6,
      floor: "2nd Floor",
      description: "Fully air-conditioned family room with 6 beds and attached private bathroom.",
      amenities: "6 Beds, Split AC, Attached Bathroom, Wardrobe, Geyser",
      baseRent: 2500,
      weddingRent: 0,
      familyRent: 0,
      cautionDeposit: 0,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Per Night Stay",
      bookingUnit: "ENTIRE_ROOM",
      order: 7,
    },
    {
      name: "AC Room — 8 Beds (Unit 2)",
      code: "ROOM-8BED-UNIT2",
      type: "ROOM",
      resourceGroup: "RESOURCE_ROOM_8BED_U2",
      capacity: 8,
      floor: "2nd Floor",
      description: "Unit 2: Fully air-conditioned family suite with 8 beds and attached private bathroom. Independent physical room from Unit 1 with its own calendar.",
      amenities: "8 Beds, Split AC, Attached Modern Bathroom with Geyser, Wardrobe, Intercom",
      baseRent: 3000,
      weddingRent: 0,
      familyRent: 0,
      cautionDeposit: 0,
      cleaningCharge: 0,
      isRateConfigured: true,
      bookingDuration: "Per Night Stay",
      bookingUnit: "ENTIRE_ROOM",
      order: 8,
    },
  ];

  for (const f of facilities) {
    await prisma.facility.upsert({
      where: { code: f.code },
      update: {
        name: f.name,
        type: f.type,
        resourceGroup: f.resourceGroup,
        capacity: f.capacity,
        floor: f.floor,
        description: f.description,
        amenities: f.amenities,
        weddingRent: f.weddingRent,
        familyRent: f.familyRent,
        bookingDuration: f.bookingDuration,
        availableSlots: f.availableSlots,
        bookingUnit: f.bookingUnit,
        order: f.order,
      },
      create: f,
    });
  }
  console.log(`✓ ${facilities.length} Actual facilities upserted with physical resource grouping.`);

  // 3. Add-on Services (Cleaning & Waste Food Collection)
  const services = [
    {
      name: "Cleaning and food waste collection",
      code: "SERVICE_CLEANING_FOOD_WASTE",
      description: "Post-event deep cleaning of hall, dining premises, stages, and collection of leftover banquet food & kitchen organic waste per AMC norms.",
      price: 5000,
      isRateConfigured: true,
      isActive: true,
    },
    {
      name: "Cleaning Service",
      code: "SERVICE_CLEANING",
      description: "Post-event deep cleaning of hall, dining premises, stages, and waste disposal management by trust housekeeping team.",
      price: 2500,
      isRateConfigured: true,
      isActive: true,
    },
    {
      name: "Waste Food Collection Service",
      code: "SERVICE_WASTE_FOOD",
      description: "Hygienic collection and eco-friendly clearance of leftover banquet food and kitchen organic waste per AMC trust norms.",
      price: 2500,
      isRateConfigured: true,
      isActive: true,
    },
  ];

  for (const s of services) {
    await prisma.addonService.upsert({
      where: { code: s.code },
      update: {
        name: s.name,
        description: s.description,
        price: s.price,
        isRateConfigured: s.isRateConfigured,
      },
      create: s,
    });
  }
  console.log(`✓ ${services.length} Add-on Services upserted (Cleaning & Waste Food Collection).`);

  // 4. Discount Rules
  const discountRules = [
    {
      name: "Trustee Self - Family - 25%",
      code: "TRUSTEE_SF_1",
      percentage: 25.0,
      description: "Trustee self & family discount (25% off on facility rent charges).",
      isActive: true,
    },
    {
      name: "Room Donors - 10%",
      code: "ROOM_DONORS",
      percentage: 10.0,
      description: "Special recognition discount for Samaj Trust Room Donors (10% off on facility rent charges).",
      isActive: true,
    },
    {
      name: "Trustee Reference - 5%",
      code: "TRUSTEE_REF",
      percentage: 5.0,
      description: "Trustee reference discount (5% off on facility rent charges).",
      isActive: true,
    },
  ];

  for (const d of discountRules) {
    await prisma.discountRule.upsert({
      where: { code: d.code },
      update: {
        name: d.name,
        percentage: d.percentage,
        description: d.description,
      },
      create: d,
    });
  }
  console.log(`✓ ${discountRules.length} Discount Rules upserted (Trustee Opt 1: 25%, Trustee Opt 2: 5%, Room Donors: 10%).`);

  // 5. Update Trust Settings
  await prisma.trustSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      trustName: "Shree Saurashtra Patel Samaj, Nikol - Naroda",
      address: "Near Nikol Lake & Ring Road, Nikol - Naroda, Ahmedabad, Gujarat 382350",
      phone: "+91 79 2298 5600 / +91 98250 12345",
      email: "info@saurashtrapatelsamajnikol.org",
      officeHours: "8:30 AM - 1:00 PM & 3:30 PM - 8:00 PM (Monday to Sunday)",
      trustRegNo: "E/15894/Ahmedabad (Charity Commissioner)",
      gstNumber: "Pending Registration",
      rules: "1. Strictly Vegetarian Food (Pure Veg) & No Alcohol inside Samaj Premises.\n2. Music & DJ must stop by 10:00 PM per Ahmedabad Police guidelines.\n3. Cleanliness must be maintained; damages will be deducted from caution deposit.\n4. Original ID proof required at the time of key handover.",
    },
  });
  console.log("✓ Trust settings verified.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
