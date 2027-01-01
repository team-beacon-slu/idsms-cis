"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { sendJson } from "@/lib/utils/sendJson";
import { UserCheck, UserX, LogOut, Unlock, KeyRound, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

interface UserRowActionsProps {
  userId: string;
  isActive: boolean;
  isLocked: boolean;
  disabled: boolean;
  canSuperAdmin: boolean;
}

export function UserRowActions({
  userId,
  isActive,
  isLocked,
  disabled,
  canSuperAdmin,
}: UserRowActionsProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [temporary, setTemporary] = useState<string | null>(null);

  async function toggleActive() {
    setIsPending(true);
    const res = await sendJson(`/api/users/${userId}`, {
      method: "PATCH",
      body: { isActive: !isActive },
    });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(isActive ? "User deactivated" : "User activated");
    router.refresh();
  }

  async function forceLogout() {
    setIsPending(true);
    const res = await sendJson(`/api/users/${userId}/force-logout`, { method: "POST" });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("User signed out of all sessions");
  }

  // Adviser note: a forgotten password comes to the Super admin, who resets it here.
  async function resetPassword() {
    setIsPending(true);
    const res = await sendJson(`/api/users/${userId}/reset-password`, { method: "POST" });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setTemporary(res.body.temporaryPassword as string);
  }

  async function unlock() {
    setIsPending(true);
    const res = await sendJson(`/api/users/${userId}/unlock`, { method: "POST" });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Account unlocked");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button
        size="sm"
        variant="outline"
        className="cursor-pointer gap-1.5"
        disabled={disabled || isPending}
        onClick={toggleActive}
      >
        {isActive ? (
          <UserX className="size-3.5" aria-hidden="true" />
        ) : (
          <UserCheck className="size-3.5" aria-hidden="true" />
        )}
        {isActive ? "Deactivate" : "Activate"}
      </Button>
      {canSuperAdmin && (
        <Button
          size="sm"
          variant="outline"
          className="cursor-pointer gap-1.5"
          disabled={disabled || isPending}
          onClick={forceLogout}
        >
          <LogOut className="size-3.5" aria-hidden="true" />
          Force sign-out
        </Button>
      )}
      {canSuperAdmin && (
        <Button
          size="sm"
          variant="outline"
          className="cursor-pointer gap-1.5"
          disabled={disabled || isPending}
          onClick={resetPassword}
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          Reset password
        </Button>
      )}
      {temporary && (
        <p role="status" className="flex w-full flex-wrap items-center justify-end gap-2 text-sm">
          Temporary password:
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{temporary}</code>
          <Button
            size="sm"
            variant="ghost"
            className="cursor-pointer gap-1.5"
            onClick={() =>
              navigator.clipboard
                .writeText(temporary)
                .then(() => toast.success("Copied. They change it when they sign in."))
            }
          >
            <Copy className="size-3.5" aria-hidden="true" />
            Copy
          </Button>
        </p>
      )}
      {canSuperAdmin && isLocked && (
        <Button
          size="sm"
          variant="outline"
          className="cursor-pointer gap-1.5"
          disabled={isPending}
          onClick={unlock}
        >
          <Unlock className="size-3.5" aria-hidden="true" />
          Unlock
        </Button>
      )}
    </div>
  );
}
