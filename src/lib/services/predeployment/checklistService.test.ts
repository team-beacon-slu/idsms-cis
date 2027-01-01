import { prismaMock, resetPrismaMock } from "@/testUtils/prismaMock";
import {
  ChecklistRequirementType,
  ChecklistStatus,
  MoaStatus,
  Role,
  WorkPlanStatus,
} from "@prisma/client";
import {
  ChecklistGateError,
  DEFAULT_REQUIRED_CHECKLIST,
  checklistRequirements,
  getChecklistProgress,
  bulkApproveChecklistItems,
  isEndorsementGateSatisfied,
  markChecklistItemUploaded,
  reviewChecklistItem,
  setRequiredChecklistTypes,
  setStartBeforeMoa,
} from "@/lib/services/predeployment/checklistService";
import { ForbiddenError } from "@/lib/services/accounts/userService";

// DEPARTMENT_COORDINATOR/SUPER_ADMIN skip assertCanAccessStudent's profile
// lookup entirely (see userService.test.ts), which keeps these tests focused
// on checklistService's own logic rather than re-deriving that ownership check.
const staffUser = { id: "coordinator-1", role: Role.DEPARTMENT_COORDINATOR };

function baseItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "item-1",
    studentProfileId: "profile-1",
    requirementType: ChecklistRequirementType.MEDICAL_CERTIFICATE,
    customRequirementId: null,
    status: ChecklistStatus.PENDING,
    filePath: null,
    reviewerId: null,
    reviewDate: null,
    comments: null,
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  prismaMock.checklistCustomRequirement.findMany.mockResolvedValue([]);
});

const NINE = DEFAULT_REQUIRED_CHECKLIST;
const local = { company: { isForeign: false }, classGroup: { classType: "Regular" } };
function profile(over: Record<string, unknown> = {}) {
  prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({
    startBeforeMoaAllowed: false,
    startBeforeMoaReason: null,
    ...local,
    ...over,
  } as never);
}
const rows = (
  types: ChecklistRequirementType[],
  status: ChecklistStatus = ChecklistStatus.APPROVED
) => types.map((requirementType, i) => baseItem({ id: `item-${i}`, requirementType, status }));

describe("checklistRequirements", () => {
  const ctx = {
    isForeignCompany: false,
    isPartnerCompany: false,
    classType: "Regular",
    startBeforeMoaAllowed: false,
  };

  it("hides the conditional items when they don't apply", () => {
    const { applicable, gate } = checklistRequirements(NINE, ctx);
    expect(applicable.has(ChecklistRequirementType.PROOF_OF_CORPORATE_LEGITIMACY)).toBe(false);
    expect(applicable.has(ChecklistRequirementType.INTERNSHIP_AGREEMENT)).toBe(false);
    expect(gate.size).toBe(9);
  });

  it("asks a non-partner abroad for proof of legitimacy instead of DTI/SEC; irregulars sign the agreement", () => {
    const { applicable, gate } = checklistRequirements(NINE, {
      ...ctx,
      isForeignCompany: true,
      classType: "Irregular",
    });
    expect(applicable.has(ChecklistRequirementType.PROOF_OF_CORPORATE_LEGITIMACY)).toBe(true);
    expect(applicable.has(ChecklistRequirementType.GOVERNMENT_COMPANY_PERMIT)).toBe(false);
    expect(gate.has(ChecklistRequirementType.GOVERNMENT_COMPANY_PERMIT)).toBe(false);
    expect(applicable.has(ChecklistRequirementType.INTERNSHIP_AGREEMENT)).toBe(true);
  });

  it("needs neither DTI/SEC nor proof of legitimacy for a partner HTE (active MOA)", () => {
    for (const isForeignCompany of [false, true]) {
      const { applicable, gate } = checklistRequirements(NINE, {
        ...ctx,
        isForeignCompany,
        isPartnerCompany: true,
      });
      expect(applicable.has(ChecklistRequirementType.GOVERNMENT_COMPANY_PERMIT)).toBe(false);
      expect(applicable.has(ChecklistRequirementType.PROOF_OF_CORPORATE_LEGITIMACY)).toBe(false);
      expect(gate.has(ChecklistRequirementType.WORK_PLAN)).toBe(true); // always required
      expect(gate.size).toBe(8);
    }
  });

  it("takes the MOA out of the gate when the intern may start before MOA approval", () => {
    const { applicable, gate } = checklistRequirements(NINE, {
      ...ctx,
      startBeforeMoaAllowed: true,
    });
    expect(applicable.has(ChecklistRequirementType.MOA)).toBe(true);
    expect(gate.has(ChecklistRequirementType.MOA)).toBe(false);
  });

  it("gates only what the Super Admin marked required", () => {
    const { gate } = checklistRequirements([ChecklistRequirementType.MEDICAL_CERTIFICATE], ctx);
    expect([...gate]).toEqual([ChecklistRequirementType.MEDICAL_CERTIFICATE]);
  });
});

