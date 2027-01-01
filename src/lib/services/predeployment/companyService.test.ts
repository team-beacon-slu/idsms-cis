import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prismaMock, resetPrismaMock } from "@/testUtils/prismaMock";
import { MoaStatus, Role } from "@prisma/client";
import {
  CompanyStateError,
  InvalidMoaTransitionError,
  createCompany,
  findSimilarCompanies,
  joinCompany,
  listDuplicateCompanyGroups,
  mergeCompanies,
  normalizeCompanyName,
  NAME_NOISE,
  createMoaRecord,
  getCompany,
  getExpiringMoaRecords,
  listCompanies,
  listMoaRecordsForCompany,
  setCompanyVerified,
  updateCompany,
  updateMoaRecordStatus,
  addCompanySupervisor,
  removeCompanySupervisor,
} from "@/lib/services/predeployment/companyService";
import { updateCompanySchema } from "@/lib/validators/company";

beforeEach(() => {
  resetPrismaMock();
});

describe("createCompany", () => {
  it("refuses an intern: they pick a registered company (adviser note)", async () => {
    await expect(
      createCompany(
        {
          name: "Acme",
          address: "123 St",
          workModality: "ON_SITE",
          supervisorName: "Jane",
          supervisorContact: "jane@acme.test",
        },
        { id: "student-1", role: Role.STUDENT_INTERN }
      )
    ).rejects.toThrow(/Ask your internship coordinator/);
    expect(prismaMock.company.create).not.toHaveBeenCalled();
  });

  it("links a staff-supplied studentProfileId after an ownership check", async () => {
    prismaMock.studentProfile.findUnique.mockResolvedValue({
      userId: "student-owner",
      classGroupId: "class-1",
      semesterId: "semester-1",
    } as never);
    prismaMock.company.create.mockResolvedValue({ id: "company-1" } as never);

    await createCompany(
      {
        name: "Acme",
        address: "123 St",
        workModality: "ON_SITE",
        supervisorName: "Jane",
        supervisorContact: "jane@acme.test",
        linkToStudentProfileId: "profile-1",
      },
      { id: "coordinator-1", role: Role.DEPARTMENT_COORDINATOR }
    );

    expect(prismaMock.studentProfile.update).toHaveBeenCalledWith({
      where: { id: "profile-1" },
      data: { companyId: "company-1", positionTitle: undefined },
    });
  });

  it("saves the contact person apart from the supervisor and logs COMPANY_CREATED", async () => {
    prismaMock.company.create.mockResolvedValue({ id: "company-1" } as never);

    await createCompany(
      {
        name: "Acme",
        address: "123 St",
        workModality: "ON_SITE",
        supervisorName: "Jane",
        supervisorContact: "jane@acme.test",
        contactName: "Ana Cruz",
      },
      { id: "admin-1", role: Role.SUPER_ADMIN }
    );

    expect(prismaMock.company.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ supervisorName: "Jane", contactName: "Ana Cruz" }),
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "COMPANY_CREATED", entityId: "company-1" }),
      })
    );
  });
});

describe("updateCompany", () => {
  it("updates the given fields and logs COMPANY_UPDATED", async () => {
    prismaMock.company.findUnique.mockResolvedValue({
      id: "company-1",
      name: "Old name",
      address: "Baguio",
    } as never);
    prismaMock.company.update.mockResolvedValue({ id: "company-1", name: "New name" } as never);

    const result = await updateCompany(
      "company-1",
      { name: "New name", address: "Baguio", supervisorContact: "0917 000 0000" },
      "admin-1"
    );

    expect(result.name).toBe("New name");
    // Only what changed is logged, with its old value.
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "COMPANY_UPDATED",
          detail: {
            name: { from: "Old name", to: "New name" },
            supervisorContact: { changed: true },
          },
        }),
      })
    );
  });
});

