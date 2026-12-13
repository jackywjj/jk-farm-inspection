"use strict";

const data = window.farmDemo;
const byId = id => document.getElementById(id);
const textEl = (tag, label, className) => {
  const element = document.createElement(tag);
  if (label != null) element.textContent = label;
  if (className) element.className = className;
  return element;
};
const action = (label, handler, className) => {
  const button = textEl("button", label, className);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
};
const display = value => value || "—";
const dateEl = value => {
  const date = textEl("time", display(value));
  if (value) date.dateTime = value;
  return date;
};

byId("site-name").textContent = data.site;
byId("report-period").textContent = data.period;
byId("hero-date").replaceWith(dateEl(data.date));

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(name, focus) {
  for (const tab of tabs) {
    const id = tab.getAttribute("aria-controls");
    const selected = id === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    byId(id).hidden = !selected;
    if (selected && focus) tab.focus({ preventScroll: true });
  }
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab.getAttribute("aria-controls")));
  tab.addEventListener("keydown", event => {
    const offsets = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = tabs[(offsets[event.key] + tabs.length) % tabs.length];
    selectTab(next.getAttribute("aria-controls"), true);
  });
});

const query = byId("query");
const areaFilter = byId("area-filter");
const statusFilter = byId("status-filter");
const addOptions = (select, values) => values.forEach(value => {
  const option = textEl("option", value);
  option.value = value;
  select.append(option);
});
addOptions(areaFilter, data.areas.map(row => row["栋舍或区域"]));
const overdue = row => row["逾期未整改"] === "是";
addOptions(statusFilter, [...new Set(["逾期未整改", "待复验", "复验通过", ...data.records.map(row => row["汇总状态"])])]);
let highlightedSource = "";

function renderDetail() {
  const search = query.value.trim().toLocaleLowerCase();
  const status = statusFilter.value;
  const records = data.records.filter(row =>
    (!areaFilter.value || row["栋舍或区域"] === areaFilter.value)
    && (!status || (status === "逾期未整改" ? overdue(row) : row["汇总状态"] === status))
    && (!search || Object.values(row).join(" ").toLocaleLowerCase().includes(search))
  );
  byId("detail-count").textContent = `显示 ${records.length} / ${data.records.length} 条记录`;
  byId("detail-rows").replaceChildren(...records.map(row => {
    const tr = textEl("tr");
    tr.classList.toggle("highlight", highlightedSource === row["原始记录"]);
    const issue = textEl("td");
    issue.append(textEl("strong", display(row["问题编号"]), "id"), textEl("div", row["问题描述"]),
      textEl("small", [row["巡检日期"], row["证据"]].filter(Boolean).join(" / ")),
      textEl("small", row["原始记录"]));
    const area = textEl("td", row["栋舍或区域"]);
    area.append(textEl("small", row["位置"]));
    const due = textEl("td");
    due.append(dateEl(row["整改期限"]));
    const flags = textEl("td");
    flags.append(textEl("span", row["汇总状态"], "pill"));
    if (overdue(row)) flags.append(textEl("span", "逾期", "pill warn"));
    if (row["待核对"] === "是") flags.append(textEl("small", "待核对"));
    tr.append(issue, area, textEl("td", display(row["责任人"])), due, flags);
    return tr;
  }));
  if (!records.length) {
    const row = textEl("tr");
    const message = textEl("td", "没有符合条件的记录。");
    message.colSpan = 5;
    row.append(message);
    byId("detail-rows").append(row);
  }
}

function showDetail({ area = "", status = "", source = "" } = {}) {
  query.value = source;
  areaFilter.value = area;
  statusFilter.value = status;
  highlightedSource = source;
  renderDetail();
  selectTab("detail", true);
  byId("tab-detail").scrollIntoView({ block: "nearest" });
}
[query, areaFilter, statusFilter].forEach(field => field.addEventListener("input", () => {
  highlightedSource = "";
  renderDetail();
}));
byId("reset-filter").addEventListener("click", () => showDetail());

const metricTypes = [
  ["记录数", "巡检记录", () => showDetail()],
  ["逾期未整改", "逾期未整改", () => showDetail({ status: "逾期未整改" })],
  ["待复验", "待复验", () => showDetail({ status: "待复验" })],
  ["复验通过", "复验通过", () => showDetail({ status: "复验通过" })],
  ["待核对记录", "待核对", () => selectTab("review", true)],
];
metricTypes.forEach(([key, label, handler]) => {
  const metric = action(null, handler, `metric ${key === "逾期未整改" || key === "待核对记录" ? "attention" : ""}`);
  metric.append(textEl("span", label), textEl("strong", data.total[key]));
  byId("metrics").append(metric);
});