describe("isEndorsementGateSatisfied", () => {
  it("is true when every required item is approved (default: the original nine)", async () => {
    profile();
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(rows(NINE) as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(true);
  });

  it("is false when a required item has no row yet", async () => {
    profile();
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(rows(NINE.slice(1)) as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(false);
  });

  it("is false when a required item is not approved", async () => {
    profile();
    const items = rows(NINE);
    items[0] = { ...items[0], status: ChecklistStatus.PENDING };
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(items as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(false);
  });

  it("ignores the MOA for an intern allowed to start before MOA approval", async () => {
    profile({ startBeforeMoaAllowed: true });
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(
      rows(NINE.filter((t) => t !== ChecklistRequirementType.MOA)) as never
    );
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(true);
  });

  it("uses the Super Admin's list when one is saved", async () => {
    profile();
    prismaMock.systemConfig.findUnique.mockResolvedValue({
      configValue: [ChecklistRequirementType.MEDICAL_CERTIFICATE],
    } as never);
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(
      rows([ChecklistRequirementType.MEDICAL_CERTIFICATE]) as never
    );
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(true);
  });
});

describe("getChecklistProgress", () => {
  it("counts required items and marks the rest optional", async () => {
    profile();
    prismaMock.systemConfig.findUnique.mockResolvedValue({
      configValue: NINE.filter((t) => t !== ChecklistRequirementType.COMPANY_REPLY_FORM),
    } as never);
    const items = rows(NINE, ChecklistStatus.PENDING).map((r, i) =>
      i < 3 ? { ...r, status: ChecklistStatus.APPROVED } : r
    );
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(items as never);

    const progress = await getChecklistProgress("profile-1");

    expect(progress).toMatchObject({ total: 8, gateSatisfied: false });
    expect(
      progress.items.find((i) => i.requirementType === ChecklistRequirementType.COMPANY_REPLY_FORM)
        ?.required
    ).toBe(false);
  });

  it("hides items that don't apply and still counts required ones with no rows", async () => {
    profile();
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(
      rows([ChecklistRequirementType.PROOF_OF_CORPORATE_LEGITIMACY]) as never
    );
    const progress = await getChecklistProgress("profile-1");
    expect(progress.items).toEqual([]);
    expect(progress).toMatchObject({ approvedCount: 0, total: 9, percentage: 0 });
  });
});

describe("custom requirements in the gate (033)", () => {
  const custom = (over: Record<string, unknown> = {}) => ({
    id: "custom-1",
    programs: [],
    required: true,
    active: true,
    ...over,
  });
  const customRow = (status: ChecklistStatus, over: Record<string, unknown> = {}) =>
    baseItem({
      id: "item-c",
      requirementType: ChecklistRequirementType.CUSTOM,
      customRequirementId: "custom-1",
      status,
      customRequirement: { name: "Vaccination card", description: null, active: true },
      ...over,
    });

  it("holds the letter until an active required custom item for the program is approved", async () => {
    profile({ program: "BSIT" });
    prismaMock.checklistCustomRequirement.findMany.mockResolvedValue([custom()] as never);
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue([
      ...rows(NINE),
      customRow(ChecklistStatus.PENDING),
    ] as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(false);

    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue([
      ...rows(NINE),
      customRow(ChecklistStatus.APPROVED),
    ] as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(true);
  });

  it("ignores a custom requirement for another program, or an optional one", async () => {
    profile({ program: "BSIT" });
    prismaMock.checklistCustomRequirement.findMany.mockResolvedValue([
      custom({ programs: ["BSCS"] }),
      custom({ id: "custom-2", required: false }),
    ] as never);
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue(rows(NINE) as never);
    expect(await isEndorsementGateSatisfied("profile-1")).toBe(true);
  });

  it("counts it in progress, and keeps a retired one visible but not required", async () => {
    profile({ program: "BSIT" });
    prismaMock.checklistCustomRequirement.findMany.mockResolvedValue([custom()] as never);
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue([
      customRow(ChecklistStatus.PENDING),
      customRow(ChecklistStatus.APPROVED, {
        id: "item-r",
        customRequirementId: "custom-old",
        customRequirement: { name: "Old form", description: null, active: false },
      }),
    ] as never);

    const progress = await getChecklistProgress("profile-1");

    expect(progress.total).toBe(10);
    expect(progress.items.map((i) => [i.id, i.required])).toEqual([
      ["item-c", true],
      ["item-r", false],
    ]);
  });
});

describe("settings", () => {
  it("saves the required list and audits it", async () => {
    await setRequiredChecklistTypes(
      [
        ChecklistRequirementType.MOA,
        ChecklistRequirementType.MOA,
        ChecklistRequirementType.WORK_PLAN,
      ],
      "admin-1"
    );
    expect(prismaMock.systemConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ configValue: ["MOA", "WORK_PLAN"] }),
      })
    );
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "CHECKLIST_REQUIRED_ITEMS_UPDATED" }),
      })
    );
  });

  it("rejects an unknown item", async () => {
    await expect(setRequiredChecklistTypes(["NOT_A_THING"], "admin-1")).rejects.toThrow();
  });

  it("requires a reason to allow starting before MOA approval, and logs who did it", async () => {
    await expect(
      setStartBeforeMoa("profile-1", { allowed: true, reason: "" }, staffUser)
    ).rejects.toThrow();
    await setStartBeforeMoa(
      "profile-1",
      { allowed: true, reason: "MOA signed by the HTE, awaiting notarization" },
      staffUser
    );
    expect(prismaMock.studentProfile.update).toHaveBeenCalledWith({
      where: { id: "profile-1" },
      data: expect.objectContaining({
        startBeforeMoaAllowed: true,
        startBeforeMoaBy: "coordinator-1",
      }),
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "START_BEFORE_MOA_ALLOWED" }),
      })
    );
  });

  it("revokes the exception, clearing the reason, and logs who did it", async () => {
    await setStartBeforeMoa("profile-1", { allowed: false }, staffUser);
    expect(prismaMock.studentProfile.update).toHaveBeenCalledWith({
      where: { id: "profile-1" },
      data: expect.objectContaining({
        startBeforeMoaAllowed: false,
        startBeforeMoaReason: null,
        startBeforeMoaBy: "coordinator-1",
      }),
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "START_BEFORE_MOA_REVOKED" }),
      })
    );
  });

  it("does not let a student change it", async () => {
    await expect(
      setStartBeforeMoa("profile-1", { allowed: false }, { id: "s-1", role: Role.STUDENT_INTERN })
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("markChecklistItemUploaded (027)", () => {
  const intern = { id: "student-1", role: Role.STUDENT_INTERN };
  const own = () =>
    prismaMock.studentProfile.findUnique.mockResolvedValue({
      userId: "student-1",
      classGroupId: "cg-1",
      semesterId: "sem-1",
    } as never);

  it("marks the intern's own returned item uploaded and back to Pending", async () => {
    own();
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
      baseItem({ status: ChecklistStatus.RETURNED }) as never
    );
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(baseItem() as never);

    await markChecklistItemUploaded("item-1", intern);
    expect(prismaMock.preDeploymentChecklistItem.update).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { status: ChecklistStatus.PENDING, uploadedAt: expect.any(Date) },
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "CHECKLIST_ITEM_UPLOADED" }),
      })
    );
  });

  it("refuses staff, another intern's item, and an approved item", async () => {
    await expect(markChecklistItemUploaded("item-1", staffUser)).rejects.toThrow(ForbiddenError);

    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(baseItem() as never);
    prismaMock.studentProfile.findUnique.mockResolvedValue({ userId: "someone-else" } as never);
    await expect(markChecklistItemUploaded("item-1", intern)).rejects.toThrow(ForbiddenError);

    own();
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
      baseItem({ status: ChecklistStatus.APPROVED }) as never
    );
    await expect(markChecklistItemUploaded("item-1", intern)).rejects.toThrow(ChecklistGateError);
    expect(prismaMock.preDeploymentChecklistItem.update).not.toHaveBeenCalled();
  });
});

