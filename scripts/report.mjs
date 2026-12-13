import { constants } from "node:fs";
import { copyFile, mkdtemp, readFile, realpath, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { parseArgs } from "node:util";
import { FileBlob, SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const fields = [
  "场区", "栋舍或区域", "位置", "巡检日期", "问题编号", "类别", "问题描述",
  "设施编号", "证据", "责任人", "整改期限", "整改状态", "复验日期", "复验记录",
];
const aliases = new Map([
  ["场区编号", "场区"], ["栋舍", "栋舍或区域"], ["区域", "栋舍或区域"],
  ["位置路径", "位置"], ["问题", "问题描述"], ["问题描述（必填）", "问题描述"], ["照片索引", "证据"],
  ["巡检时间", "巡检日期"],
  ["整改责任人", "责任人"], ["状态", "整改状态"],
]);
const statuses = new Set(["待整改", "整改中", "待复验", "复验通过", "复验未通过"]);
const needsRepair = new Set(["待整改", "整改中", "复验未通过"]);
const dateFields = ["巡检日期", "整改期限", "复验日期"];
const day = 86_400_000;
const excelEpoch = Date.UTC(1899, 11, 30);
const blank = (value) => value == null || String(value).trim() === "";
const clean = (value) => blank(value) ? "" : String(value).trim();
const literal = (value) => typeof value === "string" && value.startsWith("=") ? "'" + value : value;

function excelDate(value, keepTime = false) {
  if (typeof value === "number" && value >= 61 && value < 2958466) {
    return keepTime ? value : Math.floor(value);
  }
  const parts = clean(value).match(/^(\d{4}-\d{2}-\d{2})(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?)?$/);
  if (!parts || (parts[2] && !keepTime)) return null;
  const [, date, hour = "00", minute = "00", second = "00"] = parts;
  const time = Date.parse(`${date}T${hour}:${minute}:${second}Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
  const serial = (time - excelEpoch) / day;
  return serial >= 61 ? serial : null;
}

async function readIssues(path, sheetName, label, sourceNumber) {
  const extension = extname(path).toLowerCase();
  let input;
  if (extension === ".csv") {
    input = await Workbook.fromCSV((await readFile(path, "utf8")).replace(/^\uFEFF/, ""), { sheetName: "巡检表" });
  } else if (extension === ".xlsx") {
    input = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
  } else {
    throw new Error("输入须为 .xlsx 或 UTF-8 .csv。");
  }
  const sheet = sheetName && extension === ".xlsx" ? input.worksheets.getItem(sheetName) : input.worksheets.getItemAt(0);
  const sourceLabel = sourceNumber ? `${label} ${sourceNumber}（${basename(path)} / ${sheet.name}）` : label;
  const used = sheet.getUsedRange(true);
  const [header = [], ...rows] = used?.values ?? [];
  const columns = new Map();
  header.forEach((value, index) => {
    const name = aliases.get(clean(value)) ?? clean(value);
    if (!fields.includes(name)) return;
    if (columns.has(name)) throw new Error(`${sourceLabel}的表头「${name}」重复，请核对列映射。`);
    columns.set(name, index);
  });
  if (!columns.has("问题描述")) throw new Error(`${sourceLabel}首行缺少「问题描述」列，请选择正确工作表或整理表头。`);
  const origin = used?.rowIndex ?? 0;
  return rows.flatMap((row, index) => {
    const data = Object.fromEntries(fields.map((field) => [field, row[columns.get(field)] ?? null]));
    if (Object.values(data).every(blank)) return [];
    if (label === "环境摘要" && blank(data.类别)) data.类别 = "环境异常";
    return [{ data, label, source: `${sourceLabel} 第 ${origin + index + 2} 行` }];
  });
}

function prepare(issues, asOf) {
  const idCounts = new Map();
  for (const { data } of issues) {
    const id = clean(data.问题编号);
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  return issues.map(({ data, label, source }) => {
    const notes = [];
    const id = clean(data.问题编号);
    const area = clean(data.栋舍或区域);
    const sourceStatus = clean(data.整改状态);
    const dates = Object.fromEntries(dateFields.map((field) => [field, excelDate(data[field], field === "巡检日期")]));
    const inspectedDay = dates.巡检日期 === null ? null : Math.floor(dates.巡检日期);
    for (const field of dateFields) {
      if (!blank(data[field]) && dates[field] === null) notes.push(`${field}无法识别`);
    }
    if (!id) notes.push("缺问题编号");
    else if (idCounts.get(id) > 1) notes.push("问题编号重复");
    if (!area || area === "待确认") notes.push("栋舍或区域待确认");
    if (!clean(data.问题描述)) notes.push("缺问题描述");
    if (blank(data.证据)) notes.push("缺照片或证据索引");
    if (blank(data.巡检日期)) notes.push("缺巡检日期");
    if (inspectedDay > asOf) notes.push("巡检日期晚于报表基准日");
    if (!statuses.has(sourceStatus)) notes.push(sourceStatus ? "整改状态待确认" : "缺整改状态");
    if (sourceStatus !== "复验通过" && blank(data.责任人)) notes.push("缺责任人");
    if (needsRepair.has(sourceStatus) && blank(data.整改期限)) notes.push("缺整改期限");
    const validReview = dates.复验日期 !== null && dates.复验日期 <= asOf
      && (inspectedDay === null || dates.复验日期 >= inspectedDay);
    if (sourceStatus === "复验通过" && !validReview) notes.push("复验通过须核实复验日期");
    const status = statuses.has(sourceStatus) && (sourceStatus !== "复验通过" || validReview)
      ? sourceStatus : "待核对";
    const location = area && area !== "待确认" ? "已填写" : "待确认";
    const invalidDeadline = dates.整改期限 !== null && inspectedDay !== null && dates.整改期限 < inspectedDay;
    if (invalidDeadline) notes.push("整改期限早于巡检日期");
    const overdue = needsRepair.has(status) && dates.整改期限 !== null && !invalidDeadline
      && dates.整改期限 < asOf;
    const reportData = fields.map((field) => {
      if (Object.hasOwn(dates, field) && dates[field] !== null) return dates[field];
      return clean(data[field]) || null;
    });
    reportData[1] = area || "待确认";
    return { reportData, id, area: reportData[1], source, label, notes, status, overdue, location, date: dates.巡检日期 };
  });
}

const blue = "#233B50";
const font = { name: "Helvetica Neue", size: 10, color: "#222B34" };
const widths = (sheet, values) => values.forEach((width, index) => {
  sheet.getCell(0, index + 1).format.columnWidthPx = width;
});

function layout(sheet, title, columnWidths, lastRow) {
  const size = columnWidths.length;
  sheet.showGridLines = false;
  sheet.getRange("A1").format.columnWidth = 2.83203125;
  const body = sheet.getRangeByIndexes(1, 1, lastRow - 1, size);
  body.format.font = font;
  body.format.verticalAlignment = "center";
  body.format.rowHeight = 14;
  widths(sheet, columnWidths);
  sheet.getRange("A2").values = [["x"]];
  sheet.getRange("A2").format.font = { ...font, color: "#A4ACB4" };
  sheet.getRange("B2").values = [[title]];
  sheet.getRange("B2").format.font = { ...font, size: 14, bold: true, color: blue };
  sheet.getRange("B2").format.rowHeight = 24;
  sheet.getRangeByIndexes(1, 1, 1, size).format.borders = { bottom: { style: "thin", color: "#A4BDCC" } };
  sheet.getRange("B3").values = [[sheet.name]];
  sheet.getRange("B3").format.font = { ...font, color: "#536471" };
}

function grid(sheet, row, headers, rows) {
  const head = sheet.getRangeByIndexes(row - 1, 1, 1, headers.length);
  head.values = [headers];
  if (rows.length) {
    sheet.getRangeByIndexes(row, 1, rows.length, headers.length).values = rows.map(items => items.map(literal));
  }
  head.format.fill = "#F2F2F2";
  head.format.font = { ...font, color: blue, bold: true };
  head.format.horizontalAlignment = "center";
  head.format.rowHeight = 14;
}

function renderReport(sites, items, asOf) {
  const workbook = Workbook.create();
  const summary = workbook.worksheets.add("场区总览");
  const detail = workbook.worksheets.add("整改明细");
  const review = workbook.worksheets.add("待核对清单");
  const sortedAreas = [...new Set(items.map(item => item.area))].sort((a, b) =>
    Number(a === "待确认") - Number(b === "待确认") || a.localeCompare(b, "zh-CN", { numeric: true })
  );
  const flagged = items.filter(item => item.notes.length);
  const detailHeaders = ["原始记录", ...fields, "汇总状态", "逾期未整改", "位置状态", "待核对", "记录来源"];
  const detailEnd = Math.max(7, items.length + 6);
  const summaryEnd = sortedAreas.length + 9;
  const iso = (serial) => new Date(excelEpoch + serial * day).toISOString().slice(0, 10);
  const dates = items.map(item => item.date).filter(value => value !== null).sort((a,b) => a - b);

  layout(summary, "农场巡检整改报表", [155, 94, 92, 84, 84, 84, 91, 94], Math.max(summaryEnd + 2, 11));
  summary.getRange("B5").values = [["场区"]];
  summary.getRange("C5").values = [[literal(sites[0] ?? "待确认")]];
  summary.getRange("E5:F5").values = [["报表基准日", asOf]];
  summary.getRange("F5").setNumberFormat("yyyy-mm-dd");
  summary.getRange("B6").values = [["记录日期范围"]];
  summary.getRange("C6").values = [[dates.length ? `${iso(dates[0])} 至 ${iso(dates.at(-1))}` : "待提供"]];
  summary.getRange("B7").values = [["按提交行计数。逾期与待核对标记可与整改状态重叠。"]];
  summary.getRange("B7").format.font = { ...font, italic: true };
  grid(summary, 8, ["栋舍或区域", "记录数", "逾期未整改", "待复验", "复验通过", "位置待确认", "待核对记录", "环境摘要"], [
    ...sortedAreas.map(area => [area, null, null, null, null, null, null, null]),
    ["全场合计", null, null, null, null, null, null, null],
  ]);
  const detailRange = (column) => `'整改明细'!$${column}$7:$${column}$${detailEnd}`;
  if (sortedAreas.length) {
    summary.getRange(`C9:I${summaryEnd - 1}`).formulas = sortedAreas.map((_, index) => {
      const row = index + 9;
      const group = `${detailRange("D")},"="&SUBSTITUTE(SUBSTITUTE(SUBSTITUTE($B${row},"~","~~"),"*","~*"),"?","~?")`;
      return [
        `=COUNTIFS(${group})`,
        `=COUNTIFS(${group},${detailRange("R")},"是")`,
        `=COUNTIFS(${group},${detailRange("Q")},"待复验")`,
        `=COUNTIFS(${group},${detailRange("Q")},"复验通过")`,
        `=COUNTIFS(${group},${detailRange("S")},"待确认")`,
        `=COUNTIFS(${group},${detailRange("T")},"是")`,
        `=COUNTIFS(${group},${detailRange("U")},"环境摘要")`,
      ];
    });
    summary.getRange(`C${summaryEnd}:I${summaryEnd}`).formulas = [
      Array.from("CDEFGHI", column => `=SUM(${column}9:${column}${summaryEnd - 1})`),
    ];
  } else {
    summary.getRange("C9:I9").values = [[0, 0, 0, 0, 0, 0, 0]];
    summary.getRange("B11").values = [["此巡检表无已填写的记录。"]];
  }
  summary.getRange(`C9:I${summaryEnd}`).setNumberFormat("#,##0");
  summary.getRange(`C9:I${summaryEnd}`).format.horizontalAlignment = "right";
  const total = summary.getRange(`B${summaryEnd}:I${summaryEnd}`);
  total.format.fill = "#E8F0F5";
  total.format.font = { ...font, bold: true, color: blue };

  layout(detail, "巡检问题与整改记录",
    [131, 134, 121, 175, 106, 100, 105, 250, 98, 148, 88, 105, 100, 106, 242, 101, 101, 96, 85, 101], detailEnd);
  grid(detail, 6, detailHeaders, items.map(item => [
    item.source, ...item.reportData, item.status, item.overdue ? "是" : null, item.location,
    item.notes.length ? "是" : null, item.label,
  ]));
  for (const column of ["F", "M", "O"]) {
    const range = detail.getRange(`${column}7:${column}${detailEnd}`);
    range.setNumberFormat("yyyy-mm-dd");
    range.format.horizontalAlignment = "center";
  }
  items.forEach((item, index) => {
    if (item.date !== null && !Number.isInteger(item.date)) {
      detail.getRange(`F${index + 7}`).setNumberFormat("yyyy-mm-dd hh:mm:ss");
    }
  });
  if (items.some(item => item.date !== null && !Number.isInteger(item.date))) {
    detail.getRange("F1").format.columnWidthPx = 157;
  }
  detail.getRange(`B7:B${detailEnd}`).format.wrapText = true;
  detail.getRange(`E7:E${detailEnd}`).format.wrapText = true;
  detail.getRange(`I7:I${detailEnd}`).format.wrapText = true;
  detail.getRange(`P7:P${detailEnd}`).format.wrapText = true;
  detail.getRange(`B7:U${detailEnd}`).format.autofitRows();
  detail.getRange(`R7:R${detailEnd}`).conditionalFormats.addCustom('R7="是"', { fill: "#FBE4E0", font: { color: "#9A302A", bold: true } });
  detail.freezePanes.freezeRows(6);

  const reviewEnd = Math.max(7, flagged.length + 6);
  layout(review, "巡检记录待核对事项", [132, 114, 125, 395], reviewEnd);
  grid(review, 6, ["原始记录", "问题编号", "栋舍或区域", "待核对事项"], flagged.map(item => [
    item.source, item.id || null, item.area, item.notes.join("、"),
  ]));
  if (!flagged.length) review.getRange("B7").values = [["本批记录无待核对事项。"]];
  review.getRange(`B7:B${reviewEnd}`).format.wrapText = true;
  review.getRange(`E7:E${reviewEnd}`).format.wrapText = true;
  review.getRange(`B7:E${reviewEnd}`).format.autofitRows();
  review.freezePanes.freezeRows(6);
  workbook.recalculate();
  return workbook;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "as-of": { type: "string" }, sheet: { type: "string" }, env: { type: "string" },
      append: { type: "string", multiple: true, default: [] },
    },
  });
  const [input, output] = positionals;
  if (positionals.length !== 2 || extname(output).toLowerCase() !== ".xlsx") {
    throw new Error("用法：node report.mjs 巡检表.xlsx 整改报表.xlsx [--append 另一张表.xlsx] [--as-of YYYY-MM-DD] [--sheet 巡检记录] [--env 环境异常摘要.csv]");
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
  const asOf = excelDate(values["as-of"] ?? today);
  if (asOf === null) throw new Error("报表基准日须为有效的 YYYY-MM-DD 日期。");
  const files = [input, ...values.append];
  const resolved = await Promise.all(files.map(file => realpath(file)));
  if (new Set(resolved).size !== files.length) throw new Error("重复提交同一个巡检文件，请核对回收清单。");
  const issues = [];
  for (const [index, file] of files.entries()) {
    const rows = await readIssues(file, values.sheet, "巡检表", files.length > 1 ? index + 1 : undefined);
    for (const row of rows) issues.push(row);
  }
  if (values.env) issues.push(...await readIssues(values.env, undefined, "环境摘要"));
  const sites = [...new Set(issues.map(({ data }) => clean(data.场区)).filter(Boolean))];
  if (sites.length > 1) throw new Error("输入包含多个场区，请先按场区拆分。");
  const items = prepare(issues, asOf);
  const workbook = renderReport(sites, items, asOf);
  const result = await SpreadsheetFile.exportXlsx(workbook);
  const staging = await mkdtemp(join(tmpdir(), "farm-report-"));
  const draft = join(staging, "report.xlsx");
  try {
    await result.save(draft);
    await copyFile(draft, output, constants.COPYFILE_EXCL);
  } finally {
    await unlink(draft).catch(error => { if (error.code !== "ENOENT") throw error; });
    await unlink(draft + ".inspect.ndjson").catch(error => { if (error.code !== "ENOENT") throw error; });
    await rmdir(staging);
  }
  console.log(`${basename(output)}：${items.length} 条记录，${items.filter(item => item.notes.length).length} 条待核对。`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
