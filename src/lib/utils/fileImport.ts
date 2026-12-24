import * as XLSX from "xlsx";

export interface ParsedRow {
  // 1-indexed to match what a spreadsheet user sees (header occupies row 1).
  rowNumber: number;
  data: Record<string, string>;
}

// Class lists say "Student Number", "Email Address" or "Name"; any spelling maps to the field.
const HEADERS: Record<string, string> = {
  studentnumber: "studentNumber",
  studentno: "studentNumber",
  idnumber: "studentNumber",
  idno: "studentNumber",
  email: "email",
  emailaddress: "email",
  program: "program",
  course: "program",
  classgroup: "classGroup",
  section: "classGroup",
  fullname: "fullName",
  name: "fullName",
  studentname: "fullName",
  requiredhours: "requiredHours",
};
const fieldFor = (header: string) => HEADERS[header.toLowerCase().replace(/[^a-z]/g, "")] ?? header;

export function parseImportFile(buffer: Buffer): ParsedRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, {
    defval: "",
    raw: false,
  });

  return rows.map((data, index) => ({
    rowNumber: index + 2,
    data: Object.fromEntries(Object.entries(data).map(([k, v]) => [fieldFor(k), v])),
  }));
}
