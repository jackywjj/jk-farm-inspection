# 飞书归档与紧急会议

## 配置飞书 CLI 并归档

1. 用户准备已获准的飞书云空间目录。首次按飞书 CLI 指引配置应用 `lark-cli config init --new`，使用经授权的用户身份开通归档所需的云空间权限。用户在自己的环境完成授权。以 `lark-cli auth status --json --verify` 检查身份与状态，同时确认该用户对目标文件夹有上传权限。凭证保存在受控本机配置。
2. 按「场区／巡检批次」确定用户指定的归档文件夹。列出原始回收表、照片附件或有效索引、Excel 整改报表及其他获准材料。「待核对清单」随同 Excel 保存，专项导出时也可作为附件。逐项核对来源和访问范围。
3. 在获准材料所在目录使用已配置的 CLI 上传。将目录代号和路径替换为本次获准的实际值。由调用响应保存文件标识，完成后核对已归档、失败与待补文件。重试只处理有明确失败回执的项，结果不明时先查目录，避免产生重复文件。

```sh
lark-cli drive +upload --as user --folder-token "$FARM_ARCHIVE_FOLDER" \
  --file "./整改报表.xlsx"
```

配置、目录或授权待确认时，先交付本地报表和待归档清单。补齐后继续用同一批次归档。 [飞书云空间上传文件](https://open.feishu.cn/document/server-docs/drive-v1/file/upload_all)

## 按需建立会议

场长确认要开会后，收集主题、开始与结束时间（含时区）、组织者、指定参会人，以及需要讨论的问题编号、影响和待定事项。议程优先引用获准的飞书归档链接。回填会议号或入会链接到本批归档。邀请和群内发送按场长指定的对象执行。

### 飞书会议

使用具备日历写入权限的用户身份。飞书 CLI 的 `calendar +create` 默认创建带飞书视频会议的日程。参会人用已确认的飞书用户 ID。使用创建回执或 `calendar +get` 回读日程及视频会议链接。 [飞书会务集成方案](https://open.feishu.cn/solutions/detail/meetings?lang=zh-CN)

```sh
lark-cli calendar +create --as user --summary "$FARM_MEETING_SUBJECT" \
  --start "$FARM_MEETING_START" --end "$FARM_MEETING_END" \
  --attendee-ids "$FARM_MEETING_ATTENDEES" --description "$FARM_MEETING_AGENDA"
```

### 腾讯会议

使用用户已配置且获准创建会议的腾讯会议连接器或 REST API 应用。按同一份议程和参会范围创建预约，回读会议 ID、会议号和入会链接。企业 REST API 是否能创建会议由账号版本、应用权限、组织者账号决定。缺少可用接入时，交付会议议程、待录入参数和具体阻塞项。 [腾讯会议 REST API 能力表](https://meeting.tencent.com/support/topic/501/index.html) · [腾讯会议创建会议](https://cloud.tencent.com/document/product/1095/42417)
