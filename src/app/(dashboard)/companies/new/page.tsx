import { requireUserPage } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { listPlacementsForStudent } from "@/lib/services/predeployment/placementService";
import { CompanyForm } from "./company-form";
import { PlacementHistory } from "../placement-history";
import { PageHeader } from "@/components/page-header";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Host company" };

export default async function NewCompanyPage() {
  const user = await requireUserPage();
  const intern = user.role === "STUDENT_INTERN";
  const profile = intern
    ? await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { id: true } })
    : null;
  const placements = profile ? await listPlacementsForStudent(profile.id) : [];
  // After a pull-out or transfer the intern adds their next company here.
  const another = placements.length > 0;
  return (
    <div className="space-y-6">
      <PageHeader
        // Interns have no company list to go back to (/companies sends them here).
        back={intern ? undefined : { href: "/companies", label: "Companies" }}
        title={
          intern
            ? another
              ? "Which company are you at now?"
              : "Which company are you placed at?"
            : "Register a company"
        }
        description={
          intern
            ? another
              ? "You were pulled out or transferred. Pick the company (or the school) where you continue; your hours so far carry over."
              : "Pick the company you were placed at from the registered list."
            : "Add a host company. Interns placed there can then pick it."
        }
      />
      <CompanyForm showPositionTitle={intern} />
      <PlacementHistory placements={placements} />
    </div>
  );
}
