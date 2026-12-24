"use client";

import { useId, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The intern's own words come first; AI notes stay closed until the adviser asks, then open
// in a column beside the report (below it on narrow screens), never above it (Jay, 24 Dec:
// advisers read the AI block as the intern's text).
export function AiNotesBeside({
  notes,
  children,
}: {
  notes: React.ReactNode | null;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  if (!notes) return <>{children}</>;
  return (
    <div className={cn("grid gap-4", open && "xl:grid-cols-[minmax(0,1fr)_19rem]")}>
      <div className="min-w-0 space-y-3">
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              setOpen(!open);
              // On a narrow screen the notes land under a long report: bring them into view.
              if (!open)
                requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "nearest" }));
            }}
          >
            <Sparkles className="size-4 text-brand-700" aria-hidden="true" />
            {open ? "Hide AI notes" : "Show AI notes"}
          </Button>
        </div>
        {children}
      </div>
      <aside
        ref={panel}
        id={id}
        aria-label="AI notes"
        hidden={!open}
        className="self-start xl:sticky xl:top-4"
      >
        {notes}
      </aside>
    </div>
  );
}
