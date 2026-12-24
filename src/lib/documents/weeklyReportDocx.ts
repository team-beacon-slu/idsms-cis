import { formatInstant } from "@/lib/documents/html";
import {
  absenceType,
  PROOF,
  TITLE,
  type AbsenceRow,
  type TimeReportDocumentData,
} from "@/lib/documents/timeReportTemplate";
import {
  dayLabel,
  weeklyReportRows,
  type WeeklyReportDocumentData,
} from "@/lib/documents/weeklyReportTemplate";
import { createZip } from "@/lib/documents/zip";
import { clock } from "@/lib/utils/schedule";
import { formatHrsMins } from "@/lib/utils/timeMath";
import { reportPeriodEnd } from "@/lib/utils/reportWeek";

// The Weekly Work Report as a Word file (Jay, 24 Dec): the same page as the PDF, but one the
// intern can open, edit, and paste proof (screenshots, certificates) into before the supervisor
// signs it. It fills SLU's WWR layout; the layout itself is never changed.

// Twips (1/1440 in). Long bond 8.5 x 13 in, the PDF's margins.
const PAGE = { w: 12240, h: 18720, top: 576, side: 864, bottom: 864 };
const CONTENT = PAGE.w - 2 * PAGE.side; // 10512
const GRID = [2304, 3024, 1800, CONTENT - 2304 - 3024 - 1800]; // date, times, hours, work
const SECTION = [1700, 2300, 1600, 3904]; // a 6.6 in time-report table (9504)

