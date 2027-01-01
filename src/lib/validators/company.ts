import { z } from "zod";
import { MoaStatus, Program, WorkModality } from "@prisma/client";

// Adviser notes (035): the contact person is not the interns' supervisor; an empty field is null.
const contactFields = {
  contactName: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .optional(),
  contactPosition: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .optional(),
  contactDetails: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .optional(),
};

export const createCompanySchema = z.object({
  name: z.string().min(1, "Company name is required"),
  address: z.string().min(1, "Address is required"),
  workModality: z.enum(WorkModality),
  supervisorName: z.string().min(1, "Supervisor name is required"),
  supervisorContact: z.string().min(1, "Supervisor contact is required"),
  ...contactFields,
  // Only meaningful when the caller is (or is acting on behalf of) a student —
  // see companyService.createCompany.
  positionTitle: z.string().min(1).optional(),
  linkToStudentProfileId: z.uuid().optional(),
});

// isVerified is split out in the route handler (calls companyService's
// distinct setCompanyVerified, which logs a dedicated audit action) rather
// than folded into a generic field update — but both arrive via the same
// PATCH /api/companies/[id] body for a simpler client-side contract.
export const updateCompanySchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200).optional(),
  address: z.string().trim().min(1, "Address is required").max(500).optional(),
  workModality: z.enum(WorkModality).optional(),
  supervisorName: z.string().min(1).optional(),
  supervisorContact: z.string().min(1).optional(),
  isForeign: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  // Adviser notes (035): the contact person, staff only; an empty field clears it.
  ...contactFields,
});

// Validated against the route's *assembled* object (after it resolves
// whether the request carried a link or an uploaded file), not the raw
// request body — that's what lets .refine() enforce "exactly one of
// documentUrl/documentPath" as an ordinary ZodError (mapped to 400 by
// handleApiError) instead of inventing a parallel validation-error type.
export const createMoaRecordSchema = z
  .object({
    id: z.uuid().optional(),
    companyId: z.uuid(),
    documentUrl: z.url().optional(),
    documentPath: z.string().min(1).optional(),
    validFrom: z.coerce.date(),
    validTo: z.coerce.date(),
    programsCovered: z.array(z.enum(Program)).min(1, "Select at least one program"),
    // Where it stands when recorded; Expiring/Expired/Archived come later, never at creation.
    status: z
      .enum([
        MoaStatus.DRAFTING,
        MoaStatus.PENDING,
        MoaStatus.FOR_HTE_REVIEW,
        MoaStatus.FOR_UNIVERSITY_REVIEW,
        MoaStatus.APPROVED_ACTIVE,
      ])
      .optional(),
  })
  .refine((data) => Boolean(data.documentUrl) !== Boolean(data.documentPath), {
    message: "Provide either a document link or an uploaded file, not both or neither",
    path: ["documentUrl"],
  })
  .refine((data) => data.validTo > data.validFrom, {
    message: "validTo must be after validFrom",
    path: ["validTo"],
  });

export const updateMoaStatusSchema = z.object({
  status: z.enum(MoaStatus),
  remarks: z.string().trim().max(1000).optional(),
});

export const listCompaniesQuerySchema = z.object({
  search: z.string().optional(),
});

export const joinCompanySchema = z.object({ positionTitle: z.string().trim().min(1).optional() });

export const mergeCompaniesSchema = z.object({
  keepId: z.uuid(),
  mergeIds: z.array(z.uuid()).min(1).max(20),
});
