"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, selectClassName } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/utils/sendJson";
import { WORK_MODALITY_LABEL } from "@/lib/utils/labels";

// Staff fix a typo or a moved office; only staff add companies now, so only they can fix one.
export function CompanyDetailsForm({
  companyId,
  initial,
}: {
  companyId: string;
  initial: { name: string; address: string; workModality: keyof typeof WORK_MODALITY_LABEL };
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/companies/${companyId}`, { method: "PATCH", body: form });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Company details saved");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="company-name">Company name</Label>
          <Input
            id="company-name"
            required
            maxLength={200}
            value={form.name}
            onChange={set("name")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="company-address">Address</Label>
          <Input
            id="company-address"
            required
            maxLength={500}
            value={form.address}
            onChange={set("address")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="company-modality">Work setup</Label>
          <select
            id="company-modality"
            value={form.workModality}
            onChange={set("workModality")}
            className={selectClassName}
          >
            {Object.entries(WORK_MODALITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={pending}
        className="cursor-pointer"
      >
        {pending ? "Saving..." : "Save company details"}
      </Button>
    </form>
  );
}

// Adviser notes: the company's contact person, seen by staff only. Empty fields clear it.
export function ContactPersonForm({
  companyId,
  initial,
}: {
  companyId: string;
  initial: { contactName: string; contactPosition: string; contactDetails: string };
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/companies/${companyId}`, { method: "PATCH", body: form });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Contact person saved");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="contact-name">Name</Label>
          <Input
            id="contact-name"
            maxLength={200}
            value={form.contactName}
            onChange={set("contactName")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="contact-position">Position</Label>
          <Input
            id="contact-position"
            maxLength={200}
            value={form.contactPosition}
            onChange={set("contactPosition")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="contact-details">Email or phone</Label>
          <Input
            id="contact-details"
            maxLength={200}
            value={form.contactDetails}
            onChange={set("contactDetails")}
          />
        </div>
      </div>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={pending}
        className="cursor-pointer"
      >
        {pending ? "Saving..." : "Save contact person"}
      </Button>
    </form>
  );
}

export interface SupervisorOption {
  id: string;
  department: string;
  name: string;
  position: string | null;
  contact: string;
}

// Adviser notes: staff keep the supervisors per department; interns pick from this list.
export function CompanySupervisors({
  companyId,
  supervisors,
}: {
  companyId: string;
  supervisors: SupervisorOption[];
}) {
  const router = useRouter();
  const blank = { department: "", name: "", position: "", contact: "" };
  const [form, setForm] = useState(blank);
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await sendJson(`/api/companies/${companyId}/supervisors`, {
      method: "POST",
      body: form,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${form.name} added`);
    setForm(blank);
    router.refresh();
  }

  async function remove(s: SupervisorOption) {
    setPending(true);
    const res = await sendJson(`/api/company-supervisors/${s.id}`, { method: "DELETE" });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${s.name} removed; past weeks keep their supervisor`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {supervisors.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No supervisors listed yet. Until you add some, interns type their new supervisor in.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {supervisors.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>
                <span className="font-medium">{s.department}</span>
                {" · "}
                {s.name}
                {s.position && <span className="text-muted-foreground">, {s.position}</span>}
                <span className="text-muted-foreground"> · {s.contact}</span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="cursor-pointer gap-1.5"
                disabled={pending}
                onClick={() => remove(s)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="sv-department">Department</Label>
            <Input
              id="sv-department"
              required
              maxLength={120}
              placeholder="e.g. Radiology"
              value={form.department}
              onChange={set("department")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sv-name">Supervisor&apos;s full name</Label>
            <Input
              id="sv-name"
              required
              minLength={2}
              maxLength={200}
              value={form.name}
              onChange={set("name")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sv-position">Position (optional)</Label>
            <Input
              id="sv-position"
              maxLength={200}
              value={form.position}
              onChange={set("position")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sv-contact">Email or phone</Label>
            <Input
              id="sv-contact"
              required
              minLength={3}
              maxLength={200}
              value={form.contact}
              onChange={set("contact")}
            />
          </div>
        </div>
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={pending}
          className="cursor-pointer"
        >
          Add supervisor
        </Button>
      </form>
    </div>
  );
}
