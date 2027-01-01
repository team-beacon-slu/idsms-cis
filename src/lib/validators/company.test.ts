import { updateCompanySchema } from "./company";

test("a company edit trims the name and address and refuses a blank one", () => {
  expect(updateCompanySchema.parse({ name: "  Acme  ", address: " Baguio " })).toMatchObject({
    name: "Acme",
    address: "Baguio",
  });
  expect(updateCompanySchema.safeParse({ name: "   " }).success).toBe(false);
  expect(updateCompanySchema.safeParse({ address: "" }).success).toBe(false);
});