describe("bulkApproveChecklistItems", () => {
  it("approves each item through the same gates and reports the refused ones", async () => {
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow
      .mockResolvedValueOnce(baseItem({ id: "a" }) as never)
      .mockResolvedValueOnce(
        baseItem({ id: "b", requirementType: ChecklistRequirementType.WORK_PLAN }) as never
      );
    prismaMock.workPlan.findFirst.mockResolvedValue(null); // b's work plan isn't approved
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
      baseItem({ id: "a", status: ChecklistStatus.APPROVED }) as never
    );
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue([
      { id: "a" },
      { id: "b" },
    ] as never);

    const result = await bulkApproveChecklistItems(["a", "b"], staffUser);
    expect(result.approved).toEqual([{ id: "a", studentProfileId: "profile-1" }]);
    expect(result.failed).toEqual([
      { id: "b", error: "The student's work plan is not yet approved" },
    ]);
    expect(prismaMock.preDeploymentChecklistItem.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ uploadedAt: null }) })
    );
  });

  it("never approves a returned (or already approved) item in bulk, keeping its note", async () => {
    prismaMock.preDeploymentChecklistItem.findMany.mockResolvedValue([] as never); // none pending
    const result = await bulkApproveChecklistItems(["returned-1"], staffUser);
    expect(result.approved).toEqual([]);
    expect(result.failed).toEqual([
      { id: "returned-1", error: "Only items waiting for review can be approved together" },
    ]);
    expect(prismaMock.preDeploymentChecklistItem.update).not.toHaveBeenCalled();
  });
});

