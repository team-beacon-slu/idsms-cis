import * as XLSX from "xlsx";

export interface ParsedRow {
  // 1-indexed to match what a spreadsheet user sees (header occupies row 1).
  rowNumber: number;
  data: Record<string, string>;
}

// Class lists say "Student Number", "Email Address" or "Last Name"; any spelling maps to the
// field. Not "Section"/"Course": their values ("9405A", "BS Information Technology") rarely
// match a class group or program exactly, so they stay ignored and the picked group applies.
const HEADERS: Record<string, string> = {
  studentnumber: "studentNumber",
  studentno: "studentNumber",
  studentid: "studentNumber",
  idnumber: "studentNumber",
  idno: "studentNumber",
  id: "studentNumber",
  email: "email",
  emailaddress: "email",
  program: "program",
  classgroup: "classGroup",
  fullname: "fullName",
  name: "fullName",
  studentname: "fullName",
  lastname: "lastName",
  surname: "lastName",
  familyname: "lastName",
  firstname: "firstName",
  givenname: "firstName",
  middlename: "middleName",
  middleinitial: "middleName",
  requiredhours: "requiredHours",
};
// SheetJS renames a repeated header "Name_1"; it still means Name.
const fieldFor = (header: string) =>
  HEADERS[
    header
      .replace(/_\d+$/, "")
      .toLowerCase()
      .replace(/[^a-z]/g, "")
  ] ?? header;

function normalise(raw: Record<string, string>): Record<string, string> {
  const data: Record<string, string> = {};
  for (const [header, value] of Object.entries(raw)) {
    const key = fieldFor(header);
    if (String(value).trim() === "" && data[key]) continue; // a blank duplicate never wipes a filled one
    data[key] = value;
  }
  const { lastName, firstName, middleName, ...rest } = data;
  // Google Classroom and SLU rosters split the name: "Dela Cruz, Juan Santos".
  if (!rest.fullName?.trim() && (lastName?.trim() || firstName?.trim())) {
    const given = [firstName, middleName]
      .map((p) => p?.trim())
      .filter(Boolean)
      .join(" ");
    rest.fullName = [lastName?.trim(), given].filter(Boolean).join(", ");
  }
  return rest;
}

export function parseImportFile(buffer: Buffer): ParsedRow[] {
  // 65001 = UTF-8: a CSV without a BOM (Google Sheets, typed rows) otherwise reads as
  // Latin-1 and "Peñaflor" is stored as "PeÃ±aflor". Excel files are unaffected.
  const workbook = XLSX.read(buffer, { type: "buffer", codepage: 65001 });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, {
    defval: "",
    raw: false,
  });

  return rows.map((data, index) => ({ rowNumber: index + 2, data: normalise(data) }));
}
