import Link from "next/link";
import { Role, Program } from "@prisma/client";
import { z } from "zod";
import {
  Archive,
  Building2,
  CalendarX,
  ClipboardCheck,
  Download,
  FileClock,
  Gauge,
  GraduationCap,
  Rocket,
  TriangleAlert,
} from "lucide-react";
import { getCoordinatorWaiting } from "@/lib/services/dashboards/waitingService";
import { prisma } from "@/lib/prisma";
import {
  filterRows,
  getComplianceRows,
  resolveDepartmentSemester,
  summarizeByProgram,
  type ComplianceStatus,
} from "@/lib/services/dashboards/complianceService";
import { listSemesters } from "@/lib/services/academic/semesterService";
import { getExpiringMoaRecords } from "@/lib/services/predeployment/companyService";
import { ComplianceTable } from "@/components/compliance-table";
import { InternCharts } from "@/components/intern-charts";
import { EmptyState } from "@/components/empty-state";
import { StatCard, StatStrip } from "@/components/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ComplianceFilters, STATUS_OPTIONS } from "./compliance-filters";

type SearchParams = Record<string, string | string[] | undefined>;

const STATUS_VALUES = STATUS_OPTIONS.map((o) => o.value) as [
  ComplianceStatus,
  ...ComplianceStatus[],
];
const paramSchema = {
  semesterId: z.string().uuid(),
  program: z.nativeEnum(Program),
  status: z.enum(STATUS_VALUES),
  classGroupId: z.string().uuid(),
};

// Invalid or repeated values are treated as unset; a page must never throw on a
// hand-edited URL.
function parseParam<K extends keyof typeof paramSchema>(
  searchParams: SearchParams,
  key: K
): z.infer<(typeof paramSchema)[K]> | undefined {
  const raw = searchParams[key];
  const parsed = paramSchema[key].safeParse(Array.isArray(raw) ? raw[0] : raw);
  return parsed.success ? (parsed.data as z.infer<(typeof paramSchema)[K]>) : undefined;
}

