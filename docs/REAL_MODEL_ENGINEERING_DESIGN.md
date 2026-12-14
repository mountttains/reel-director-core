# 真实模型接入工程设计

记录日期：2026-12-10

状态：设计基线，进入分阶段实现

## 1. 目标与边界

本设计解决的不是“如何调用一次模型 API”，而是让模型调用成为可复现、可追溯、
可评估的论文实验链路。真实模型接入后，系统必须能够回答以下问题：

1. 模型看到了什么证据，结论引用了哪一帧、哪段文字或哪个镜头。
2. 使用的是哪个 Provider、哪个模型版本、哪版提示词和哪组参数。
3. 同一输入是否能够复现同一分析记录或生成任务。
4. Provider 超时、限流、返回非法结构或结果下载失败时，系统状态是否真实可信。
5. 生成结果能否与生成前方案、参考资产和人工确认版本逐项对应。
6. 生成后一致性指标、人工评分和实验统计是否能够复现。

本阶段仍然保持本地单用户原型，不引入多租户、企业审批、广告投放和知识库。

## 2. 当前基线

当前实现已经具备以下工程基础：

- FastAPI + SQLite + 本地文件存储。
- 项目、资产、资产版本、方案、生成任务和评估记录。
- 全局资产与项目多对多引用。
- 本地规则规划器和六项生成前检查。
- OpenAI 兼容视觉 Provider 边界。
- 通用 HTTP 视频 Provider 的提交、轮询、状态规范化、下载和结果回存。
- Provider 未配置时不生成伪造视频。

当前仍未完成：

- 方案原地修改会删除旧评估，缺少不可变实验版本。
- 视觉和规划调用缺少统一的模型运行台账。
- 视频素材仍只抽取少量帧，缺少镜头、时间戳、ASR、字幕和 OCR 证据。
- 生成后一致性只有 `unavailable` 占位。
- Provider 输出下载的网络安全策略不足。
- 没有授权数据集、人工标注、基线模型和正式实验。

## 3. 目标架构

```text
浏览器
  -> FastAPI 领域 API
  -> 用例编排层
       -> 条件快照
       -> 多模态证据提取
       -> 分析适配器
       -> 规划适配器
       -> 生成任务执行器
       -> 一致性评估器
  -> 模型运行台账
  -> SQLite / 本地对象存储
  -> Provider Adapter
```

分层职责：

| 层 | 职责 | 不应承担的职责 |
| --- | --- | --- |
| API | 输入校验、鉴权、响应映射 | 直接拼接厂商请求 |
| 用例编排 | 版本冻结、事务、任务状态、重试 | 解析某家厂商私有字段 |
| 领域服务 | 分析、规划、检查、评估规则 | 保存 HTTP 连接或 API Key |
| Provider Adapter | 协议转换、状态映射、用量解析 | 修改业务事实或伪造结论 |
| 运行台账 | 请求、响应、版本、用量、错误和延迟 | 返回前端密钥或原始隐私数据 |
| 存储 | 不可变记录、资产文件、输出文件 | 将真实调用证据仅留在日志 |

## 4. 统一领域契约

### 4.1 分析

```text
AnalysisRequest
  asset_id
  asset_sha256
  media_facts
  evidence[]                 关键帧、ASR、OCR、字幕、镜头区间
  role_hints[]
  prompt_template_version

AnalysisResult
  schema_version
  dimensions
    video_type
    hook
    selling_point
    presentation
    scene
  evidence_refs[]            每条结论引用的证据 ID
  confidence                 可选，不得伪造成已校准概率
  status                     draft / confirmed / rejected
```

模型输出只允许形成 `draft`。人工确认生成独立版本，不能覆盖模型原始输出。

### 4.2 规划

```text
PlanRequest
  condition_snapshot
  approved_analysis_versions[]
  asset_versions[]
  template_version

PlanResult
  narrative_arc
  shots[]
  evidence_refs[]
  planner_metadata
```

每次规划必须形成新的不可变 `plan_revision`，记录输入快照哈希和规划方法版本。

### 4.3 生成

```text
GenerationRequest
  plan_revision_id
  provider_capability
  output_spec
  reference_bindings[]

GenerationReceipt
  local_job_id
  provider_job_id
  status
  model_version
  request_sha256
  usage
  cost
  latency_ms
  error
```

客户端不得提交可信状态、实际提示词、Provider 回执或输出地址。服务端从已冻结的
方案修订和资产版本构造调用输入。

### 4.4 评估

