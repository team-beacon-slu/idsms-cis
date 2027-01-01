"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  ["weekly-reports", "Weekly reports"],
  ["attendance", "Attendance"],
  ["leave-requests", "Overtime & absences"],
  ["checklist", "Checklist"],
  ["work-plan", "Work plan"],
  ["monthly-reports", "Monthly reports"],
  ["final-report", "Final report"],
] as const;

export function StudentTabs({ base }: { base: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="This intern's records"
      className="-mx-1 [scrollbar-width:none] overflow-x-auto"
    >
      <ul className="flex w-max gap-1 px-1">
        {TABS.map(([segment, label]) => {
          const href = `${base}/${segment}`;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={segment}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap transition-colors duration-200",
                  active
                    ? "bg-brand-50 font-semibold text-brand-900"
                    : "text-muted-foreground hover:bg-brand-50/60 hover:text-foreground"
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