describe("setCompanyVerified", () => {
  it("logs COMPANY_VERIFIED when verifying", async () => {
    prismaMock.company.update.mockResolvedValue({ id: "company-1", isVerified: true } as never);

    await setCompanyVerified("company-1", true, "admin-1");

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "COMPANY_VERIFIED" }) })
    );
  });

  it("logs COMPANY_UNVERIFIED when unverifying", async () => {
    prismaMock.company.update.mockResolvedValue({ id: "company-1", isVerified: false } as never);

    await setCompanyVerified("company-1", false, "admin-1");

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "COMPANY_UNVERIFIED" }) })
    );
  });
});

describe("listCompanies", () => {
  it("excludes soft-deleted companies and applies no search filter by default", async () => {
    prismaMock.company.findMany.mockResolvedValue([]);

    await listCompanies();

    expect(prismaMock.company.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null } })
    );
  });

  it("applies a case-insensitive name search when provided", async () => {
    prismaMock.company.findMany.mockResolvedValue([]);

    await listCompanies({ search: "acme" });

    expect(prismaMock.company.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null, name: { contains: "acme", mode: "insensitive" } },
      })
    );
  });
});

describe("getCompany", () => {
  it("returns the company by id", async () => {
    prismaMock.company.findUnique.mockResolvedValue({ id: "company-1" } as never);

    const result = await getCompany("company-1");

    expect(result?.id).toBe("company-1");
  });
});

describe("createMoaRecord", () => {
  it("passes an explicit id through when supplied (upload-then-create path)", async () => {
    prismaMock.moaRecord.create.mockResolvedValue({ id: "moa-1" } as never);

    await createMoaRecord(
      {
        id: "moa-1",
        companyId: "company-1",
        documentPath: "company-1/moa-1.pdf",
        validFrom: new Date("2026-01-01"),
        validTo: new Date("2027-01-01"),
        programsCovered: ["BSIT"],
      },
      "faculty-1"
    );

    expect(prismaMock.moaRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: "moa-1" }) })
    );
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "MOA_CREATED" }) })
    );
  });
});

describe("updateMoaRecordStatus", () => {
  it("allows a transition on the allow-list", async () => {
    prismaMock.moaRecord.findUniqueOrThrow.mockResolvedValue({
      id: "moa-1",
      status: MoaStatus.DRAFTING,
    } as never);
    prismaMock.moaRecord.update.mockResolvedValue({
      id: "moa-1",
      status: MoaStatus.PENDING,
    } as never);

    const result = await updateMoaRecordStatus("moa-1", MoaStatus.PENDING, "faculty-1");

    expect(result.status).toBe(MoaStatus.PENDING);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "MOA_STATUS_CHANGED",
          detail: { from: MoaStatus.DRAFTING, to: MoaStatus.PENDING },
        }),
      })
    );
  });

  it("rejects a transition that skips lifecycle stages", async () => {
    prismaMock.moaRecord.findUniqueOrThrow.mockResolvedValue({
      id: "moa-1",
      status: MoaStatus.DRAFTING,
    } as never);

    await expect(
      updateMoaRecordStatus("moa-1", MoaStatus.APPROVED_ACTIVE, "faculty-1")
    ).rejects.toThrow(InvalidMoaTransitionError);
    expect(prismaMock.moaRecord.update).not.toHaveBeenCalled();
  });

  it("sends it back to the company from SLU review, with the remarks on the change", async () => {
    prismaMock.moaRecord.findUniqueOrThrow.mockResolvedValue({
      id: "moa-1",
      status: MoaStatus.FOR_UNIVERSITY_REVIEW,
    } as never);
    prismaMock.moaRecord.update.mockResolvedValue({ id: "moa-1" } as never);

    await updateMoaRecordStatus(
      "moa-1",
      MoaStatus.FOR_HTE_REVIEW,
      "coord-1",
      null,
      "Clause 4 needs the HTE's seal"
    );

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          detail: {
            from: MoaStatus.FOR_UNIVERSITY_REVIEW,
            to: MoaStatus.FOR_HTE_REVIEW,
            remarks: "Clause 4 needs the HTE's seal",
          },
        }),
      })
    );
  });

  it("rejects any transition out of the terminal ARCHIVED state", async () => {
    prismaMock.moaRecord.findUniqueOrThrow.mockResolvedValue({
      id: "moa-1",
      status: MoaStatus.ARCHIVED,
    } as never);

    await expect(
      updateMoaRecordStatus("moa-1", MoaStatus.APPROVED_ACTIVE, "faculty-1")
    ).rejects.toThrow(InvalidMoaTransitionError);
  });
});

