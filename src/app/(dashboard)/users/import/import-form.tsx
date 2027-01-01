"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { OFFLINE_MESSAGE } from "@/lib/utils/sendJson";
import { UploadCloud, Download, FileText, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, selectClassName as selectClass } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BulkImportResult } from "@/types/user";

interface RowError {
  rowNumber: number;
  issues: unknown;
}

type Option = { id: string; label: string };
type Mode = "type" | "file";
type TypedRow = { fullName: string; email: string; studentNumber: string };

const blankRow = (): TypedRow => ({ fullName: "", email: "", studentNumber: "" });
const csvCell = (v: string) => `"${v.trim().replace(/"/g, '""')}"`;
// For files a person opens in Excel: a name like "=HYPERLINK(...)" must not run (excelExport.ts).
const safeCell = (v: string) => csvCell(/^[=+\-@\t\r]/.test(v.trim()) ? `'${v.trim()}` : v);

function saveCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// Only email is required; the rest fill in (number from an SLU email, program from the group).
const TEMPLATE =
  "fullName,email,studentNumber,program,classGroup\n" + '"Dela Cruz, Juan",2230001@slu.edu.ph,,,\n';

// Pickers, not ID fields: the coordinator had to paste raw UUIDs before.
export function BulkImportForm({
  classGroups,
  semesters,
  defaultSemesterId,
  defaultMode = "file",
}: {
  classGroups: Option[];
  semesters: Option[];
  defaultSemesterId?: string;
  defaultMode?: Mode;
}) {
  // A late enrollee or two is typed in; a class list is uploaded. Both share one check + import.
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [typed, setTyped] = useState<TypedRow[]>([blankRow()]);
  const [classGroupId, setClassGroupId] = useState(
    classGroups.length === 1 ? classGroups[0].id : ""
  );
  const [semesterId, setSemesterId] = useState(defaultSemesterId ?? semesters[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<
    (BulkImportResult & { rowErrors: RowError[]; preview?: boolean }) | null
  >(null);
  // Efficiency item 30: the first submit only checks the file ("N new / M skipped"); the
  // second imports. Changing the file, group or semester checks again.
  const previewed = Boolean(result?.preview);
  const clearPreview = () => setResult((r) => (r?.preview ? null : r));
  const [downloaded, setDownloaded] = useState(false);
  // The temporary passwords live only in this tab (the welcome emails don't carry them):
  // leaving before downloading would mean resetting every new account by hand.
  const unsaved = Boolean(result && !result.preview && result.created > 0 && !downloaded);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Typed rows travel as a small CSV, so they pass the exact checks a class list does.
    const upload =
      mode === "type"
        ? new File(
            [
              "fullName,email,studentNumber\n" +
                typed
                  .map((r) => [r.fullName, r.email, r.studentNumber].map(csvCell).join(","))
                  .join("\n"),
            ],
            "typed-students.csv",
            { type: "text/csv" }
          )
        : file;
    if (!upload) {
      toast.error("Choose a file first");
      return;
    }

    setIsSubmitting(true);
    const formData = new FormData();
    formData.set("file", upload);
    formData.set("classGroupId", classGroupId);
    formData.set("semesterId", semesterId);
    if (!previewed) formData.set("preview", "1");

    const res = await fetch("/api/users/bulk-import", { method: "POST", body: formData }).catch(
      () => null
    );
    setIsSubmitting(false);

    if (!res) {
      toast.error(OFFLINE_MESSAGE);
      return;
    }
    if (!res.ok) {
      const failure = await res.json().catch(() => ({}));
      toast.error(failure.error ?? "Import failed");
      return;
    }

    const body = await res.json();
    setResult(body);
    setDownloaded(false);
    if (!body.preview)
      toast.success(
        `Added ${body.created} ${body.created === 1 ? "student" : "students"}. Download their passwords below.`
      );
  }

  function downloadCsv() {
    if (!result) return;
    const header = "name,studentNumber,email,temporaryPassword\n";
    const rows = result.results
      .filter((r) => r.status === "created")
      .map((r) =>
        [r.fullName ?? "", r.studentNumber, r.email, r.temporaryPassword ?? ""]
          .map(safeCell)
          .join(",")
      )
      .join("\n");
    saveCsv("student-credentials.csv", header + rows);
    setDownloaded(true);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <CardTitle>{mode === "type" ? "Type them in" : "Upload a class list"}</CardTitle>
              <CardDescription>
                {mode === "type"
                  ? "For one late enrollee or a few. The student number comes from an SLU email (2230001@slu.edu.ph) unless you type one."
                  : "CSV or Excel, such as a Google Classroom roster. Only email is required; name, student number, program and classGroup (e.g. BSIT 4A) are read when present, however the headers are spelled."}
              </CardDescription>
            </div>
            <div
              role="group"
              aria-label="How to add students"
              className="flex shrink-0 rounded-lg border border-input bg-white/70 p-1 dark:bg-white/5"
            >
              {(
                [
                  ["type", "Type them in"],
                  ["file", "Upload a file"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={mode === value ? "secondary" : "ghost"}
                  aria-pressed={mode === value}
                  onClick={() => {
                    setMode(value);
                    clearPreview();
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={onSubmit}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="classGroupId">Class group</Label>
                {classGroups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No class groups yet.{" "}
                    <Link href="/class-groups" className="font-medium text-foreground underline">
                      Create one first
                    </Link>
                    .
                  </p>
                ) : (
                  <select
                    id="classGroupId"
                    value={classGroupId}
                    onChange={(e) => {
                      setClassGroupId(e.target.value);
                      clearPreview();
                    }}
                    required
                    className={selectClass}
                  >
                    <option value="" disabled>
                      Choose a class group
                    </option>
                    {classGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="semesterId">Semester</Label>
                <select
                  id="semesterId"
                  value={semesterId}
                  onChange={(e) => {
                    setSemesterId(e.target.value);
                    clearPreview();
                  }}
                  required
                  className={selectClass}
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {mode === "type" ? (
              <fieldset className="space-y-3">
                <legend className="sr-only">Students to add</legend>
                {typed.map((row, i) => {
                  const set =
                    (field: keyof TypedRow) => (e: React.ChangeEvent<HTMLInputElement>) => {
                      const value = e.target.value;
                      setTyped((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, [field]: value } : r))
                      );
                      clearPreview();
                    };
                  return (
                    <div
                      key={i}
                      className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1.3fr_1.3fr_1fr_auto] sm:border-0 sm:p-0"
                    >
                      <div className="space-y-2">
                        <Label htmlFor={`name-${i}`}>Full name</Label>
                        <Input
                          id={`name-${i}`}
                          value={row.fullName}
                          onChange={set("fullName")}
                          placeholder="Dela Cruz, Juan"
                          autoComplete="off"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`email-${i}`}>SLU email</Label>
                        <Input
                          id={`email-${i}`}
                          type="email"
                          value={row.email}
                          onChange={set("email")}
                          placeholder="2230001@slu.edu.ph"
                          autoComplete="off"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`number-${i}`}>
                          Student no.{" "}
                          <span className="font-normal text-muted-foreground">(optional)</span>
                        </Label>
                        <Input
                          id={`number-${i}`}
                          value={row.studentNumber}
                          onChange={set("studentNumber")}
                          inputMode="numeric"
                          autoComplete="off"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={typed.length === 1}
                        aria-label={`Remove row ${i + 1}`}
                        onClick={() => {
                          setTyped((rows) => rows.filter((_, j) => j !== i));
                          clearPreview();
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTyped((rows) => [...rows, blankRow()]);
                    clearPreview();
                  }}
                >
                  <Plus aria-hidden="true" />
                  Add another student
                </Button>
              </fieldset>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="file">File</Label>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto px-0"
                    onClick={() => saveCsv("class-list-template.csv", TEMPLATE)}
                  >
                    <Download aria-hidden="true" />
                    Download template
                  </Button>
                </div>
                {/* Input first so the box below can show its keyboard focus (peer). A plain
                    input: the shared Input's w-full beat sr-only and overflowed phones. */}
                <input
                  id="file"
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="peer sr-only"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    clearPreview();
                  }}
                />
                <label
                  htmlFor="file"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files[0];
                    if (dropped) {
                      setFile(dropped);
                      clearPreview();
                    }
                  }}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input px-6 py-8 text-center transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-ring hover:border-primary/50 hover:bg-accent/50"
                  )}
                >
                  {file ? (
                    <>
                      <FileText className="size-6 text-primary" aria-hidden="true" />
                      <span className="text-sm font-medium text-foreground">{file.name}</span>
                      <span className="text-xs text-muted-foreground">
                        Click to choose a different file
                      </span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-6 text-muted-foreground" aria-hidden="true" />
                      <span className="text-sm font-medium text-foreground">
                        Click to select a file, or drag it here
                      </span>
                      <span className="text-xs text-muted-foreground">.csv, .xlsx, or .xls</span>
                    </>
                  )}
                </label>
              </div>
            )}

            <Button type="submit" disabled={isSubmitting || (previewed && !result?.created)}>
              {isSubmitting
                ? previewed
                  ? "Importing..."
                  : "Checking..."
                : previewed
                  ? `Add ${result?.created ?? 0} new ${result?.created === 1 ? "student" : "students"}`
                  : mode === "type"
                    ? "Check"
                    : "Check file"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>
              {result.preview ? "Check: " : "Results: "}
              {result.created} {result.preview ? "new" : "created"}, {result.skipped} skipped
              {result.rowErrors.length > 0 && `, ${result.rowErrors.length} invalid`}
              {result.preview && (
                <span className="block text-sm font-normal text-muted-foreground">
                  Nothing is saved yet. Import to create the accounts.
                </span>
              )}
            </CardTitle>
            {!result.preview && result.created > 0 && (
              <Button
                onClick={downloadCsv}
                variant={downloaded ? "outline" : "default"}
                className="cursor-pointer gap-2"
              >
                <Download className="size-4" aria-hidden="true" />
                {downloaded ? "Download again" : "Download passwords (CSV)"}
              </Button>
            )}
          </CardHeader>
          {unsaved && (
            <p role="status" className="px-6 text-sm font-medium text-foreground">
              The temporary passwords are only in the CSV, and only until you leave this page.
              Download it now.
            </p>
          )}
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Row</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Student number</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.results.map((r) => (
                    <TableRow key={r.rowNumber}>
                      <TableCell>{r.rowNumber}</TableCell>
                      <TableCell>{r.fullName || "—"}</TableCell>
                      <TableCell>{r.studentNumber}</TableCell>
                      <TableCell>{r.email}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === "created" ? "outline" : "destructive"}>
                          {result.preview && r.status === "created" ? "new" : r.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{r.reason ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                  {result.rowErrors.map((e) => (
                    <TableRow key={`error-${e.rowNumber}`}>
                      <TableCell>{e.rowNumber}</TableCell>
                      <TableCell colSpan={3}>Invalid row data</TableCell>
                      <TableCell>
                        <Badge variant="destructive">invalid</Badge>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(e.issues) && e.issues.length > 0
                          ? (e.issues as { message?: unknown }[])
                              .map((i) => (typeof i.message === "string" ? i.message : null))
                              .filter(Boolean)
                              .join("; ") || "Failed validation"
                          : "Failed validation"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
