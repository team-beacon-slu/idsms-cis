import { z } from "zod";
// Company profile + MOA lifecycle management. See PRD Module 2 (FR-MOA-*).
import { Company, MoaRecord, MoaStatus, Prisma, PrismaClient, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logEvent } from "@/lib/services/accounts/auditService";
import { assertCanAccessStudent } from "@/lib/services/accounts/userService";
import { placeIntern } from "@/lib/services/predeployment/placementService";

export class InvalidMoaTransitionError extends Error {
  constructor(from: MoaStatus, to: MoaStatus) {
    super(`Cannot transition MOA from ${from} to ${to}`);
    this.name = "InvalidMoaTransitionError";
  }
}

// FR-MOA-04's lifecycle, expressed as an explicit allow-list rather than a
// free-form status field — makes "lifecycle stages must be tracked" mean
// something enforceable, not just a label.
export const ALLOWED_MOA_TRANSITIONS: Record<MoaStatus, MoaStatus[]> = {
  [MoaStatus.DRAFTING]: [MoaStatus.PENDING],
  [MoaStatus.PENDING]: [MoaStatus.FOR_HTE_REVIEW],
  [MoaStatus.FOR_HTE_REVIEW]: [MoaStatus.FOR_UNIVERSITY_REVIEW],
  // Adviser note: SLU can send it back to the company for corrections.
  [MoaStatus.FOR_UNIVERSITY_REVIEW]: [MoaStatus.APPROVED_ACTIVE, MoaStatus.FOR_HTE_REVIEW],
  [MoaStatus.APPROVED_ACTIVE]: [MoaStatus.EXPIRING, MoaStatus.ARCHIVED],
  [MoaStatus.EXPIRING]: [MoaStatus.EXPIRED, MoaStatus.APPROVED_ACTIVE, MoaStatus.ARCHIVED],
  [MoaStatus.EXPIRED]: [MoaStatus.ARCHIVED],
  [MoaStatus.ARCHIVED]: [],
};

export interface CreateCompanyInput {
  name: string;
  address: string;
  workModality: Company["workModality"];
  supervisorName: string;
  supervisorContact: string;
  contactName?: string | null;
  contactPosition?: string | null;
  contactDetails?: string | null;
  positionTitle?: string;
  linkToStudentProfileId?: string;
}

// FR-MOA-01. `linkToStudentProfileId` defaults to the caller's own profile
// when the caller is a student; staff callers must pass it explicitly and it
// goes through assertCanAccessStudent like every other student-record touch.
export async function createCompany(
  input: CreateCompanyInput,
  actingUser: { id: string; role: Role },
  ipAddress?: string | null
): Promise<Company> {
  // Adviser note: interns pick a registered company (joinCompany); staff add new ones.
  if (actingUser.role === Role.STUDENT_INTERN) {
    throw new CompanyStateError(
      "Pick your company from the list. Not listed? Ask your internship coordinator to add it."
    );
  }
  return prisma.$transaction(async (tx) => {
    const targetStudentProfileId = input.linkToStudentProfileId;
    if (targetStudentProfileId) {
      await assertCanAccessStudent(actingUser, targetStudentProfileId);
    }

    const company = await tx.company.create({
      data: {
        name: input.name,
        address: input.address,
        workModality: input.workModality,
        supervisorName: input.supervisorName,
        supervisorContact: input.supervisorContact,
        contactName: input.contactName,
        contactPosition: input.contactPosition,
        contactDetails: input.contactDetails,
      },
    });

    if (targetStudentProfileId) {
      await placeIntern(tx, targetStudentProfileId, company.id, input.positionTitle);
    }

    await logEvent(
      {
        userId: actingUser.id,
        action: "COMPANY_CREATED",
        entityType: "Company",
        entityId: company.id,
        ipAddress,
        detail: { name: input.name, linkedStudentProfileId: targetStudentProfileId ?? null },
      },
      tx
    );

    return company;
  });
}

export class CompanyStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompanyStateError";
  }
}

// Words that don't tell two companies apart: "Accenture Inc." = "ACCENTURE PH".
export const NAME_NOISE = new Set([
  "the",
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "llc",
  "opc",
  "ph",
  "phil",
  "phils",
  "philippines",
]);

// Same normalization as company_name_key() in migration 026; keep the word lists in step.
export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word && !NAME_NOISE.has(word))
    .join(" ");
}

// Trigram similarity (pg_trgm) at or above which a name is offered while typing, and at or
// above which two companies are listed as likely duplicates. Measured on the beta: a typo
// ("acenture") scores 0.73, a plural 0.85, two different firms sharing a word 0.40.
const SUGGEST_SIMILARITY = 0.45;
const DUPLICATE_SIMILARITY = 0.6;

