import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized. Private admin system." }, { status: 401 });
    }

    const services = await prisma.addonService.findMany({
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json(
      { services },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  } catch (error: any) {
    console.error("Services GET error:", error);
    return NextResponse.json({ error: "Failed to fetch services" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can configure additional services." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { id, name, description, price, isRateConfigured, isActive } = body;

    if (!id) {
      return NextResponse.json({ error: "Service ID required" }, { status: 400 });
    }

    const updated = await prisma.addonService.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(price !== undefined && {
          price: Number(price),
          isRateConfigured: Number(price) > 0,
        }),
        ...(isRateConfigured !== undefined && { isRateConfigured }),
        ...(isActive !== undefined && { isActive }),
      },
    });

    // Record activity
    try {
      await prisma.activityLog.create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "UPDATE_SERVICE",
          details: `Updated service ${updated.name} (Rate: ₹${updated.price})`,
          recordId: updated.id,
          recordType: "SERVICE",
        },
      });
    } catch (logErr) {
      console.error("Activity log error:", logErr);
    }

    return NextResponse.json({ success: true, service: updated });
  } catch (error: any) {
    console.error("Service PUT error:", error);
    return NextResponse.json({ error: error.message || "Failed to update service" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can create additional services." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { name, code, description, price, isActive } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Service name is required" }, { status: 400 });
    }

    const parsedPrice = Number(price) || 0;
    if (parsedPrice < 0) {
      return NextResponse.json({ error: "Price cannot be negative" }, { status: 400 });
    }

    // Generate or sanitize code
    let finalCode = (code || `SERVICE_${name}`)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");

    if (!finalCode.startsWith("SERVICE_")) {
      finalCode = `SERVICE_${finalCode}`;
    }

    // Check code/name uniqueness
    const existing = await prisma.addonService.findFirst({
      where: {
        OR: [{ code: finalCode }, { name: name.trim() }],
      },
    });

    if (existing) {
      if (existing.name.toLowerCase() === name.trim().toLowerCase()) {
        return NextResponse.json({ error: `Service with name '${name.trim()}' already exists.` }, { status: 400 });
      }
      finalCode = `${finalCode}_${Math.floor(100 + Math.random() * 900)}`;
    }

    const newService = await prisma.addonService.create({
      data: {
        code: finalCode,
        name: name.trim(),
        price: parsedPrice,
        isRateConfigured: parsedPrice > 0,
        description: description?.trim() || null,
        isActive: isActive !== false,
      },
    });

    // Record activity
    try {
      await prisma.activityLog.create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "CREATE_SERVICE",
          details: `Created new service ${newService.name} (Code: ${newService.code}, Rate: ₹${newService.price})`,
          recordId: newService.id,
          recordType: "SERVICE",
        },
      });
    } catch (logErr) {
      console.error("Activity log error:", logErr);
    }

    return NextResponse.json({ success: true, service: newService }, { status: 201 });
  } catch (error: any) {
    console.error("Service POST error:", error);
    return NextResponse.json({ error: error.message || "Failed to create service" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only the Super Admin can delete services." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");

    if (!id) {
      try {
        const body = await req.json();
        id = body?.id;
      } catch {
        // no body
      }
    }

    if (!id) {
      return NextResponse.json({ error: "Service ID is required" }, { status: 400 });
    }

    const target = await prisma.addonService.findUnique({
      where: { id },
    });

    if (!target) {
      return NextResponse.json({ error: "Service not found" }, { status: 404 });
    }

    await prisma.addonService.delete({
      where: { id },
    });

    // Record activity
    try {
      await prisma.activityLog.create({
        data: {
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          action: "DELETE_SERVICE",
          details: `Deleted add-on service ${target.name} (${target.code}, Rate: ₹${target.price})`,
          recordId: target.id,
          recordType: "SERVICE",
        },
      });
    } catch (logErr) {
      console.error("Activity log error:", logErr);
    }

    return NextResponse.json({ success: true, message: "Service deleted successfully" });
  } catch (error: any) {
    console.error("Service DELETE error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete service" }, { status: 500 });
  }
}

