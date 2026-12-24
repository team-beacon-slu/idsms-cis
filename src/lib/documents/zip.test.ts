import * as XLSX from "xlsx";
import { createZip } from "@/lib/documents/zip";

// SheetJS bundles a zip reader (CFB); reading back every file proves the archive is valid.
it("writes a zip that a standard reader opens, names and contents intact", () => {
  const zip = createZip([
    { name: "a.txt", data: "hello" },
    { name: "word/document.xml", data: "<w>Peñaflor, José</w>".repeat(50) },
  ]);
  const cfb = XLSX.CFB.read(zip, { type: "buffer" });
  const text = (path: string) => {
    const i = cfb.FullPaths.indexOf(`Root Entry/${path}`);
    return Buffer.from(cfb.FileIndex[i].content as Uint8Array).toString("utf8");
  };
  expect(text("a.txt")).toBe("hello");
  expect(text("word/document.xml")).toBe("<w>Peñaflor, José</w>".repeat(50));
});

it("zips the same input to the same bytes", () => {
  const files = [{ name: "x.xml", data: "<x/>" }];
  expect(createZip(files).equals(createZip(files))).toBe(true);
});