```text
EvaluationRequest
  plan_revision_id
  artifact_id
  evaluator_version

EvaluationResult
  metrics[]
  per_shot_results[]
  evidence_refs[]
  unavailable_reasons[]
  method_version
```

所有指标必须带方法、版本、输入哈希和证据引用。没有结果的指标保持 `unavailable`。

## 5. Provider 抽象

每个 Provider Adapter 暴露统一能力描述：

```text
capabilities
  modalities
  input_types
  max_assets
  max_duration_seconds
  supported_ratios
  supported_resolutions
  supports_seed
  supports_cancel
  supports_callback
  supports_usage

submit()
poll()
cancel()
parse_usage()
normalize_error()
```

Provider Adapter 不得自行决定业务重试。重试由任务执行器根据错误类别和幂等键控制：

- 网络超时、连接失败、HTTP 429、可恢复 5xx：允许有限重试。
- 参数错误、内容审核拒绝、额度耗尽：不自动重试。
- 已获得 Provider 任务 ID 的提交：后续只能轮询，不能再次提交。
- 付费请求重试必须携带同一幂等键。

## 6. 数据模型演进

建议升级到 schema v10。保留现有表，新增：

| 表 | 用途 | 关键字段 |
| --- | --- | --- |
| `model_runs` | 视觉、规划、评估等模型调用台账 | `run_type`, `status`, `provider`, `model`, `model_version`, `prompt_version`, `input_sha256`, `request_json`, `response_json`, `usage_json`, `cost_json`, `latency_ms` |
| `plan_revisions` | 不可变方案版本 | `project_id`, `version`, `condition_sha256`, `asset_set_sha256`, `planner_run_id`, `plan_json` |
| `artifact_bindings` | 输出文件与方案、任务、资产的对应 | `job_id`, `plan_revision_id`, `asset_id`, `sha256` |
| `evaluation_runs` | 可复现的检查与指标 | `plan_revision_id`, `artifact_id`, `evaluator_version`, `result_json`, `input_sha256` |
| `experiment_runs` | 论文实验批次 | `protocol_version`, `sample_set_id`, `model_config_json`, `status` |

迁移策略：

1. 现有 `plans` 继续兼容读取。
2. 新方案写入 `plan_revisions`；旧记录在首次修改时复制为初始修订。
3. 新检查写入 `evaluation_runs`，不删除旧检查。
4. `generation_tasks.plan_id` 同时保存关联修订 ID，历史任务保持可解析。
5. 所有迁移必须可重复执行，并在失败时整体回滚。

## 7. 任务状态机

```text
created
  -> submitting
  -> queued
  -> running
  -> succeeded
  -> failed
  -> cancelled
  -> expired
```

约束：

- `succeeded`、`failed`、`cancelled`、`expired` 为终态。
- 终态不能回退到运行态。
- `succeeded` 但本地结果回存失败时，任务仍记录 Provider 成功，并单独记录
  `output_persist_failed`，不能说 Provider 失败。
- 同一 `idempotency_key` 只能创建一个有效任务。
- 轮询使用指数退避，并保存最后查询时间和下一次建议查询时间。

单机实现优先使用 SQLite 持久化任务加单进程 Worker。规模扩大后再替换 Redis/Celery，
领域状态机保持不变。

## 8. 多模态视频证据

视频分析前先生成独立证据包：

| 证据 | 方法 | 输出 |
| --- | --- | --- |
| 媒体事实 | ffprobe | 时长、宽高、编码、帧率、音轨 |
| 镜头切分 | ffmpeg 场景检测或固定时间采样 | 镜头起止时间 |
| 关键帧 | 每镜头代表帧 | 帧路径、时间戳、SHA256 |
| ASR | 本地模型或获准语音 Provider | 转写文本、时间区间 |
| OCR | 本地模型或获准视觉 Provider | 文本、时间区间、画面区域 |
| 字幕 | 解析 SRT/VTT | 文本和时间区间 |

模型结论必须引用 `evidence_id`。只有摘要而没有证据引用的分析结果可以保留为草稿，
但不能自动进入正式方案。

## 9. 评估与论文实验

### 9.1 生成前

继续使用确定性规则：

- 条件完整度。
- 叙事角色完整度。
- 时长连续性。
- 提示词可执行性。
- 资产锚定。
- 必选和禁止项冲突。

### 9.2 生成后

首批指标建议：

