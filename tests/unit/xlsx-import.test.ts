import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { xlsxTable } from "@/lib/server/dataexchange";

/**
 * Excel import: verifies the .xlsx reader against a workbook written by the
 * same library (which also checks the dependency override resolves).
 */
describe("xlsxTable", () => {
  it("reads the first sheet into a header and rows", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Students");
    sheet.addRow(["Instructions: fill below the column names"]);
    sheet.addRow(["first_name", "last_name", "gender", "class_name"]);
    sheet.addRow(["Ama", "Bello", "female", "Basic 1"]);

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await xlsxTable(buffer);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.header).toEqual([
      "Instructions: fill below the column names",
      "",
      "",
      "",
    ]);
    expect(result.value.rows[1]).toEqual(["Ama", "Bello", "female", "Basic 1"]);
  });

  it("reports an unreadable file instead of throwing", async () => {
    const result = await xlsxTable(Buffer.from("not an excel file"));
    expect(result.ok).toBe(false);
  });
});
