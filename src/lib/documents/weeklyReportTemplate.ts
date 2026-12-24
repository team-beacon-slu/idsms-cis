import { escapeHtml, formatInstant } from "@/lib/documents/html";
import { SAMCIS_HEADER, samcisDocument, supervisorSignature } from "@/lib/documents/slu";
import {
  renderTimeReportSection,
  TIME_REPORT_CSS,
  type TimeReportDocumentData,
} from "@/lib/documents/timeReportTemplate";
import { clock } from "@/lib/utils/schedule";
import { formatHrsMins } from "@/lib/utils/timeMath";
import { reportDays, reportPeriodEnd } from "@/lib/utils/reportWeek";

export interface WeeklyReportDocumentData {
  weeklyReportId: string;
  studentProfileId: string;
  referenceCode: string | null; // null until submitted (preview only)
  submittedAt: Date | null;
  reasonForDelay: string | null;
  weekStart: Date;
  weekEnd: Date;
  weekNumber: number;
  dueDate: Date;
  // The intern's first day of OJT, when it is known: earlier days of that first week print as
  // not yet started (never a day off or an absence).
  firstDay?: Date | null;
  // The week's Report on Overtime Hours / UNDER TIME Hours / Absences, only those it has.
  timeReports?: TimeReportDocumentData[];
  student: {
    name: string; // "Last, First M." as entered, or derived from the school email
    email: string;
    studentNumber: string;
    program: string;
    positionTitle: string | null;
    requiredHours: number;
  };
  company: { name: string; supervisorName: string } | null;
  entries: {
    reportDate: Date;
    actualHours: number | null;
    creditedHours: number | null; // SLU-credited (entryCreditedHours)
    accomplishments: string | null;
    toolsUsed: string | null;
    attendanceStatus: string; // PRESENT | ABSENT | HOLIDAY | SCHEDULED
    timeIn: string | null; // "HH:MM"
    timeOut: string | null;
    timeIn2: string | null;
    timeOut2: string | null;
    holidayName: string | null;
    companyHoliday: boolean; // the host company's own day off, not a PH holiday
  }[];
  totals: {
    totalHours: number;
    runningTotal: number;
    conductDeductions: number; // active, dated on or before the week end
    remainingHours: number;
    beginning: number; // before this week
    ending: number; // rendered so far, including this week
  };
}

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const dayLabel = (d: Date) =>
  `${shortDate(d)} (${d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })})`;
export const timeRange = (a: string | null, b: string | null) =>
  a && b ? `${escapeHtml(clock(a))} – ${escapeHtml(clock(b))}` : "—";

const plainRange = (a: string | null, b: string | null) =>
  a && b ? `${clock(a)} – ${clock(b)}` : "—";

// One printed day of the time record, as plain text: the PDF and the Word file both draw it,
// so the two can never disagree. Only the first line of `times` is bold (day status).
export interface WeeklyReportRow {
  day: string;
  times: string[];
  firstBold: boolean;
  hours: string;
  accomplishments: string | null; // null prints as "—" in the PDF, blank in Word
}

// SLU policy: Monday to Friday, plus a Saturday or Sunday only when worked.
export function weeklyReportRows(data: WeeklyReportDocumentData): WeeklyReportRow[] {
  return reportDays(data.weekStart, data.entries).map(({ date, entry: e }) => {
    if (!e) {
      const notStarted = data.firstDay != null && date < data.firstDay;
      const status = notStarted ? "OJT not yet started" : "Day off";
      return {
        day: dayLabel(date),
        times: [status],
        firstBold: true,
        hours: "0",
        accomplishments: "",
      };
    }
    const base = { day: dayLabel(e.reportDate), accomplishments: e.accomplishments };
    if (e.attendanceStatus === "HOLIDAY") {
      const label = `Holiday (${e.companyHoliday ? "Company" : "PH Calendar"})`;
      return {
        ...base,
        times: e.holidayName ? [label, e.holidayName] : [label],
        firstBold: true,
        hours: "0",
      };
    }
    if (e.attendanceStatus === "ABSENT") {
      return { ...base, times: ["Absent"], firstBold: true, hours: "0" };
    }
    const times = [plainRange(e.timeIn, e.timeOut)];
    if (e.timeIn2 && e.timeOut2) times.push(plainRange(e.timeIn2, e.timeOut2));
    const hours = e.creditedHours == null ? "—" : formatHrsMins(e.creditedHours);
    return { ...base, times, firstBold: false, hours };
  });
}

