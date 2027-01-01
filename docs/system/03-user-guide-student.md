# 03. User guide: student intern

> Draft for adviser review — flows and rules may change; see [README](README.md).

_Last updated: 12 November 2026. Status labels: **Built**, **In progress**, **Planned** (see the [index](README.md))._

This guide describes every screen a student sees. The left menu (a slide-out menu on phones) is grouped: **Dashboard**; **Every week:** Weekly reports, Attendance, Overtime & absences; **Requirements:** Checklist, Work plan, Monthly reports, Final report; **Reference:** My company, Calendar, Help. At the bottom of the menu, the **account menu** (your name and initials) opens **Account settings**, the theme (light, dark or system), the privacy notice, the terms of use and **Sign out**. The notification bell sits at the top; on a computer the menu can be collapsed to icons. Every page ends with a footer linking to the SLU website, SLU Portal, Library and Data Protection Office.

> **Golden rule (decisions D2 and D7):** never upload signed documents, signatures, medical certificates or psychological records to IDSMS. Those go to **Google Classroom**. IDSMS records their status and produces the PDFs you print for signing.

## 1. Signing in

| Screen                                           | What it shows / what you do                                                                                                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sign in** (`/login`)                           | Enter your SLU email and password. After **5 wrong passwords in a row** the account locks for **15 minutes**.                                                                         |
| **Set a new password** (`/change-password`)      | Shown on your first login (or after a reset). You must set your own password before using anything else. You can return here later from your Profile to change it.                    |
| **Reset your password** (`/auth/reset-password`) | Enter your email; the Super admin is asked to reset it and gives you a temporary password, which you change at your next sign-in. A locked account stays locked until the 15 minutes pass. |

Your session ends after **30 minutes of inactivity**. Sign in again to continue.

## 2. Dashboard (`/`)

- **Needs attention** (amber card): counts of weekly reports returned for revision, weekly reports due within 48 hours, overtime, under time or absence reasons waiting for your adviser, and checklist items not yet approved. Each line links to the right page.
- **Hours:** confirmed hours over required hours (for example "212 / 600"), with "+N hrs pending review" for submitted weeks the adviser has not reviewed yet.
- **Pre-deployment requirements:** the status of each checklist item.
- **Weekly report history:** your weeks, newest first, with status and reference code.
- **Final report cover:** locked until your confirmed hours reach the threshold (shown as "Unlocks at N confirmed hours (x / N so far)"); then a button generates the PDF.
- **Quick links** to your main pages.

## 3. My company (`/companies`)

- **My company** opens your own host company (HTE). Students do not see the list of all companies.
- If you have none yet, it opens **Which company are you placed at?** (`/companies/new`): type at least 3 letters of the company's name, choose **This is my company**, add your position title if you like, and confirm. Only companies the coordinator has registered are listed; if yours isn't, ask your internship coordinator to add it (Help lists who to ask).
- MOA records are visible to staff only.

## 4. Calendar (`/calendar`)

Shows your weekly report deadlines (red), Philippine holidays (gray), approved deviations (yellow) and your **projected OJT completion date** (green), which updates as hours are confirmed.

## 5. Checklist (`/checklist`)

- The required pre-deployment requirements with their status: **Pending**, **Uploaded to Classroom**, **Approved** or **Returned**, plus the reviewer's note when returned.
- **Status only (D7):** upload each document to Google Classroom, then choose **I uploaded it to Classroom** here. Your adviser checks it there and approves or returns it. No file is uploaded to IDSMS.
- **Work Plan** and **MOA** show "Tracked automatically": they follow your work plan's approval and your company's MOA.
- The **endorsement letter** section stays locked until every required item is Approved; once your adviser generates it, you can download it here.
- The Super Admin chooses which items are required; some items (for example "Proof of corporate legitimacy" or "Internship agreement") apply only to some students.

## 6. Work Plan (`/work-plan`)

- **Submit a work plan:** enter your planned tasks.
- **Latest work plan:** its status (Submitted, Approved, Returned) and **reviewer feedback** from the coordinator.
- **History:** earlier submissions.
- An approved plan is locked. To change it, submit a new one for approval.

## 7. Attendance (`/attendance`)

- **Hours rendered** (confirmed), **hours remaining** and **projected completion**. If you have submitted weeks still under review you will see "+N hrs pending faculty review".
- **Deployment Schedule:** once your work plan is approved, set your **working days** and **hours per day**. Later changes go through **Schedule change requested**: give a reason; your adviser validates it and the coordinator approves it; you get a notification with the result. A change only affects future days.
- **Holidays:** Philippine holidays this semester plus your host company's own days off. You follow your company's days off, not the school's. Untick a holiday your company works through so it appears on the weekly report. Companies outside the Philippines get no Philippine holidays.
- **Overtime, undertime & absences:** a read-only list of what you reported in your weekly reports, with each reason; **See all** opens the full page (section 9). Nothing is filed here.
- **Export:** download your attendance log as a CSV file.

