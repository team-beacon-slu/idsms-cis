import { Program } from "@prisma/client";
import { Button } from "@/components/ui/button";
import type { ComplianceStatus } from "@/lib/services/dashboards/complianceService";
import { selectClassName } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const STATUS_OPTIONS: Array<{ value: ComplianceStatus; label: string }> = [
  { value: "NOT_DEPLOYED", label: "Not deployed" },
  { value: "NEEDS_ATTENTION", label: "Needs attention" },
  { value: "ON_TRACK", label: "On track" },
  { value: "COMPLETED", label: "Completed" },
];

const selectClass = cn(selectClassName, "w-auto max-w-full min-w-40");

export interface SemesterOption {
  id: string;
  name: string;
  academicYear: string;
  isActive: boolean;
  archivedAt: Date | null;
}

// A plain GET form: works with the keyboard and without JavaScript. Each select
// has a visible label; submitting reloads the dashboard with the new params.
export function ComplianceFilters({
  semesters,
  semesterId,
  program,
  status,
  classes,
  classGroupId,
}: {
  semesters: SemesterOption[];
  semesterId: string | undefined;
  program: Program | undefined;
  status: ComplianceStatus | undefined;
  classes: Array<{ id: string; name: string }>;
  classGroupId: string | undefined;
}) {
  return (
    <form
      method="get"
      action="/"
      aria-label="Filter students"
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex max-w-full min-w-0 flex-col gap-1">
        <label htmlFor="filter-semester" className="text-xs font-medium text-muted-foreground">
          Semester
        </label>
        <select
          id="filter-semester"
          name="semesterId"
          defaultValue={semesterId ?? ""}
          className={selectClass}
        >
          <option value="">Active semester</option>
          {semesters.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.academicYear})
              {s.archivedAt ? " - archived" : s.isActive ? " - active" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="flex max-w-full min-w-0 flex-col gap-1">
        <label htmlFor="filter-program" className="text-xs font-medium text-muted-foreground">
          Program
        </label>
        <select
          id="filter-program"
          name="program"
          defaultValue={program ?? ""}
          className={selectClass}
        >
          <option value="">All programs</option>
          {Object.values(Program).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <div className="flex max-w-full min-w-0 flex-col gap-1">
        <label htmlFor="filter-class" className="text-xs font-medium text-muted-foreground">
          Class
        </label>
        <select
          id="filter-class"
          name="classGroupId"
          defaultValue={classGroupId ?? ""}
          className={selectClass}
        >
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex max-w-full min-w-0 flex-col gap-1">
        <label htmlFor="filter-status" className="text-xs font-medium text-muted-foreground">
          Status
        </label>
        <select
          id="filter-status"
          name="status"
          defaultValue={status ?? ""}
          className={selectClass}
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" variant="secondary" className="cursor-pointer">
        Apply filters
      </Button>
    </form>
  );
}
