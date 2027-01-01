// FR-NT-01 event-driven triggers (1, 2, 3, 4, 7, 9, 10, 11). Each function
// resolves its recipients and builds the message in one place, so routes make
// a single call after their own action succeeds. Like notify(), these never
// throw — a notification problem must not fail the action that caused it.
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/services/notifications/notify";
import {
  getAssignedFacultyIds,
  getDepartmentStaffIds,
  getStudentUserId,
} from "@/lib/services/notifications/notificationRecipients";
import { displayName } from "@/lib/utils/displayName";

const weeklyReportsLink = (studentProfileId: string) =>
  `/students/${studentProfileId}/weekly-reports`;

async function toStudent(
  studentProfileId: string,
  message: Omit<Parameters<typeof notify>[0], "userIds">
) {
  try {
    const userId = await getStudentUserId(studentProfileId);
    if (userId) await notify({ userIds: [userId], ...message });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: message.trigger, error });
  }
}

// 1 — never include the generated password; it's shown once to the admin (FR-UM-03).
export async function notifyAccountCreated(userId: string) {
  await notifyAccountCreatedMany([userId]);
}

// 1 (bulk import) — the import result identifies rows by email.
export async function notifyAccountsCreatedByEmail(emails: string[]) {
  if (emails.length === 0) return;
  try {
    const users = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    });
    if (users.length > 0) await notifyAccountCreatedMany(users.map((u) => u.id));
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "ACCOUNT_CREATED", error });
  }
}

function notifyAccountCreatedMany(userIds: string[]) {
  return notify({
    userIds,
    trigger: "ACCOUNT_CREATED",
    title: "Your IDSMS account is ready",
    body: "Sign in with your SLU email. You'll be asked to change your password on first login.",
    link: "/login",
    email: true,
  });
}

// Adviser note: one feedback box for everyone, read by the Super admins (in the app and email).
export async function notifyFeedback(fromUserId: string, message: string) {
  const [who, admins] = await Promise.all([
    prisma.user.findUnique({
      where: { id: fromUserId },
      select: { email: true, fullName: true, role: true },
    }),
    prisma.user.findMany({
      where: { role: Role.SUPER_ADMIN, isActive: true, deletedAt: null },
      select: { id: true },
    }),
  ]);
  if (!who || admins.length === 0) return;
  await notify({
    userIds: admins.map((a) => a.id),
    trigger: "FEEDBACK",
    title: `Feedback from ${who.fullName ?? who.email}`,
    body: `${message}\n\n${who.email} · ${who.role}`,
    email: true,
  });
}

// 2 — adviser note (Dec 2026): a forgotten password goes to the Super admins, who reset it
// from Users and pass on a temporary password. In the app and by email, since the admin may
// not be signed in.
export async function notifyPasswordResetRequested(userId: string) {
  const [who, admins] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, fullName: true } }),
    prisma.user.findMany({
      where: { role: Role.SUPER_ADMIN, isActive: true, deletedAt: null },
      select: { id: true },
    }),
  ]);
  if (!who || admins.length === 0) return;
  await notify({
    userIds: admins.map((a) => a.id),
    trigger: "PASSWORD_RESET",
    title: "Password reset requested",
    body: `${who.fullName ?? who.email} (${who.email}) can't sign in and asked for a new password. Open Users and choose Reset password.`,
    link: `/users?q=${encodeURIComponent(who.email)}`,
    email: true,
  });
}

// 3 — the student (in-app + email receipt) and their assigned faculty (in-app only:
// advisers get one daily digest email instead, decision D1).
export async function notifyReportSubmitted(args: {
  studentUserId: string;
  studentProfileId: string;
  referenceCode: string;
  late: boolean;
}) {
  try {
    const facultyIds = await getAssignedFacultyIds(args.studentProfileId);
    const message = {
      trigger: "REPORT_SUBMITTED" as const,
      title: `Weekly report submitted (${args.referenceCode})`,
      body: args.late ? "Submitted late — reason for delay included." : "Submitted on time.",
      link: weeklyReportsLink(args.studentProfileId),
    };
    await notify({ userIds: [args.studentUserId], ...message, email: true });
    if (facultyIds.length > 0) await notify({ userIds: facultyIds, ...message });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "REPORT_SUBMITTED", error });
  }
}

