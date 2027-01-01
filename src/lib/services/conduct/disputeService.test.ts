jest.mock("@/lib/services/notifications/notificationEvents", () => ({
  notifyDeductionDisputed: jest.fn(),
  notifyDisputeResolved: jest.fn(),
}));
jest.mock("@/lib/services/conduct/deductionService", () => {
  class ConductStateError extends Error {}
  return {
    ConductStateError,
    assertStaffFor: jest.fn(),
    listAutomaticItems: jest.fn(),
  };
});

import { Role } from "@prisma/client";
import { ZodError } from "zod";
import { prismaMock, resetPrismaMock } from "@/testUtils/prismaMock";
import {
  assertStaffFor,
  ConductStateError,
  listAutomaticItems,
} from "@/lib/services/conduct/deductionService";
import { notifyDisputeResolved } from "@/lib/services/notifications/notificationEvents";
import { declineDispute } from "@/lib/services/conduct/disputeService";

const faculty = { id: "faculty-1", role: Role.FACULTY_ADVISER };
const lateWeek = {
  itemType: "LATE_WWR",
  itemKey: "2026-10-05",
  date: new Date("2026-10-05T00:00:00Z"),
  detail: "Weekly report for Oct 5, 2026 submitted late",
  unjustified: false,
  excused: null,
};

beforeEach(() => {
  resetPrismaMock();
  jest.clearAllMocks();
  // The intern owns profile-1.
  prismaMock.studentProfile.findUnique.mockResolvedValue({
    userId: "student-1",
    classGroupId: "cg-1",
    semesterId: "s-1",
  } as never);
  jest.mocked(listAutomaticItems).mockResolvedValue([lateWeek] as never);
  prismaMock.deductionDispute.create.mockResolvedValue({ id: "dp-1" } as never);
});

describe("declineDispute", () => {
  beforeEach(() => {
    prismaMock.deductionDispute.findUniqueOrThrow.mockResolvedValue({
      studentProfileId: "profile-1",
      itemType: "LATE_WWR",
      itemKey: "2026-10-05",
    } as never);
    prismaMock.deductionDispute.updateMany.mockResolvedValue({ count: 1 } as never);
  });

  it("keeps the deduction with a note, guarded, audited, and tells the intern", async () => {
    await declineDispute("dp-1", "The portal log shows no upload that week", faculty);
    expect(assertStaffFor).toHaveBeenCalledWith(faculty, "profile-1");
    expect(prismaMock.deductionDispute.updateMany).toHaveBeenCalledWith({
      where: { id: "dp-1", resolvedAt: null },
      data: expect.objectContaining({
        outcome: "DECLINED",
        resolvedById: "faculty-1",
        resolutionNote: "The portal log shows no upload that week",
      }),
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "DEDUCTION_DISPUTE_DECLINED" }),
      })
    );
    expect(notifyDisputeResolved).toHaveBeenCalledWith(
      "profile-1",
      "Weekly report for the week of 2026-10-05",
      "DECLINED",
      "The portal log shows no upload that week"
    );
  });

  it("refuses a dispute already answered, and a missing note", async () => {
    prismaMock.deductionDispute.updateMany.mockResolvedValue({ count: 0 } as never);
    await expect(declineDispute("dp-1", "Already looked at this", faculty)).rejects.toThrow(
      ConductStateError
    );
    await expect(declineDispute("dp-1", "", faculty)).rejects.toThrow(ZodError);
    expect(notifyDisputeResolved).not.toHaveBeenCalled();
  });
});