describe("listMoaRecordsForCompany", () => {
  it("orders by validTo descending", async () => {
    prismaMock.moaRecord.findMany.mockResolvedValue([]);

    await listMoaRecordsForCompany("company-1");

    expect(prismaMock.moaRecord.findMany).toHaveBeenCalledWith({
      where: { companyId: "company-1" },
      orderBy: { validTo: "desc" },
    });
  });
});

describe("getExpiringMoaRecords", () => {
  it("returns active or expiring MOAs that end between now and the window, not ones already past", async () => {
    prismaMock.moaRecord.findMany.mockResolvedValue([]);

    await getExpiringMoaRecords(30);

    expect(prismaMock.moaRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: [MoaStatus.APPROVED_ACTIVE, MoaStatus.EXPIRING] },
          validTo: { gte: expect.any(Date), lte: expect.any(Date) },
        }),
      })
    );
  });
});

describe("company duplicates (FR-MOA-02)", () => {
  it("normalizes case, punctuation and company suffixes", () => {
    expect(normalizeCompanyName("Accenture Inc.")).toBe("accenture");
    expect(normalizeCompanyName("ACCENTURE PH")).toBe("accenture");
    expect(normalizeCompanyName("The Acme Co., Ltd")).toBe("acme");
  });

  it("keeps the database's company_name_key word list in step with the app's", () => {
    const sql = readFileSync(
      join(process.cwd(), "prisma/migrations_manual/026_company_name_trigram.sql"),
      "utf8"
    );
    const list = sql.match(/not in \(([^)]*)\)/)?.[1] ?? "";
    const words = [...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(words.sort()).toEqual([...NAME_NOISE].sort());
  });

  it("asks the database for similar names, with the normalized name", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ id: "c1", name: "Accenture Inc.", address: null }]);
    const result = await findSimilarCompanies("Accenture PH");
    expect(result.map((c) => c.id)).toEqual(["c1"]);
    expect(prismaMock.$queryRaw.mock.calls[0]).toContain("accenture");
  });

  it("does not search on one or two letters", async () => {
    await expect(findSimilarCompanies("Ac")).resolves.toEqual([]);
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it("still searches a short company key such as HP Inc", async () => {
    prismaMock.$queryRaw.mockResolvedValue([]);
    await findSimilarCompanies("HP Inc");
    expect(prismaMock.$queryRaw.mock.calls[0]).toContain("hp");
  });

  it("joins linked duplicate pairs into one group", async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      { a: "c1", b: "c3" },
      { a: "c3", b: "c4" },
    ]);
    prismaMock.company.findMany.mockResolvedValue([
      { id: "c1", name: "Accenture Inc." },
      { id: "c3", name: "ACCENTURE PH" },
      { id: "c4", name: "Acenture" },
    ] as never);
    const groups = await listDuplicateCompanyGroups();
    expect(groups.map((g) => g.map((c) => c.id))).toEqual([["c1", "c3", "c4"]]);
  });

  it("finds no groups without a near pair, and skips loading companies", async () => {
    prismaMock.$queryRaw.mockResolvedValue([]);
    await expect(listDuplicateCompanyGroups()).resolves.toEqual([]);
    expect(prismaMock.company.findMany).not.toHaveBeenCalled();
  });

  it("joins a student to an existing company, opens the placement, and logs it", async () => {
    prismaMock.company.findUnique.mockResolvedValue({ deletedAt: null } as never);
    prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({ id: "profile-1" } as never);
    prismaMock.companyPlacement.findFirst.mockResolvedValue(null);
    await joinCompany("c1", "Web Intern", "student-1");
    expect(prismaMock.companyPlacement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        studentProfileId: "profile-1",
        companyId: "c1",
        positionTitle: "Web Intern",
      }),
    });
    expect(prismaMock.studentProfile.update).toHaveBeenCalledWith({
      where: { id: "profile-1" },
      data: { companyId: "c1", positionTitle: "Web Intern" },
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "COMPANY_JOINED" }) })
    );
  });

  it("won't move a placed intern to another company until the coordinator pulls them out", async () => {
    prismaMock.company.findUnique.mockResolvedValue({ deletedAt: null } as never);
    prismaMock.studentProfile.findUniqueOrThrow.mockResolvedValue({ id: "profile-1" } as never);
    prismaMock.companyPlacement.findFirst.mockResolvedValue({
      id: "pl-1",
      companyId: "c0",
    } as never);
    await expect(joinCompany("c1", undefined, "student-1")).rejects.toThrow(/pull you out/);
    expect(prismaMock.studentProfile.update).not.toHaveBeenCalled();
  });

  it("refuses to join a merged-away company", async () => {
    prismaMock.company.findUnique.mockResolvedValue({ deletedAt: new Date() } as never);
    await expect(joinCompany("c1", undefined, "student-1")).rejects.toThrow(CompanyStateError);
  });

  it("merges: moves interns and MOAs, soft-deletes the others, logs once", async () => {
    prismaMock.company.findMany.mockResolvedValue([
      { id: "keep", name: "Accenture Inc." },
      { id: "dup", name: "ACCENTURE PH" },
    ] as never);
    await mergeCompanies("keep", ["dup", "keep"], "coord-1");
    expect(prismaMock.studentProfile.updateMany).toHaveBeenCalledWith({
      where: { companyId: { in: ["dup"] } },
      data: { companyId: "keep" },
    });
    expect(prismaMock.moaRecord.updateMany).toHaveBeenCalledWith({
      where: { companyId: { in: ["dup"] } },
      data: { companyId: "keep" },
    });
    expect(prismaMock.companySupervisor.updateMany).toHaveBeenCalledWith({
      where: { companyId: { in: ["dup"] } },
      data: { companyId: "keep" },
    });
    expect(prismaMock.company.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["dup"] } },
      data: { deletedAt: expect.any(Date) },
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "COMPANY_MERGED",
          detail: { merged: ["ACCENTURE PH"] },
        }),
      })
    );
  });

  it("refuses a merge when a company is already gone", async () => {
    prismaMock.company.findMany.mockResolvedValue([{ id: "keep", name: "A" }] as never);
    await expect(mergeCompanies("keep", ["dup"], "coord-1")).rejects.toThrow(CompanyStateError);
    expect(prismaMock.studentProfile.updateMany).not.toHaveBeenCalled();
  });
});

