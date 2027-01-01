const REQUIREMENT_LABELS: Record<string, string> = {
  MEDICAL_CERTIFICATE: "Medical certificate",
  PSYCHOLOGICAL_CLEARANCE: "Accomplished psychological test",
  PARENT_CONSENT_UNDERTAKING: "Parent consent and undertaking",
  COMPANY_REPLY_FORM: "Company reply form",
  DATA_PRIVACY_ORIENTATION: "Data privacy orientation",
  INTERNSHIP_ORIENTATION: "Internship orientation",
  GOVERNMENT_COMPANY_PERMIT: "DTI and SEC registration",
  WORK_PLAN: "Work plan",
  MOA: "Memorandum of Agreement (MOA)",
  PROOF_OF_CORPORATE_LEGITIMACY: "Proof of legitimacy (HTE outside the Philippines)",
  INTERNSHIP_AGREEMENT: "Internship agreement",
};

// customName: a coordinator-added (CUSTOM) requirement shows its own name.
export function requirementLabel(type: string, customName?: string | null): string {
  if (customName) return customName;
  return REQUIREMENT_LABELS[type] ?? type.replaceAll("_", " ").toLowerCase();
}
