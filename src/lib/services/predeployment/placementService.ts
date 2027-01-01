// An intern's placements at host companies (025): opened on joining, ended by a
// notification of retraction that SAMCIS notes (SLU Internship Program guidelines, IV.1.e).
// The history keeps a company's track record honest after an intern moves.
import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logEvent } from "@/lib/services/accounts/auditService";
import { assertCanAccessStudent, ForbiddenError } from "@/lib/services/accounts/userService";
import { z } from "zod";

type ActingUser = { id: string; role: Role };
type Tx = Prisma.TransactionClient;

export class PlacementStateError extends Error {}

// Loaded on use: companyService imports placeIntern, and the email stack must not come with it.
const notify: typeof import("@/lib/services/notifications/notify").notify = async (input) =>
  (await import("@/lib/services/notifications/notify")).notify(input);

// Who may pull an intern out (adviser note: not the faculty adviser). The same roles note a
// retraction an intern filed before interns stopped filing them.
export const PULL_OUT_ROLES: Role[] = [Role.DEPARTMENT_COORDINATOR, Role.SUPER_ADMIN];
const RETRACTION_NOTERS = PULL_OUT_ROLES;
const SUPERVISOR_RECORDERS: Role[] = [Role.STUDENT_INTERN, Role.FACULTY_ADVISER, ...PULL_OUT_ROLES];

const today = () => new Date(new Date().toISOString().slice(0, 10));

// Joining a company: one open placement per intern. Another company's open placement must be
// ended by a noted retraction first, so a move is always on record.
export async function placeIntern(
  tx: Tx,
  studentProfileId: string,
  companyId: string,
  positionTitle: string | undefined
) {
  const open = await tx.companyPlacement.findFirst({
    where: { studentProfileId, endedOn: null },
    select: { id: true, companyId: true },
  });
  if (open && open.companyId !== companyId) {
    throw new PlacementStateError(
      "You are still placed at another company. Ask your internship coordinator to pull you out there first; your hours so far carry over."
    );
  }
  if (open) {
    await tx.companyPlacement.update({ where: { id: open.id }, data: { positionTitle } });
  } else {
    await tx.companyPlacement.create({
      data: { studentProfileId, companyId, positionTitle, startedOn: today() },
    });
  }
  await tx.studentProfile.update({
    where: { id: studentProfileId },
    data: { companyId, positionTitle },
  });
}

export const retractionSchema = z.object({
  lastDay: z.iso.date().transform((d) => new Date(`${d}T00:00:00.000Z`)),
  reason: z
    .string()
    .trim()
    .min(10, "Say why the intern is pulled out (at least 10 characters)")
    .max(2000),
});

// Adviser note (Dec 2026): a pull-out is decided by the coordinator or the Super admin (the
// Dept Head), with the reason kept on the placement. It ends the placement at once; interns
// no longer file a request that only lands in staff email.
export async function pullOut(
  studentProfileId: string,
  input: unknown,
  actingUser: ActingUser,
  ip?: string | null
) {
  if (!PULL_OUT_ROLES.includes(actingUser.role)) throw new ForbiddenError();
  await assertCanAccessStudent(actingUser, studentProfileId);
  const { lastDay, reason } = retractionSchema.parse(input);
  const open = await prisma.companyPlacement.findFirst({
    where: { studentProfileId, endedOn: null },
    select: {
      id: true,
      startedOn: true,
      company: { select: { name: true } },
      studentProfile: { select: { userId: true } },
    },
  });
  if (!open) throw new PlacementStateError("This intern has no current host company");
  if (lastDay < open.startedOn) {
    throw new PlacementStateError("The last day can't be before the intern started here");
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.companyPlacement.update({
      where: { id: open.id },
      data: {
        retractionLastDay: lastDay,
        retractionReason: reason,
        retractionFiledAt: now,
        retractionNotedAt: now,
        retractionNotedById: actingUser.id,
        endedOn: lastDay,
        endReason: "RETRACTED",
      },
    });
    await tx.studentProfile.update({
      where: { id: studentProfileId },
      data: { companyId: null, positionTitle: null },
    });
    await logEvent(
      {
        userId: actingUser.id,
        action: "INTERN_PULLED_OUT",
        entityType: "CompanyPlacement",
        entityId: open.id,
        ipAddress: ip,
      },
      tx
    );
  });
  await notify({
    userIds: [open.studentProfile.userId],
    trigger: "RETRACTION_NOTED",
    title: "Pulled out of your host company",
    body: `SAMCIS ended your placement at ${open.company.name}. Your hours so far carry over; join your next host company once it is arranged.`,
    link: "/companies/new",
    email: true,
  }).catch((error) => console.error("Pull-out notice failed", error));
  return { id: open.id };
}

