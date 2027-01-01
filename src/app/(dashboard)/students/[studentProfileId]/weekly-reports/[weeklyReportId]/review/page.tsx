import { notFound, redirect } from "next/navigation";
import { formatCalendarDate } from "@/lib/documents/html";
import { requireUserPage } from "@/lib/auth/session";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getConductDeductions,
  getWeeklyReport,
  isAwaitingReview,
} from "@/lib/services/reports/weeklyReportService";
import { WeeklyReportForm } from "../../weekly-report-form";
import { loadDayNotes } from "@/lib/services/attendance/reportedTimeRecords";
import { reportPeriodEnd } from "@/lib/utils/reportWeek";
import { loadShift } from "@/lib/services/attendance/creditedHours";
import { assertCanAccessStudent, ForbiddenError } from "@/lib/services/accounts/userService";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { weekNumberOf } from "@/lib/documents/weeklyReportData";
import { StatusBadge } from "@/components/status-badge";
import { ClipboardList } from "lucide-react";
import { WeeklyReportReviewActions } from "./review-actions";
import { getAdvisoryView } from "@/lib/ai/display";
import { getAiSettings } from "@/lib/ai/settings";
import { allJobStatuses, jobsOnFor, type JobId } from "@/lib/ai/jobs";
import { AiHints, hasAiHints } from "@/components/ai/ai-hints";
import { AiNotesBeside } from "@/components/ai/ai-notes-beside";
import { hintTrackRecords } from "@/lib/ai/jobs";
import { getReviewQueue, queueReasons } from "@/lib/ai/reviewQueue";
import { displayName } from "@/lib/utils/displayName";
import type { Metadata } from "next";

// Ownership note (pre-flight fix): a role check alone isn't enough — a
// Faculty Adviser must also be assigned to this specific student (same
// FacultyClassGroup rule every other review surface in this plan enforces).
export const metadata: Metadata = { title: "Review weekly report" };