// 7
export async function notifyEndorsementReady(studentProfileId: string) {
  await toStudent(studentProfileId, {
    trigger: "ENDORSEMENT_LETTER_READY",
    title: "Your endorsement letter is ready",
    body: "Download it from your pre-deployment checklist page.",
    link: `/students/${studentProfileId}/checklist`,
    email: true,
  });
}

// 9
export async function notifyChecklistReviewed(
  studentProfileId: string,
  action: "APPROVE" | "RETURN"
) {
  await toStudent(studentProfileId, {
    trigger: "CHECKLIST_STATUS",
    title: `Checklist item ${action === "APPROVE" ? "approved" : "returned"}`,
    body:
      action === "APPROVE"
        ? "A pre-deployment requirement was approved."
        : "A pre-deployment requirement was returned — check the reviewer's comments.",
    link: `/students/${studentProfileId}/checklist`,
  });
}

// A disregarded week is deleted; the intern starts it again.
export async function notifyReportDisregarded(
  studentProfileId: string,
  weekStart: Date,
  reason: string
) {
  const week = weekStart.toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  await toStudent(studentProfileId, {
    trigger: "REPORT_RETURNED",
    title: `Your report for the week of ${week} was disregarded`,
    body: `Your adviser's reason: ${reason}\nStart that week's report again from Weekly reports.`,
    link: weeklyReportsLink(studentProfileId),
    email: true,
  });
}

// 10
export async function notifyWorkPlanReviewed(
  studentProfileId: string,
  action: "APPROVE" | "RETURN"
) {
  await toStudent(studentProfileId, {
    trigger: "WORK_PLAN_REVIEWED",
    title: `Work plan ${action === "APPROVE" ? "approved" : "returned for revision"}`,
    body:
      action === "APPROVE"
        ? "Your work plan was approved. You can now set your work schedule."
        : "Your work plan was returned — check the reviewer's comments.",
    link: `/students/${studentProfileId}/work-plan`,
    email: true,
  });
}

// Schedule changes need two approvals; tell whoever acts next, then the intern.
export async function notifyScheduleChange(
  studentProfileId: string,
  stage: "REQUESTED" | "PENDING_COORDINATOR" | "APPROVED" | "REJECTED",
  reason?: string,
  longNote?: string | null // the requested schedule goes past 8 hours a day
) {
  const link = `/students/${studentProfileId}/attendance`;
  if (stage === "APPROVED" || stage === "REJECTED") {
    await toStudent(studentProfileId, {
      trigger: "SCHEDULE_CHANGE",
      title: `Schedule change ${stage === "APPROVED" ? "approved" : "not approved"}`,
      body:
        stage === "APPROVED"
          ? "Your new schedule applies from today. Earlier days keep the old one."
          : `Your schedule change request was not approved. Your current schedule stays.${reason ? `\nReason: ${reason}` : ""}`,
      link,
      email: true,
    });
    return;
  }
  try {
    const userIds =
      stage === "REQUESTED"
        ? await getAssignedFacultyIds(studentProfileId)
        : await getDepartmentStaffIds();
    if (userIds.length === 0) return;
    await notify({
      userIds,
      trigger: "SCHEDULE_CHANGE",
      title:
        stage === "REQUESTED"
          ? "Schedule change awaiting your validation"
          : "Schedule change awaiting final approval",
      body: `An intern asked to change their work schedule. Review it on their Attendance page.${longNote ? `\n${longNote}` : ""}`,
      link,
      email: true,
    });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "SCHEDULE_CHANGE", error });
  }
}