- 商品外观一致性：人工 1—5 分 + 商品重识别或视觉相似度。
- 人物身份一致性：人工 1—5 分 + 人脸/主体一致性。
- 场景连续性：人工 1—5 分 + CLIP 场景相似度。
- 字幕对齐：词级时间误差和人工可读性。
- 参考相似度：结构相似度与语义相似度分开报告，避免单一“偷视频”指标。

每个指标记录方法版本和运行条件；不能合并成一个不可解释的总分。

### 9.3 实验协议

最小可行实验：

1. 准备 30—50 条自制或书面授权视频。
2. 两人独立标注关键维度，计算一致率或 Cohen's kappa。
3. 设置本地规则、单次多模态模型、多模态模型加人工确认三组条件。
4. 固定相同条件包、参考资产、输出规格和评估方法。
5. 每个样本至少生成两次，记录随机性或种子。
6. 报告均值、置信区间、失败率和成本，不只报告最佳案例。
7. 保存原始结果、人工评分和统计脚本。

## 10. 安全与数据治理

真实模型接入前必须完成：

- 书面确认素材可用于第三方模型处理、论文实验和答辩展示。
- 上传文件校验扩展名、MIME 和文件魔数。
- Provider 输出地址校验协议、主机、私网 IP、重定向和下载大小。
- 配置输出域名白名单，禁止访问 localhost、内网、链路本地和云元数据地址。
- API Key 只存在服务端，不进入响应、前端、运行台账或普通日志。
- 运行台账保存脱敏请求摘要，Base64 图片不得直接写入数据库。
- 模型输入输出设置保留期和删除接口。
- 费用和调用量设置单项目、单日上限。

当前固定 localhost 的原型仍不能直接公网部署。若后续部署，必须增加身份认证、
CSRF、防暴力上传、速率限制和备份恢复。

## 11. 可观测性

每次模型调用至少记录：

- `run_id`、`trace_id`、任务类型和状态。
- 本地项目、资产、方案修订和产物 ID。
- Provider、配置模型、实际模型版本和提示词版本。
- 输入哈希、请求体脱敏摘要、响应体脱敏摘要。
- 开始时间、结束时间、延迟、重试次数和错误码。
- Token、图片、视频秒数或其他用量，以及可确认的费用。
- 输出文件哈希、媒体事实和存储位置。

关键运营指标：

- 提交成功率、生成成功率、平均耗时和 P95 耗时。
- 429、5xx、超时、非法响应和审核拒绝数量。
- 单条成功视频成本、失败成本浪费和重试放大率。
- 人工确认率、模型建议采纳率和被否决原因分布。

## 12. 实施阶段与验收门槛

### P0：模型运行基础

- 新增 `model_runs` 台账。
- 视觉分析请求和响应可追溯。
- 分析输入指纹只基于真实输入，不包含输出。
- Provider 输出下载阻断私网地址和恶意重定向。

退出条件：视觉成功、失败、未配置三类路径均有测试；旧测试全部通过。

当前进展：台账、真实输入指纹、失败记录和输出 URL 策略已实现；视觉模型版本、
用量和延迟可查询，全部后端测试当前为 `57 passed`。

### P1：不可变方案与评估

- 新增 `plan_revisions` 和 `evaluation_runs`。
- 修改方案创建新版本。
- 旧任务和旧检查保留并明确标记失效。

退出条件：任意生成任务可以准确解析其方案版本、资产版本和评估版本。

### P2：真实多模态分析

- 接入一个获准 Provider。
- 完成镜头、关键帧、ASR 和证据引用。
- 固定 JSON Schema 校验和非法输出处理。

退出条件：至少 10 条获准样本完成真实分析，并逐条通过人工复核。

### P3：生成任务执行器

- 持久化 Worker、幂等键、重试、取消和退避轮询。
- Provider 特定 Adapter 和能力校验。

退出条件：真实 Provider 在成功、超时、429、非法响应和取消场景下状态可信。

### P4：生成后一致性

- 实现至少三项可解释指标。
- 保存逐镜头、逐资产结果和证据。

退出条件：人工评分与自动指标同时可复现，并报告偏差和适用边界。

### P5：论文实验

- 冻结样本集、实验脚本和评估协议。
- 完成基线与对照实验。

退出条件：论文中的每个数字都能由保存的数据和脚本重新生成。

## 13. 当前不做

- 多租户和组织权限。
- 公网部署和商业计费。
- 自动广告投放、CTR/CVR/ROI 回流。
- 知识库、向量检索和虚构知识命中。
- 无限画布、多 Agent 自由编排和完整视频编辑器。
- 在没有人工复核和授权样本的情况下宣称“生成质量已通过”。
