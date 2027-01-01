import type { MoaStatus, WorkModality } from "@prisma/client";

export const WORK_MODALITY_LABEL: Record<WorkModality, string> = {
  ON_SITE: "On-site",
  WORK_FROM_HOME: "Work from home",
  HYBRID: "Hybrid",
};

// Adviser note: plain words for the MOA steps, not FOR_UNIVERSITY_REVIEW.
export const MOA_STATUS_LABEL: Record<MoaStatus, string> = {
  DRAFTING: "Drafting",
  PENDING: "Pending",
  FOR_HTE_REVIEW: "With the company (HTE)",
  FOR_UNIVERSITY_REVIEW: "With SLU for review",
  APPROVED_ACTIVE: "Signed and active",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  ARCHIVED: "Archived",
};
