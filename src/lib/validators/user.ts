import { z } from "zod";
import { Program, Role } from "@prisma/client";
import { emailSchema } from "./auth";

// Staff only: a student needs a profile and checklist rows, which only the class-list
// import creates (bulkImportStudents).
export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Enter their full name").max(150),
  email: emailSchema,
  role: z.enum([Role.FACULTY_ADVISER, Role.DEPARTMENT_COORDINATOR, Role.SUPER_ADMIN]),
});

// Role reassignment isn't exposed here — it has no dedicated service-layer
// audit/session-revocation semantics yet, unlike isActive (setUserActive).
export const updateUserSchema = z.object({
  isActive: z.boolean(),
});

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

// One row of a bulk-import spreadsheet. The class group and semester the
// import targets are chosen once in the upload form, not per row — a "class
// list" is already scoped to a single class group/semester by definition.
// Only the email is required: a Google Classroom roster is names and emails.
export const bulkImportRowSchema = z
  .object({
    fullName: z.preprocess(blankToUndefined, z.string().trim().max(150).optional()),
    studentNumber: z.preprocess(blankToUndefined, z.string().trim().max(32).optional()),
    email: emailSchema,
    // Left out, the program is the class group's ("bsit" reads as BSIT).
    program: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || undefined : v),
      z.enum(Program, "Program must be BSIT, BSCS or BMMA").optional()
    ),
    // Ignored: required hours always come from the program setting (Settings), never the file,
    // so an old or mistyped figure can't become a student's requirement. Kept so old files parse.
    requiredHours: z.unknown().optional(),
    // Efficiency item 30: optional section name ("BSIT 4A"); overrides the class group picked.
    classGroup: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().max(60).optional()
    ),
  })
  .transform((row, ctx) => {
    // SLU addresses are the student number (2235169@slu.edu.ph).
    const local = row.email.split("@")[0];
    const studentNumber = row.studentNumber ?? (/^\d+$/.test(local) ? local : undefined);
    if (!studentNumber) {
      ctx.addIssue({
        code: "custom",
        path: ["studentNumber"],
        message: "Add a student number: this email isn't one",
      });
      return z.NEVER;
    }
    return { ...row, studentNumber };
  });

export const bulkImportRequestSchema = z.object({
  classGroupId: z.uuid(),
  semesterId: z.uuid(),
});

export type BulkImportRow = z.infer<typeof bulkImportRowSchema>;

// Beta Google onboarding: the two things a Google account doesn't tell us.
export const onboardingSchema = z.object({
  studentNumber: z.string().trim().min(1, "Student number is required").max(32),
  classGroupId: z.uuid("Choose your class group"),
});
