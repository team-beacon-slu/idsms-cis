// Go-live item 5: disputes an intern filed on a deduction. New ones stopped (adviser note,
// Dec 2026: the adviser excuses or revokes directly); staff still answer the open ones by
// excusing the item, revoking the record (acceptOpenDisputes) or declining here with a note.
// Never deleted.
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logEvent } from "@/lib/services/accounts/auditService";
import { assertStaffFor, ConductStateError } from "@/lib/services/conduct/deductionService";
import { notifyDisputeResolved } from "@/lib/services/notifications/notificationEvents";

type ActingUser = { id: string; role: Role };

export const declineNoteSchema = z
  .string()
  .trim()
  .min(10, "Tell the intern why, in at least 10 characters")
  .max(500);

export async function declineDispute(
  id: string,
  note: unknown,
  actingUser: ActingUser,
  ip?: string | null
): Promise<void> {
  const resolutionNote = declineNoteSchema.parse(note);
  const dispute = await prisma.deductionDispute.findUniqueOrThrow({
    where: { id },
    select: { studentProfileId: true, itemType: true, itemKey: true },
  });
  await assertStaffFor(actingUser, dispute.studentProfileId);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.deductionDispute.updateMany({
      where: { id, resolvedAt: null },
      data: {
        resolvedAt: new Date(),
        resolvedById: actingUser.id,
        outcome: "DECLINED",
        resolutionNote,
      },
    });
    if (count === 0) throw new ConductStateError("This dispute was already answered");
    await logEvent(
      {
        userId: actingUser.id,
        action: "DEDUCTION_DISPUTE_DECLINED",
        entityType: "DeductionDispute",
        entityId: id,
        ipAddress: ip,
        detail: { note: resolutionNote },
      },
      tx
    );
  });
  const detail =
    dispute.itemType === "CONDUCT"
      ? "A conduct record"
      : dispute.itemType === "UNSUPPORTED_UT"
        ? `Undertime or absence on ${dispute.itemKey}`
        : `Weekly report for the week of ${dispute.itemKey}`;
  await notifyDisputeResolved(dispute.studentProfileId, detail, "DECLINED", resolutionNote);
}

export async function listDisputes(studentProfileId: string) {
  return prisma.deductionDispute.findMany({
    where: { studentProfileId },
    orderBy: { createdAt: "desc" },
  });
}