// A schedule set past the daily limit (8 working hours a day, a rest day): the adviser and the
// coordinator decide what to do (talk to the company, or pull the intern out). Sent once,
// when the schedule is saved; the flag itself stays on their screens while it lasts.
export async function notifyLongSchedule(studentProfileId: string, note: string) {
  try {
    const [faculty, staff] = await Promise.all([
      getAssignedFacultyIds(studentProfileId),
      getDepartmentStaffIds(),
    ]);
    const userIds = [...new Set([...faculty, ...staff])];
    if (userIds.length === 0) return;
    await notify({
      userIds,
      trigger: "SCHEDULE_CHANGE",
      title: "An intern's schedule is over 8 hours a day",
      body: `${note}\nTalk with the company about an 8-hour schedule, or decide whether the intern should stay.`,
      link: `/students/${studentProfileId}/attendance#schedule`,
      email: true,
    });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "SCHEDULE_CHANGE", error });
  }
}

const REQUEST_LABEL: Record<string, string> = {
  ABSENCE: "leave",
  OVERTIME: "overtime",
  UNDERTIME: "undertime",
};

// Something now waits on a reviewer: the adviser (time requests, journals) or the
// coordinator (work plans). In-app with a direct link; the adviser's email is the daily
// digest (scheduledNotifications), so this adds no extra emails.
export async function notifySubmittedForReview(args: {
  studentProfileId: string;
  reviewer: "adviser" | "coordinator";
  what: string; // "a work plan", "an overtime request", ...
  link: string;
}) {
  try {
    const [userIds, profile] = await Promise.all([
      args.reviewer === "adviser"
        ? getAssignedFacultyIds(args.studentProfileId)
        : getDepartmentStaffIds(),
      prisma.studentProfile.findUnique({
        where: { id: args.studentProfileId },
        select: { fullName: true, studentNumber: true, user: { select: { fullName: true } } },
      }),
    ]);
    if (userIds.length === 0) return;
    const who = displayName(profile ?? {});
    await notify({
      userIds,
      trigger: "SUBMITTED_FOR_REVIEW",
      title: `${who} submitted ${args.what}`,
      body: "It is waiting for your review.",
      link: args.link,
    });
  } catch (error) {
    console.error("Notification recipient lookup failed", {
      trigger: "SUBMITTED_FOR_REVIEW",
      error,
    });
  }
}

export const timeRequestLabel = (deviationType: string) =>
  `${/^[AEIOU]/i.test(REQUEST_LABEL[deviationType] ?? "") ? "an" : "a"} ${REQUEST_LABEL[deviationType] ?? "time"} request`;

// Workstream H: a final technical report awaits the coordinator's review.
export async function notifyFinalReportSubmitted(studentProfileId: string) {
  try {
    const userIds = await getDepartmentStaffIds();
    if (userIds.length > 0) {
      await notify({
        userIds,
        trigger: "REPORT_SUBMITTED",
        title: "Final technical report submitted",
        body: "An intern submitted their final technical report for review.",
        link: `/students/${studentProfileId}/final-report`,
      });
    }
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "REPORT_SUBMITTED", error });
  }
}

// Workstream H: the coordinator approved or returned the final report.
export async function notifyFinalReportReviewed(
  studentProfileId: string,
  action: "APPROVE" | "RETURN",
  note?: string
) {
  await toStudent(studentProfileId, {
    trigger: action === "APPROVE" ? "REPORT_APPROVED" : "REPORT_RETURNED",
    title: `Your final technical report was ${action === "APPROVE" ? "approved" : "returned"}`,
    body:
      action === "APPROVE"
        ? "Your final technical report was approved. Download the PDF and submit it in Google Classroom."
        : `The coordinator returned your final technical report: ${note ?? ""}`,
    link: `/students/${studentProfileId}/final-report`,
  });
}

