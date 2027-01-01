import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { requireUserPage } from "@/lib/auth/session";
import { listClassGroups } from "@/lib/services/academic/classGroupService";
import { listSemesters } from "@/lib/services/academic/semesterService";
import { BulkImportForm } from "./import-form";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Add students" };

const STAFF_ROLES: Role[] = [Role.SUPER_ADMIN, Role.DEPARTMENT_COORDINATOR];

export default async function BulkImportPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const user = await requireUserPage();
  if (!STAFF_ROLES.includes(user.role)) {
    redirect("/");
  }
  const [groups, semesters, { mode }] = await Promise.all([
    listClassGroups(),
    listSemesters(),
    searchParams,
  ]);
  const openSemesters = semesters.filter((s) => !s.archivedAt);

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/users", label: "Back to users" }}
        title="Add students"
        description="Type in one or a few, or upload a whole class list. Each gets a temporary password to share."
      />
      <BulkImportForm
        classGroups={groups.map((g) => ({ id: g.id, label: `${g.name} (${g.program})` }))}
        semesters={openSemesters.map((s) => ({
          id: s.id,
          label: `${s.name} (${s.academicYear})${s.isActive ? " · active" : ""}`,
        }))}
        defaultSemesterId={openSemesters.find((s) => s.isActive)?.id}
        defaultMode={mode === "file" ? "file" : "type"}
      />
    </div>
  );
}
