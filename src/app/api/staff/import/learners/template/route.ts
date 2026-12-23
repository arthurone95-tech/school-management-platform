import ExcelJS from "exceljs";
import { NextResponse } from "next/server";

import { IMPORT_TEMPLATE_HEADER } from "@/lib/dataexchange/learner-import";
import { listClasses } from "@/lib/server/enrolment";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Downloads the Excel import template for this school.
 *
 * It is a real .xlsx with dropdowns for gender and class, a date format on the
 * date-of-birth column, styled headers and an instructions sheet - so an
 * administrator never has to type a header row or guess a format.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "learner.import");
  if (!access.ok) {
    return new NextResponse(access.message, { status: access.status });
  }

  const classes = await listClasses(supabase, access.schoolId, {
    includeInactive: false,
  });
  const classNames = (classes ?? []).map((klass) => klass.name);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "School Management Platform";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Students");
  const headerRowNumber = 2;
  const firstDataRow = 3;
  const lastDataRow = 502;

  const instructions = sheet.addRow([]);
  sheet.mergeCells(`A1:H1`);
  instructions.height = 82;
  const instructionCell = instructions.getCell(1);
  instructionCell.alignment = { wrapText: true, vertical: "top" };
  instructionCell.value = {
    richText: [
      {
        font: { bold: true, size: 10, color: { argb: "FFFF0000" } },
        text: "INSTRUCTIONS:\n",
      },
      {
        font: { bold: true, size: 10, color: { argb: "FF1C4ED8" } },
        text: [
          "1. Do not change the column names.",
          "2. One student per row below the column names.",
          "3. Date of birth: YYYY-MM-DD. (e.g; 2016-05-04 ), Please do not use 04/05/2016 or 4 May 2016",
          "4. Gender: You may choose from the dropdown",
          "5. Class: You may choose from the dropdown.",
        ].join("\n"),
      },
    ],
  };

  const headerRow = sheet.addRow([...IMPORT_TEMPLATE_HEADER]);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell, columnNumber) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8EEF7" },
    };
    cell.alignment = { vertical: "middle" };
    cell.border = {
      left: { style: "thin", color: { argb: "FF808080" } },
      ...(columnNumber === IMPORT_TEMPLATE_HEADER.length
        ? { right: { style: "thin", color: { argb: "FF808080" } } }
        : {}),
    };
  });

  const widths = [16, 16, 12, 16, 28, 18, 24, 20];
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.views = [{ state: "frozen", ySplit: headerRowNumber }];

  const lists = workbook.addWorksheet("Lists");
  lists.state = "hidden";
  ["male", "female", "other"].forEach((value, index) => {
    lists.getCell(`A${index + 1}`).value = value;
  });
  classNames.forEach((name, index) => {
    lists.getCell(`B${index + 1}`).value = name;
  });

  for (let row = firstDataRow; row <= lastDataRow; row += 1) {
    sheet.getCell(`C${row}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: ["Lists!$A$1:$A$3"],
      showErrorMessage: true,
      errorTitle: "Choose a gender",
      error: "Choose male, female or other from the dropdown.",
    };
    if (classNames.length > 0) {
      sheet.getCell(`H${row}`).dataValidation = {
        type: "list",
        allowBlank: false,
        formulae: [`Lists!$B$1:$B$${classNames.length}`],
        showErrorMessage: true,
        errorTitle: "Choose a class",
        error: "Choose one of your school's classes from the dropdown.",
      };
    }
    const birthDate = sheet.getCell(`D${row}`);
    birthDate.numFmt = "yyyy-mm-dd";
    birthDate.dataValidation = {
      type: "date",
      operator: "between",
      allowBlank: false,
      formulae: ["DATE(2000,1,1)", "TODAY()"],
      showErrorMessage: true,
      errorTitle: "Enter a date",
      error: "Use a date like 2016-05-04 (YYYY-MM-DD), not in the future.",
    };
  }

  const info = workbook.addWorksheet("Instructions");
  info.getColumn(1).width = 100;
  [
    "Student import - how to fill the Students sheet",
    "1. One student per row, starting at row 3. The column names in row 2 must not be changed.",
    "2. First name, last name, residential address and guardian phone are required.",
    "3. Date of birth: YYYY-MM-DD, for example 2016-05-04.",
    "4. Gender: choose male, female or other from the dropdown.",
    "5. Class: choose one of your school's classes from the dropdown.",
    "6. Guardian email is optional.",
    "7. Registration numbers are created by the system - leave them out.",
    "8. Save the file, then upload it on the Students page under Import.",
  ].forEach((line, index) => {
    const row = info.addRow([line]);
    if (index === 0) row.font = { bold: true };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="student-import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
