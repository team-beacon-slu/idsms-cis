import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { addCompanySupervisor, getCompany } from "@/lib/services/predeployment/companyService";
import { requireRole, requireUserApi } from "@/lib/auth/session";
import { handleApiError } from "@/lib/utils/apiError";

// Adviser notes: staff keep the company's supervisors per department.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireUserApi();
    requireRole(user, [Role.FACULTY_ADVISER, Role.DEPARTMENT_COORDINATOR, Role.SUPER_ADMIN]);
    const company = await getCompany(params.id);
    if (!company || company.deletedAt) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const row = await addCompanySupervisor(
      params.id,
      await req.json(),
      user.id,
      req.headers.get("x-forwarded-for")
    );
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
