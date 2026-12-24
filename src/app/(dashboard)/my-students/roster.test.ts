import { rosterView, type RosterStudent } from "./roster";

const s = (id: string, classGroupId: string, name: string, over: Partial<RosterStudent> = {}) => ({
  id,
  classGroupId,
  name,
  studentNumber: `22${id}`,
  email: `${id}@slu.edu.ph`,
  companyName: null,
  isNew: false,
  ...over,
});
const classes = new Map([
  ["g10", "9358B"],
  ["g2", "9358A"],
]);
const students = [
  s("1", "g10", "Santos, Ana"),
  s("2", "g2", "Juan Dela Cruz"),
  s("3", "g2", "Reyes, Ben"),
  s("4", "g2", "Zamora, Lia", { isNew: true }),
  s("5", "g10", "Abad, Carlo", { companyName: "Acme Corp" }),
];

it("groups by class code, new interns first, then by surname in either name format", () => {
  expect(rosterView(students, classes, {}).map((x) => x.id)).toEqual(["4", "2", "3", "5", "1"]);
});

it("shows one class, and finds by name, number, email or company", () => {
  expect(rosterView(students, classes, { classId: "g10" }).map((x) => x.id)).toEqual(["5", "1"]);
  expect(rosterView(students, classes, { q: "dela" }).map((x) => x.id)).toEqual(["2"]);
  expect(rosterView(students, classes, { q: " ACME " }).map((x) => x.id)).toEqual(["5"]);
  expect(rosterView(students, classes, { q: "223" }).map((x) => x.id)).toEqual(["3"]);
  expect(rosterView(students, classes, { classId: "g2", q: "acme" })).toEqual([]);
});