const areaGrid = byId("area-grid");
const areaHeader = textEl("div");
areaHeader.setAttribute("role", "row");
["栋舍或区域", "记录数", "逾期", "待核对"].forEach(label => {
  const cell = textEl("span", label);
  cell.setAttribute("role", "columnheader");
  areaHeader.append(cell);
});
areaGrid.append(areaHeader);
const maxArea = Math.max(1, ...data.areas.map(row => row["记录数"]));
data.areas.forEach(row => {
  const area = row["栋舍或区域"];
  const line = textEl("div");
  line.setAttribute("role", "row");
  const zone = textEl("div");
  zone.append(action(area + " ›", () => showDetail({ area }), "area-button"));
  const miniBar = textEl("div", null, "mini-bar");
  const track = textEl("i");
  track.style.setProperty("--bar", `${row["记录数"] / maxArea * 100}%`);
  track.setAttribute("aria-hidden", "true");
  miniBar.append(track, textEl("span", row["记录数"]));
  for (const cell of [zone, miniBar, textEl("div", row["逾期未整改"]), textEl("div", row["待核对记录"])]) {
    cell.setAttribute("role", "cell");
    line.append(cell);
  }
  areaGrid.append(line);
});
data.records.filter(overdue).forEach(row => {
  const item = action(null, () => showDetail({ source: row["原始记录"] }));
  item.append(textEl("strong", `${row["问题编号"]} ${row["问题描述"]}`),
    textEl("span", `${row["栋舍或区域"]} / 截止 ${row["整改期限"]}`));
  byId("overdue-list").append(item);
});
if (!byId("overdue-list").children.length) byId("overdue-list").append(textEl("p", "本期无逾期未整改记录。", "note"));
data.checks.forEach(row => {
  const tr = textEl("tr");
  const cell = textEl("td");
  cell.append(action(display(row["问题编号"]), () => showDetail({ source: row["原始记录"] }), "link-button"));
  tr.append(cell, textEl("td", row["栋舍或区域"]), textEl("td", row["待核对事项"]), textEl("td", row["原始记录"]));
  byId("review-rows").append(tr);
});
renderDetail();

const farms = {
  P: { title: "保育舍 P02", id: "P02-A02", shapes: [
    ["U03 单元", 3, 3, 13, 10], ["U04 单元", 18, 3, 9, 10], ["栋舍通道", 3, 14, 24, 3, "path"],
  ] },
  C: { title: "牛舍 C02", id: "C02-B01", shapes: [
    ["牛栏", 3, 3, 24, 4], ["饲喂通道", 3, 8, 24, 5, "path"], ["牛栏", 3, 14, 24, 3],
  ] },
  S: { title: "运动场 Y02", id: "Y02-C01", shapes: [
    ["运动场北段", 5, 6, 20, 5], ["运动场南段", 5, 11, 20, 5],
  ] },
};
const plot = byId("map-plot");
const caseList = byId("case-list");
const farmButtons = [...document.querySelectorAll("[data-farm]")];
function place(element, x, y, width, height) {
  element.style.left = `${x / 30 * 100}%`;
  element.style.top = `${y / 20 * 100}%`;
  if (width) {
    element.style.width = `${width / 30 * 100}%`;
    element.style.height = `${height / 20 * 100}%`;
  }
}

function selectCase(row) {
  for (const button of [...plot.querySelectorAll("button"), ...caseList.querySelectorAll("button")]) {
    button.setAttribute("aria-pressed", String(button.dataset.case === row.id));
  }
  const description = textEl("dl");
  for (const [key, value] of [["巡检记录", row.record], ["设施或图面证据", row.evidence], ["处理结果", row.result]]) {
    description.append(textEl("dt", key), textEl("dd", value));
  }
  byId("case-detail").replaceChildren(description);
}

function showFarm(kind) {
  const farm = farms[kind];
  farmButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.farm === kind)));
  byId("map-title").textContent = farm.title;
  byId("map-id").textContent = `${farm.id} / 本地坐标（米）`;
  plot.replaceChildren(textEl("span", "x 30", "axis axis-x"), textEl("span", "y ↓", "axis axis-y"));
  for (const [label, x, y, width, height, type] of farm.shapes) {
    const shape = textEl("div", label, `plot-shape ${type || ""}`);
    place(shape, x, y, width, height);
    plot.append(shape);
  }
  const cases = data.locations.filter(row => row.id.startsWith(kind));
  caseList.replaceChildren(...cases.map(row => {
    const button = action(null, () => selectCase(row));
    button.dataset.case = row.id;
    button.append(textEl("strong", row.id, "id"), textEl("span", row.level, `pill ${row.level === "未定位" ? "warn" : ""}`));
    if (row.coordinates || row.id === "C-01" && row.level === "区域级") {
      const mark = action(row.id, () => selectCase(row), `marker ${row.coordinates ? "" : "region"}`);
      mark.dataset.case = row.id;
      mark.setAttribute("aria-label", `${row.level} ${row.id}`);
      place(mark, ...(row.coordinates || [16, 8, 11, 5]));
      plot.append(mark);
    }
    return button;
  }));
  if (cases.length) selectCase(cases[0]);
  else byId("case-detail").replaceChildren(textEl("p", "这个场区暂无定位案例。"));
}
farmButtons.forEach(button => button.addEventListener("click", () => showFarm(button.dataset.farm)));
showFarm("P");
