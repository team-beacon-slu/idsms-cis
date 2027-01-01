"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { signOut } from "next-auth/react";
import { FeedbackForm } from "./feedback-form";
// Type-only: a value import would ship Prisma's browser bundle (~50 KB) with the sidebar.
import type { Role } from "@prisma/client";
import {
  LayoutDashboard,
  LifeBuoy,
  Users,
  UsersRound,
  Building2,
  Calendar,
  CalendarRange,
  ClipboardCheck,
  FileText,
  FileBarChart2,
  Clock,
  CalendarOff,
  NotebookText,
  BookOpenCheck,
  ScrollText,
  Download,
  Settings,
  LogOut,
  MessageSquare,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
  Inbox,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark, BrandTile } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar } from "@/components/avatar";
import { initials } from "@/lib/utils/displayName";
import { AccountMenu } from "./account-menu";
import { NotificationBell } from "./notification-bell";

// The desktop sidebar folds to an icon rail; its state is a cookie so the server renders
// the right width and nothing jumps on load. Inside the aside, these variants hide text
// while the rail is folded (the phone drawer has no such group, so it always shows it).
// The dashboard layout reads the same cookie name.
const SIDEBAR_COOKIE = "sidebar";
const RAIL_HIDE = "group-data-[collapsed=true]/side:sr-only";
const RAIL_CENTER =
  "group-data-[collapsed=true]/side:justify-center group-data-[collapsed=true]/side:px-0";

type NavItem = { href: string; label: string; icon: LucideIcon };
// tabs: false keeps a group out of the section tabs (Reference holds unrelated pages).
type NavGroup = { label?: string; items: NavItem[]; tabs?: false };

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT_INTERN: "Student intern",
  FACULTY_ADVISER: "Faculty adviser",
  DEPARTMENT_COORDINATOR: "Internship coordinator",
  SUPER_ADMIN: "Super admin",
};

const REFERENCE: NavGroup = {
  label: "Reference",
  tabs: false,
  items: [
    { href: "/companies", label: "Companies", icon: Building2 },
    { href: "/calendar", label: "Calendar", icon: Calendar },
    // Same place on every page (WCAG 3.2.6 consistent help).
    { href: "/help", label: "Help", icon: LifeBuoy },
  ],
};