// FR-MOA-02: offered while an intern types, so they join the existing company instead of adding a copy.
// Matches in the database (migration 026's trigram index): a similar name, typos included,
// or one containing what was typed so far.
export async function findSimilarCompanies(name: string) {
  const target = normalizeCompanyName(name);
  // A short key ("HP Inc" -> "hp") still finds its exact match; one or two typed letters don't search.
  if (!target || name.trim().length < 3) return [];
  // target holds only [a-z0-9 ], so it is safe inside the LIKE patterns.
  return prisma.$queryRaw<Array<{ id: string; name: string; address: string | null }>>`
    select id, name, address
    from (
      select c.id, c.name, c.address, public.company_name_key(c.name) as k
      from companies c
      where c.deleted_at is null
    ) m
    where m.k <> ''
      and (extensions.similarity(m.k, ${target}) >= ${SUGGEST_SIMILARITY}
        or (length(${target}) >= 3 and m.k like '%' || ${target} || '%')
        or (length(m.k) >= 4 and ${target} like '%' || m.k || '%'))
    order by (m.k = ${target}) desc, extensions.similarity(m.k, ${target}) desc, m.name
    limit 5`;
}

// A student links their own profile to a company someone else already registered.
export async function joinCompany(
  companyId: string,
  positionTitle: string | undefined,
  studentUserId: string,
  ipAddress?: string | null
): Promise<void> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { deletedAt: true },
  });
  if (!company || company.deletedAt) throw new CompanyStateError("That company no longer exists");
  await prisma.$transaction(async (tx) => {
    const profile = await tx.studentProfile.findUniqueOrThrow({
      where: { userId: studentUserId },
      select: { id: true },
    });
    await placeIntern(tx, profile.id, companyId, positionTitle);
    await logEvent(
      {
        userId: studentUserId,
        action: "COMPANY_JOINED",
        entityType: "Company",
        entityId: companyId,
        ipAddress,
        detail: { studentProfileId: profile.id },
      },
      tx
    );
  });
}

// Groups of companies that are likely one and the same, for the coordinator to merge: the
// same normalized name, or a near one (typos, plurals). Pairs are found in the database
// with the trigram index; linked pairs join one group.
export async function listDuplicateCompanyGroups() {
  const pairs = await prisma.$queryRaw<Array<{ a: string; b: string }>>`
    select a.id as a, b.id as b
    from companies a
    join companies b
      on a.id < b.id
     and public.company_name_key(a.name) operator(extensions.%) public.company_name_key(b.name)
    where a.deleted_at is null
      and b.deleted_at is null
      and (public.company_name_key(a.name) = public.company_name_key(b.name)
        or extensions.similarity(public.company_name_key(a.name), public.company_name_key(b.name))
             >= ${DUPLICATE_SIMILARITY})`;
  if (pairs.length === 0) return [];

  // Union-find over the pairs, so A~B and B~C give one group.
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    const p = parent.get(id) ?? id;
    if (p === id) return id;
    const r = root(p);
    parent.set(id, r);
    return r;
  };
  for (const { a, b } of pairs) parent.set(root(a), root(b));

  const companies = await prisma.company.findMany({
    where: { id: { in: [...new Set(pairs.flatMap(({ a, b }) => [a, b]))] } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      address: true,
      isVerified: true,
      _count: { select: { students: true, moaRecords: true } },
    },
  });
  const groups = new Map<string, typeof companies>();
  for (const c of companies) {
    const key = root(c.id);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

// Moves every intern and MOA onto `keepId`, then soft-deletes the others. Nothing is destroyed.
export async function mergeCompanies(
  keepId: string,
  mergeIds: string[],
  actingUserId: string,
  ipAddress?: string | null
): Promise<void> {
  const ids = [...new Set(mergeIds)].filter((id) => id !== keepId);
  if (ids.length === 0) throw new CompanyStateError("Choose at least one other company to merge");
  await prisma.$transaction(async (tx) => {
    const found = await tx.company.findMany({
      where: { id: { in: [keepId, ...ids] }, deletedAt: null },
      select: { id: true, name: true },
    });
    if (found.length !== ids.length + 1) {
      throw new CompanyStateError("One of those companies no longer exists");
    }
    await tx.studentProfile.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.companyEvaluation.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.companyPlacement.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.companyVisit.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.moaRecord.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.companySupervisor.updateMany({
      where: { companyId: { in: ids } },
      data: { companyId: keepId },
    });
    await tx.company.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
    await logEvent(
      {
        userId: actingUserId,
        action: "COMPANY_MERGED",
        entityType: "Company",
        entityId: keepId,
        ipAddress,
        detail: { merged: found.filter((c) => c.id !== keepId).map((c) => c.name) },
      },
      tx
    );
  });
}

export interface UpdateCompanyInput {
  name?: string;
  address?: string;
  workModality?: Company["workModality"];
  supervisorName?: string;
  supervisorContact?: string;
  isForeign?: boolean;
  contactName?: string | null;
  contactPosition?: string | null;
  contactDetails?: string | null;
}

const TRACED_FIELDS = new Set(["name", "address", "workModality", "isForeign", "isVerified"]);

// FR-MOA-06: edit/verify is staff-only — enforced by the route's requireRole,
// this function trusts that gate the same way userService.setUserActive does.
export async function updateCompany(
  companyId: string,
  input: UpdateCompanyInput,
  actingUserId: string,
  ipAddress?: string | null
): Promise<Company> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.company.findUnique({ where: { id: companyId } });
    const company = await tx.company.update({ where: { id: companyId }, data: input });
    // Documents reprint from the live record, so a rename must be traceable. Contact people's
    // details are personal data: for those the log only says the field changed.
    const changes = Object.fromEntries(
      Object.entries(input)
        .filter(
          ([key, value]) => String(before?.[key as keyof Company] ?? "") !== String(value ?? "")
        )
        .map(([key, value]) => [
          key,
          TRACED_FIELDS.has(key)
            ? { from: before?.[key as keyof Company] ?? null, to: value ?? null }
            : { changed: true },
        ])
    );
    await logEvent(
      {
        userId: actingUserId,
        action: "COMPANY_UPDATED",
        entityType: "Company",
        entityId: companyId,
        ipAddress,
        detail: JSON.parse(JSON.stringify(changes)),
      },
      tx
    );
    return company;
  });
}

