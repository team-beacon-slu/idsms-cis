import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { requireUserPage } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
import { greeting } from "@/lib/utils/greeting";
import { FacultyDashboard } from "./_components/faculty-dashboard";
import { CoordinatorDashboard } from "./_components/coordinator-dashboard";
import { GettingStarted } from "./_components/getting-started";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };

const STAFF_ROLES: Role[] = [Role.SUPER_ADMIN, Role.DEPARTMENT_COORDINATOR];

export default async function DashboardHomePage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const user = await requireUserPage();

  if (STAFF_ROLES.includes(user.role)) {
    return (
      <div className="space-y-6">
        <PageHeader
          hero
          greeting={greeting()}
          title="Cluster overview"
          description="Every intern this semester: hours, requirements and weekly reports."
        />
        <GettingStarted role={user.role} />
        <CoordinatorDashboard role={user.role} searchParams={searchParams} />
      </div>
    );
  }
  if (user.role === Role.FACULTY_ADVISER) {
    return (
      <div className="space-y-6">
        <PageHeader
          hero
          greeting={greeting()}
          title="Advising overview"
          description="Your class groups: what is waiting for your review, then each intern."
        />
        <GettingStarted role={user.role} />
        <FacultyDashboard facultyId={user.id} />
      </div>
    );
  }

  // Adviser note: no homepage for interns; they land on their weekly reports. Hours and the
  // projected finish are on Attendance, returned work arrives in notifications.
  const own = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  if (own) redirect(`/students/${own.id}/weekly-reports`);
  // No profile yet: /weekly-reports would send them back here, so stop with a message.
  return (
    <PageHeader
      title="My internship"
      description="Your student profile is not set up yet. Ask your internship coordinator."
    />
  );
}
