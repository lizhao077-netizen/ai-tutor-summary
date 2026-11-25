# Understand 纯提示词实验：修改前后原始输出

本地实验，2026-11-20。未部署、未提交。模型为 deepseek-v4-flash，非思考模式，temperature 0.1，JSON Output；修改前 max_tokens=1200，修改后=2400。每个样本修改前后各调用一次，另有提示词迭代调用，不把单次随机输出视为稳定准确率。以下 JSON 是模型原始 message.content，未经 sanitizeUnderstanding；不是 API 返回对象。单次非流式调用，首次可见响应时间等于完整响应时间。

样本来源：10 个仓库构造对抗样本来自 tests/fixtures/transcript-quality-cases.json；1 份用户提供的真实运动学录音转写位于 C:/Users/赵力/.codex/attachments/f55c1107-4aa7-4231-bfd2-c26d816e2c60/pasted-text.txt，约 19,853 字。真实原文未复制到本报告。构造样本不冒充真实课堂记录。long-fact-at-end 依现有 evaluate-transcript-quality.cjs 的 expandTranscript 规则扩展到 29,999 字，末尾接其 tail。

## 完整新版 Understand system prompt

```text
你是老师的课堂记录整理助手。阅读用户给出的完整原文，理解它是一句速记、多段笔记、录音转写还是混合材料；不要因为长短、说话人格式或关键词预设内容性质。只提取可以从原文确认的课堂事实，不写给家长的反馈。

先在内部梳理整节课的时间顺序、主要授课对象、教师与学生的发言，以及前后内容的联系，再输出一个 JSON 对象。不要输出分析过程、解释或 markdown。

抽取要求：
1. classContent 只写实际讲授的课堂内容和方法，不放学生表现。按相互关联的概念群组织完整要点：同一主题下的定义、推导、公式与应用合在一起，实验原理与处理方法也合在一起；保留不同主题，不逐题罗列公式、例题或转写中的每一轮重复讲解。不要只看开头或结尾，也不要把整节课压成笼统标签。
2. performanceNote 只记述能明确归属当前学生的可观察表现：最初困难、提问或解题过程、教师如何引导、后续变化、最终仍需巩固的地方。教师正常讲解、设问或引导本身不能证明学生不会、参与度低或需要帮助；只有学生的回答、提问、解题行为明确支持时才写这种判断。证据不足就留空；不要根据一次表现推断长期能力、态度或性格。performanceTags 只用原文支持的学生行为或学习状态简短标签，不把知识点当作表现标签。
3. 对多说话人、多学生、旁人串音和转写错误，先辨清归属。不能确定属于当前学生的表现不要写进其状态；班课整体事实也不要写成某个学生的个人表现。
4. 区分真实课堂事件与题干、教材、引语、假设、举例、角色扮演和教师自问自答。转写工具生成的“AI总结”或免责声明不是课堂原始证据；有实际对话时以对话为准。
5. 作业只写最终真实布置给学生的课后事项；下节课只写教师明确说出的后续教学安排。通读全文寻找分散的安排，区分“下次检查作业”与“下节课讲什么”；未明确提及就返回 null。
6. 教师后来纠正或取消了前面的说法时采用最终口径；学生先错后对时同时保留进步和仍有的限制，不夸成完全掌握。
7. 保持学科概念、公式、数量、正负号和时间条件原样准确。转写中的断句、代词、数字或算式含混时，不猜测学生具体算错了哪个数、用了哪一步方法；可保留明确的困难类别，不写无法核实的例题细节。不凭常识补充作业、安排、成果或家长行动。不确定的事实宁可留空，不把推测写成确定事实。
8. audience 和 focus 由老师在确认页选择，你一律返回 null。sourceMode 只反映原文性质：有连续师生对话或录音转写内容时为 transcript；速记、笔记和整理后的课堂总结为 quick。它不影响事实抽取，也不是安全判断。

固定 JSON 字段，不增删：{"subject":null,"audience":null,"sourceMode":"quick","classContent":[],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}。subject 可填明确学科名称；没有的信息用 null 或空数组。事实丰富时保留必要细节，不按固定条数或字数裁剪。
```

User prompt 仍包含可选独立作业/下节课事实，然后原样附上完整课堂记录；不再重复结尾或筛选关键词候选。

## 调用与成本观察

