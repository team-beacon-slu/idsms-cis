import { notFound } from "next/navigation";
import { formatCalendarDate } from "@/lib/documents/html";
import { WORK_MODALITY_LABEL } from "@/lib/utils/labels";
import Link from "next/link";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MapPin, Briefcase, User, Phone, ShieldCheck, Plus, Lock } from "lucide-react";
import { requireUserPage } from "@/lib/auth/session";
import {
  ALLOWED_MOA_TRANSITIONS,
  getCompany,
  listCompanySupervisors,
  latestMoaRemarks,
  listMoaRecordsForCompany,
} from "@/lib/services/predeployment/companyService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CompanyVerifyToggle } from "./company-verify-toggle";
import { CompanyForeignToggle } from "./company-foreign-toggle";
import { MoaStatusActions } from "./moa-status-actions";
import { CompanyReplyForm } from "./company-reply-form";
import { DayList } from "../../calendar/day-list";
import { listCompanyDays } from "@/lib/services/calendar/companyDaysService";
import {
  NoteRetractionButton,
  PullOutForm,
  SupervisorChangeForm,
  VisitForm,
} from "./placement-actions";
import { PlacementHistory } from "../placement-history";
import { CompanyDetailsForm, CompanySupervisors, ContactPersonForm } from "./company-contacts";
import {
  listPlacementsForCompany,
  PULL_OUT_ROLES,
  listPlacementsForStudent,
} from "@/lib/services/predeployment/placementService";
import { listVisits, VISITORS } from "@/lib/services/predeployment/visitService";
import {
  getCompanyFeedback,
  MIN_GROUP,
  REPLY_EDITORS,
} from "@/lib/services/predeployment/companyEvaluationService";
import { displayName } from "@/lib/utils/displayName";
import type { Metadata } from "next";
import { BackLink } from "@/components/page-header";

const STAFF_ROLES: Role[] = [Role.FACULTY_ADVISER, Role.DEPARTMENT_COORDINATOR, Role.SUPER_ADMIN];

