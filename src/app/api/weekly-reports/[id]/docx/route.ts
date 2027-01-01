import { NextRequest, NextResponse } from "next/server";
import { requireUserApi } from "@/lib/auth/session";
import { assertCanAccessStudent } from "@/lib/services/accounts/userService";
import { getWeeklyReport } from "@/lib/services/reports/weeklyReportService";
import { loadWeeklyReportDocumentData } from "@/lib/documents/weeklyReportData";
import { renderWeeklyReportDocx } from "@/lib/documents/weeklyReportDocx";
import { sluFileName } from "@/lib/documents/slu";
import { handleApiError } from "@/lib/utils/apiError";

export const runtime = "nodejs";

// The week's report as a Word file, at any status: the intern edits it, pastes proof into it
// and has the supervisor sign it before turning it in (Jay, 24 Dec). Reading only: getting the
// file never submits or changes the report.
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireUserApi();
    const report = await getWeeklyReport(params.id);
    if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await assertCanAccessStudent(user, report.studentProfileId);

    const data = await loadWeeklyReportDocumentData(params.id);
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const name = sluFileName({ kind: "WWR", week: data.weekNumber }, data.student.name).replace(
      /\.pdf$/,
      ".docx"
    );
    return new NextResponse(new Uint8Array(renderWeeklyReportDocx(data)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        // SLU names are letters only ("WWR03 PenaflorJose"), safe in a header as they are.
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