export default async function WeeklyReportReviewPage(props: {
  params: Promise<{ studentProfileId: string; weeklyReportId: string }>;
}) {
  const params = await props.params;
  const user = await requireUserPage();
  if (user.role !== Role.FACULTY_ADVISER) {
    redirect("/");
  }

  try {
    await assertCanAccessStudent(user, params.studentProfileId);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      redirect("/");
    }
    throw error;
  }

  const report = await getWeeklyReport(params.weeklyReportId);
  if (!report) {
    redirect(`/students/${params.studentProfileId}/weekly-reports`);
  }
  // The URL's student was access-checked above, so the report must be theirs (same rule as preview).
  if (report!.studentProfileId !== params.studentProfileId) {
    notFound();
  }
  const [student, weekNo] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { id: params.studentProfileId },
      select: {
        fullName: true,
        studentNumber: true,
        internshipStartDate: true,
        user: { select: { fullName: true } },
      },
    }),
    weekNumberOf(params.studentProfileId, report!.weekStart),
  ]);
  const awaitingReview = isAwaitingReview(report!);

  // FR-AI-05/07: cached hints only, shown while their job is on and the adviser's AI
  // assist switch is on.
  const [on, { similarityThreshold }] = await Promise.all([jobsOnFor(user), getAiSettings()]);
  const view = getAdvisoryView(report!, { on, similarityThreshold });
  // Approve and next: the queue's next week, so the adviser never goes back to the list.
  // Flags are the same ones the queue shows; approving a flagged week asks once more.
  const queue = awaitingReview ? await getReviewQueue(user.id, { on, similarityThreshold }) : [];
  const nextItem = queue.find((q) => q.id !== report!.id);
  const next = nextItem
    ? {
        href: `/students/${nextItem.studentProfileId}/weekly-reports/${nextItem.id}/review`,
        intern: nextItem.intern,
        left: queue.filter((q) => q.id !== report!.id).length,
      }
    : null;
  // The reasons the intern gave on the week's overtime, undertime and absent days, and the shift
  // they are measured against, so the adviser sees why next to each day.
  const [dayNotes, shift] = await Promise.all([
    loadDayNotes(report!.studentProfileId, report!.weekStart, report!.weekEnd),
    loadShift(report!.studentProfileId),
  ]);
  const undecided = Object.values(dayNotes)
    .flatMap((n) => n.records)
    .filter((r) => r.status === "PENDING").length;
  const flags = queueReasons({ ...report!, undecided }, { on, similarityThreshold });
  // Hints vanish while a job is paused (provider limit): say so, so "no copy warning" is not
  // read as "no copying". Looked up only when no report hint job is on.
  const REPORT_JOBS: JobId[] = ["copy", "coverage", "tone", "summary"];
  const hintsPaused =
    user.aiAssist !== false &&
    !REPORT_JOBS.some((j) => on.has(j)) &&
    (await allJobStatuses()).some(
      (s) => REPORT_JOBS.includes(s.job) && s.reason.startsWith("Paused")
    );
  const texts: Record<string, string> = Object.fromEntries(
    report!.dailyEntries.map((e) => [e.id, e.accomplishments ?? ""])
  );
  if (view.similar) {
    // The earlier day belongs to this same intern (the nightly job only compares within one intern).
    const prev = await prisma.dailyReportEntry.findFirst({
      where: {
        id: view.similar.prevEntryId,
        weeklyReport: { studentProfileId: params.studentProfileId },
      },
      select: { accomplishments: true },
    });
    texts[view.similar.prevEntryId] = prev?.accomplishments ?? "";
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="size-5 text-primary" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-foreground">
                Review Weekly Work Report · Week No. {weekNo}
              </h1>
            </div>
            <StatusBadge status={report!.status} />
          </div>
          <CardDescription>
            {displayName(student ?? {})} · WWR{String(weekNo).padStart(2, "0")} ·{" "}
            {formatCalendarDate(new Date(report!.weekStart))} –{" "}
            {formatCalendarDate(reportPeriodEnd(new Date(report!.weekStart), report!.dailyEntries))}
          </CardDescription>
          <p className="text-xs text-muted-foreground">
            Supervisor-signed copies are submitted on Google Classroom, not in IDSMS.
          </p>
        </CardHeader>

        {/* The report itself, so the adviser decides with the entries in front of them; the AI
            notes wait behind a button beside it. */}
        <CardContent className="pt-0">
          <AiNotesBeside
            notes={
              hintsPaused ? (
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                  AI notes are paused (the AI provider&apos;s limit was reached). Review this week
                  yourself; notes come back after the next nightly run.
                </p>
              ) : hasAiHints(view) ? (
                <AiHints
                  view={view}
                  reportId={report!.id}
                  texts={texts}
                  trackRecords={await hintTrackRecords(["summary", "copy", "tone", "coverage"])}
                />
              ) : null
            }
          >
            <WeeklyReportForm
              weeklyReportId={report!.id}
              editable={false}
              notes={dayNotes}
              reviewable
              shift={shift}
              firstWeek={weekNo === 1}
              firstDay={student?.internshipStartDate?.toISOString() ?? null}
              weekEnd={report!.weekEnd.toISOString()}
              priorAccomplishments={[]}
              totals={{
                totalHours: Number(report!.totalHours),
                runningTotal: Number(report!.runningTotal),
                conductDeductions: await getConductDeductions(
                  report!.studentProfileId,
                  report!.weekEnd
                ),
                remainingHours: Number(report!.remainingHours),
              }}
              entries={[...report!.dailyEntries]
                .sort((a, b) => a.reportDate.getTime() - b.reportDate.getTime())
                .map((e) => ({
                  id: e.id,
                  reportDate: e.reportDate.toISOString(),
                  scheduledHours: Number(e.scheduledHours),
                  actualHours: e.actualHours == null ? null : Number(e.actualHours),
                  accomplishments: e.accomplishments,
                  toolsUsed: e.toolsUsed,
                  attendanceStatus: e.attendanceStatus,
                  timeIn: e.timeIn,
                  timeOut: e.timeOut,
                  timeIn2: e.timeIn2,
                  timeOut2: e.timeOut2,
                }))}
            />
          </AiNotesBeside>
        </CardContent>

        <CardContent className="pt-0">
          {awaitingReview ? (
            <WeeklyReportReviewActions
              weeklyReportId={params.weeklyReportId}
              next={next}
              flags={flags}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing to review: this report isn&apos;t waiting for a decision.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