// The intern's advisers and the coordinators, told in the app only (adviser note: nothing
// an intern sends should end up as staff email).
async function notifyStaffOf(
  studentProfileId: string,
  trigger: "SUPERVISOR_CHANGED",
  title: string,
  body: string
) {
  const profile = await prisma.studentProfile.findUnique({
    where: { id: studentProfileId },
    select: { classGroupId: true, semesterId: true },
  });
  if (!profile) return;
  const [advisers, coordinators] = await Promise.all([
    prisma.facultyClassGroup.findMany({
      where: { classGroupId: profile.classGroupId, semesterId: profile.semesterId },
      select: { facultyId: true },
    }),
    prisma.user.findMany({
      where: { role: Role.DEPARTMENT_COORDINATOR, isActive: true },
      select: { id: true },
    }),
  ]);
  await notify({
    userIds: [...new Set([...advisers.map((a) => a.facultyId), ...coordinators.map((c) => c.id)])],
    trigger,
    title,
    body,
    link: `/students/${studentProfileId}/checklist`,
    email: false,
  }).catch((error) => console.error("Staff notice failed:", title, error));
}

// SAMCIS notes the retraction: the placement ends on the intern's last day and the intern
// may join another company.
export async function noteRetraction(
  placementId: string,
  actingUser: ActingUser,
  ip?: string | null
) {
  if (!RETRACTION_NOTERS.includes(actingUser.role)) throw new ForbiddenError();
  const placement = await prisma.companyPlacement.findUnique({
    where: { id: placementId },
    select: {
      studentProfileId: true,
      endedOn: true,
      retractionFiledAt: true,
      retractionLastDay: true,
      studentProfile: { select: { userId: true } },
    },
  });
  if (!placement) throw new PlacementStateError("That placement no longer exists");
  await assertCanAccessStudent(actingUser, placement.studentProfileId);
  if (!placement.retractionFiledAt || placement.endedOn) {
    throw new PlacementStateError("There is no open retraction to note");
  }
  await prisma.$transaction(async (tx) => {
    await tx.companyPlacement.update({
      where: { id: placementId },
      data: {
        endedOn: placement.retractionLastDay,
        endReason: "RETRACTED",
        retractionNotedAt: new Date(),
        retractionNotedById: actingUser.id,
      },
    });
    await tx.studentProfile.update({
      where: { id: placement.studentProfileId },
      data: { companyId: null, positionTitle: null },
    });
    await logEvent(
      {
        userId: actingUser.id,
        action: "RETRACTION_NOTED",
        entityType: "CompanyPlacement",
        entityId: placementId,
        ipAddress: ip,
      },
      tx
    );
  });
  await notify({
    userIds: [placement.studentProfile.userId],
    trigger: "RETRACTION_NOTED",
    title: "Retraction noted",
    body: "SAMCIS noted your notification of retraction. You can now join your next host company.",
    link: "/companies/new",
    email: true,
  }).catch((error) => console.error("Retraction noted notice failed", error));
}

export async function listPlacementsForStudent(studentProfileId: string) {
  return prisma.companyPlacement.findMany({
    where: { studentProfileId },
    orderBy: { startedOn: "desc" },
    include: {
      company: { select: { id: true, name: true, address: true, supervisorName: true } },
      supervisors: { orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }] },
    },
  });
}

// Adviser notes (035): the intern picks the new supervisor from the company's list. Typing
// one in stays possible only while the company has no list yet.
export const supervisorChangeSchema = z
  .object({
    companySupervisorId: z.uuid().optional(),
    supervisorName: z.string().trim().min(2, "Enter the supervisor's full name").max(200).optional(),
    supervisorPosition: z.string().trim().max(200).optional(),
    supervisorContact: z.string().trim().min(3, "Enter an email or phone number").max(200).optional(),
    effectiveFrom: z.iso.date().transform((d) => new Date(`${d}T00:00:00.000Z`)),
  })
  .refine((d) => d.companySupervisorId || (d.supervisorName && d.supervisorContact), {
    message: "Choose your new supervisor",
    path: ["companySupervisorId"],
  });

