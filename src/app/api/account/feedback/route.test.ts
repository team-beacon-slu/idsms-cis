/** @jest-environment node */
jest.mock("@/lib/auth/session", () => ({ requireUserApi: jest.fn() }));
jest.mock("@/lib/services/notifications/notificationEvents", () => ({ notifyFeedback: jest.fn() }));

import { NextRequest } from "next/server";
import { prismaMock, resetPrismaMock } from "@/testUtils/prismaMock";
import { requireUserApi } from "@/lib/auth/session";
import { notifyFeedback } from "@/lib/services/notifications/notificationEvents";
import { POST } from "@/app/api/account/feedback/route";

const post = (body: unknown) =>
  new NextRequest("http://localhost/api/account/feedback", {
    method: "POST",
    body: JSON.stringify(body),
  });

beforeEach(() => {
  resetPrismaMock();
  jest.clearAllMocks();
  (requireUserApi as jest.Mock).mockResolvedValue({ id: "u-1", role: "STUDENT_INTERN" });
});

it("records the feedback and sends it to the Super admins", async () => {
  prismaMock.auditLog.count.mockResolvedValue(0 as never);

  const res = await POST(post({ message: "  The calendar is hard to find.  " }));

  expect(res.status).toBe(200);
  expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ action: "FEEDBACK_SENT" }),
    })
  );
  expect(notifyFeedback).toHaveBeenCalledWith("u-1", "The calendar is hard to find.");
});

it("refuses an empty message and a sixth one inside the hour", async () => {
  expect((await POST(post({ message: "   " }))).status).toBe(400);
  prismaMock.auditLog.count.mockResolvedValue(5 as never);
  expect((await POST(post({ message: "again" }))).status).toBe(429);
  expect(notifyFeedback).not.toHaveBeenCalled();
});
