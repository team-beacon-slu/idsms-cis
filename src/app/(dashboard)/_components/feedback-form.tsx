"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { sendJson } from "@/lib/utils/sendJson";

// Adviser note: one feedback box, read by the Super admins. Keeps the text if sending fails.
export function FeedbackForm({ onDone }: { onDone: () => void }) {
  const [message, setMessage] = useState("");
  const [isPending, setIsPending] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setIsPending(true);
    const res = await sendJson("/api/account/feedback", { method: "POST", body: { message } });
    setIsPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Thanks. The Super admin will read it.");
    setMessage("");
    onDone();
  }

  return (
    <form onSubmit={send} className="space-y-2 px-1 py-1.5">
      <label htmlFor="feedback-message" className="block px-1.5 text-xs text-muted-foreground">
        Something wrong or confusing? Tell the Super admin.
      </label>
      <Textarea
        id="feedback-message"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={2000}
        rows={3}
        required
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" className="cursor-pointer" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          className="cursor-pointer"
          disabled={isPending || !message.trim()}
        >
          {isPending ? "Sending..." : "Send"}
        </Button>
      </div>
    </form>
  );
}