## 8. Weekly Reports (`/weekly-reports`)

- **Your weeks** are sorted like Google Classroom: **To do**, **Missing** (past the Tuesday deadline) and **Submitted**, each folded with a count. Weeks are never created for you: a missing week shows **Start this week**.
- **Start your first weekly report:** pick a day in the week you started your OJT; that week is **WWR01**. If you started mid-week, set **First day of OJT**: earlier days print as "OJT not yet started", not absences.
- IDSMS creates one row per scheduled working day; your host company's holidays and days off are 0-hour Holiday rows.
- **For each day:** choose **Present** or **Absent** (holidays and days off are filled in for you); enter time in and time out (required for a present day), accomplishments and tools used. **Hours Rendered** is worked out from your times; you do not type it. Absent and holiday days count 0 hours.
- **Copy-paste check:** if a day's text is nearly identical to another day or to last week, it is flagged and the week cannot be submitted until you rewrite it.
- **Running totals:** this week, running total and remaining hours.
- **Preview** the report, then **Submit**. Every day must be filled in. You get a reference code (WR-…).
- **Take back to fix:** until your adviser reviews the week, and before the deadline, you can take a submitted week back to draft, fix it and submit again.
- **Deadline:** **Tuesday 11:59 PM (Manila)** of the following week. After that the report is marked **late** and you must type a **reason for delay** to submit.
- **After review:**
  - **Approved** or **Regarded:** hours count. Download the PDF, have your supervisor sign it, and post the signed copy in **Google Classroom**.
  - **Returned:** read the adviser's note, edit and resubmit. Hours do not count until approved. If your first submission was on time, the resubmission stays on time.
  - **Disregarded:** the submission is removed (for example, the wrong week); start that week again.
- **Download / Regenerate PDF:** if the PDF failed to generate, use Regenerate.

### SLU hours rules

- **Two time ranges per day** (morning and afternoon), shown as "N hrs M mins".
- Only time **within your shift** counts. Arriving late or leaving early is **under time**: give remarks for that day before the week can be submitted. Overtime and absences are reported on the day too; evidence (screenshots) goes to Google Classroom with the report.
- The preview and PDF follow **SLU's Weekly Work Report** layout, with "Week No. N", beginning and ending totals, as one PDF: the Overtime, Under Time and Absence sections are added only when the week has them.

## 9. Overtime & absences (`/leave-requests`)

A list of every overtime, under time and absence you reported in your weekly reports, with its reason and whether your adviser accepted it. Nothing is filed here: report them on the day in the weekly report.

Rules: overtime counts only if accepted and at least **30 minutes**; extra time on a day you were late is never credited (no offsetting). Proof goes to Google Classroom with that week's report.

## 10. Monthly Reports (`/monthly-reports`)

- Submit a monthly report for a calendar month once **every weekly report in that month is Approved or Regarded**.
- Each monthly report gets a PDF with a reference code (MR-…).

## 11. Notifications (bell and `/notifications`)

The bell shows unread notifications: report submitted, report returned (with the note), deadline reminders (about 48 and 24 hours before), checklist status changes, work plan reviewed, overtime or absence reason decided, endorsement letter ready. Click one to open the related page; mark one or all as read. Email copies are sent when the host's email (SMTP) is set up; you can switch email off in **Account settings**.

## 12. Profile (`/profile`)

- **Account:** your email, role and student number. Link to change your password.
- **Legal name:** enter your full name as it should appear on the endorsement letter, reports and final report cover. Letter and cover generation refuse to run without it.
- **Your data:** **Request my data** sends a request to the Super Admin, who must provide a copy of your personal data within **15 days** (RA 10173). You can have one open request at a time.

## 13. Tips

- Submit every Monday or early Tuesday; the late flag uses Manila time, not your phone's time.
- Fill in each day as you go; you can save without submitting.
- If a week is returned, fix only what the note asks and resubmit quickly so your hours count.
- Keep your legal name correct in Account settings before your adviser generates your endorsement letter.
- Never upload signed or medical documents to IDSMS; use Google Classroom.

## Privacy notice and company registration

- The first time you open IDSMS you'll see the **privacy notice and terms of use**. Tick the box to confirm you have read them, then choose **I agree** to continue; **I disagree** signs you out (talk to your coordinator). If the notice changes, you'll be asked again.
- When you register your company, IDSMS lists companies already registered under a similar name. If yours is there, choose **This is my company** instead of adding a copy.
- **Disputing a deduction:** on your Attendance page, under **Conduct & deductions**, choose **Dispute** next to any item that counts against you and say why (keep proof in Google Classroom). Your adviser is notified and either removes the deduction or keeps it with a note; either way you're notified.
- On each weekly report, **Running total (worked)** is the hours you've worked; **Conduct deductions** are shown separately, and **Remaining** takes them into account.
