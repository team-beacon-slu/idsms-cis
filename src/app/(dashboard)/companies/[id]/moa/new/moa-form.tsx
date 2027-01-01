"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { sendJson } from "@/lib/utils/sendJson";
import { Button } from "@/components/ui/button";
import { Input, selectClassName } from "@/components/ui/input";
import { MOA_STATUS_LABEL } from "@/lib/utils/labels";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const PROGRAMS = ["BSIT", "BSCS", "BMMA"] as const;

export function MoaForm({
  companyId,
  renewal,
}: {
  companyId: string;
  // Efficiency item 31: renewing an MOA starts the day after it ends, same programs.
  renewal?: { validFrom: string; programsCovered: string[] };
}) {
  const router = useRouter();
  const [documentUrl, setDocumentUrl] = useState("");
  const [validFrom, setValidFrom] = useState(renewal?.validFrom ?? "");
  const [validTo, setValidTo] = useState("");
  const [status, setStatus] = useState("DRAFTING");
  const [programsCovered, setProgramsCovered] = useState<string[]>(renewal?.programsCovered ?? []);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function toggleProgram(program: string) {
    setProgramsCovered((prev) =>
      prev.includes(program) ? prev.filter((p) => p !== program) : [...prev, program]
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (programsCovered.length === 0) {
      toast.error("Select at least one program");
      return;
    }

    setIsSubmitting(true);
    // The wet-signed MOA stays with the department; IDSMS keeps its status, dates and a Drive link.
    // sendJson shows the server's reason (e.g. the end date is before the start).
    const res = await sendJson(`/api/companies/${companyId}/moa`, {
      method: "POST",
      body: { documentUrl, validFrom, validTo, programsCovered, status },
    });

    setIsSubmitting(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("MOA record created");
    router.push(`/companies/${companyId}`);
  }

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Add MOA record</CardTitle>
        <CardDescription>
          Link the MOA in Google Drive and record its validity. The signed copy stays with the
          cluster.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="documentUrl">Google Drive link</Label>
            <Input
              id="documentUrl"
              type="url"
              value={documentUrl}
              onChange={(e) => setDocumentUrl(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="moaStatus">Status</Label>
            <select
              id="moaStatus"
              className={selectClassName}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {(
                [
                  "DRAFTING",
                  "PENDING",
                  "FOR_HTE_REVIEW",
                  "FOR_UNIVERSITY_REVIEW",
                  "APPROVED_ACTIVE",
                ] as const
              ).map((s) => (
                <option key={s} value={s}>
                  {MOA_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="validFrom">Valid from</Label>
              <Input
                id="validFrom"
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="validTo">Valid to</Label>
              <Input
                id="validTo"
                type="date"
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
                required
              />
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Programs covered</legend>
            <div className="flex flex-wrap gap-4">
              {PROGRAMS.map((program) => (
                <label
                  key={program}
                  className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
                >
                  <input
                    type="checkbox"
                    checked={programsCovered.includes(program)}
                    onChange={() => toggleProgram(program)}
                    className="size-4 cursor-pointer rounded border-input accent-primary"
                  />
                  {program}
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" className="w-full cursor-pointer" disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : "Add MOA"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