// Panel revisions (Nov 2026): the intern's supervisor changed during the placement. Kept
// as a dated row so each week's report prints the supervisor of that week. The intern
// records it; staff who can see the intern may too. The company's own record is untouched.
export async function changeSupervisor(
  placementId: string,
  input: unknown,
  actingUser: ActingUser,
  ip?: string | null
) {
  // The intern, or staff who can see them (advisers included), may record it.
  if (!SUPERVISOR_RECORDERS.includes(actingUser.role)) throw new ForbiddenError();
  const data = supervisorChangeSchema.parse(input);
  const placement = await prisma.companyPlacement.findUnique({
    where: { id: placementId },
    select: { studentProfileId: true, startedOn: true, endedOn: true, company: true },
  });
  if (!placement) throw new PlacementStateError("That placement no longer exists");
  await assertCanAccessStudent(actingUser, placement.studentProfileId);
  if (placement.endedOn) {
    throw new PlacementStateError(
      "This placement has ended; record the change at your current company"
    );
  }
  if (data.effectiveFrom < placement.startedOn) {
    throw new PlacementStateError("The change can't be before you started at this company");
  }
  // Today in Manila (UTC+8), so an early-morning entry isn't refused as tomorrow.
  const manilaToday = new Date(new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10));
  if (data.effectiveFrom > manilaToday) {
    throw new PlacementStateError("Record the change on or after the day it happens");
  }
  const listed = await prisma.companySupervisor.findMany({
    where: { companyId: placement.company.id },
    select: { id: true, department: true, name: true, position: true, contact: true },
  });
  let picked: { name: string; position: string | null; contact: string; department: string | null };
  if (data.companySupervisorId) {
    const s = listed.find((x) => x.id === data.companySupervisorId);
    if (!s) throw new PlacementStateError("That supervisor isn't on this company's list");
    picked = s;
  } else if (listed.length > 0) {
    throw new PlacementStateError("Choose your new supervisor from the company's list");
  } else {
    picked = {
      name: data.supervisorName!,
      position: data.supervisorPosition || null,
      contact: data.supervisorContact!,
      department: null,
    };
  }
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.placementSupervisor.create({
      data: {
        placementId,
        supervisorName: picked.name,
        supervisorPosition: picked.position,
        supervisorContact: picked.contact,
        department: picked.department,
        effectiveFrom: data.effectiveFrom,
        createdBy: actingUser.id,
      },
    });
    await logEvent(
      {
        userId: actingUser.id,
        action: "SUPERVISOR_CHANGED",
        entityType: "CompanyPlacement",
        entityId: placementId,
        ipAddress: ip,
        detail: { effectiveFrom: data.effectiveFrom.toISOString().slice(0, 10) },
      },
      tx
    );
    return created;
  });
  if (actingUser.role === Role.STUDENT_INTERN) {
    await notifyStaffOf(
      placement.studentProfileId,
      "SUPERVISOR_CHANGED",
      "Change of supervisor",
      `An intern at ${placement.company.name} recorded a new supervisor, ${picked.name}${picked.department ? ` (${picked.department})` : ""}.`
    );
  }
  return row;
}

// The host company and supervisor of an intern's report week: the placement the week falls
// in (the later one when the intern moved mid-week, since its supervisor signs the week) and
// the supervisor in charge at the end of that week or placement, else the company's own.
// Null when no placement overlaps the week (callers fall back to the current company).
export async function hostForWeek(
  studentProfileId: string,
  weekStart: Date,
  weekEnd: Date
): Promise<{ name: string; supervisorName: string } | null> {
  const placement = await prisma.companyPlacement.findFirst({
    where: {
      studentProfileId,
      startedOn: { lte: weekEnd },
      OR: [{ endedOn: null }, { endedOn: { gte: weekStart } }],
    },
    orderBy: { startedOn: "desc" },
    select: {
      endedOn: true,
      company: { select: { name: true, supervisorName: true } },
      supervisors: {
        where: { effectiveFrom: { lte: weekEnd } },
        // Latest first; two changes on one day: the one entered last wins.
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        select: { supervisorName: true, effectiveFrom: true },
      },
    },
  });
  if (!placement) return null;
  const until = placement.endedOn && placement.endedOn < weekEnd ? placement.endedOn : weekEnd;
  const current = placement.supervisors.find((s) => s.effectiveFrom <= until);
  return {
    name: placement.company.name,
    supervisorName: current?.supervisorName ?? placement.company.supervisorName,
  };
}

export async function listPlacementsForCompany(companyId: string) {
  return prisma.companyPlacement.findMany({
    where: { companyId },
    orderBy: { startedOn: "desc" },
    include: {
      studentProfile: {
        select: {
          id: true,
          fullName: true,
          studentNumber: true,
          semester: { select: { name: true } },
          user: { select: { fullName: true } },
        },
      },
      // Adviser notes: staff see each intern's current supervisor.
      supervisors: {
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        take: 1,
        select: { supervisorName: true, department: true },
      },
    },
  });
}