describe("company supervisors and contact person (adviser notes)", () => {
  it("adds a supervisor with their department and audits it", async () => {
    prismaMock.companySupervisor.create.mockResolvedValue({ id: "sv-1" } as never);
    await addCompanySupervisor(
      "co-1",
      { department: " Radiology ", name: "Rosa Reyes", contact: "rosa@acme.test" },
      "adviser-1"
    );
    expect(prismaMock.companySupervisor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: "co-1",
        department: "Radiology",
        position: null,
        createdBy: "adviser-1",
      }),
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "COMPANY_SUPERVISOR_ADDED" }),
      })
    );
  });

  it("refuses a supervisor without a department, and audits a removal", async () => {
    await expect(
      addCompanySupervisor("co-1", { department: "", name: "Rosa", contact: "rosa@x.test" }, "a")
    ).rejects.toThrow();
    prismaMock.companySupervisor.delete.mockResolvedValue({
      companyId: "co-1",
      department: "Radiology",
      name: "Rosa Reyes",
    } as never);
    await removeCompanySupervisor("sv-1", "adviser-1");
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "COMPANY_SUPERVISOR_REMOVED", entityId: "co-1" }),
      })
    );
  });

  it("an emptied contact person field clears it", () => {
    expect(
      updateCompanySchema.parse({ contactName: "  ", contactDetails: "0917 000 0000" })
    ).toEqual({ contactName: null, contactDetails: "0917 000 0000" });
  });
});
