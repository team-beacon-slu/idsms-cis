import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { adminResetPassword } from "@/lib/services/accounts/userService";
import { requireUserApi, requireRole } from "@/lib/auth/session";
import { handleApiError } from "@/lib/utils/apiError";

// Adviser note: a forgotten password is reset by the Super admin, who passes on the
// temporary password. Shown once, never stored in plain text, never cached.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireUserApi();
    requireRole(user, [Role.SUPER_ADMIN]);
    if (params.id === user.id) {
      return NextResponse.json(
        { error: "Change your own password from Account settings" },
        { status: 400 }
      );
    }
    const result = await adminResetPassword(params.id, user.id, req.headers.get("x-forwarded-for"));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
