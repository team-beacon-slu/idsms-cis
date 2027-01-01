"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectClassName } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { sendJson } from "@/lib/utils/sendJson";
import type { SupervisorOption } from "./company-contacts";

// The coordinator or Super admin pulls an intern out: their last day and why (adviser note).
export function PullOutForm({ studentProfileId }: { studentProfileId: string }) {
  const router = useRouter();
  const [lastDay, setLastDay] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/students/${studentProfileId}/retraction`, {
      method: "POST",
      body: { lastDay, reason },
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Intern pulled out; their hours so far carry over");
    router.refresh();
  }

  return (
    <details className="w-full">
      <summary className="cursor-pointer text-sm font-medium text-primary">Pull out</summary>
      <form onSubmit={submit} className="mt-2 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <div className="space-y-1">
            <Label htmlFor={`retraction-day-${studentProfileId}`}>Last day at this company</Label>
            <Input
              id={`retraction-day-${studentProfileId}`}
              type="date"
              required
              value={lastDay}
              onChange={(e) => setLastDay(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`retraction-reason-${studentProfileId}`}>Reason</Label>
            <Textarea
              id={`retraction-reason-${studentProfileId}`}
              rows={2}
              required
              minLength={10}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={pending}
          className="cursor-pointer disabled:cursor-not-allowed"
        >
          {pending ? "Saving..." : "Pull out"}
        </Button>
      </form>
    </details>
  );
}

export function NoteRetractionButton({ placementId }: { placementId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function note() {
    setPending(true);
    const res = await sendJson(`/api/placements/${placementId}/note`, { method: "POST" });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Retraction noted; the intern can join another company");
    router.refresh();
  }
  return (
    <Button size="sm" disabled={pending} onClick={note} className="cursor-pointer">
      {pending ? "Noting..." : "Note retraction"}
    </Button>
  );
}

export function VisitForm({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/companies/${companyId}/visits`, {
      method: "POST",
      body: { notes }, // a check-in: the server stores today, on site
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("OJT visitation saved for today");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="visit-notes">OJT Visitation Information (optional)</Label>
        <Input
          id="visit-notes"
          maxLength={4000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Who you met, what was discussed"
        />
      </div>
      <Button type="submit" size="sm" disabled={pending} className="cursor-pointer">
        {pending ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}

// A change of supervisor during the placement, from the day it happened (panel revisions).
// Adviser notes: picked from the company's list when staff have made one.
export function SupervisorChangeForm({
  placementId,
  options,
}: {
  placementId: string;
  options: SupervisorOption[];
}) {
  const router = useRouter();
  const [companySupervisorId, setPick] = useState("");
  const [supervisorName, setName] = useState("");
  const [supervisorPosition, setPosition] = useState("");
  const [supervisorContact, setContact] = useState("");
  const [effectiveFrom, setFrom] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/placements/${placementId}/supervisor`, {
      method: "POST",
      body:
        options.length > 0
          ? { companySupervisorId, effectiveFrom }
          : { supervisorName, supervisorPosition, supervisorContact, effectiveFrom },
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("New supervisor saved; your adviser was told");
    setPick("");
    setName("");
    setPosition("");
    setContact("");
    setFrom("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {options.length > 0 ? (
          <div className="space-y-1">
            <Label htmlFor="sup-pick">New supervisor</Label>
            <select
              id="sup-pick"
              required
              value={companySupervisorId}
              onChange={(e) => setPick(e.target.value)}
              className={cn(selectClassName, "w-full")}
            >
              <option value="">Choose…</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.department} · {o.name}
                  {o.position ? `, ${o.position}` : ""}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Not listed? Ask your adviser or coordinator to add them to this company.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="sup-name">New supervisor&apos;s full name</Label>
              <Input
                id="sup-name"
                required
                minLength={2}
                maxLength={200}
                value={supervisorName}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-position">Position (optional)</Label>
              <Input
                id="sup-position"
                maxLength={200}
                value={supervisorPosition}
                onChange={(e) => setPosition(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-contact">Email or phone</Label>
              <Input
                id="sup-contact"
                required
                minLength={3}
                maxLength={200}
                value={supervisorContact}
                onChange={(e) => setContact(e.target.value)}
              />
            </div>
          </>
        )}
        <div className="space-y-1">
          <Label htmlFor="sup-from">Supervisor from</Label>
          <Input
            id="sup-from"
            type="date"
            required
            value={effectiveFrom}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
      </div>
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        className="cursor-pointer disabled:cursor-not-allowed"
      >
        {pending ? "Saving..." : "Save new supervisor"}
      </Button>
    </form>
  );
}