// XML 1.0 forbids most control characters and lone surrogates; one pasted from a PDF would
// make Word refuse the whole file, so they are dropped before escaping.
const ILLEGAL_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const esc = (s: string) =>
  s
    .replace(ILLEGAL_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

type RunStyle = {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  sz?: number;
  color?: string;
  serif?: boolean;
};

// A run; line breaks in the text stay line breaks in Word.
function run(text: string, st: RunStyle = {}): string {
  const props = [
    st.serif ? '<w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:cs="Cambria"/>' : "",
    st.b ? "<w:b/>" : "",
    st.i ? "<w:i/>" : "",
    st.u ? '<w:u w:val="single"/>' : "",
    st.color ? `<w:color w:val="${st.color}"/>` : "",
    st.sz ? `<w:sz w:val="${st.sz}"/><w:szCs w:val="${st.sz}"/>` : "",
  ].join("");
  const body = text
    .split(/\r?\n/)
    .map((line) => `<w:t xml:space="preserve">${esc(line)}</w:t>`)
    .join("<w:br/>");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${body}</w:r>`;
}

type ParaStyle = {
  align?: "left" | "center" | "right";
  after?: number;
  before?: number;
  indent?: number;
  keepNext?: boolean;
};

// A paragraph this file built. Cells take plain text (always escaped) or these, never a
// string that merely looks like markup: an intern's text starting "<w:p>" stays text.
class Para {
  constructor(readonly xml: string) {}
  toString() {
    return this.xml;
  }
}

function para(runs: string | string[], st: ParaStyle = {}): Para {
  const props = [
    st.keepNext ? "<w:keepNext/>" : "",
    `<w:spacing w:before="${st.before ?? 0}" w:after="${st.after ?? 0}"/>`,
    st.indent ? `<w:ind w:left="${st.indent}"/>` : "",
    st.align && st.align !== "left"
      ? `<w:jc w:val="${st.align === "right" ? "right" : "center"}"/>`
      : "",
  ].join("");
  return new Para(
    `<w:p><w:pPr>${props}</w:pPr>${Array.isArray(runs) ? runs.join("") : runs}</w:p>`
  );
}

const NO_BORDERS =
  '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>';

function cell(
  content: string | Para | Para[],
  width: number,
  opts: { span?: number; borderless?: boolean; center?: boolean } = {}
): string {
  const paras =
    typeof content === "string"
      ? [para(run(content), { align: opts.center ? "center" : "left" })]
      : [content].flat();
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${opts.span ? `<w:gridSpan w:val="${opts.span}"/>` : ""}${opts.borderless ? NO_BORDERS : ""}</w:tcPr>${paras.join("") || "<w:p/>"}</w:tc>`;
}

function table(
  widths: number[],
  rows: string[],
  opts: { borders?: boolean; center?: boolean } = {}
): string {
  const total = widths.reduce((a, b) => a + b, 0);
  const line =
    '<w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/>';
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${opts.center ? '<w:jc w:val="center"/>' : ""}<w:tblLayout w:type="fixed"/>${opts.borders === false ? "" : `<w:tblBorders>${line}</w:tblBorders>`}<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;
}

// Header rows repeat on every page and no row splits across two pages, like the PDF.
const row = (cells: string[], header = false) =>
  `<w:tr><w:trPr><w:cantSplit/>${header ? "<w:tblHeader/>" : ""}</w:trPr>${cells.join("")}</w:tr>`;

const SAMCIS = [
  para(run("School of Accountancy, Management, Computing and Information Studies", { b: true }), {
    align: "center",
  }),
  para(run("IT-MMA/CS-CAD Department", { b: true }), { align: "center" }),
  para(run("Saint Louis University, Baguio City"), { align: "center", after: 360 }),
].join("");

// As on the WWR (and the PDF): a 3.2 in block at the right, a line, then the name and date
// centred under it.
function signature(supervisor: string | null | undefined, dated: string): string {
  const w = 4608;
  return `<w:tbl><w:tblPr><w:tblW w:w="${w}" w:type="dxa"/><w:jc w:val="right"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${w}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:tcBorders><w:top w:val="single" w:sz="6" w:color="000000"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders></w:tcPr>${para(run(supervisor ?? ""), { align: "center" })}${para(run(dated), { align: "center" })}</w:tc></w:tr></w:tbl>`;
}

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const range = (a: string | null, b: string | null) => (a && b ? `${clock(a)} – ${clock(b)}` : "—");
const pendingNote = (r: { reason: string | null; pending?: boolean }) =>
  r.pending ? `${r.reason ?? ""} (pending adviser approval)` : (r.reason ?? "");

function timeSection(data: TimeReportDocumentData, supervisor: string | null | undefined): string {
  const th = (t: string, i: number) =>
    cell(para(run(t, { b: true }), { align: "center" }), SECTION[i]);
  let head: string[];
  let body: string[];
  if (data.kind === "ABSENCE") {
    const days = (a: AbsenceRow) =>
      [
        a.endDate && a.endDate > a.date
          ? `${dayLabel(a.date)} to ${dayLabel(a.endDate)}`
          : dayLabel(a.date),
        a.startTime ? range(a.startTime, a.endTime) : "",
      ]
        .filter(Boolean)
        .join("\n");
    head = ["Date", "Type", "Reason", "Proof attached"];
    body = data.absences.map((a) =>
      row([
        cell(days(a), SECTION[0]),
        cell(absenceType(a), SECTION[1]),
        cell(pendingNote(a), SECTION[2]),
        cell(a.proof ? (PROOF[a.proof] ?? a.proof) : "", SECTION[3]),
      ])
    );
    if (body.length === 0)
      body = [row([cell("No absences recorded.", 9504, { span: 4, center: true })])];
  } else {
    const ot = data.kind === "OT";
    head = ot
      ? [
          "Date",
          "Time in – Time Out",
          "Hours Rendered",
          "Remarks (reasons for off-duty work, with proof)",
        ]
      : [
          "Date",
          "UNDERTIME HOURS",
          "Total UT Hours",
          "Remarks (reasons for under time, with proof)",
        ];
    const total = data.rows.reduce((sum, r) => sum + r.minutes, 0);
    body = data.rows.map((r) =>
      row([
        cell(dayLabel(r.date), SECTION[0]),
        cell(range(r.startTime, r.endTime), SECTION[1], { center: true }),
        cell(formatHrsMins(r.minutes / 60), SECTION[2], { center: true }),
        cell(pendingNote(r), SECTION[3]),
      ])
    );
    if (body.length === 0)
      body = [
        row([
          cell(`No ${ot ? "overtime" : "under time"} recorded.`, 9504, { span: 4, center: true }),
        ]),
      ];
    body.push(
      row([
        cell(
          para(run(ot ? "TOTAL OT Hours" : "TOTAL UT Hours", { b: true }), { align: "center" }),
          SECTION[0]
        ),
        cell("", SECTION[1]),
        cell(formatHrsMins(total / 60), SECTION[2], { center: true }),
        cell("", SECTION[3]),
      ])
    );
  }
  const hint = {
    OT: "this section is only included if the student rendered over time",
    UT: "this section is only included if the student incurred an under time",
    ABSENCE: "this section is only included if the student was absent",
  }[data.kind];
  return [
    para(
      [
        run(`${TITLE[data.kind]} `, { b: true, serif: true }),
        run(`(${hint})`, { i: true, u: true, serif: true }),
      ],
      {
        after: 160,
        indent: 432,
        keepNext: true,
      }
    ),
    table(SECTION, [row(head.map(th), true), ...body], { center: true }),
    data.kind === "ABSENCE"
      ? para(
          run(
            "Inform your supervisor whenever you cannot go to work, and your faculty adviser through your supervisor.",
            { sz: 20 }
          ),
          { before: 160, indent: 432 }
        )
      : "",
    para(
      run(
        "Evidence (a screenshot or document) for each entry is submitted with this report in Google Classroom.",
        { i: true, sz: 20 }
      ),
      {
        before: 120,
        indent: 432,
      }
    ),
    para("", { after: 720 }),
    signature(supervisor, "Date"),
    para("", { after: 480 }),
  ].join("");
}

export function weeklyReportDocumentXml(data: WeeklyReportDocumentData): string {
  const periodEnd = reportPeriodEnd(data.weekStart, data.entries);
  const days = weeklyReportRows(data).map((r) =>
    row([
      cell(r.day, GRID[0]),
      cell(
        r.times.map((t, i) => para(run(t, { b: r.firstBold && i === 0 }))),
        GRID[1]
      ),
      cell(r.hours, GRID[2], { center: true }),
      cell(r.accomplishments ?? "", GRID[3]),
    ])
  );
  const total = (label: string[], value: string) =>
    row([
      cell(para(label, { align: "right" }), GRID[0] + GRID[1], { span: 2, borderless: true }),
      cell(value, GRID[2], { center: true }),
      cell("", GRID[3], { borderless: true }),
    ]);
  const totals = [
    total([run("Total work-hours rendered")], formatHrsMins(data.totals.totalHours)),
    total(
      [run("TOTAL work-hours ("), run("beginning", { u: true }), run(")")],
      formatHrsMins(data.totals.beginning)
    ),
    total(
      [run("TOTAL rendered so far ("), run("ending", { u: true }), run(")")],
      formatHrsMins(data.totals.ending)
    ),
    ...(data.totals.conductDeductions > 0
      ? [
          total(
            [run("Less conduct deductions (to date)")],
            `−${formatHrsMins(data.totals.conductDeductions)}`
          ),
        ]
      : []),
  ];
  const head = row(
    ["Date (Day)", "Actual Work Times", "Hours Rendered", "Work Accomplishment"].map((t, i) =>
      cell(para(run(t, { b: true }), { align: "center" }), GRID[i])
    ),
    true
  );
  const half = CONTENT / 2;
  const who = table(
    [half, half],
    [
      row([
        cell(para([run("Name: "), run(data.student.name, { b: true })]), half, {
          borderless: true,
        }),
        cell(para([run("Company", { b: true }), run(`: ${data.company?.name ?? ""}`)]), half, {
          borderless: true,
        }),
      ]),
    ],
    { borders: false }
  );
  const ref = data.referenceCode
    ? `${data.referenceCode} · submitted ${formatInstant(data.submittedAt!)} · IDSMS-CIS`
    : "Draft from IDSMS-CIS · the reference code is issued when you turn the report in to your adviser";

  const body = [
    SAMCIS,
    para(run("Weekly Work Report", { b: true }), { align: "center" }),
    para(
      run(
        `Week No. ${data.weekNumber} (${shortDate(data.weekStart)} – ${shortDate(periodEnd)}, ${periodEnd.getUTCFullYear()})`
      ),
      { align: "center", after: 480 }
    ),
    who,
    para(run("Detailed Time Record:"), { before: 240, after: 240 }),
    table(GRID, [head, ...days, ...totals]),
    data.reasonForDelay
      ? para([run("Reason for late submission: ", { b: true }), run(data.reasonForDelay)], {
          before: 280,
        })
      : "",
    para(run("Note:", { b: true, u: true, sz: 20 }), { before: 420 }),
    para(
      run(
        "•  An overtime is credited when the Intern has incurred at least 30 minutes of off-duty time. Less than the minimum time will not be credited.",
        { sz: 20 }
      ),
      { indent: 360 }
    ),
    para(run("•  Extending the hours to compensate for tardiness is impermissible.", { sz: 20 }), {
      indent: 360,
    }),
    para("", { after: 720 }),
    signature(data.company?.supervisorName, "Date signed"),
    ...(data.timeReports?.length
      ? [
          '<w:p><w:r><w:br w:type="page"/></w:r></w:p>',
          SAMCIS,
          ...data.timeReports.map((t) => timeSection(t, data.company?.supervisorName)),
        ]
      : []),
    para(run(ref, { sz: 16, color: "555555" }), { align: "center", before: 420 }),
  ].join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="${PAGE.top}" w:right="${PAGE.side}" w:bottom="${PAGE.bottom}" w:left="${PAGE.side}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-PH"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

export function renderWeeklyReportDocx(data: WeeklyReportDocumentData): Buffer {
  return createZip([
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: "word/document.xml", data: weeklyReportDocumentXml(data) },
    { name: "word/styles.xml", data: STYLES },
  ]);
}
