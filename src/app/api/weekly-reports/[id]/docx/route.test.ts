/** @jest-environment node */
jest.mock("@/lib/auth/session", () => ({ requireUserApi: jest.fn() }));
jest.mock("@/lib/services/accounts/userService", () => {
  class ForbiddenError extends Error {}
  return { ForbiddenError, assertCanAccessStudent: jest.fn() };
});
jest.mock("@/lib/services/reports/weeklyReportService", () => ({ getWeeklyReport: jest.fn() }));
jest.mock("@/lib/documents/weeklyReportData", () => ({ loadWeeklyReportDocumentData: jest.fn() }));
jest.mock("@/lib/documents/weeklyReportDocx", () => ({
  renderWeeklyReportDocx: jest.fn(() => Buffer.from("PK-docx")),
}));
jest.mock("@/lib/utils/apiError", () => ({
  handleApiError: (error: Error) =>
    Response.json(
      { error: error.message },
      { status: error.constructor.name === "ForbiddenError" ? 403 : 400 }
    ),
}));

import { NextRequest } from "next/server";
import { requireUserApi } from "@/lib/auth/session";
import { assertCanAccessStudent, ForbiddenError } from "@/lib/services/accounts/userService";
import { getWeeklyReport } from "@/lib/services/reports/weeklyReportService";
import { loadWeeklyReportDocumentData } from "@/lib/documents/weeklyReportData";
import { GET } from "@/app/api/weekly-reports/[id]/docx/route";

const params = { params: Promise.resolve({ id: "wr-1" }) };
const req = () => new NextRequest("http://localhost/api/weekly-reports/wr-1/docx");

beforeEach(() => {
  jest.clearAllMocks();
  (requireUserApi as jest.Mock).mockResolvedValue({ id: "u-1", role: "STUDENT_INTERN" });
  (getWeeklyReport as jest.Mock).mockResolvedValue({
    id: "wr-1",
    studentProfileId: "p-1",
    status: "DRAFT",
  });
  (loadWeeklyReportDocumentData as jest.Mock).mockResolvedValue({
    weekNumber: 3,
    student: { name: "Peñaflor, José R." },
  });
});

it("sends a draft as a Word file named the SLU way", async () => {
  const res = await GET(req(), params);
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toContain("wordprocessingml.document");
  const cd = res.headers.get("Content-Disposition")!;
  expect(cd).toContain('filename="WWR03 PenaflorJose.docx"');
  expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("PK-docx");
});

it("refuses someone who can't see the student", async () => {
  (assertCanAccessStudent as jest.Mock).mockRejectedValue(new ForbiddenError("no"));
  const res = await GET(req(), params);
  expect(res.status).toBe(403);
  expect(loadWeeklyReportDocumentData).not.toHaveBeenCalled();
});

it("404s a report that doesn't exist", async () => {
  (getWeeklyReport as jest.Mock).mockResolvedValue(null);
  expect((await GET(req(), params)).status).toBe(404);
});
