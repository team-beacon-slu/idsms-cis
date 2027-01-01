import * as XLSX from "xlsx";
import { parseImportFile } from "./fileImport";
import { bulkImportRowSchema } from "@/lib/validators/user";

const csv = (text: string) => Buffer.from(text);

it("reads headers however a class list spells them", () => {
  const rows = parseImportFile(
    csv('Name,Student Number,Email Address,Program\n"Cruz, Ana",0123456,a@slu.edu.ph,bsit\n')
  );
  expect(rows).toEqual([
    {
      rowNumber: 2,
      data: {
        fullName: "Cruz, Ana",
        studentNumber: "0123456",
        email: "a@slu.edu.ph",
        program: "bsit",
      },
    },
  ]);
});

it("keeps an Excel file's unknown columns untouched", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["student_no", "Remarks"],
    ["2235169", "late"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "List");
  const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
  expect(parseImportFile(buffer)[0].data).toEqual({ studentNumber: "2235169", Remarks: "late" });
});

describe("bulkImportRowSchema", () => {
  it("takes a Google Classroom row: the student number comes from the SLU email", () => {
    const row = bulkImportRowSchema.parse({ fullName: "Ana Cruz", email: "2235169@slu.edu.ph" });
    expect(row).toMatchObject({ fullName: "Ana Cruz", studentNumber: "2235169" });
    expect(row.program).toBeUndefined(); // the route fills in the class group's program
  });

  it("asks for a student number when the email isn't one", () => {
    const result = bulkImportRowSchema.safeParse({ email: "ana.cruz@slu.edu.ph" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe("Add a student number: this email isn't one");
  });

  it("reads a lower-case program and refuses an unknown one plainly", () => {
    expect(bulkImportRowSchema.parse({ email: "1@slu.edu.ph", program: " bscs " }).program).toBe(
      "BSCS"
    );
    const bad = bulkImportRowSchema.safeParse({ email: "1@slu.edu.ph", program: "BSN" });
    expect(bad.error?.issues[0].message).toBe("Program must be BSIT, BSCS or BMMA");
  });
});

it("joins split name columns, as Google Classroom and SLU rosters export them", () => {
  const rows = parseImportFile(
    csv(
      "Last Name,First Name,Middle Name,Student ID,Email Address\nDela Cruz,Juan,Santos,2230001,2230001@slu.edu.ph\n"
    )
  );
  expect(rows[0].data).toEqual({
    fullName: "Dela Cruz, Juan Santos",
    studentNumber: "2230001",
    email: "2230001@slu.edu.ph",
  });
});

it("reads ñ and é from a CSV without a BOM", () => {
  expect(parseImportFile(csv('Name,Email\n"Peñaflor, José",1@slu.edu.ph\n'))[0].data.fullName).toBe(
    "Peñaflor, José"
  );
});

it("never lets a blank repeated column wipe a filled one", () => {
  expect(parseImportFile(csv("Name,Name,Email\nAna Cruz,,1@slu.edu.ph\n"))[0].data.fullName).toBe(
    "Ana Cruz"
  );
});

it("leaves Section and Course alone, so the picked class group and its program apply", () => {
  const data = parseImportFile(
    csv("Email,Section,Course\n1@slu.edu.ph,9405A,BS Information Technology\n")
  )[0].data;
  expect(data).toEqual({
    email: "1@slu.edu.ph",
    Section: "9405A",
    Course: "BS Information Technology",
  });
});
