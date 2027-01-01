import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Role } from "@prisma/client";
import { requireUserPage } from "@/lib/auth/session";
import { assertCanAccessStudent } from "@/lib/services/accounts/userService";
import { prisma } from "@/lib/prisma";
import { studentName } from "@/lib/utils/displayName";
import { StudentTabs } from "./student-tabs";

// Staff opening an intern's records always see whose they are, a way back, and tabs to the
// intern's other records (before: no name, no Back, a trip to My students per record).
// Students see nothing extra: the sidebar already holds their pages.
export default async function StudentLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ studentProfileId: string }>;
}) {
  const [{ studentProfileId }, user] = await Promise.all([params, requireUserPage()]);
  if (user.role === Role.STUDENT_INTERN) return children;
  // The page itself sends a stranger away; until then show no name.
  const allowed = await assertCanAccessStudent(user, studentProfileId).then(
    () => true,
    () => false
  );
  if (!allowed) return children;
  const profile = await prisma.studentProfile.findUnique({
    where: { id: studentProfileId },
    select: {
      fullName: true,
      studentNumber: true,
      user: { select: { email: true, fullName: true } },
    },
  });
  if (!profile) return children;
  const back =
    user.role === Role.FACULTY_ADVISER
      ? { href: "/my-students", label: "My students" }
      : { href: "/", label: "Dashboard" };

  return (
    <div className="space-y-6">
      <div className="space-y-3 border-b border-border pb-3">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Link
            href={back.href}
            className="inline-flex items-center gap-1.5 font-medium text-brand-700 transition-colors duration-200 hover:text-brand-900"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Link>
          <span aria-hidden="true" className="text-muted-foreground">
            /
          </span>
          <span className="font-semibold text-foreground">{studentName(profile)}</span>
          <span className="text-muted-foreground">{profile.studentNumber}</span>
        </p>
        <StudentTabs base={`/students/${studentProfileId}`} />
      </div>
      {children}
    </div>
  );
}