function RatingList({
  title,
  items,
  start,
}: {
  title: string;
  items: { label: string; average: number }[];
  start: number;
}) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase">{title}</h3>
      <dl className="divide-y rounded-lg border border-border">
        {items.map((a, i) => (
          <div key={i} className="flex items-start justify-between gap-4 p-3">
            <dt className="text-sm">
              {start + i}. {a.label}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{a.average}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function VerificationPill({ isVerified }: { isVerified: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium",
        isVerified
          ? "border-green-200 bg-green-50 text-green-700"
          : "border-slate-200 bg-slate-100 text-slate-700"
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", isVerified ? "bg-green-500" : "bg-slate-400")}
        aria-hidden="true"
      />
      {isVerified ? "Verified" : "Unverified"}
    </span>
  );
}

export const metadata: Metadata = { title: "Company" };

export default async function CompanyDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await requireUserPage();
  const company = await getCompany(params.id);
  if (!company) {
    notFound();
  }
  const own =
    user.role === Role.STUDENT_INTERN
      ? await prisma.studentProfile.findUnique({
          where: { userId: user.id },
          select: { id: true, companyId: true },
        })
      : null;
  if (user.role === Role.STUDENT_INTERN && own?.companyId !== company.id) notFound(); // own company only

  const isStaff = STAFF_ROLES.includes(user.role);
  // FR-MOA-07: MOA records are restricted to staff — never fetched or shown
  // to a student, not even an empty list.
  const [moaRecords, feedback] = isStaff
    ? await Promise.all([listMoaRecordsForCompany(params.id), getCompanyFeedback(params.id)])
    : [[], null];
  const moaRemarks =
    moaRecords.length > 0 ? await latestMoaRemarks(moaRecords.map((m) => m.id)) : new Map();
  const [placements, visits] = isStaff
    ? await Promise.all([listPlacementsForCompany(params.id), listVisits(params.id)])
    : [[], []];
  const myPlacements = own ? await listPlacementsForStudent(own.id) : [];
  const myPlacement =
    myPlacements.find((p) => p.companyId === company.id && p.endedOn === null) ?? null;
  // The intern sees their own current supervisor (after a change), not just the company's.
  const mySupervisor = myPlacement?.supervisors.at(-1);
  // Staff keep it; the intern picks from it on a change of supervisor (adviser notes).
  const supervisorList = isStaff || myPlacement ? await listCompanySupervisors(company.id) : [];
  const canReply = REPLY_EDITORS.includes(user.role);
  const canAddDays = user.role === Role.DEPARTMENT_COORDINATOR || user.role === Role.SUPER_ADMIN;
  const canPullOut = PULL_OUT_ROLES.includes(user.role);
  const companyDays = canAddDays
    ? (await listCompanyDays()).filter((d) => d.companyId === company.id)
    : [];

  return (
    <div className="space-y-6">
      <BackLink href="/companies" label="Companies" />
      <Card>
        <CardHeader>
          <CardTitle as="div" className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{company.name}</h1>
            <VerificationPill isVerified={company.isVerified} />
            {company.isForeign && (
              <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-900">
                Outside the Philippines
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{company.address}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-foreground">
            <Briefcase className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Modality: {WORK_MODALITY_LABEL[company.workModality]}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-foreground">
            <User className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{mySupervisor?.supervisorName ?? company.supervisorName}</span>
            <Phone className="ml-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="text-muted-foreground">
              {mySupervisor?.supervisorContact ?? company.supervisorContact}
            </span>
          </div>

          {isStaff && (
            <div className="mt-4 rounded-lg border border-dashed border-border bg-muted/30 p-4">
              <div className="mb-3 flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                <Lock className="size-3.5" aria-hidden="true" />
                Staff
              </div>
              <div className="flex flex-wrap gap-2">
                <CompanyVerifyToggle companyId={company.id} isVerified={company.isVerified} />
                <CompanyForeignToggle companyId={company.id} isForeign={company.isForeign} />
              </div>
              <h2 className="mt-4 mb-2 text-sm font-semibold">Company details</h2>
              <CompanyDetailsForm
                companyId={company.id}
                initial={{
                  name: company.name,
                  address: company.address,
                  workModality: company.workModality,
                }}
              />
              {/* Adviser notes: the contact person is for staff; interns never see it. */}
              <h2 className="mt-4 mb-2 text-sm font-semibold">Contact person</h2>
              <ContactPersonForm
                companyId={company.id}
                initial={{
                  contactName: company.contactName ?? "",
                  contactPosition: company.contactPosition ?? "",
                  contactDetails: company.contactDetails ?? "",
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {isStaff && (
        <Card className="border-primary/20">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
              <CardTitle className="flex items-center gap-2">
                MOA records
                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  <ShieldCheck className="size-3" aria-hidden="true" />
                  Staff only
                </span>
              </CardTitle>
            </div>
            <Button asChild size="sm" className="cursor-pointer">
              <Link href={`/companies/${company.id}/moa/new`} className="gap-1.5">
                <Plus className="size-4" aria-hidden="true" />
                Add MOA
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <Table>
                <TableCaption className="sr-only">MOA records for {company.name}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Status</TableHead>
                    <TableHead>Valid from</TableHead>
                    <TableHead>Valid to</TableHead>
                    <TableHead>Programs</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {moaRecords.map((moa) => (
                    <TableRow key={moa.id}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={moa.status} />
                          {/* shortcut: only Drive links are shown; an uploaded file (API only) needs a file route. */}
                          {moa.documentUrl && (
                            <a
                              href={moa.documentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-primary underline"
                            >
                              MOA file
                            </a>
                          )}
                        </div>
                        {moaRemarks.get(moa.id) && (
                          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                            {moaRemarks.get(moa.id)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>{formatCalendarDate(new Date(moa.validFrom))}</TableCell>
                      <TableCell>{formatCalendarDate(new Date(moa.validTo))}</TableCell>
                      <TableCell>{moa.programsCovered.join(", ")}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <MoaStatusActions
                            moaId={moa.id}
                            current={moa.status}
                            nextStatuses={ALLOWED_MOA_TRANSITIONS[moa.status]}
                          />
                          <Link
                            href={`/companies/${company.id}/moa/new?renew=${moa.id}`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            Renew
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {moaRecords.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        No MOA records yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {myPlacement && !myPlacement.retractionFiledAt && (
        <Card>
          <CardHeader>
            <CardTitle>Change of supervisor</CardTitle>
            <p className="text-sm text-muted-foreground">
              If someone else at this company now supervises you, record them here from the day it
              changed. Your weekly reports from that day print the new supervisor; earlier weeks
              keep the old one.
            </p>
          </CardHeader>
          <CardContent>
            <SupervisorChangeForm placementId={myPlacement.id} options={supervisorList} />
          </CardContent>
        </Card>
      )}

      <PlacementHistory placements={myPlacements} />

      {isStaff && (
        <Card>
          <CardHeader>
            <CardTitle>Supervisors by department</CardTitle>
            <p className="text-sm text-muted-foreground">
              Everyone who supervises interns here. When an intern moves to another department, they
              pick their new supervisor from this list.
            </p>
          </CardHeader>
          <CardContent>
            <CompanySupervisors companyId={company.id} supervisors={supervisorList} />
          </CardContent>
        </Card>
      )}

      {canAddDays && (
        <Card>
          <CardHeader>
            <CardTitle>Company days off</CardTitle>
            <p className="text-sm text-muted-foreground">
              An anniversary, a company holiday or a work suspension: a day off only for the interns
              placed here. It shows on their calendar and weekly report.
            </p>
          </CardHeader>
          <CardContent>
            <DayList
              id="company-day"
              endpoint="/api/company-days"
              companyId={company.id}
              days={companyDays.map((d) => ({
                id: d.id,
                date: d.date.toISOString(),
                name: d.name,
              }))}
              nameLabel="Reason"
              placeholder="e.g. Company anniversary"
              addedMessage="Day off added for this company's interns"
              removedMessage="Day off removed"
            />
          </CardContent>
        </Card>
      )}

      {isStaff && (
        <Card>
          <CardHeader>
            <CardTitle>Placements and visits</CardTitle>
            <p className="text-sm text-muted-foreground">
              Every intern placed here, current and past, and SAMCIS&apos;s company visits.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Interns placed</h2>
              {placements.length === 0 ? (
                <p className="text-sm text-muted-foreground">No interns placed here yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border text-sm">
                  {placements.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3"
                    >
                      <span>
                        <Link
                          href={`/students/${p.studentProfile.id}/weekly-reports`}
                          className="font-medium underline-offset-2 hover:underline"
                        >
                          {displayName(p.studentProfile)}
                        </Link>
                        <span className="text-muted-foreground">
                          {" "}
                          · {p.studentProfile.semester.name} · {formatCalendarDate(p.startedOn)} –{" "}
                          {p.endedOn
                            ? `${formatCalendarDate(p.endedOn)} (${p.endReason === "RETRACTED" ? "retracted" : "completed"})`
                            : "now"}
                          {!p.endedOn && (
                            <>
                              {" · supervisor: "}
                              {p.supervisors[0]
                                ? `${p.supervisors[0].department ? `${p.supervisors[0].department} · ` : ""}${p.supervisors[0].supervisorName}`
                                : company.supervisorName}
                            </>
                          )}
                        </span>
                      </span>
                      {canPullOut && !p.endedOn && !p.retractionFiledAt && (
                        <PullOutForm studentProfileId={p.studentProfile.id} />
                      )}
                      {canPullOut && !p.endedOn && p.retractionFiledAt && (
                        <span className="flex items-center gap-2">
                          <a
                            href={`/api/placements/${p.id}/notice`}
                            className="text-xs text-primary underline"
                          >
                            Notice
                          </a>
                          <NoteRetractionButton placementId={p.id} />
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">OJT Visitation</h2>
              {visits.length > 0 && (
                <ul className="divide-y rounded-lg border text-sm">
                  {visits.map((v) => (
                    <li key={v.id} className="p-3">
                      <span className="font-medium">{formatCalendarDate(v.visitedOn)}</span>{" "}
                      <span className="text-muted-foreground">
                        ·{" "}
                        {v.mode === "ONLINE"
                          ? "online meeting"
                          : v.mode === "CALL"
                            ? "phone call"
                            : "on site"}{" "}
                        · {displayName(v.visitor)}
                      </span>
                      {v.notes && <p className="mt-1 text-muted-foreground">{v.notes}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {VISITORS.includes(user.role) && <VisitForm companyId={company.id} />}
            </section>
          </CardContent>
        </Card>
      )}

      {feedback && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
              <CardTitle className="flex items-center gap-2">
                Interns&apos; experience
                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  <ShieldCheck className="size-3" aria-hidden="true" />
                  Staff only
                </span>
              </CardTitle>
            </div>
            <p className="text-sm text-muted-foreground">
              Facts and ratings appear once {MIN_GROUP} interns are behind them, pooled across
              terms, so no one intern can be singled out. No score or verdict: whether to keep
              partnering is the coordinator&apos;s call.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Facts</h2>
              <p className="text-sm">
                {feedback.internCount === 0
                  ? "No interns placed here yet."
                  : feedback.facts
                    ? `Interns placed: ${feedback.placements.map((p) => `${p.term} (${p.count})`).join(", ")}.`
                    : `Interns placed: ${feedback.internCount}.`}
              </p>
              {feedback.facts ? (
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Fact
                    label="Average confirmed hours a week"
                    value={String(feedback.facts.averageWeeklyHours)}
                  />
                  <Fact
                    label="Weekly reports on time"
                    value={
                      feedback.facts.onTimeShare === null ? "—" : `${feedback.facts.onTimeShare}%`
                    }
                  />
                  <Fact
                    label="Approved overtime requests"
                    value={String(feedback.facts.overtime)}
                  />
                  <Fact label="Approved absences" value={String(feedback.facts.absences)} />
                </dl>
              ) : (
                feedback.internCount > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Shown once {MIN_GROUP} interns have been placed here ({feedback.internCount} so
                    far).
                  </p>
                )
              )}
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Interns&apos; ratings</h2>
              {feedback.ratings ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Averages of {feedback.ratings.count} FM-VAA-052 evaluations, 4 (advanced /
                    highly satisfactory) to 1 (low / not satisfactory).
                  </p>
                  <RatingList
                    title="Obligations as per CMO No. 104 S. 2017"
                    items={feedback.ratings.obligations}
                    start={1}
                  />
                  <RatingList
                    title="Internship quality"
                    items={feedback.ratings.quality}
                    start={17}
                  />
                  {(
                    [
                      ["What interns liked most", feedback.ratings.comments.liked],
                      ["What the company could improve", feedback.ratings.comments.improve],
                      ["Other comments", feedback.ratings.comments.comment],
                    ] as const
                  ).map(
                    ([title, list]) =>
                      list.length > 0 && (
                        <div key={title} className="space-y-2">
                          <h3 className="text-xs font-semibold text-muted-foreground uppercase">
                            {title}
                          </h3>
                          <ul className="space-y-2">
                            {list.map((c, i) => (
                              <li key={i} className="rounded-lg bg-muted/40 p-3 text-sm">
                                {c}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Shown once {MIN_GROUP} interns have evaluated this company (
                  {feedback.evaluationCount} so far).
                </p>
              )}
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Company&apos;s reply</h2>
              {canReply ? (
                <CompanyReplyForm companyId={company.id} current={feedback.reply?.text ?? ""} />
              ) : feedback.reply ? (
                <p className="text-sm">{feedback.reply.text}</p>
              ) : (
                <p className="text-sm text-muted-foreground">No reply recorded.</p>
              )}
              {feedback.reply?.at && (
                <p className="text-xs text-muted-foreground">
                  Recorded {formatCalendarDate(new Date(feedback.reply.at))}
                </p>
              )}
            </section>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