// 11 (Workstream L1): leave / OT / UT request approved or returned.
// Workstream L2: a warning, demerit, violation or suspension was recorded.
export async function notifyConductRecordIssued(
  studentProfileId: string,
  categoryLabel: string,
  reason: string
) {
  await toStudent(studentProfileId, {
    trigger: "CONDUCT_RECORD_ISSUED",
    title: `New conduct record: ${categoryLabel}`,
    body: `Your adviser recorded: ${reason}`,
    link: `/students/${studentProfileId}/attendance`,
  });
}

// Go-live item 5: the intern disputed a deduction; the assigned advisers decide.
export async function notifyDeductionDisputed(studentProfileId: string, itemDetail: string) {
  try {
    const facultyIds = await getAssignedFacultyIds(studentProfileId);
    if (facultyIds.length === 0) return;
    await notify({
      userIds: facultyIds,
      trigger: "DEDUCTION_DISPUTED",
      title: "An intern disputed a deduction",
      body: `Disputed: ${itemDetail}. Review it under Conduct & deductions.`,
      link: `/students/${studentProfileId}/attendance`,
      email: true,
    });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "DEDUCTION_DISPUTED", error });
  }
}

export async function notifyDisputeResolved(
  studentProfileId: string,
  itemDetail: string,
  outcome: "ACCEPTED" | "DECLINED",
  note: string
) {
  await toStudent(studentProfileId, {
    trigger: "DEDUCTION_DISPUTE_RESOLVED",
    title:
      outcome === "ACCEPTED"
        ? "Your dispute was accepted: the deduction no longer counts"
        : "Your dispute was declined: the deduction stands",
    body: `${itemDetail}. Adviser's note: ${note}`,
    link: `/students/${studentProfileId}/attendance`,
  });
}

// An intern added a day off for their whole company: every adviser of an intern placed there
// sees it, so a day nobody checked can't quietly excuse absences.
export async function notifyCompanyDayAdded(args: {
  companyId: string;
  name: string;
  date: Date;
  addedByStudentProfileId: string;
}) {
  try {
    const interns = await prisma.studentProfile.findMany({
      where: { companyId: args.companyId, deletedAt: null },
      select: { classGroupId: true, semesterId: true },
    });
    if (interns.length === 0) return;
    const links = await prisma.facultyClassGroup.findMany({
      where: {
        OR: interns.map((i) => ({ classGroupId: i.classGroupId, semesterId: i.semesterId })),
      },
      select: { facultyId: true },
    });
    const day = args.date.toISOString().slice(0, 10);
    await notify({
      userIds: links.map((l) => l.facultyId),
      trigger: "COMPANY_DAY_ADDED",
      title: `Company day off added: ${args.name}`,
      body: `An intern added ${day} as a day off for everyone at their company. Remove it from their Attendance page if it isn't real.`,
      link: `/students/${args.addedByStudentProfileId}/attendance`,
    });
  } catch (error) {
    console.error("Notification recipient lookup failed", { trigger: "COMPANY_DAY_ADDED", error });
  }
}

export async function notifyTimeRequestReviewed(
  studentProfileId: string,
  action: "APPROVE" | "RETURN",
  request: { deviationType: string; date: Date },
  note?: string
) {
  const kind = REQUEST_LABEL[request.deviationType] ?? "time";
  const day = request.date.toISOString().slice(0, 10);
  await toStudent(studentProfileId, {
    trigger: action === "APPROVE" ? "DEVIATION_VALIDATED" : "REQUEST_RETURNED",
    title: `Your ${kind} request for ${day} was ${action === "APPROVE" ? "approved" : "returned"}`,
    body:
      action === "APPROVE"
        ? `Your ${kind} request for ${day} was approved.`
        : `Your adviser returned your ${kind} request for ${day}: ${note ?? ""} Edit it and resubmit.`,
    link: `/students/${studentProfileId}/leave-requests`,
  });
}
