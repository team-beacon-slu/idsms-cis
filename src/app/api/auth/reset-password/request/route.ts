import { NextRequest, NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { requestPasswordResetSchema } from "@/lib/validators/auth";
import { requestPasswordReset } from "@/lib/services/accounts/userService";
import { notifyPasswordResetRequested } from "@/lib/services/notifications/notificationEvents";
import { handleApiError } from "@/lib/utils/apiError";

// Looks up the account and tells the Super admins (adviser note: the admin resets it).
// Runs after the response.
async function issueReset(email: string, ipAddress: string | null) {
  const result = await requestPasswordReset(email, ipAddress);
  if (!result) return;
  await notifyPasswordResetRequested(result.userId);
}

// Public route — no auth required, and the response is identical whether or
// not the email exists (FR-UM-10: no email-enumeration leak). All account work
// (lookup, rate-limit count, token write, audit log, email) happens after the
// response, so its timing depends only on the input, never on the account.
// waitUntil keeps it alive on Vercel; on a long-lived server it just runs.
export async function POST(req: NextRequest) {
  try {
    const body = requestPasswordResetSchema.parse(await req.json());
    const ipAddress = req.headers.get("x-forwarded-for");

    waitUntil(
      issueReset(body.email, ipAddress).catch((error) =>
        console.error("[reset-password] background reset failed", error)
      )
    );

    return NextResponse.json({
      message:
        "If an account with that email exists, the Super admin has been asked to reset it. They will give you a temporary password.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
