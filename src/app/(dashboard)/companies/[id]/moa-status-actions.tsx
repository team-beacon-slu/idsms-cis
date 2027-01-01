"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MoaStatus } from "@prisma/client";
import { toast } from "sonner";
import { sendJson } from "@/lib/utils/sendJson";
import { Button } from "@/components/ui/button";
import { Input, selectClassName } from "@/components/ui/input";
import { MOA_STATUS_LABEL } from "@/lib/utils/labels";
import { cn } from "@/lib/utils";

// Adviser note: one status dropdown with remarks and Save. It offers only the moves
// FR-MOA-04's allow-list permits (companyService's ALLOWED_MOA_TRANSITIONS); the server checks
// every one again.
export function MoaStatusActions({
  moaId,
  current,
  nextStatuses,
}: {
  moaId: string;
  current: MoaStatus;
  nextStatuses: MoaStatus[];
}) {
  const router = useRouter();
  const [status, setStatus] = useState<MoaStatus | "">("");
  const [remarks, setRemarks] = useState("");
  const [isPending, setIsPending] = useState(false);
  // SLU sending it back to the company reads as that, not as the company step's name.
  const label = (s: MoaStatus) =>
    current === "FOR_UNIVERSITY_REVIEW" && s === "FOR_HTE_REVIEW"
      ? "Back to the company (HTE)"
      : MOA_STATUS_LABEL[s];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!status) return;
    setIsPending(true);
    const res = await sendJson(`/api/moa/${moaId}`, {
      method: "PATCH",
      body: { status, ...(remarks.trim() && { remarks }) },
    });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`MOA: ${label(status)}`);
    setStatus("");
    setRemarks("");
    router.refresh();
  }

  if (nextStatuses.length === 0) return null;

  return (
    <form onSubmit={save} className="flex w-64 flex-wrap items-center justify-end gap-2">
      <select
        aria-label="Change the MOA status"
        className={cn(selectClassName, "h-9 min-w-0 flex-1")}
        value={status}
        onChange={(e) => setStatus(e.target.value as MoaStatus)}
        required
      >
        <option value="">Change status…</option>
        {nextStatuses.map((s) => (
          <option key={s} value={s}>
            {label(s)}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={isPending || !status} className="cursor-pointer">
        {isPending ? "Saving..." : "Save"}
      </Button>
      <Input
        aria-label="Remarks"
        placeholder="Remarks (optional)"
        maxLength={1000}
        value={remarks}
        onChange={(e) => setRemarks(e.target.value)}
        className="h-9 basis-full"
      />
    </form>
  );
}
