# 转写质量评估结果（2026-11-25）

评估对象：`lib/understanding-extractor.ts` + `lib/understanding.ts` 的事实抽取（DeepSeek V4 Flash，非思考，温度 0.1）。
用例集：`tests/fixtures/transcript-quality-cases.json`（20 条，覆盖作业归属、引语与角色扮演、假设题干、学生归属、纠正、长文本尾部事实等）。
执行方式：本地 `next dev` + `node scripts/evaluate-transcript-quality.cjs`，逐条调用 `/api/understand`。

## 结论

| 轮次 | 通过 | p95 延迟 |
|---|---|---|
| 第 1 轮 | 20/20 | 1588 ms |
| 第 2 轮 | 20/20 | 1574 ms |
| 第 3 轮 | 20/20 | 1562 ms |

- 抽取准确率：**20/20 × 3 轮**（同一用例重复执行，结果稳定）。
- 延迟：中位约 1.2 s，p95 ≈ 1.6 s（单条 60–1000 字量级）。
- 成本量级：单条输入多在数百字，输出 ≤ 2.4k token。

## 这轮修了什么

1. **角色扮演/引语被写进课堂内容（真实缺陷）**：`role-play-example` 用例中，模型把示范台词「妈妈说你回家必须背三篇课文」原样放进 `classContent`。作业字段已正确为 null，但这句话若进入给家长的话，家长会误以为有背诵作业。
   - 修法：系统提示词新增两条约束——引号引用/台词原文不得进入 `classContent`；涉及举例只概括「在练什么」。
   - 修后三轮均通过。
2. **评估脚本的判定口径**：`performance` 事实由「标签 + 说明」共同表达，原脚本只比对说明，导致「模型给出正确标签」被误判为缺失。已改为两者合并判定，并在都为空时返回空串（避免拼出分号造成 null 误判）。
3. **抽样的不稳定性**：修提示词前后出现过同一用例两次结果不同（如 `explicit-homework` 的 nextClass 偶发被填）。温度 0.1 仍有波动，因此**单轮结果不足以定论**，本次以三轮一致为准。

## 未覆盖

- 3 万–5 万字整节课转写：用例中最长约 1 万字（`ten-thousand-final-correction`），真实 50,000 字输入的超时、截断与准确率仍未验证（清单 C2）。
- 真实学科/班级混合场景：用例均为合成的匿名样本。
- 生成侧（`/api/generate`）的质量未纳入本次评估，本次只测事实抽取。

## 复跑方法

```powershell
npx next dev -p 3000
node scripts/evaluate-transcript-quality.cjs
```

若遇到 429，临时把 `.env.local` 的 `RATE_LIMIT_PER_MIN` 调高（本次用 100），跑完复原为 5。