// Grouped by what each role does there, so a new screen has an obvious home.
// Coordinator/Admin reach every student through /users and the dashboard; My students
// is the faculty_class_groups roster, which only faculty have.
export function getNavGroups(role: Role, studentProfileId?: string): NavGroup[] {
  const home: NavGroup = { items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] };
  if (role === "STUDENT_INTERN") {
    // Straight to the student's own pages: the /weekly-reports etc. stubs redirect, which
    // costs a second render (and a full reload on a hard load).
    const own = (path: string) =>
      studentProfileId ? `/students/${studentProfileId}${path}` : path;
    // Adviser note: sub-groups by task, with Attendance under Calendar.
    return [
      {
        label: "Reports",
        items: [
          { href: own("/weekly-reports"), label: "Weekly reports", icon: FileText },
          { href: own("/monthly-reports"), label: "Monthly reports", icon: FileBarChart2 },
          { href: own("/final-report"), label: "Final report", icon: BookOpenCheck },
        ],
      },
      {
        label: "Calendar & hours",
        items: [
          { href: "/calendar", label: "Calendar", icon: Calendar },
          { href: own("/attendance"), label: "Attendance", icon: Clock },
          { href: own("/leave-requests"), label: "Overtime & absences", icon: CalendarOff },
        ],
      },
      {
        label: "Requirements",
        items: [
          { href: own("/checklist"), label: "Checklist", icon: ClipboardCheck },
          { href: own("/work-plan"), label: "Work plan", icon: NotebookText },
        ],
      },
      {
        ...REFERENCE,
        items: REFERENCE.items
          .filter((i) => i.href !== "/calendar")
          .map((i) => (i.href === "/companies" ? { ...i, label: "My company" } : i)),
      },
    ];
  }
  // Jay: every role gets sub-categories; each page shows its group as tabs (SectionTabs).
  if (role === "FACULTY_ADVISER") {
    return [
      home,
      {
        label: "Students",
        items: [
          { href: "/my-students", label: "My students", icon: Users },
          { href: "/my-students/checklist", label: "Class checklist", icon: ClipboardCheck },
          { href: "/search", label: "Search entries", icon: Search },
        ],
      },
      {
        label: "Reviews",
        items: [
          { href: "/review-queue", label: "Review queue", icon: Inbox },
          { href: "/final-reports", label: "Final reports", icon: BookOpenCheck },
        ],
      },
      REFERENCE,
    ];
  }
  const groups: NavGroup[] = [
    home,
    {
      label: "People",
      items: [
        { href: "/users", label: "Users", icon: Users },
        { href: "/class-groups", label: "Class groups", icon: UsersRound },
      ],
    },
    {
      label: "Reviews",
      items: [
        { href: "/final-reports", label: "Final reports", icon: BookOpenCheck },
        { href: "/search", label: "Search entries", icon: Search },
      ],
    },
    {
      label: "Setup",
      items: [
        { href: "/semesters", label: "Semesters", icon: CalendarRange },
        // The coordinator's Settings holds the required hours only (Q5).
        { href: "/settings", label: "Settings", icon: Settings },
      ],
    },
  ];
  if (role === "SUPER_ADMIN") {
    groups.push({
      label: "Records",
      items: [
        { href: "/audit-log", label: "Audit log", icon: ScrollText },
        { href: "/admin/export-center", label: "Export center", icon: Download },
      ],
    });
  }
  return [...groups, REFERENCE];
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Only the most specific match lights up: on the class checklist, not My students too.
export function activeHref(groups: NavGroup[], pathname: string): string | undefined {
  return groups
    .flatMap((g) => g.items.map((i) => i.href))
    .filter((href) => isActive(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}

// The current page's sub-category as tabs, so its sibling pages are one tap away
// (on a phone the sidebar is hidden behind the menu button).
export function SectionTabs({ role, studentProfileId }: { role: Role; studentProfileId?: string }) {
  const pathname = usePathname();
  const groups = getNavGroups(role, studentProfileId);
  const current = activeHref(groups, pathname);
  const group = groups.find(
    (g) =>
      g.label && g.tabs !== false && g.items.length > 1 && g.items.some((i) => i.href === current)
  );
  if (!group) return null;
  return (
    <nav
      aria-label={group.label}
      // Tabs wrap instead of scrolling, so none hides off the right edge of a phone.
      className="-mx-1 mb-5 print:hidden"
    >
      <ul className="flex flex-wrap gap-1 px-1">
        {group.items.map(({ href, label, icon: Icon }) => {
          const active = href === current;
          return (
            <li key={href}>
              <Link
                href={href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm whitespace-nowrap transition-colors duration-200",
                  active
                    ? "bg-brand-50 font-semibold text-brand-900"
                    : "text-muted-foreground hover:bg-brand-50/60 hover:text-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const rowClass =
  "flex h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm md:h-9 text-sidebar-foreground/80 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

function NavLinks({
  groups,
  pathname,
  onNavigate,
  rail,
  id,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
  /** Folded to icons: each link keeps its name as a tooltip. */
  rail?: boolean;
  id?: string;
}) {
  const current = activeHref(groups, pathname);
  return (
    <nav id={id} aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pt-2">
      {groups.map((group, i) => (
        <div key={group.label ?? i} className="flex flex-col gap-0.5">
          {group.label && (
            <p className={cn("px-2.5 pb-1 text-xs text-sidebar-foreground/60", RAIL_HIDE)}>
              {group.label}
            </p>
          )}
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = href === current;
            return (
              <Link
                key={href}
                href={href}
                // Every page is dynamic: prefetching the whole menu re-ran each page on the server.
                prefetch={false}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={rail ? label : undefined}
                className={cn(
                  rowClass,
                  RAIL_CENTER,
                  active && "btn-glow font-medium text-white hover:bg-transparent hover:text-white"
                )}
              >
                <Icon
                  className={cn("size-4 shrink-0", active && "text-white")}
                  strokeWidth={active ? 2 : 1.6}
                  aria-hidden="true"
                />
                <span className={RAIL_HIDE}>{label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

// Phone drawer footer: who you are, then settings, theme and sign out as plain rows
// (the desktop sidebar uses the account menu instead).
function DrawerAccount({
  name,
  role,
  pathname,
  onNavigate,
}: {
  name: string;
  role: Role;
  pathname: string;
  onNavigate: () => void;
}) {
  const profileActive = isActive(pathname, "/profile");
  const [feedback, setFeedback] = useState(false);
  return (
    <div className="flex flex-col gap-0.5 border-t border-sidebar-border p-3">
      <Link
        href="/profile"
        onClick={onNavigate}
        aria-current={profileActive ? "page" : undefined}
        className={cn(rowClass, "h-auto py-1.5", profileActive && "bg-sidebar-accent")}
      >
        <Avatar name={name} className="size-8" />
        <span className="min-w-0">
          <span className="block truncate font-medium text-sidebar-foreground">{name}</span>
          <span className="block truncate text-xs text-sidebar-foreground/60">
            {ROLE_LABEL[role]} · Account settings
          </span>
        </span>
      </Link>
      <ThemeToggle className={cn(rowClass, "cursor-pointer")} />
      {feedback ? (
        <FeedbackForm onDone={() => setFeedback(false)} />
      ) : (
        <button
          type="button"
          className={cn(rowClass, "cursor-pointer")}
          onClick={() => setFeedback(true)}
        >
          <MessageSquare className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          Send feedback
        </button>
      )}
      <button
        type="button"
        className={cn(rowClass, "cursor-pointer")}
        onClick={() => signOut({ callbackUrl: "/login" })}
      >
        <LogOut className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
        Sign out
      </button>
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
    >
      {compact ? <BrandTile className="size-8" /> : <BrandMark className="size-9 shrink-0" />}
      <span className={cn("min-w-0 leading-tight", RAIL_HIDE)}>
        <span className="block text-[15px] font-bold tracking-tight text-brand-900">IDSMS-CIS</span>
        <span className="block truncate text-xs text-sidebar-foreground/65">SAMCIS · SLU</span>
      </span>
    </Link>
  );
}

export function DashboardNav({
  role,
  name,
  email,
  aiAssist,
  initialCollapsed = false,
  studentProfileId,
}: {
  role: Role;
  studentProfileId?: string;
  aiAssist: boolean;
  /** displayName(): legal name, display name, or email. */
  name: string;
  email: string;
  initialCollapsed?: boolean;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [rail, setRail] = useState(initialCollapsed);
  const groups = getNavGroups(role, studentProfileId);
  const close = () => setMobileOpen(false);
  const toggleRail = () => {
    const next = !rail;
    setRail(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <>
      {/* Desktop: the sidebar sits on the page ground, divided by one hairline. The
          layout's main column reads data-collapsed to match its padding. */}
      <aside
        data-collapsed={rail}
        className="group/side hidden md:fixed md:inset-y-0 md:left-0 md:z-40 md:flex md:w-60 md:flex-col md:border-r md:border-white/60 md:bg-white/55 md:backdrop-blur-xl md:transition-[width] md:duration-200 md:data-[collapsed=true]:w-[72px] dark:md:border-white/8 dark:md:bg-card/55"
      >
        <div className="flex h-16 items-center gap-2 px-5 group-data-[collapsed=true]/side:h-auto group-data-[collapsed=true]/side:flex-col group-data-[collapsed=true]/side:px-0 group-data-[collapsed=true]/side:py-3">
          <Brand />
          <NotificationBell className="ml-auto group-data-[collapsed=true]/side:ml-0" />
        </div>
        <NavLinks id="sidebar-nav" groups={groups} pathname={pathname} rail={rail} />
        <div className="flex flex-col gap-1 border-t border-sidebar-border p-3">
          <AccountMenu
            identity={{
              name,
              email,
              roleLabel: ROLE_LABEL[role],
              aiAssist: role === "STUDENT_INTERN" ? null : aiAssist,
            }}
            rail={rail}
          />
          <button
            type="button"
            onClick={toggleRail}
            aria-expanded={!rail}
            aria-controls="sidebar-nav"
            title={rail ? "Expand sidebar" : undefined}
            className={cn(rowClass, RAIL_CENTER, "cursor-pointer")}
          >
            {rail ? (
              <PanelLeftOpen className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            )}
            <span className={RAIL_HIDE}>{rail ? "Expand sidebar" : "Collapse sidebar"}</span>
          </button>
        </div>
      </aside>

      {/* Phone: a 48px bar with the product, the bell and the menu. */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-1 border-b border-white/60 bg-white/75 px-4 backdrop-blur-xl md:hidden dark:border-white/8 dark:bg-card/75">
        <Brand compact />
        <NotificationBell className="ml-auto" />
        <Link
          href="/profile"
          aria-label={`${initials(name)}, account settings for ${name}`}
          className="grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Avatar name={name} className="size-8 text-xs" />
        </Link>
        <button
          type="button"
          ref={menuButton}
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          className="flex size-11 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/75 hover:bg-sidebar-accent"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      </header>

      {/* Radix moves focus in, keeps it there, closes on Escape and returns focus to the
          menu button: the home-made overlay did none of that (UX audit 24 Dec). */}
      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // The menu button sits outside the dialog, so Radix can't find it on its own.
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              menuButton.current?.focus();
            }}
            className="fixed inset-0 z-50 flex flex-col bg-sidebar md:hidden"
          >
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <div className="flex h-14 items-center border-b border-sidebar-border px-4">
              <Brand compact />
              <DialogPrimitive.Close
                aria-label="Close navigation menu"
                className="ml-auto flex size-11 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/75 hover:bg-sidebar-accent"
              >
                <X className="size-5" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <NavLinks groups={groups} pathname={pathname} onNavigate={close} />
            <DrawerAccount name={name} role={role} pathname={pathname} onNavigate={close} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
