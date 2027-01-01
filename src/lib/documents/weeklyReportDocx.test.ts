import { writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { renderWeeklyReportDocx, weeklyReportDocumentXml } from "@/lib/documents/weeklyReportDocx";
import type { WeeklyReportDocumentData } from "@/lib/documents/weeklyReportTemplate";

type Entry = WeeklyReportDocumentData["entries"][number];
const day = (d: string, over: Partial<Entry> = {}): Entry => ({
  reportDate: new Date(`${d}T00:00:00Z`),
  actualHours: 8,
  creditedHours: 8,
  accomplishments: "Built the login page & fixed <form> bugs",
  toolsUsed: "VS Code",
  attendanceStatus: "PRESENT",
  timeIn: "08:00",
  timeOut: "12:00",
  timeIn2: "13:00",
  timeOut2: "17:00",
  holidayName: null,
  companyHoliday: false,
  ...over,
});

const data: WeeklyReportDocumentData = {
  weeklyReportId: "wr-1",
  studentProfileId: "p-1",
  referenceCode: null, // a draft: the Word file is for the supervisor before turn-in
  submittedAt: null,
  reasonForDelay: null,
  weekStart: new Date("2026-11-02T00:00:00Z"),
  weekEnd: new Date("2026-11-08T00:00:00Z"),
  weekNumber: 1,
  dueDate: new Date("2026-11-10T00:00:00Z"),
  student: {
    name: "Peñaflor, José R.",
    email: "2235169@slu.edu.ph",
    studentNumber: "2235169",
    program: "BSIT",
    positionTitle: null,
    requiredHours: 600,
  },
  company: { name: "Acme Corp", supervisorName: "Maria Santos" },
  entries: [
    day("2026-11-02", {
      attendanceStatus: "HOLIDAY",
      holidayName: "All Souls' Day",
      creditedHours: 0,
      actualHours: 0,
      accomplishments: null,
    }),
    day("2026-11-03", {
      timeIn: "08:30",
      creditedHours: 7.5,
      accomplishments: "Set up accounts.\nMet my supervisor.",
    }),
    day("2026-11-04"),
    day("2026-11-05", {
      attendanceStatus: "ABSENT",
      creditedHours: 0,
      actualHours: 0,
      accomplishments: null,
    }),
    day("2026-11-06"),
  ],
  timeReports: [
    {
      kind: "UT",
      student: { name: "Peñaflor, José R." },
      company: null,
      week: "IN_WEEKLY_REPORT",
      rows: [
        {
          date: new Date("2026-11-03T00:00:00Z"),
          startTime: "08:00",
          endTime: "08:30",
          minutes: 30,
          reason: "Jeepney broke down",
        },
      ],
      absences: [],
      generatedAt: new Date(),
    },
    {
      kind: "ABSENCE",
      student: { name: "Peñaflor, José R." },
      company: null,
      week: "IN_WEEKLY_REPORT",
      rows: [],
      absences: [
        {
          date: new Date("2026-11-05T00:00:00Z"),
          endDate: null,
          startTime: null,
          endTime: null,
          kind: "EMERGENCY",
          reason: "Fever",
          proof: "MEDICAL_CERTIFICATE",
        },
      ],
      generatedAt: new Date(),
    },
  ],
  totals: {
    totalHours: 23.5,
    runningTotal: 23.5,
    conductDeductions: 0,
    remainingHours: 576.5,
    beginning: 0,
    ending: 23.5,
  },
};

it("fills the WWR: header, week, name, company, every day, totals and the signature line", () => {
  const xml = weeklyReportDocumentXml(data);
  for (const text of [
    "School of Accountancy, Management, Computing and Information Studies",
    "Weekly Work Report",
    "Week No. 1 (Nov 2 – Nov 6, 2026)",
    "Peñaflor, José R.",
    "Acme Corp",
    "Holiday (PH Calendar)",
    "All Souls&apos;".replace("&apos;", "'"),
    "Absent",
    "8:30 am – 12:00 pm",
    "7 hrs 30 mins",
    "Total work-hours rendered",
    "23 hrs 30 mins",
    "Maria Santos",
    "Report on UNDER TIME Hours",
    "Jeepney broke down",
    "Report on Absences",
    "Medical certificate",
  ])
    expect(xml).toContain(text);
  // Text is escaped, and a typed line break stays a line break in Word.
  expect(xml).toContain("Built the login page &amp; fixed &lt;form&gt; bugs");
  expect(xml).toContain(
    'Set up accounts.</w:t><w:br/><w:t xml:space="preserve">Met my supervisor.'
  );
  // A draft says where its reference code will come from; it is never marked as submitted.
  expect(xml).toContain("the reference code is issued when you turn the report in");
});

it("is a Word package: the parts Word needs, readable as a zip", () => {
  const file = renderWeeklyReportDocx(data);
  const cfb = XLSX.CFB.read(file, { type: "buffer" });
  expect(cfb.FullPaths).toEqual(
    expect.arrayContaining([
      "Root Entry/[Content_Types].xml",
      "Root Entry/_rels/.rels",
      "Root Entry/word/document.xml",
      "Root Entry/word/styles.xml",
      "Root Entry/word/_rels/document.xml.rels",
    ])
  );
  // For a look in Word or LibreOffice: DOCX_OUT=path npx jest weeklyReportDocx
  if (process.env.DOCX_OUT) writeFileSync(process.env.DOCX_OUT, file);
});

it("keeps an intern's text as text, even when it looks like Word markup", () => {
  const hostile = "<w:p><w:r><w:t>forged</w:t></w:r></w:p>";
  const xml = weeklyReportDocumentXml({
    ...data,
    entries: [{ ...data.entries[2], accomplishments: `${hostile}\u0007 done\r\nnext` }],
    timeReports: [
      { ...data.timeReports![0], rows: [{ ...data.timeReports![0].rows[0], reason: hostile }] },
    ],
  });
  expect(xml).not.toContain(hostile);
  expect(xml).toContain("&lt;w:p&gt;&lt;w:r&gt;&lt;w:t&gt;forged");
  // A control character pasted from a PDF would make Word refuse the file: it is dropped.
  expect(xml).not.toContain("\u0007");
  expect(xml).not.toContain("\r");
  expect(xml).toContain(' done</w:t><w:br/><w:t xml:space="preserve">next');
});
