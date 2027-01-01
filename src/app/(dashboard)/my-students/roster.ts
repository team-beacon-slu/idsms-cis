import { nameParts } from "@/lib/documents/slu";

// The adviser's roster (note, 24 Dec: "sort students by class code"): grouped by class code,
// interns new to the adviser first within a class (panel request), then by surname.
// Filtering is in memory: an adviser has tens of interns, not thousands.

export interface RosterStudent {
  id: string;
  classGroupId: string;
  name: string; // as displayed
  studentNumber: string;
  email: string;
  companyName: string | null;
  isNew: boolean;
}

const byCode = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function rosterView<T extends RosterStudent>(
  students: T[],
  classNames: Map<string, string>,
  filter: { classId?: string; q?: string }
): T[] {
  const q = filter.q?.trim().toLowerCase();
  const surname = new Map(
    students.map((s) => {
      const { last, first } = nameParts(s.name);
      return [s.id, `${last} ${first}`];
    })
  );
  return students
    .filter((s) => !filter.classId || s.classGroupId === filter.classId)
    .filter(
      (s) =>
        !q ||
        [s.name, s.studentNumber, s.email, s.companyName ?? ""].some((v) =>
          v.toLowerCase().includes(q)
        )
    )
    .sort(
      (a, b) =>
        byCode(classNames.get(a.classGroupId) ?? "", classNames.get(b.classGroupId) ?? "") ||
        Number(b.isNew) - Number(a.isNew) ||
        byCode(surname.get(a.id)!, surname.get(b.id)!)
    );
}