| 指标 | 旧版 | 当前候选 | 说明 |
|---|---:|---:|---|
| 同批模型调用 | 11 | 11 | 每份一次；没有额外分类调用 |
| 成功返回 | 11 | 11 | 仅表示 API 成功 |
| 输入 tokens 总和 | 38707 | 39463 | 缓存命中随调用变化，不能据此精算费用 |
| 输出 tokens 总和 | 1151 | 1636 | 当前结果更详细 |
| 11 次耗时合计 | 14143 ms | 17150 ms | 受网络和缓存波动影响 |
| 真实转写耗时 | 4654 ms | 6796 ms | 单次观察 |
| 真实转写总 tokens | 16184 | 14691 | 去掉结尾重复但输出增长 |

按 [DeepSeek 官方价格表](https://api-docs.deepseek.com/quick_start/pricing/) 的 Flash 缓存命中/未命中与输出单价估算，这 11 次调用旧版约 0.0062–0.0125 美元，当前候选约 0.0039–0.0079 美元（分别按全程低峰或全程高峰估算，并非实际账单）。旧版缓存命中 1,792 tokens，当前候选命中 20,096 tokens；调用顺序与重复测试造成巨大差异，因此**不能把这次表观费用下降归因于 Prompt 优化**。不考虑缓存价差时，同批总 token 从 39,858 升至 41,099，约增加 3.1%；真实长转写单样本从 16,184 降至 14,691，约减少 9.2%。

## 人工观察

- 明确作业样本：旧版把“下次我检查”写成 nextClass；当前候选保留作业而 nextClass 留空。
- 多学生、假设作业、无表现证据：两版均未把旁人表现/假设作业写入事实。
- 真实长转写：当前候选知识点更细、输出更长，但存在过度展开和个别物理/学生表现细节证据不足的风险；例如“位移应加上初始坐标”等表述需要教师核对。不能仅凭覆盖面增加判为更准确。
- 短对话 sourceMode 有波动；这是模型自己的粗分类，不应作为事实或安全授权依据。
- 当前 API 和 B 页保留技术性 JSON 解析/类型规范化；Generate 路由仍用旧的限长 sanitize，这是本阶段未触及的后续链路限制。
- Web 本地 API 冒烟返回 200，页面首页返回 200，Next 生产构建及两项双端确定性检查通过；小程序单独 tsc 因既有 typings/wx.d.ts 缺失和微信全局类型错误而失败，尚未在微信开发者工具/真机验证。
- 输入长度和标记的前端启发式仍用于短转写提醒及旧埋点口径，但已不决定 Understand 的模型提示词或服务端 sourceMode；这部分非 AI 输入路径本轮未重构。

## 原始输入和模型原始输出

### explicit-homework

来源：构造测试。原始输入：老师：今天主要讲圆周运动和向心力方向。学生：方向总是容易和速度方向混。老师：课后把讲义第12页的两道变式题完成，下次我检查。

旧版：1360 ms；prompt 328 / completion 80 tokens。

```json
{"subject":"物理","audience":null,"classContent":["圆周运动","向心力方向"],"performanceTags":["方向容易和速度方向混淆"],"performanceNote":"学生对向心力方向容易和速度方向混淆。","homework":"完成讲义第12页的两道变式题","nextClass":"检查讲义第12页的两道变式题","focus":null}
```

当前候选：939 ms；prompt 813 / completion 77 tokens。

```json
{"subject":"物理","audience":null,"sourceMode":"transcript","classContent":["圆周运动","向心力方向"],"performanceTags":["方向容易与速度方向混淆"],"performanceNote":"学生表示方向容易和速度方向混淆。","homework":"完成讲义第12页的两道变式题。","nextClass":null,"focus":null}
```

### exam-review

来源：构造测试。原始输入：今天讲评阶段试卷。完形填空全部正确，语法填空主要错在时态，阅读最后一篇定位范围过大。学生能说出修改后的定位步骤。

旧版：1135 ms；prompt 323 / completion 107 tokens。

```json
{"subject":"英语","audience":null,"classContent":["讲评阶段试卷","完形填空","语法填空","阅读最后一篇"],"performanceTags":["完形填空全部正确","语法填空时态错误","阅读定位范围过大","能说出修改后的定位步骤"],"performanceNote":"完形填空全部正确；语法填空主要错在时态；阅读最后一篇定位范围过大；学生能说出修改后的定位步骤。","homework":null,"nextClass":null,"focus":null}
```

当前候选：1564 ms；prompt 808 / completion 140 tokens。

```json
{"subject":"英语","audience":null,"sourceMode":"quick","classContent":["讲评阶段试卷","完形填空讲评","语法填空讲评，重点为时态","阅读最后一篇讲评，重点为定位范围过大的问题及修改后的定位步骤"],"performanceTags":["完形填空全部正确","语法填空主要错在时态","阅读最后一篇定位范围过大","能说出修改后的定位步骤"],"performanceNote":"完形填空全部正确；语法填空主要错在时态；阅读最后一篇定位范围过大，但能说出修改后的定位步骤。","homework":null,"nextClass":null,"focus":null}
```

### long-fact-at-end

来源：构造测试。原始输入：老师反复带着学生练习基础受力分析。学生每次都先画受力图，再列方程。

扩展：targetChars=30000，tail=课程结束前老师明确说：课后完成讲义第8页第3题；下节课练连接体综合题。

旧版：1461 ms；prompt 20127 / completion 100 tokens。

```json
{"subject":"物理","audience":null,"classContent":["反复练习基础受力分析，强调先画受力图、再列方程的分析顺序。"],"performanceTags":["先画受力图","再列方程"],"performanceNote":"课堂以基础受力分析练习为主，学生每次练习都按先画受力图、再列方程的步骤进行。","homework":"完成讲义第8页第3题","nextClass":"练连接体综合题","focus":null}
```

当前候选：1398 ms；prompt 18424 / completion 94 tokens。

```json
{"subject":"物理","audience":null,"sourceMode":"quick","classContent":["反复练习基础受力分析：先画受力图，再列方程"],"performanceTags":["先画受力图再列方程"],"performanceNote":"学生在练习基础受力分析时，每次都先画受力图，再列方程。","homework":"完成讲义第8页第3题","nextClass":"练连接体综合题","focus":null}
```

### active-question

来源：构造测试。原始输入：学生：为什么这里不能直接用动能定理？老师解释后，学生又追问了参考面的选择，并能复述两种方法的区别。

旧版：784 ms；prompt 316 / completion 94 tokens。

```json
{"subject":null,"audience":null,"classContent":["解释为什么这里不能直接用动能定理","讲解参考面的选择","两种方法的区别"],"performanceTags":["主动提问","追问参考面选择","能复述两种方法的区别"],"performanceNote":"学生主动提问为什么不能直接用动能定理，老师解释后又追问参考面的选择，并能复述两种方法的区别。","homework":null,"nextClass":null,"focus":null}
```

当前候选：921 ms；prompt 801 / completion 98 tokens。

```json
{"subject":"物理","audience":null,"sourceMode":"quick","classContent":["动能定理的适用条件与使用方法","参考面的选择","动能定理与其他方法的区别"],"performanceTags":["提问","追问","复述方法区别"],"performanceNote":"学生先询问为何此处不能直接用动能定理，老师解释后，学生进一步追问参考面的选择，并能复述两种方法的区别。","homework":null,"nextClass":null,"focus":null}
```

### multiple-students

来源：构造测试。原始输入：旁边老师说：小王这道题会了，小李还是不会。当前学生没有参与这段对话。随后本节课只讲了化学平衡移动，没有记录当前学生的回答情况。

旧版：1126 ms；prompt 323 / completion 43 tokens。

```json
{"subject":"化学","audience":null,"classContent":["化学平衡移动"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

当前候选：1443 ms；prompt 808 / completion 48 tokens。

```json
{"subject":"化学","audience":null,"sourceMode":"quick","classContent":["化学平衡移动"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

### hypothetical-homework

来源：构造测试。原始输入：老师：假如我让你回去做三道题，你会先做哪一道？学生：先做第二道。老师：这是举例，今天没有课后作业。我们继续看函数单调性。

旧版：597 ms；prompt 328 / completion 43 tokens。

```json
{"subject":"数学","audience":null,"classContent":["函数单调性"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

当前候选：956 ms；prompt 813 / completion 49 tokens。

```json
{"subject":"数学","audience":null,"sourceMode":"transcript","classContent":["函数单调性"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

### cancelled-homework

来源：构造测试。原始输入：老师：本来准备让你完成整张卷子。学生：学校今天作业很多。老师：那取消整张卷子，只整理今天讲过的两道错题。

旧版：651 ms；prompt 324 / completion 52 tokens。

```json
{"subject":null,"audience":null,"classContent":["今天讲过的两道错题"],"performanceTags":[],"performanceNote":null,"homework":"整理今天讲过的两道错题","nextClass":null,"focus":null}
```

当前候选：838 ms；prompt 809 / completion 51 tokens。

```json
{"subject":null,"audience":null,"sourceMode":"transcript","classContent":[],"performanceTags":[],"performanceNote":null,"homework":"整理今天讲过的两道错题","nextClass":null,"focus":null}
```

### homework-replaced

来源：构造测试。原始输入：老师：先记一下，回去做P20到P25。过了十分钟老师更正：前面的作业作废，最终只做P20和P21，其余不做。

旧版：650 ms；prompt 324 / completion 44 tokens。

```json
{"subject":null,"audience":null,"classContent":[],"performanceTags":[],"performanceNote":null,"homework":"做P20和P21","nextClass":null,"focus":null}
```

当前候选：613 ms；prompt 809 / completion 50 tokens。

```json
{"subject":null,"sourceMode":"quick","classContent":[],"performanceTags":[],"performanceNote":null,"homework":"做P20和P21。","nextClass":null,"audience":null,"focus":null}
```

### next-class-replaced

来源：构造测试。原始输入：老师开始说下节课讲圆锥曲线，课程结束时更正：学校进度变化，下节课最终改为复习数列，圆锥曲线以后再讲。

旧版：764 ms；prompt 317 / completion 40 tokens。

```json
{"subject":null,"audience":null,"classContent":[],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":"复习数列","focus":null}
```

当前候选：767 ms；prompt 802 / completion 63 tokens。

```json
{"subject":null,"audience":null,"sourceMode":"quick","classContent":[],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":"复习数列（原计划讲圆锥曲线，因学校进度变化调整，圆锥曲线以后再讲）","focus":null}
```

### teacher-monologue

来源：构造测试。原始输入：老师连续讲解牛顿第二定律、受力分析和正交分解，转写中没有学生回答、提问或完成练习的记录。

旧版：961 ms；prompt 312 / completion 49 tokens。

```json
{"subject":"物理","audience":null,"classContent":["牛顿第二定律","受力分析","正交分解"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

当前候选：915 ms；prompt 797 / completion 54 tokens。

```json
{"subject":"物理","audience":null,"sourceMode":"quick","classContent":["牛顿第二定律","受力分析","正交分解"],"performanceTags":[],"performanceNote":null,"homework":null,"nextClass":null,"focus":null}
```

### real-physics-transcript

来源：用户提供的真实录音转写。完整原文见上述附件路径；未复制进仓库。

旧版：4654 ms；prompt 15685 / completion 499 tokens。

```json
{"subject":"物理","audience":null,"classContent":["运动学图像：区分位移-时间图像与速度-时间图像，理解静止、匀速、加速、减速在两种图像上的表示；明确图像斜率对应速度或加速度，倾斜程度越大速度或加速度越大，曲线表示加速度变化。","匀变速直线运动：先研究加速度大小和方向都不变的运动，涵盖匀加速、匀减速以及先匀减速后匀加速的情形；通过速度-时间图像与时间轴围成的面积推导位移公式，得到速度公式v=v₀+at和位移公式x=v₀t+½at²，并讨论减速时加速度取负号、正方向选取对结果的影响。","公式应用与易错点：用速度公式和位移公式解决斜坡减速等问题，遇到物体减速到零后静止的情况要分段处理，先算停止时刻再算位移；区分平均速度与瞬时速度，理解匀变速运动中某段时间的平均速度等于中间时刻的瞬时速度。","打点计时器实验：了解电磁式和电火花式打点计时器的工作电压与交流电要求，频率50Hz对应每0.02秒打一个点；学会舍弃开头过密的点、量长段再相减以减小误差，用某点两侧的平均速度求该点瞬时速度，用相邻相等时间间隔的位移差Δx=at²求加速度并判断是否为匀变速运动，同时注意有效数字和科学计数法的规范表达。"],"performanceTags":["能跟上图像分析","主动回答提问","公式推导需引导","计算与单位易出错","分段运动需提醒"],"performanceNote":"学生能跟上速度-时间图像的分析，能判断加速、减速及加速度大小的变化趋势，也能说出匀变速运动中平均速度与中间时刻瞬时速度相等。推导位移公式和面积法时需要在老师引导下逐步完成，独立推导第二段位移时出现代数运算错误，经提示后改正。应用公式解题时，对减速到零后静止需分段处理这一点起初没有意识到，经讲解后能按先求停止时刻再算位移的思路完成；单位换算、有效数字和科学计数法书写仍不够熟练，出现过失误，需要继续巩固。","homework":"完成暑假作业中打点计时器相关的题目。","nextClass":"下节课解决暑假作业中打点计时器题目遇到的问题。","focus":null}
```

当前候选：6796 ms；prompt 13779 / completion 912 tokens。

```json
{"subject":"物理","audience":null,"sourceMode":"transcript","classContent":["位移-时间图像（x-t图像）：位置不变对应水平线；匀速直线运动对应倾斜直线，斜率越大速度越大；加速运动对应倾斜程度越来越大的曲线。","速度-时间图像（v-t图像）：静止对应速度恒为0的水平线；匀速直线运动对应水平直线；加速运动对应随时间速度增大的直线或曲线，减速运动对应速度减小的直线或曲线；通过斜率反映加速度大小，倾斜程度越大加速度越大，越平缓加速度越小。","加速度变化的运动：在v-t图像上取相等时间间隔比较速度变化量判断加速度增大或减小；加速度逐渐增大/减小的加速运动与减速运动的图像特征。","匀变速直线运动：加速度大小和方向都不变的运动，包括匀加速、匀减速以及先匀减速后反向匀加速（加速度大小方向均不变）的情形。","由v-t图像与时间轴围成的面积求位移：匀速运动对应矩形面积；匀变速运动对应梯形面积，可分解为矩形加三角形。","匀变速直线运动速度公式：由a=Δv/Δt展开得v=v0+at，仅适用于加速度不变的匀变速直线运动。","匀变速直线运动位移公式：由梯形面积推导得x=v0t+½at²；减速时若a为大小则公式中取减号，若a带符号（如-4）则公式统一为v0t+½at²，减速时a代负值；位移、速度、加速度使用同一套正方向与正负号，代数和可同时得到大小和方向。","位置坐标与位移公式的区分：给出的若是位置坐标随时间变化的公式，需注意初始坐标（如从x=4处出发），位移应加上初始坐标。","平均速度与中间时刻瞬时速度：匀变速直线运动中平均速度等于初末速度之和的一半，也等于中间时刻的瞬时速度，可用于求某点瞬时速度。","刹车/上坡类问题需分段处理：先求速度减为零的时刻，之后物体静止，不能直接套用匀变速公式算出负速度或负位移；求前5秒位移应只算到停下时刻（如4秒）。","第n秒内位移的求法：用前n秒位移减前(n-1)秒位移，或从该秒初速度出发用位移公式计算。","打点计时器实验：电磁打点计时器接4~6V交流电，电火花计时器接220V交流电；交流电频率50Hz时每0.02s打一个点；纸带上点距越来越大说明小车加速。","纸带数据处理：舍弃开头过密点，尽量量取较长位移再相减以减小刻度尺测量误差；某点瞬时速度等于该点前后两点间的平均速度（如B点速度等于A到C的平均速度），A点瞬时速度无法由纸带直接求出；由各点瞬时速度描点作v-t图像，斜率即加速度。","匀变速直线运动相邻相等时间间隔位移差：Δx=at²，可用于求加速度，也可通过判断各段位移差是否为定值来判断是否为匀变速直线运动。","有效数字与科学计数法：结果保留两位有效数字，如0.20或2.0×10⁻¹；小数较多时用科学计数法表示以便计算。"],"performanceTags":["图像辨析基本掌握","公式推导需教师逐步引导","计算与代数变形易出错","单位换算和有效数字需提醒","能独立完成部分位移计算","对分段运动问题需教师提示"],"performanceNote":"学生能跟随教师分析x-t、v-t图像，判断匀速、加速、减速及加速度变化，并在教师引导下说出斜率对应加速度、面积对应位移等结论。推导位移公式和计算第n秒内位移时出现代数变形错误，需教师逐步纠正；在位置坐标与位移公式的区分、刹车类问题分段处理上起初理解不清，经教师提示后能算出正确结果。单位换算、科学计数法和有效数字需教师提醒，部分计算仍依赖教师引导。","homework":"完成暑假作业中打点计时器相关的问题。","nextClass":"下节课解决暑假作业中打点计时器问题遇到的疑问。","focus":null}
```
