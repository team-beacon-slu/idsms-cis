"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { sendJson } from "@/lib/utils/sendJson";
import { Button } from "@/components/ui/button";
import { Input, selectClassName } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// What each role may do, so the admin picks knowingly. Mirrors the API role checks: change
// both together. The Department Head signs in as Super admin (no separate role, Jay 24 Dec).
const STAFF_ROLES = [
  {
    value: "FACULTY_ADVISER",
    label: "Faculty adviser",
    can: [
      "Sees only the interns in the class groups assigned to them",
      "Approves or returns weekly reports, checklist items and final reports",
      "Records MOAs and OJT visits; prints endorsement letters for their classes",
    ],
  },
  {
    value: "DEPARTMENT_COORDINATOR",
    label: "Internship coordinator",
    can: [
      "Adds students (one by one or a class list) and assigns advisers to class groups",
      "Approves work plans, checklist items and final reports; registers companies and MOAs",
      "Sets required hours, extra requirements, company days off and events",
      "Cannot review weekly reports, create staff accounts or see the audit log",
    ],
  },
  {
    value: "SUPER_ADMIN",
    label: "Super admin (Department Head)",
    can: [
      "Everything a coordinator can do",
      "Creates staff accounts, unlocks or signs out any account",
      "Opens and archives semesters; sees the audit log and the export center",
      "Changes system settings and answers data-privacy requests",
    ],
  },
] as const;

// POST /api/users existed with no form, so faculty and coordinator accounts could not
// be made in the app. Students still come only from the class-list import.
export function CreateStaffForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>(STAFF_ROLES[0].value);
  const [isPending, setIsPending] = useState(false);
  const [created, setCreated] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsPending(true);
    const res = await sendJson("/api/users", {
      method: "POST",
      body: { fullName: fullName.trim(), email: email.trim(), role },
    });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.status === 409 ? "An account with that email already exists" : res.error);
      return;
    }
    const body = res.body as {
      user: { email: string; fullName: string | null };
      temporaryPassword: string;
    };
    setCreated({
      name: body.user.fullName ?? body.user.email,
      email: body.user.email,
      password: body.temporaryPassword,
    });
    setFullName("");
    setEmail("");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-2">
          <Label htmlFor="staff-name">Full name</Label>
          <Input
            id="staff-name"
            required
            autoComplete="off"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Juan Dela Cruz"
          />
        </div>
        <div className="flex-1 space-y-2">
          <Label htmlFor="staff-email">Email</Label>
          <Input
            id="staff-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@slu.edu.ph"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="staff-role">Role</Label>
          <select
            id="staff-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className={`${selectClassName} sm:w-64`}
          >
            {STAFF_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={isPending}>
          <UserPlus aria-hidden="true" />
          {isPending ? "Creating..." : "Create account"}
        </Button>
      </form>
      <div
        aria-live="polite"
        className="rounded-lg border border-border bg-white/60 p-4 text-sm dark:bg-white/5"
      >
        <p className="font-medium text-foreground">
          {STAFF_ROLES.find((r) => r.value === role)?.label} can:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {STAFF_ROLES.find((r) => r.value === role)?.can.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      {created && (
        <div
          role="status"
          className="rounded-lg border border-notice-border bg-notice p-4 text-sm text-notice-foreground"
        >
          <p>
            Account created for <span className="font-medium">{created.name}</span> ({created.email}
            ). Give them this temporary password; they must change it when they first sign in. It is
            shown only once.
          </p>
          <p className="mt-2 font-mono text-base text-foreground select-all">{created.password}</p>
        </div>
      )}
    </div>
  );
}
