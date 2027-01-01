import { activeHref, getNavGroups } from "./dashboard-nav";

test("only the most specific menu item is current", () => {
  const groups = getNavGroups("FACULTY_ADVISER");
  expect(activeHref(groups, "/my-students/checklist")).toBe("/my-students/checklist");
  expect(activeHref(groups, "/my-students")).toBe("/my-students");
  expect(activeHref(groups, "/")).toBe("/");
  expect(activeHref(groups, "/unknown")).toBeUndefined();
});

test("every role's pages sit in labelled sub-categories; each page appears once", () => {
  for (const role of [
    "STUDENT_INTERN",
    "FACULTY_ADVISER",
    "DEPARTMENT_COORDINATOR",
    "SUPER_ADMIN",
  ] as const) {
    const groups = getNavGroups(role, "sp-1");
    const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    // Everything but the dashboard link belongs to a named group.
    expect(groups.filter((g) => !g.label).flatMap((g) => g.items.map((i) => i.href))).toEqual(
      role === "STUDENT_INTERN" ? [] : ["/"]
    );
  }
  expect(getNavGroups("SUPER_ADMIN").map((g) => g.label)).toEqual([
    undefined,
    "People",
    "Reviews",
    "Setup",
    "Records",
    "Reference",
  ]);
});
