import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Search, Building2, ShieldCheck, Plus } from "lucide-react";
import { requireUserPage } from "@/lib/auth/session";
import {
  listCompanies,
  listDuplicateCompanyGroups,
} from "@/lib/services/predeployment/companyService";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { StatCard, StatStrip } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { WORK_MODALITY_LABEL } from "@/lib/utils/labels";
import { MergeDuplicates } from "./merge-duplicates";
import { AiDuplicates } from "./ai-duplicates";
import { connectionFor } from "@/lib/ai/jobs";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Companies" };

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

// The adviser: students should not see the company directory, only their own host company.
async function studentCompanyId(userId: string) {
  const profile = await prisma.studentProfile.findUnique({
    where: { userId },
    select: { companyId: true },
  });
  return profile?.companyId ?? null;
}

// Staff browse every host company; a student is sent to their own (or to registration).
export default async function CompaniesPage(props: { searchParams: Promise<{ search?: string }> }) {
  const searchParams = await props.searchParams;
  const user = await requireUserPage();
  if (user.role === "STUDENT_INTERN") {
    const own = await studentCompanyId(user.id);
    redirect(own ? `/companies/${own}` : "/companies/new");
  }
  const canMerge = user.role === "DEPARTMENT_COORDINATOR" || user.role === "SUPER_ADMIN";
  const [companies, duplicates, aiOn] = await Promise.all([
    listCompanies({ search: searchParams.search }),
    canMerge ? listDuplicateCompanyGroups() : [],
    canMerge ? connectionFor("companies", user).then(Boolean) : false,
  ]);
  const verifiedCount = companies.filter((c) => c.isVerified).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companies"
        description="Host companies registered for student internships."
        actions={
          <Button asChild className="cursor-pointer">
            <Link href="/companies/new" className="gap-2">
              <Plus className="size-4" aria-hidden="true" />
              Register company
            </Link>
          </Button>
        }
      />

      <StatStrip>
        <StatCard label="Registered companies" value={companies.length} icon={Building2} />
        <StatCard label="Verified" value={verifiedCount} icon={ShieldCheck} />
      </StatStrip>

      {(duplicates.length > 0 || aiOn) && (
        <Card>
          <CardHeader>
            <CardTitle>Possible duplicates</CardTitle>
            <CardDescription>
              These look like the same company registered twice. Merging moves their interns and
              MOAs onto the one you keep and hides the rest; nothing is deleted.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {duplicates.map((group) => (
              <MergeDuplicates key={group[0].id} group={group} />
            ))}
            {aiOn && <AiDuplicates />}
          </CardContent>
        </Card>
      )}

      <form className="flex gap-2">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            name="search"
            placeholder="Search by name..."
            defaultValue={searchParams.search}
            className="flex h-9 w-full rounded-md border border-input bg-card py-1 pr-3 pl-9 text-sm transition-colors duration-200 placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
          />
        </div>
        <Button type="submit" variant="outline" className="cursor-pointer">
          Search
        </Button>
      </form>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <Table>
          <TableCaption className="sr-only">Registered companies</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Modality</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.map((company) => (
              <TableRow key={company.id}>
                <TableCell>
                  <Link
                    href={`/companies/${company.id}`}
                    className="cursor-pointer font-medium text-primary transition-colors duration-200 hover:text-primary/80 hover:underline"
                  >
                    {company.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {WORK_MODALITY_LABEL[company.workModality]}
                </TableCell>
                <TableCell>
                  <VerificationPill isVerified={company.isVerified} />
                </TableCell>
              </TableRow>
            ))}
            {companies.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-14 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Building2 className="size-5 text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm font-medium text-foreground">No companies found</p>
                    <p className="text-sm text-muted-foreground">
                      Register the first host company to get started.
                    </p>
                    {!searchParams.search && (
                      <Button asChild size="sm" className="mt-2 cursor-pointer">
                        <Link href="/companies/new">Register the first company</Link>
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
