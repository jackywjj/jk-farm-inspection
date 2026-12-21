# 农场巡检整改报表

猪场、奶牛场、肉牛场和羊场可将多名工作人员的一张或多张本期巡检表汇总成 Excel 整改报表。报表校验后按场区和批次归档到飞书，场长按需发起紧急会议。

**运行入口** [SKILL.md](SKILL.md)

**作者** [Jacky Wu](references/author.md)

## 使用与交付

- **输入** 同一场区与批次的一张或多张 XLSX、UTF-8 CSV。「问题描述」为必备列。现场填写问题、地点、时间和照片索引。
- **输出** 一份 Excel，含「场区总览」「整改明细」「待核对清单」。
- **可选** 补充经场方整理的环境异常摘要。用户提供授权底图及定位依据时，可另附位置图。
- **交接** 场长在企业微信群或钉钉群下发模板。工作人员离线填报，回收汇总后生成报表。飞书归档由用户配置 CLI，紧急会议由场长决定。 [配置与执行说明](references/archive-and-meeting.md)

## 猪场模拟样例

[离线演示页](demos/index.html) · [飞书联调卡片](demos/index.html#feishu-check)

[猪场巡检填写模板（Excel）](demos/猪场巡检填写模板.xlsx) · [巡检员 A 回收表](demos/猪场巡检回收-A.csv) · [巡检员 B 回收表](demos/猪场巡检回收-B.csv) · [汇总整改报表（Excel）](demos/猪场模拟整改报表.xlsx)

打开模板，在「巡检表」第 2 行开始填写。棕色表头标明必填的「问题描述」，「填写说明」列出选填项和填写示例。模拟批次共收回 2 张表、9 条记录，以 2026-12-11 为基准日，生成场区总览、整改明细和待核对清单。汇总为 2 条逾期未整改、1 条待复验、1 条复验通过、5 条待核对。

## 运行报表

使用 Codex 工作区依赖提供的 Node.js 和 `@oai/artifact-tool`。在项目根目录运行以下命令，其中 `FARM_NODE` 和 `FARM_NODE_MODULES` 取工作区依赖工具返回的 Node.js 可执行文件和包目录。生成文件采用新路径。

```sh
farm_run="$(mktemp -d)"
ln -s "$FARM_NODE_MODULES" "$farm_run/node_modules"
cp scripts/report.mjs "$farm_run/report.mjs"
"$FARM_NODE" "$farm_run/report.mjs" demos/猪场巡检回收-A.csv "$farm_run/整改报表.xlsx" \
  --append demos/猪场巡检回收-B.csv --as-of 2026-12-11
```

只有一张表时直接输入即可，例如[单表模拟 CSV](demos/猪场模拟巡检表.csv)。多张表可重复传 `--append`，仅在同一批次与场区内汇总。XLSX 默认读首张工作表，`--sheet` 可统一指定标签页。用 `--env` 补充环境异常摘要。字段和统计规则见 [SKILL.md](SKILL.md)，出图见[位置图流程](references/location-map.md)。

## 演示更新与同步

每次项目变更按以下顺序完成演示更新。报表与可视化使用合成数据。

1. 用模拟巡检表重跑报表，先写入新的临时文件。核对三个工作表和统计后，用生成结果更新 `demos/猪场模拟整改报表.xlsx`。表头变化时同步更新填写模板。
2. 在项目根目录运行 `python3 scripts/build-demo.py`。脚本从 Excel 和位置走查样例重建 HTML 所用的数据。更换图片时核对公开许可，裁切并压缩为 WebP，更新署名与来源。
3. 本地打开 `demos/index.html`，检查报表、筛选、位置图和样例下载。将项目变更及更新后的演示一起提交 Git。
4. 提交成功后运行 `bash sbin/deploy-demos.sh --dry-run`，检查新站点的 SSH 连接及 rsync 文件清单。预检通过后，按本次发布授权运行 `bash sbin/deploy-demos.sh`，用本机 SSH Key 同步 `demos/` 的全部内容。`sbin/` 整个目录由 `.gitignore` 管理。
5. 同步完成后核对远端文件，再检查页面、静态资源和样例下载响应。 [新站点页面](https://aifarmnote.com/jk-farm-inspection/)

## 独立维护

技能 ID 为 jk-farm-inspection，整个目录可一起迁入新的维护位置。项目规则见 [AGENTS.md](AGENTS.md)，设计沿革、试跑边界与公开调研见[维护记录](维护记录.md)。演示和维护文档供开发时使用，发布时按目标平台选择入口及实际需要的资源。

飞书和企业微信发群、飞书会议和腾讯会议预约的能力及接入条件见[通知与会议调研](维护记录.md#飞书企业微信与会议接入调研)。
