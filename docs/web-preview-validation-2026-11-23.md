# Web 预发布核验（2026-11-23）

范围：仅 Vercel Preview；未切换 `aikehou.top` 正式流量，未发布微信小程序，未提交 Git。当前工作区有大量用户未提交修改，未清理或回退。

## 环境

- 项目：`sankb-s-projects/ai-tutor-summary-ga4b`。
- 预览部署：`dpl_HquiaJ3ZAfyVaj56YHRXUD1mnU9k`，地址：<https://ai-tutor-summary-ga4b-9w4ifj1gq-sankb-s-projects.vercel.app>。
- Vercel Authentication 为 Standard Protection；未登录访问预览地址返回 302，授权的 `vercel curl` 返回 200。正式自定义域名不受该模式保护。
- Preview 列出 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`DEEPSEEK_API_KEY`、`ACCESS_PASSWORD`、`DAILY_QUOTA`、`RATE_LIMIT_PER_MIN`；预览函数实际可用模型和数据库。变量值未读取或记录。Preview 与 Production 使用同组变量，数据库隔离未证实，应按共用数据库处理。
- `npx next build` 通过；`node scripts/verify-release-safety.cjs` 通过。预览部署构建成功。

## 实际接口测试

| 项目 | 结果 |
| --- | --- |
| 简短记录理解 | HTTP 200；牛顿第二定律、基础题能做/综合题不熟练被正确提取；无作业和下节课字段为空。 |
| 简短记录生成 | HTTP 200；流式 `content` 到 `[DONE]`，首字节约 3 秒，总计约 5.2 秒；没有生成未提及的作业/下节安排。 |
| 录音转写理解 | 5750 字合成多轮对话，约 7.4 秒；识别为 transcript，提取学生问题、后续进步、教师最后更正的作业和下节安排；未将题目假设当作安排。尚未测试接近 5 万字。 |
| AI 内部搜索 | 机械能守恒边界案例约 11.6 秒；SSE 有独立 `sources` 事件和 `[DONE]`，正文约 559 字。仅证明搜索触发，尚未人工复核来源和学科细节。 |
| 快捷调整 | `简短一点`约 7 秒，输出 86 字，SSE 完成；未触发搜索，也未携带原始转写。 |
| 非法 API 地址 | `x-api-base: https://invalid.example/v1` 返回 HTTP 400，模型调用前拒绝。 |
| 预览错误日志 | 本次部署近 2 小时 `error` 级别计数为 0。 |
| 授权保存接口及数据库实查 | 用户批准后，用虚构内容分别提交未授权和明确授权的 `generate` / `generate_complete` 各一组；四次接口响应成功。Supabase SQL Editor 实查：未授权 ID 124 的 `input_chars=0, output_chars=0`；授权 ID 125 的 `input_chars=0, output_chars=71`。四条 action metadata 的 `rawInput`、`transcript` 均不存在；仅授权的 `generate_complete` 含 `outputText`。 |

测试日志唯一前缀：`codex-preview-privacy-9791e759a3eb4a7f8f4d7139160ad813`。测试正文全是 `FAKE-...` 标记，没有真实课堂内容；测试记录未删除。

## 待验收与风险

1. **内容保存授权核验通过。** 2026-11-24 用户在 Supabase SQL Editor 运行只读查询并提供结果截图，证实上述四条虚构测试日志的字段保存符合预期。该结论仅覆盖本次测试路径，不是对所有历史记录的审计。
2. **`action_logs` 仍是旧结构。** 首次查询发现表中没有 `event_id` 列；随后改用 `generation_id IN (124,125)` 完成核验。当前兼容写入可用，但依赖 `event_id` 的持久去重不能按新结构工作，需另行评估；本次未修改数据库。
3. **真实浏览器 UI。** 用户已报告预览版人工验收通过；微信开发者工具/真机未验证。
4. **全站费用硬上限不足。** `lib/ratelimit.ts` 的 IP 限流和每日额度是实例内存计数，多实例/重启可绕过全站上限；`/api/detect-subject` 未限流。Vercel Firewall 截图显示无自定义规则。公开试用前需另定共享配额或提供商侧支出上限。未修改 Firewall/生产配置。
5. **长转写边界未验证。** 当前只验证了 5750 字，未验证 3 万至 5 万字时的延迟、超时及费用。

```sql
SELECT id,
       length(coalesce(input_text, '')) AS input_chars,
       length(coalesce(output_text, '')) AS output_chars
FROM generation_logs
WHERE id IN (124, 125)
ORDER BY id;

SELECT generation_id, action_type,
       metadata ? 'rawInput' AS raw_input_saved,
       metadata ? 'transcript' AS transcript_saved,
       metadata ? 'outputText' AS output_text_saved
FROM action_logs
WHERE generation_id IN (124, 125)
ORDER BY generation_id, action_type;
```

## 发布判断与回退

预览阶段结论：Web Preview 的人工 UI 与内容保存授权核验已通过；全站费用硬上限当时仍为未决风险。预览部署本身没有改变 `aikehou.top`。后续正式发布及费用责任决策见下方补记。

## 2026-11-24 Web 正式发布补记

- 产品负责人明确由模型账户侧控制费用，并授权发布网页版；未改动限流或配额代码。
- 将已验收 Preview `dpl_HquiaJ3ZAfyVaj56YHRXUD1mnU9k` 提升为 Production，Vercel 使用生产环境变量重新构建。新生产部署：`dpl_5iR9PKbejG247qUWau4vruhEytY2`，URL：<https://ai-tutor-summary-ga4b-50fkq09xr-sankb-s-projects.vercel.app>。
- `https://aikehou.top` 已核对指向新部署：首页 HTTP 200、公开术语 HTTP 200、后台统计匿名访问 HTTP 401。
- 使用虚构的牛顿第二定律课堂记录做生产冒烟：理解成功且未补造作业；生成 HTTP 200，SSE 到 `[DONE]`，无流内错误，正文约 460 字，完整响应约 4.6 秒。未调用 `/api/log` 保存这条冒烟正文。
- 新生产部署近 20 分钟错误级日志计数为 0（检查时点）。微信小程序未部署、未上传。
- 立即回退锚点：上一生产部署 `dpl_AZaNu6SGXmr6mofoWUaPisakdR53`。若新版本出现问题，先核对该部署仍 Ready，再用 Vercel 的生产回退操作将域名恢复到它；不要重置本地工作树或数据库。
- 本轮未提交或推送 Git；工作树中已有的大量未提交修改未回退。