describe("reviewChecklistItem", () => {
  it("blocks a student from reviewing at all, before any lookup", async () => {
    await expect(
      reviewChecklistItem("item-1", "APPROVE", undefined, {
        id: "student-1",
        role: Role.STUDENT_INTERN,
      })
    ).rejects.toThrow(ForbiddenError);
    expect(prismaMock.preDeploymentChecklistItem.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("allows RETURN on an ungated item type without checking any underlying record", async () => {
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(baseItem() as never);
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
      baseItem({ status: ChecklistStatus.RETURNED }) as never
    );

    const result = await reviewChecklistItem("item-1", "RETURN", "needs fixing", staffUser);

    expect(result.status).toBe(ChecklistStatus.RETURNED);
    expect(prismaMock.workPlan.findFirst).not.toHaveBeenCalled();
  });

  it("allows RETURN on the WORK_PLAN item even when no work plan exists (never gated)", async () => {
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
      baseItem({ requirementType: ChecklistRequirementType.WORK_PLAN }) as never
    );
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(baseItem() as never);

    await expect(
      reviewChecklistItem("item-1", "RETURN", undefined, staffUser)
    ).resolves.toBeDefined();
    expect(prismaMock.workPlan.findFirst).not.toHaveBeenCalled();
  });

  it("approves an ungated item type without consulting WorkPlan or MoaRecord", async () => {
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(baseItem() as never);
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
      baseItem({ status: ChecklistStatus.APPROVED }) as never
    );

    const result = await reviewChecklistItem("item-1", "APPROVE", undefined, staffUser);

    expect(result.status).toBe(ChecklistStatus.APPROVED);
    expect(prismaMock.workPlan.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.studentProfile.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("approves an item that has no stored file (D7: documents live in Google Classroom)", async () => {
    prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
      baseItem({ filePath: null }) as never
    );
    prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
      baseItem({ status: ChecklistStatus.APPROVED }) as never
    );

    await expect(
      reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)
    ).resolves.toMatchObject({ status: ChecklistStatus.APPROVED });
  });

  describe("item 8 (WORK_PLAN) approve gate", () => {
    const workPlanItem = baseItem({ requirementType: ChecklistRequirementType.WORK_PLAN });

    it("blocks approval when there is no work plan at all", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
        workPlanItem as never
      );
      prismaMock.workPlan.findFirst.mockResolvedValue(null);

      await expect(reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)).rejects.toThrow(
        ChecklistGateError
      );
    });

    it("blocks approval when the latest work plan is not APPROVED", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
        workPlanItem as never
      );
      prismaMock.workPlan.findFirst.mockResolvedValue({
        status: WorkPlanStatus.SUBMITTED,
      } as never);

      await expect(reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)).rejects.toThrow(
        ChecklistGateError
      );
    });

    it("allows approval once the latest work plan is APPROVED", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(
        workPlanItem as never
      );
      prismaMock.workPlan.findFirst.mockResolvedValue({ status: WorkPlanStatus.APPROVED } as never);
      prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
        baseItem({ status: ChecklistStatus.APPROVED }) as never
      );

      await expect(
        reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)
      ).resolves.toMatchObject({ status: ChecklistStatus.APPROVED });
    });
  });

  describe("item 9 (MOA) approve gate", () => {
    const moaItem = baseItem({ requirementType: ChecklistRequirementType.MOA });

    it("blocks approval when the student has no company on file", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(moaItem as never);
      prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({
        companyId: null,
        program: "BSIT",
      } as never);

      await expect(reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)).rejects.toThrow(
        ChecklistGateError
      );
      expect(prismaMock.moaRecord.findFirst).not.toHaveBeenCalled();
    });

    it("blocks approval when no MOA record covers the student's program", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(moaItem as never);
      prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({
        companyId: "company-1",
        program: "BSIT",
      } as never);
      prismaMock.moaRecord.findFirst.mockResolvedValue(null);

      await expect(reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)).rejects.toThrow(
        ChecklistGateError
      );
    });

    it("allows approval once an APPROVED_ACTIVE MOA covers the student's program", async () => {
      prismaMock.preDeploymentChecklistItem.findUniqueOrThrow.mockResolvedValue(moaItem as never);
      prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({
        companyId: "company-1",
        program: "BSIT",
      } as never);
      prismaMock.moaRecord.findFirst.mockResolvedValue({
        status: MoaStatus.APPROVED_ACTIVE,
      } as never);
      prismaMock.preDeploymentChecklistItem.update.mockResolvedValue(
        baseItem({ status: ChecklistStatus.APPROVED }) as never
      );

      await expect(
        reviewChecklistItem("item-1", "APPROVE", undefined, staffUser)
      ).resolves.toMatchObject({ status: ChecklistStatus.APPROVED });
      expect(prismaMock.moaRecord.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            companyId: "company-1",
            // A still-valid agreement: active or marked expiring, and not past its end date.
            status: { in: [MoaStatus.APPROVED_ACTIVE, MoaStatus.EXPIRING] },
            validTo: { gte: expect.any(Date) },
            programsCovered: { has: "BSIT" },
          }),
        })
      );
    });
  });
});

describe("isPartner (audit: an expired MOA is no partner)", () => {
  const { isPartner } = jest.requireActual("@/lib/services/predeployment/checklistService");
  const now = new Date("2027-01-01T08:00:00Z");
  it("counts a signed MOA only until its end date", () => {
    expect(isPartner({ moaRecords: [{ validTo: new Date("2027-01-01T00:00:00Z") }] }, now)).toBe(
      true
    );
    expect(isPartner({ moaRecords: [{ validTo: new Date("2026-12-31T00:00:00Z") }] }, now)).toBe(
      false
    );
    expect(isPartner({ moaRecords: [] }, now)).toBe(false);
    expect(isPartner(null, now)).toBe(false);
  });
});