export async function setCompanyVerified(
  companyId: string,
  isVerified: boolean,
  actingUserId: string,
  ipAddress?: string | null
): Promise<Company> {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.update({ where: { id: companyId }, data: { isVerified } });
    await logEvent(
      {
        userId: actingUserId,
        action: isVerified ? "COMPANY_VERIFIED" : "COMPANY_UNVERIFIED",
        entityType: "Company",
        entityId: companyId,
        ipAddress,
      },
      tx
    );
    return company;
  });
}

export async function listCompanies(filters: { search?: string } = {}): Promise<Company[]> {
  const where: Prisma.CompanyWhereInput = {
    deletedAt: null,
    ...(filters.search ? { name: { contains: filters.search, mode: "insensitive" } } : {}),
  };
  return prisma.company.findMany({ where, orderBy: { name: "asc" } });
}

export async function getCompany(companyId: string): Promise<Company | null> {
  return prisma.company.findUnique({ where: { id: companyId } });
}

// Adviser notes (035): the company's supervisors per department, kept by staff (the route
// checks the role). An intern picks from this list when their supervisor changes.
export const companySupervisorSchema = z.object({
  department: z.string().trim().min(1, "Enter the department").max(120),
  name: z.string().trim().min(2, "Enter the supervisor's full name").max(200),
  position: z.string().trim().max(200).optional(),
  contact: z.string().trim().min(3, "Enter an email or phone number").max(200),
});

export async function listCompanySupervisors(companyId: string) {
  return prisma.companySupervisor.findMany({
    where: { companyId },
    orderBy: [{ department: "asc" }, { name: "asc" }],
  });
}

export async function addCompanySupervisor(
  companyId: string,
  input: unknown,
  actingUserId: string,
  ipAddress?: string | null
) {
  const data = companySupervisorSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const row = await tx.companySupervisor.create({
      data: { companyId, ...data, position: data.position || null, createdBy: actingUserId },
    });
    await logEvent(
      {
        userId: actingUserId,
        action: "COMPANY_SUPERVISOR_ADDED",
        entityType: "Company",
        entityId: companyId,
        ipAddress,
        detail: { department: data.department, name: data.name },
      },
      tx
    );
    return row;
  });
}

// Safe to delete: each change of supervisor kept its own copy (placement_supervisors).
export async function removeCompanySupervisor(
  id: string,
  actingUserId: string,
  ipAddress?: string | null
) {
  await prisma.$transaction(async (tx) => {
    const row = await tx.companySupervisor.delete({ where: { id } });
    await logEvent(
      {
        userId: actingUserId,
        action: "COMPANY_SUPERVISOR_REMOVED",
        entityType: "Company",
        entityId: row.companyId,
        ipAddress,
        detail: { department: row.department, name: row.name },
      },
      tx
    );
  });
}

