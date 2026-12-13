"""Refresh the offline demo data from the generated workbook and map fixture."""

from datetime import date, datetime, timedelta
import json
from pathlib import Path
import re
from xml.etree import ElementTree
from zipfile import ZipFile


DEMOS = Path(__file__).resolve().parents[1] / "demos"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def read_sheet(workbook, index, shared):
    xml = ElementTree.fromstring(workbook.read(f"xl/worksheets/sheet{index}.xml"))
    rows = []
    for row in xml.findall("s:sheetData/s:row", NS):
        cells = {}
        for cell in row.findall("s:c", NS):
            address = cell.attrib["r"]
            column = address.rstrip("0123456789")
            raw = cell.findtext("s:v", namespaces=NS)
            kind = cell.get("t")
            if kind == "s":
                value = shared[int(raw)]
            elif kind == "inlineStr":
                value = "".join(node.text or "" for node in cell.findall("s:is//s:t", NS))
            elif raw is not None and kind in (None, "n"):
                value = float(raw)
                if value.is_integer():
                    value = int(value)
            else:
                value = raw or ""
            if value != "":
                cells[column] = value
        if cells:
            rows.append(cells)
    return rows


def table(rows, first_label):
    start = next(i for i, row in enumerate(rows) if row.get("B") == first_label)
    header = rows[start]
    return [{label: row.get(col, "") for col, label in header.items()} for row in rows[start + 1:]]


def excel_date(value):
    if isinstance(value, int):
        return (date(1899, 12, 30) + timedelta(days=value)).isoformat()
    if isinstance(value, float):
        observed = datetime(1899, 12, 30) + timedelta(seconds=round(value * 86400))
        return observed.isoformat(sep=" ", timespec="seconds")
    return value


def build():
    with ZipFile(DEMOS / "猪场模拟整改报表.xlsx") as workbook:
        shared = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            strings = ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared = ["".join(t.text or "" for t in s.findall(".//s:t", NS)) for s in strings]
        overview, detail, review = (read_sheet(workbook, i, shared) for i in (1, 2, 3))
    overview_rows = table(overview, "栋舍或区域")
    total_index = next(i for i, row in enumerate(overview_rows) if row["栋舍或区域"] == "全场合计")
    total = overview_rows[total_index]
    by_area = overview_rows[:total_index]
    records = [row for row in table(detail, "原始记录") if row.get("记录来源")]
    checks = [row for row in table(review, "原始记录") if "第 " in row["原始记录"]]
    if len(records) != total["记录数"] or len(checks) != total["待核对记录"]:
        raise ValueError("演示明细、待核对条数与工作簿总览不一致")
    for row in records:
        for key in ("巡检日期", "整改期限", "复验日期"):
            row[key] = excel_date(row[key])
    cases = []
    for line in (DEMOS / "合成农场走查.md").read_text(encoding="utf-8").splitlines():
        if not re.match(r"^\| [PCS]-\d+ \|", line):
            continue
        code, record, evidence, result = [cell.strip() for cell in line.strip("|").split("|")]
        level, _, _ = result.partition("，")
        entry = {"id": code, "record": record, "evidence": evidence, "result": result, "level": level}
        if level == "点位级":
            x, y = (int(value) for value in re.search(r"\((\d+),\s*(\d+)\)", evidence).groups())
            if not (0 <= x <= 30 and 0 <= y <= 20):
                raise ValueError(f"{code} has out-of-bounds coordinates")
            entry["coordinates"] = [x, y]
        cases.append(entry)
    file_info = next(row for row in overview if row.get("B") == "场区" and row.get("E") == "报表基准日")
    data = {
        "site": file_info["C"],
        "date": excel_date(file_info["F"]),
        "period": next(row["C"] for row in overview if row.get("B") == "记录日期范围"),
        "areas": by_area,
        "total": total,
        "records": records,
        "checks": checks,
        "locations": cases,
    }
    path = DEMOS / "assets" / "demo-data.js"
    path.write_text("window.farmDemo = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"{len(records)} 条整改明细，{len(checks)} 条待核对，{len(cases)} 条位置案例")


if __name__ == "__main__":
    build()
