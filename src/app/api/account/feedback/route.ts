import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUserApi } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { logEvent } from "@/lib/services/accounts/auditService";
import { notifyFeedback } from "@/lib/services/notifications/notificationEvents";
import { handleApiError } from "@/lib/utils/apiError";

const bodySchema = z.object({ message: z.string().trim().min(1).max(2000) });

// Adviser note: a feedback box that goes to the Super admins. Kept in the audit log too,
// so it stays on record; at most 5 an hour per person.
export async function POST(req: NextRequest) {
  try {
    const user = await requireUserApi();
    const { message } = bodySchema.parse(await req.json());
    const recent = await prisma.auditLog.count({
      where: {
        action: "FEEDBACK_SENT",
        userId: user.id,
        timestamp: { gt: new Date(Date.now() - 60 * 60 * 1000) },
      },
    });
    if (recent >= 5) {
      return NextResponse.json(
        { error: "Thanks, that's plenty for now. Try again in an hour." },
        { status: 429 }
      );
    }
    await logEvent({
      userId: user.id,
      action: "FEEDBACK_SENT",
      entityType: "User",
      entityId: user.id,
      detail: { message },
    });
    await notifyFeedback(user.id, message);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