export interface CreateMoaRecordInput {
  // Optional: when the caller is uploading a file (not a link), it needs the
  // record's id *before* the record exists, to build the Storage object path
  // ({companyId}/{moaRecordId}.{ext}) ahead of the create call. Prisma's
  // @default(uuid()) only applies when id is omitted, so passing one through
  // here lets the route generate it once and use it for both.
  id?: string;
  companyId: string;
  documentUrl?: string;
  documentPath?: string;
  validFrom: Date;
  validTo: Date;
  status?: MoaStatus;
  programsCovered: MoaRecord["programsCovered"];
}

// FR-MOA-07: MOA create/view/edit is Faculty/Coordinator/Admin only, never
// students — enforced by the route's requireRole, same trust boundary as
// updateCompany above.
export async function createMoaRecord(
  input: CreateMoaRecordInput,
  actingUserId: string,
  ipAddress?: string | null
): Promise<MoaRecord> {
  return prisma.$transaction(async (tx) => {
    const moaRecord = await tx.moaRecord.create({
      data: {
        id: input.id,
        companyId: input.companyId,
        documentUrl: input.documentUrl,
        documentPath: input.documentPath,
        validFrom: input.validFrom,
        validTo: input.validTo,
        programsCovered: input.programsCovered,
        status: input.status, // a signed MOA is recorded as signed, not walked through 4 steps
      },
    });
    await logEvent(
      {
        userId: actingUserId,
        action: "MOA_CREATED",
        entityType: "MoaRecord",
        entityId: moaRecord.id,
        ipAddress,
        // The starting stage is on record, since it need not be Drafting any more.
        detail: { companyId: input.companyId, status: moaRecord.status },
      },
      tx
    );
    return moaRecord;
  });
}

export async function updateMoaRecordStatus(
  moaId: string,
  newStatus: MoaStatus,
  actingUserId: string,
  ipAddress?: string | null,
  remarks?: string
): Promise<MoaRecord> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.moaRecord.findUniqueOrThrow({ where: { id: moaId } });

    if (!ALLOWED_MOA_TRANSITIONS[current.status].includes(newStatus)) {
      throw new InvalidMoaTransitionError(current.status, newStatus);
    }

    const updated = await tx.moaRecord.update({
      where: { id: moaId },
      data: { status: newStatus },
    });
    await logEvent(
      {
        userId: actingUserId,
        action: "MOA_STATUS_CHANGED",
        entityType: "MoaRecord",
        entityId: moaId,
        ipAddress,
        // The remarks live on the change itself: the MOA's history reads step by step.
        detail: { from: current.status, to: newStatus, ...(remarks && { remarks }) },
      },
      tx
    );
    return updated;
  });
}

// The newest remark given with a status change, per MOA (they live on the audit entries).
export async function latestMoaRemarks(moaIds: string[]): Promise<Map<string, string>> {
  const changes = await prisma.auditLog.findMany({
    where: { action: "MOA_STATUS_CHANGED", entityType: "MoaRecord", entityId: { in: moaIds } },
    orderBy: { timestamp: "desc" },
    select: { entityId: true, detail: true },
  });
  const latest = new Map<string, string>();
  for (const c of changes) {
    const remarks = (c.detail as { remarks?: unknown } | null)?.remarks;
    if (c.entityId && typeof remarks === "string" && !latest.has(c.entityId)) {
      latest.set(c.entityId, remarks);
    }
  }
  return latest;
}

export async function listMoaRecordsForCompany(companyId: string): Promise<MoaRecord[]> {
  return prisma.moaRecord.findMany({ where: { companyId }, orderBy: { validTo: "desc" } });
}

// Read primitive for a future Phase 4 cron job (FR-MOA-05's expiry alerts).
export async function getExpiringMoaRecords(
  daysAhead = 30,
  client: PrismaClient | Prisma.TransactionClient = prisma
): Promise<MoaRecord[]> {
  const now = new Date();
  return client.moaRecord.findMany({
    where: {
      // EXPIRING is the status a coordinator sets on purpose, so it must keep alerting;
      // an end date already past stops the daily alert (the checklist gate then blocks it).
      status: { in: [MoaStatus.APPROVED_ACTIVE, MoaStatus.EXPIRING] },
      validTo: { gte: now, lte: new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000) },
    },
    orderBy: { validTo: "asc" },
  });
}