// FR-DB-04: Department Coordinator / Super Admin dashboard.
export async function CoordinatorDashboard({
  role,
  searchParams,
}: {
  role: Role;
  searchParams: SearchParams;
}) {
  const semesterId = parseParam(searchParams, "semesterId");
  const program = parseParam(searchParams, "program");
  const status = parseParam(searchParams, "status");
  const classGroupId = parseParam(searchParams, "classGroupId");

  // Independent fetches run together; only the rows depend on the semester.
  const [requestedSemester, semesters, expiringMoas, totalCompanies, verifiedCompanies, waiting] =
    await Promise.all([
      resolveDepartmentSemester(semesterId),
      listSemesters(),
      getExpiringMoaRecords(30),
      prisma.company.count({ where: { deletedAt: null } }),
      prisma.company.count({ where: { deletedAt: null, isVerified: true } }),
      getCoordinatorWaiting(30),
    ]);

  // A well-formed but unknown semesterId (stale link) falls back to the active
  // semester, with a notice so the change isn't silent.
  const semesterNotFound = Boolean(semesterId) && !requestedSemester;
  const semester = semesterNotFound
    ? await resolveDepartmentSemester(undefined)
    : requestedSemester;

  const allRows = semester
    ? await getComplianceRows({
        kind: "department",
        semesterId: semester.id,
        ...(program ? { program } : {}),
      })
    : [];
  const rows = filterRows(allRows, { status, classGroupId });
  // The classes that have students in this semester (and program), by name.
  const classes = [...new Map(allRows.map((r) => [r.classGroupId, r.classGroup]))]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const programs = summarizeByProgram(allRows).sort((a, b) => a.program.localeCompare(b.program));

  const exportParams = new URLSearchParams();
  if (semesterId && !semesterNotFound) exportParams.set("semesterId", semesterId);
  if (program) exportParams.set("program", program);
  if (status) exportParams.set("status", status);
  if (classGroupId) exportParams.set("classGroupId", classGroupId);
  const exportQuery = exportParams.toString();
  const exportHref = `/api/compliance/export${exportQuery ? `?${exportQuery}` : ""}`;
  // The weekly summary takes the same semester/program filters; its status
  // column already shows each report's state, so the status filter is not sent.
  const weeklyParams = new URLSearchParams();
  if (semesterId && !semesterNotFound) weeklyParams.set("semesterId", semesterId);
  if (program) weeklyParams.set("program", program);
  const weeklyQuery = weeklyParams.toString();
  const weeklySummaryHref = `/api/compliance/weekly-summary${weeklyQuery ? `?${weeklyQuery}` : ""}`;

  return (
    <div className="space-y-4">
      {/* Efficiency item 21: every decision only the coordinator makes, each one link away. */}
      <Card>
        <CardHeader>
          <CardTitle>Waiting on you{waiting.length > 0 && ` (${waiting.length})`}</CardTitle>
          <CardDescription>
            Work plans, final schedule approvals, final reports, disputes, companies and MOAs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {waiting.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is waiting for a decision.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {waiting.map((w) => (
                <li
                  key={w.key}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground" title={w.intern}>
                      {w.intern}
                    </p>
                    <p className="text-xs text-muted-foreground">{w.what}</p>
                  </div>
                  <Link
                    href={w.href}
                    prefetch={false}
                    className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {semester &&
        programs.map((p) => (
          <section key={p.program} aria-label={`${p.program} summary`} className="space-y-2">
            <h2 className="text-sm font-medium text-foreground">{p.program}</h2>
            <StatStrip>
              <StatCard label="Students" value={p.students} icon={GraduationCap} />
              <StatCard
                label="Deployed"
                value={p.deployed}
                icon={Rocket}
                hint={`of ${p.students} students`}
              />
              <StatCard
                label="Average hours"
                value={`${p.avgHoursPercent}%`}
                icon={Gauge}
                hint="of required hours"
              />
              <StatCard
                label="Needs attention"
                value={p.needsAttention}
                icon={TriangleAlert}
                // The intern's move (a report or checklist item missing), not the coordinator's:
                // "Waiting on you" above holds the coordinator's own decisions.
                hint="interns behind on a report or checklist"
              />
            </StatStrip>
          </section>
        ))}

      {semester && (
        <InternCharts
          rows={allRows}
          activeStatus={status}
          statusHref={(s) => {
            // Same filters as the weekly summary link, plus the status (none clears it).
            const p = new URLSearchParams(weeklyParams);
            if (s) p.set("status", s);
            const q = p.toString();
            return `/${q ? `?${q}` : ""}#interns`;
          }}
        />
      )}

      <section aria-label="Host companies" className="space-y-2">
        <h2 className="text-sm font-medium text-foreground">Host companies</h2>
        <StatStrip>
          <StatCard label="Registered" value={totalCompanies} icon={Building2} />
          <StatCard label="Verified" value={verifiedCompanies} icon={Building2} />
          <StatCard
            label="MOAs expiring"
            value={expiringMoas.length}
            icon={FileClock}
            hint="Next 30 days"
          />
        </StatStrip>
      </section>

      <Card id="interns" className="scroll-mt-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Interns</CardTitle>
              <CardDescription>
                {semester
                  ? `Hours, documents and weekly reports for ${semester.name}.`
                  : "Choose a semester to see student compliance."}
              </CardDescription>
            </div>
            {semester && (
              <div className="flex flex-wrap gap-2">
                <a
                  href={exportHref}
                  download
                  className={cn(
                    buttonVariants({ size: "sm", variant: "outline" }),
                    "cursor-pointer gap-1.5 transition-colors duration-200"
                  )}
                >
                  <Download className="size-4" aria-hidden="true" />
                  Export to Excel
                </a>
                {/* An archived semester has no due week to report on: the sheet would be all "Not started". */}
                {!semester.archivedAt && (
                  <a
                    href={weeklySummaryHref}
                    download
                    className={cn(
                      buttonVariants({ size: "sm", variant: "outline" }),
                      "cursor-pointer gap-1.5 transition-colors duration-200"
                    )}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    Export weekly summary
                  </a>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ComplianceFilters
            semesters={semesters}
            semesterId={semesterId}
            program={program}
            status={status}
            classes={classes}
            classGroupId={classGroupId}
          />
          {semesterNotFound && (
            <p
              role="status"
              className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground"
            >
              {semester
                ? "That semester wasn't found — showing the active semester."
                : "That semester wasn't found, and no semester is active."}
            </p>
          )}
          {semester?.archivedAt && (
            <p className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Archive className="size-4 shrink-0" aria-hidden="true" />
              Archived semester — read-only history
            </p>
          )}
          {semester ? (
            <ComplianceTable rows={rows} showProgram />
          ) : (
            <EmptyState
              icon={CalendarX}
              title={
                role === Role.SUPER_ADMIN
                  ? "No active semester — activate one on the Semesters page"
                  : "No active semester — ask a Super Admin to activate one"
              }
              description="You can still pick an archived semester above to review its history."
              action={
                role === Role.SUPER_ADMIN ? (
                  <Link
                    href="/semesters"
                    className={cn(
                      buttonVariants({ size: "sm", variant: "outline" }),
                      "cursor-pointer gap-1.5"
                    )}
                  >
                    <ClipboardCheck className="size-4" aria-hidden="true" />
                    Go to Semesters
                  </Link>
                ) : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
