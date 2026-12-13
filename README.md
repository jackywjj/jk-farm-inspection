# 农场巡检整改报表

猪场、奶牛场、肉牛场和羊场提交一张本期巡检表，即可生成 Excel 整改报表。场长按栋舍或区域看进度，维修和复验人员按记录查问题、责任和期限。

**运行入口** [SKILL.md](SKILL.md)

**作者** [Jacky Wu](references/author.md)

## 使用与交付

- **输入** 一个场区、一张 XLSX 工作表或 UTF-8 CSV。「问题描述」为必备列，其他资料已有就填。
- **输出** 一份 Excel，含「场区总览」「整改明细」「待核对清单」。
- **可选** 补充经场方整理的环境异常摘要。用户提供授权底图及定位依据时，可另附位置图。

## 猪场模拟样例

[离线演示页](demos/index.html) · [在线演示](https://prototype.bookteller.cn/jk-farm-inspection/)

[猪场巡检填写模板（Excel）](demos/猪场巡检填写模板.xlsx) · [模拟巡检表（CSV）](demos/猪场模拟巡检表.csv) · [生成的整改报表（Excel）](demos/猪场模拟整改报表.xlsx)

打开模板，在「巡检表」第 2 行开始填写。棕色表头标明必填的「问题描述」，「填写说明」列出选填项、填写示例和复验日期的适用条件。用填入 9 条模拟记录的模板副本，以 2026-12-11 为基准日回跑，生成了三个报表工作表。汇总为 2 条逾期未整改、1 条待复验、1 条复验通过、5 条待核对。

## 运行报表

使用 Codex 工作区依赖提供的 Node.js 和 `@oai/artifact-tool`。在项目根目录运行以下命令，其中 `FARM_NODE` 和 `FARM_NODE_MODULES` 取工作区依赖工具返回的 Node.js 可执行文件和包目录。生成文件采用新路径。

```sh
farm_run="$(mktemp -d)"
ln -s "$FARM_NODE_MODULES" "$farm_run/node_modules"
cp scripts/report.mjs "$farm_run/report.mjs"
"$FARM_NODE" "$farm_run/report.mjs" demos/猪场模拟巡检表.csv "$farm_run/整改报表.xlsx" --as-of 2026-12-11
```

输入 XLSX 默认读首张工作表，`--sheet` 可指定标签页。可用 `--env` 增加规范化的环境异常摘要。字段和统计规则见 [SKILL.md](SKILL.md)，出图操作见[位置图流程](references/location-map.md)。

## 演示更新与同步

每次项目变更按以下顺序完成演示更新。报表与可视化使用合成数据。

1. 用模拟巡检表重跑报表，先写入新的临时文件。核对三个工作表和统计后，用生成结果更新 `demos/猪场模拟整改报表.xlsx`。表头变化时同步更新填写模板。
2. 在项目根目录运行 `python3 scripts/build-demo.py`。脚本从 Excel 和位置走查样例重建 HTML 所用的数据。更换图片时核对公开许可，裁切并压缩为 WebP，更新署名与来源。
3. 本地打开 `demos/index.html`，检查报表、筛选、位置图和样例下载。将项目变更及更新后的演示一起提交 Git。
4. 提交成功后运行本机 `bash sbin/deploy-demos.sh`，用 SSH Key 同步 `demos/` 的全部内容。检查[在线演示](https://prototype.bookteller.cn/jk-farm-inspection/)和资源响应。本机 `sbin/` 整个目录由 `.gitignore` 管理。

## 独立维护

技能 ID 为 jk-farm-inspection，整个目录可一起迁入新的维护位置。项目规则见 [AGENTS.md](AGENTS.md)，设计沿革、试跑边界与公开调研见[维护记录](维护记录.md)。演示和维护文档供开发时使用，发布时按目标平台选择入口及实际需要的资源。

飞书和企业微信发群、飞书会议和腾讯会议预约的能力及接入条件见[通知与会议调研](维护记录.md#飞书企业微信与会议接入调研)。