// SLU Weekly Work Report (SAMCIS template, long bond). Pure: same input → same HTML.
// The week's overtime, under time and absences follow as sections on the next page, as on
// SLU's template; a week without any is the report alone.
export function renderWeeklyReportHtml(data: WeeklyReportDocumentData): string {
  const isPreview = data.referenceCode === null;
  const periodEnd = reportPeriodEnd(data.weekStart, data.entries);

  const rows = weeklyReportRows(data)
    .map((r) => {
      const [first, ...rest] = r.times.map(escapeHtml);
      const times = [r.firstBold ? `<strong>${first}</strong>` : first, ...rest].join("<br />");
      return `
      <tr>
        <td>${escapeHtml(r.day)}</td>
        <td>${times}</td>
        <td class="num">${escapeHtml(r.hours)}</td>
        <td class="text">${escapeHtml(r.accomplishments)}</td>
      </tr>`;
    })
    .join("");

  const total = (label: string, value: number, minus = false) => `
      <tr class="total">
        <td colspan="2" class="label">${label}</td>
        <td class="num">${minus ? "−" : ""}${escapeHtml(formatHrsMins(value))}</td>
        <td class="blank"></td>
      </tr>`;

  return samcisDocument(
    `Weekly Work Report ${data.referenceCode ?? "Preview"}`,
    `
  <style>
    tr.total td.label { border: none; text-align: right; }
    tr.total td.blank { border: none; }
    col.date { width: 1.6in; } col.times { width: 2.1in; } col.hours { width: 1.25in; }
    ${TIME_REPORT_CSS}
  </style>
  <div class="title">
    <h1>Weekly Work Report</h1>
    <p>Week No. ${escapeHtml(data.weekNumber)} (${escapeHtml(shortDate(data.weekStart))} – ${escapeHtml(shortDate(periodEnd))}, ${periodEnd.getUTCFullYear()})</p>
    ${isPreview ? '<p class="watermark">PREVIEW — NOT YET SUBMITTED</p>' : ""}
  </div>

  <div class="who">
    <p>Name: <strong>${escapeHtml(data.student.name)}</strong></p>
    <p><strong>Company</strong>: ${escapeHtml(data.company?.name)}</p>
  </div>

  <p style="margin-bottom: 0.25in">Detailed Time Record:</p>
  <table class="grid">
    <colgroup><col class="date" /><col class="times" /><col class="hours" /><col /></colgroup>
    <thead><tr><th>Date (Day)</th><th>Actual Work Times</th><th>Hours Rendered</th><th>Work Accomplishment</th></tr></thead>
    <tbody>${rows}
      ${total("Total work-hours rendered", data.totals.totalHours)}
      ${total("TOTAL work-hours (<u>beginning</u>)", data.totals.beginning)}
      ${total("TOTAL rendered so far (<u>ending</u>)", data.totals.ending)}
      ${data.totals.conductDeductions > 0 ? total("Less conduct deductions (to date)", data.totals.conductDeductions, true) : ""}
    </tbody>
  </table>

  ${
    data.reasonForDelay
      ? `<p style="margin-top: 0.2in"><strong>Reason for late submission:</strong> ${escapeHtml(data.reasonForDelay)}</p>`
      : ""
  }

  <div class="note" style="margin-top: 0.3in">
    <p><strong><u>Note:</u></strong></p>
    <ul style="margin: 0">
      <li>An overtime is credited when the Intern has incurred at least 30 minutes of off-duty time. Less than the minimum time will not be credited.</li>
      <li>Extending the hours to compensate for tardiness is impermissible.</li>
    </ul>
  </div>

  ${supervisorSignature(data.company?.supervisorName)}

  ${
    data.timeReports?.length
      ? `<div class="page">${SAMCIS_HEADER}${data.timeReports.map(renderTimeReportSection).join("")}</div>`
      : ""
  }

  <p class="ref">${
    isPreview
      ? "Reference code: Issued on submission · Preview generated by IDSMS-CIS"
      : `${escapeHtml(data.referenceCode)} · submitted ${escapeHtml(formatInstant(data.submittedAt!))} · IDSMS-CIS`
  }</p>`
  );
}
