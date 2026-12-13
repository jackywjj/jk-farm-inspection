# 飞书归档与紧急会议

使用已配置的飞书 CLI，以用户身份（`--as user`）操作。2026-12-13 的实测覆盖两份 CSV 和一份 XLSX 的归档回验，以及仅组织者的私密飞书会议。以下命令使用占位变量。授权链接、临时设备码、真实云盘标识和入会链接留在获准环境。

## 配置与权限

首次使用按飞书 CLI 指引运行 `lark-cli config init --new`。应用后台开通权限后，还要由当前登录用户同意业务所需的范围。目录本身须允许该用户上传。按这次要执行的步骤选择权限。

| 操作 | 本次采用的用户权限 |
| --- | --- |
| 新建归档文件夹 | `space:folder:create`。已有指定目录时可复用 |
| 上传原格式文件并返回链接 | `drive:file:upload`、`drive:drive.metadata:readonly` |
| 下载原件并对照 SHA-256 | `drive:file:download` |
| 按目录列出文件（可选） | 当前账号调用时提示需 `space:document:retrieve` |
| 查询主日历忙闲 | `calendar:calendar.free_busy:read` |
| 新建带视频会议的日程 | `calendar:calendar.event:create` |
| 回读日程、入会链接与参会人清单 | `calendar:calendar.event:read` |

```sh
lark-cli auth status --json --verify
lark-cli auth check --scope "$FARM_SCOPES" --json
lark-cli auth login --scope "$FARM_SCOPES" --no-wait --json
# 用户在授权页确认后，再完成授权交换并回查实际权限
lark-cli auth login --device-code "$FARM_DEVICE_CODE" --json
lark-cli auth check --scope "$FARM_SCOPES" --json
```

`FARM_SCOPES` 填本次所需的 scope，以空格分隔。给用户展示授权 URL 时，可用 `lark-cli auth qrcode` 生成二维码。登录成功后仍需核对 scope，实测曾出现用户已登录但日历权限未进入凭证的情况。补权时只申请缺项，完成后再次执行 `auth check`。

## 飞书归档与回执核验

按场区和巡检批次归档原始表、获准照片或索引、Excel 报表及实际生成的附件。待核对清单随 Excel 一起保存。本次实测经用户同意创建独立测试目录，上传两份原始 CSV 和一份汇总 XLSX。

```sh
lark-cli drive +create-folder --as user --name "$FARM_ARCHIVE_NAME" --format json
# 从创建回执 data.folder_token 取目录标识，已有目录可直接使用已核对的标识
lark-cli drive +upload --as user --folder-token "$FARM_ARCHIVE_FOLDER" \
  --file "./猪场巡检回收-A.csv" --format json
lark-cli drive +upload --as user --folder-token "$FARM_ARCHIVE_FOLDER" \
  --file "./猪场巡检回收-B.csv" --format json
lark-cli drive +upload --as user --folder-token "$FARM_ARCHIVE_FOLDER" \
  --file "./猪场模拟整改报表.xlsx" --format json
# 对三条上传回执逐一执行，文件名和文件标识由该条回执决定
mkdir -p ./回验
lark-cli drive +download --as user --file-token "$FARM_FILE_TOKEN" \
  --output "./回验/$FARM_FILE_NAME" --format json
shasum -a 256 "./$FARM_FILE_NAME" "./回验/$FARM_FILE_NAME"
```

创建、上传和下载分别记录回执。确认返回 `ok: true` 和 `identity: user`。上传回执保留 `data.file_token`、`data.url` 以及实际返回的 `data.version`。用同一个 `file_token` 下载原件，比较 SHA-256。实测三条上传回执均成功，三份下载原件与本地一致。可用 `drive files list` 加做目录核对。当其提示授权不足时，仍可按回执文件标识完成内容回验，并注明所用方法。对结果不明的上传，先核对既有回执及可见文件，确认前不重复上传。 [飞书云空间上传文件](https://open.feishu.cn/document/server-docs/drive-v1/file/upload_all)

## 按需建立会议

场长确认要开会后，收集主题、开始与结束时间（含时区）、组织者和参会人。从整改报表提取逾期与待核对项，按原始记录合并交集，逐项写明待决定事项。议程引用获准的归档链接。邀请和群内发送按场长指定的对象执行。

### 飞书会议

本次使用原生命令 `calendar events create` 在用户主日历建立私密视频会议，实测参会范围仅组织者本人。创建前核对忙闲。存在冲突时由场长决定是否调整。重复尝试同一场会议时复用同一个幂等键。

```sh
lark-cli calendar +freebusy --as user --start "$FARM_MEETING_START" \
  --end "$FARM_MEETING_END" --format json
lark-cli calendar events create --as user --params "$FARM_EVENT_PARAMS" \
  --data "$FARM_EVENT_BODY" --format json
# 从创建回执取 data.event.event_id，供以下两步回读
lark-cli calendar events get --as user --params "$FARM_EVENT_GET_PARAMS" --format json
lark-cli calendar +list-attendees --as user --calendar-id primary \
  --event-id "$FARM_EVENT_ID" --format json
```

- `FARM_MEETING_START` 与 `FARM_MEETING_END` 用含时区的 ISO 8601 时间。创建参数 `FARM_EVENT_PARAMS` 是 JSON，含 `calendar_id: "primary"` 和 `idempotency_key`。回读参数 `FARM_EVENT_GET_PARAMS` 是含 `calendar_id` 和 `event_id` 的 JSON。
- `FARM_EVENT_BODY` 是 JSON，含 `summary`、议程 Markdown `description_rich`、`start_time`、`end_time`、`visibility: "private"`、`free_busy_status: "busy"` 和 `vchat`。起止时间对象包含 Unix 秒字符串 `timestamp` 与 `timezone`（例如 `Asia/Shanghai`）。视频会议传 `vchat.vc_type: "vc"`。仅组织者联调时不添加参会人。
- 对照创建和回读的 `data.event.event_id`、标题、起止时间及 `data.event.vchat.meeting_url`。核对议程已写入，确认参会人清单里没有额外邀请，再把入会链接交给场长。实测创建与回读的入会链接一致。
- 正式邀请其他参会人时采用场长确认的飞书用户 ID。`calendar +create` 的本机预检还要求 `calendar:calendar.event:update`，多人邀请另行联调。 [飞书创建日程](https://open.feishu.cn/document/server-docs/calendar-v4/calendar-event/create)

### 腾讯会议

使用用户已配置且获准创建会议的腾讯会议连接器或 REST API 应用。按同一份议程和参会范围创建预约，回读会议 ID、会议号和入会链接。企业 REST API 是否能创建会议由账号版本、应用权限、组织者账号决定。缺少可用接入时，交付会议议程、待录入参数和具体阻塞项。 [腾讯会议 REST API 能力表](https://meeting.tencent.com/support/topic/501/index.html) · [腾讯会议创建会议](https://cloud.tencent.com/document/product/1095/42417)
