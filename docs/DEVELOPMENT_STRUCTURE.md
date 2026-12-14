# ReelDirector 开发结构

## 1. 论文与系统边界

论文题目：

> 多模态条件驱动的营销短视频叙事生成与一致性评估研究

系统只保留三个主模块：

1. **新建创作**：把营销任务整理为可执行的多模态条件。
2. **视频画布**：完成叙事、分镜、镜头生成与一致性检查。
3. **素材资产**：管理可验证的产品、人物、场景和风格参考。

投放数据回流只出现在论文意义与未来展望中，不进入当前系统。

当前不建设知识库。品牌规范、商品卖点、目标受众和禁止表达直接作为项目条件保存，不模拟企业知识检索、文档切分、向量库或“知识命中”。

## 2. 核心业务闭环

```text
营销任务
  -> 项目创意简报
  -> 选择参考资产
  -> 生成条件包
  -> 结构化叙事与分镜
  -> 镜头级提示词与生成任务
  -> 生成前一致性检查
  -> 视频 Provider
  -> 候选结果回存资产库
  -> 生成后一致性复核（后续）
```

系统的技术主线不是“调用视频模型”，而是保证以下对象之间存在可检查的对应关系：

```text
营销目标 -> 叙事结构 -> 分镜时长 -> 镜头提示词 -> 参考资产 -> 生成结果
```

## 3. 三个模块的产品结构

### 3.1 新建创作

新建页负责把自然语言需求整理成结构化条件，不在此处展开复杂的视频编辑操作。

页面结构：

- 左侧：项目与创作记录。
- 主区：营销需求输入框。
- 辅助配置：画幅、时长、平台、风格、必选信息和禁止项。
- 参考选择：从资产库引用商品图、人物图、场景图或参考视频。
- 条件预览：展示系统实际理解到的营销条件。
- 下一步：创建项目并进入画布。

结构化条件至少包含：

| 条件组 | 字段 |
| --- | --- |
| 任务事实 | 产品、营销目标、目标受众、核心卖点、行动引导 |
| 表达约束 | 品牌语气、视觉风格、必须出现、禁止出现 |
| 输出规格 | 时长、画幅、平台 |
| 参考条件 | 商品主体、人物主体、场景、风格、首帧、尾帧、参考视频 |

当前实现可以使用规则抽取和用户补全，但不能把规则拼装包装成 LLM 或知识库检索结果。

### 3.2 视频画布

画布是论文系统的核心模块。它负责把条件包变成可编辑、可生成、可评估的镜头计划。

建议复用交接包 `video-canvas-v3-highfi.html` 的信息结构：

- 输入素材层：素材卡标明商品、人物、场景、品牌资产及锁定状态。
- 叙事与分镜层：每镜头包含用途、时长、画面、动作、运镜、字幕和转场。
- 时间轴：展示镜头、音频、字幕和贴片的时长覆盖。
- 镜头局部属性：点击镜头后就地编辑，不使用常驻右侧属性面板。
- 执行状态：逐镜头显示待生成、生成中、通过、失败或待重试。
- 一致性入口：生成前检查条件完整性、叙事完整性、时长覆盖和锁定项冲突。

MVP 画布只实现论文所需内容：

```text
输入素材
  -> 叙事结构
  -> 镜头卡列表
  -> 当前镜头属性编辑
  -> 时长与条件检查
  -> 生成任务
```

以下能力暂不进入 MVP：

- 无限自由画布与任意节点编排。
- 多 Agent 自动协同。
- 裂变、复刻和爆款工作流。
- 数字人、音色和复杂音乐生成。
- 完整时间线剪辑器。
- 投放推送与广告平台连接。

### 3.3 素材资产

资产库不是项目附件列表，而是跨项目复用的素材事实层。

页面结构：

- 左侧资产分类：全部资产、最近使用、我的收藏。
- 分类维度：人物、商品、场景、风格参考、参考视频、生成成片。
- 主区：网格/列表、上传、搜索、类型和用途筛选。
- 详情抽屉：文件事实、资产用途、来源、关联项目和生成谱系。
- 操作：加入当前项目、锁定为一致性锚点、用于画布、下载或删除。

资产记录至少包含：

| 数据组 | 字段 |
| --- | --- |
| 文件事实 | 文件名、MIME、大小、SHA256、存储路径 |
| 媒体事实 | 宽、高、时长、编码、帧率 |
| 语义条件 | 资产角色、名称、说明、识别标签 |
| 来源信息 | 本地上传、视频生成、项目导入 |
| 使用状态 | 关联项目、关联镜头、是否锁定 |

交接包里的企业素材/个人素材、多级权限、人物授权、企业标签目录和素材发布属于商业产品能力，不进入本科毕设 MVP。

## 4. 从交接包复用的内容

| 来源 | 可复用内容 | 本项目中的使用方式 |
| --- | --- | --- |
| `all-tasks-highfi.html` | 项目与任务的层级、状态和创作方式 | 复用到左侧项目历史 |
| `task-conversation-production-highfi.html` | 当前理解、执行计划、执行状态和结果的任务表达 | 用于新建页和画布顶部状态，不照搬复杂对话系统 |
| `video-canvas-v3-highfi.html` | 素材层、分镜卡、局部属性、时间轴和执行状态 | 作为画布的主结构参考 |
| `asset-library-commercial-highfi.html` | 资产网格、搜索筛选、上传、详情抽屉、素材篮 | 作为资产页的结构参考 |
| `commercial-asset-library/src/types/materials.ts` | 素材类型、媒体字段、来源与使用关系 | 裁剪为论文所需字段 |
| `commercial-asset-library/src/types/generation.ts` | 生成任务、状态、Provider 回执和结果资产关系 | 约束生成任务模型 |
| `types/longVideo.ts` 中的 `LongVideoShot` / `LongVideoPlan` | 镜头、人物、场景、动作、运镜、转场和时长 | 扩展当前 `plans` 的分镜结构 |
| `assetCreativeHandoff.ts` | 资产进入创作时的最小握手载荷 | 实现“从资产加入画布” |
| `tests/video-canvas-v3-contract.mjs` | 镜头局部编辑和关键交互约束 | 转换为本项目浏览器验收项 |

明确不迁移：

- 知识库页面和数据模型。
- 灵感、爆款、数据、工具模块。
- 广告投放、平台素材 ID、素材预审和发布。
- 企业组织、成员权限、审批与共享。
- 真人/明星/虚拟人像授权流程。
- Prompt 模板市场和复杂 Skill 系统。

## 5. 当前数据库与关系

### 5.1 当前 SQLite

第一阶段已经完成数据模型迁移，当前 schema 版本为 10，包含：

- `projects`
- `assets`：全局素材事实，不再强制属于单个项目
- `asset_roles`：跨项目持续存在的资产用途事实
- `asset_analyses`：不可变视觉条件版本、来源、模型、确认状态和输入指纹
- `project_assets`：项目与素材的多对多引用、用途、锁定状态和排序
- `plans`
- `generation_tasks`
- `evaluations`
- `model_runs`

数据库初始化会识别旧版 `assets.project_id` 结构，在一个事务中迁移为全局资产与
`project_assets` 关系。旧图片暂按 `style`、旧视频暂按 `reference_video` 建立用途，
并在资产说明中标记“原始资产角色未记录”，避免把迁移推断包装成人工确认结果。
初始化使用 `BEGIN IMMEDIATE`，重复启动不会重复建立关系；如果上一次迁移只留下了
`assets_legacy` 等中间状态，也会在下次启动时恢复并清理。初始化会为项目补充发布
平台字段，并迁移旧任务状态：`completed` → `succeeded`，旧的非契约状态 → `failed`。

旧接口 `POST /api/projects/{project_id}/assets` 仍支持直接上传文件；上传后会同时创建
全局资产和项目引用。新的全局接口为 `/api/assets`，项目引用可以通过同一路径的 JSON
请求或 `/api/projects/{project_id}/assets/{link_id}` 管理。

新建项目时可以在 `POST /api/projects` 中提交 `asset_links`，服务端会先校验全部资产，
再在同一事务中写入项目和 `project_assets` 引用。核心营销事实、发布平台或视觉风格缺失时
不会创建项目；项目详情会返回分组条件、缺失项、完整状态和是否具备生成条件。

叙事、评估和生成接口同时保留旧版单数路径（`/plan`、`/evaluate`、`/generate`）与目标
领域路径（`/plans`、`/evaluations`、`/generations`）。资产表中的 `stored_name` 是相对
`uploads/` 的存储路径，API 同时以 `storage_path` 返回该值；媒体宽高、时长和编码保存在
`media_json` 的真实 ffprobe 结果中，探测不可用时不会补造数值。

### 5.2 当前关系结构

当前保持 SQLite 和少量明确关系，不引入企业级平台复杂度。

```text
projects
  |-- project_assets -- assets
  |-- asset_roles -- assets
  |-- asset_analyses -- assets
  |-- plans
  |-- generation_tasks
  `-- evaluations
```

表职责：

| 表 | 职责 |
| --- | --- |
| `projects` | 营销任务、结构化创意简报和输出规格 |
| `assets` | 全局素材事实，不再强制属于单个项目 |
| `asset_roles` | 资产可承担的商品、人物、场景、风格或生成成片等全局用途 |
| `asset_analyses` | 资产的身份、外观、场景、风格、保持项和禁止变化等视觉条件版本 |
| `project_assets` | 项目引用了哪些资产，以及资产在项目中的角色、排序和锁定状态 |
| `plans` | 叙事方案版本和镜头 JSON |
| `generation_tasks` | Provider 回执、模型版本、实际提示词、参数快照、七态状态和输出 |
| `evaluations` | 生成前或生成后的检查结果 |
| `model_runs` | 视觉、规划等模型调用台账 |

`project_assets` 当前字段：

```text
id
project_id
asset_id
role           product / person / scene / style / first_frame / last_frame / reference_video / generated_film
is_locked
sort_order
created_at
```

`assets` 当前包含：

```text
asset_type
source
source_task_id
display_name
description
```

资产用途还包含 `generated_film`，用于从生成任务回存的成片。生成结果回存资产库时，
`assets.source = generated`，通过 `source_task_id` 保存生成来源，并建立
`project_assets.role = generated_film` 的项目引用。

## 6. 后端结构

当前使用 FastAPI 并按领域拆分。实际结构如下：

```text
app/
  main.py
  db.py
  routes/
    projects.py      项目、历史与项目资产引用
    assets.py        全局资产、项目引用与结果回存
    traces.py        项目条件、镜头、资产、任务与检查的证据链
    plans.py         叙事方案生成和编辑
    generations.py   Provider 提交、轮询和成功结果回存
    evaluations.py   生成前一致性检查
    model_runs.py    模型调用台账查询
  services/
    conditions.py    条件分组、完整度与缺失项
    planner.py       规则叙事与分镜规划
    evaluator.py     六项可解释生成前检查
    provider.py      通用 HTTP Provider 契约与状态规范化
    vision.py        可选 OpenAI 兼容视觉条件分析
    media.py         可选 ffprobe 媒体事实探测
    model_runs.py    模型调用开始、结束和审计记录
    outbound_url.py  Provider 输出地址安全策略
  schemas/
    project.py
    asset.py
    plan.py
```

职责：

- `conditions.py`：把输入整理为固定条件包，不虚构知识库结果。
- `planner.py`：根据条件包生成结构化叙事与镜头。
- `evaluator.py`：执行可解释的一致性检查。
- `provider.py`：读取环境配置，提交、轮询、规范化七态状态并下载真实输出。

Provider 环境变量为：

```text
REEL_DIRECTOR_VIDEO_PROVIDER
REEL_DIRECTOR_VIDEO_ENDPOINT
REEL_DIRECTOR_VIDEO_API_KEY
REEL_DIRECTOR_VIDEO_MODEL
```

四项同时存在才算已配置。API Key 只保存在进程环境并进入服务端
`Authorization` 请求头，不返回前端。非敏感配置状态可由 `GET /api/provider` 查看。

`generation_tasks` 当前保存：

```text
id                      本地审计任务 ID
provider_task_id        Provider 服务端任务 ID
provider / model        配置值
model_version           Provider 实际模型版本
prompt                  服务端实际提交提示词
params_json             服务端构造参数与证据指纹
status                  pending / queued / running / succeeded / failed / cancelled / expired
provider_response_json  提交回执与最近查询回执
output_json             Provider 输出、本地资产 ID、文件地址和 SHA256
output_url              成功回存后的本地文件地址
error_code / error_message
submitted_at / completed_at / created_at / updated_at
```

客户端请求不能覆盖 `prompt`、`parameters`、`model_version`、
`provider_task_id`、`status` 或输出。通用适配器约定为：

```text
POST {ENDPOINT}                    提交，返回 id / task_id / provider_task_id
GET  {ENDPOINT}/{provider_task_id} 查询，除非提交回执给出同源 status_url
```

Provider 成功后，状态查询会下载 HTTP(S) 输出、计算 SHA256、写入 `assets`，
并建立 `project_assets.role = generated_film` 引用。相同任务重复查询不会重复创建资产。

当前 API：

```text
GET    /api/projects
POST   /api/projects
GET    /api/projects/{id}
PATCH  /api/projects/{id}

GET    /api/assets
POST   /api/assets
GET    /api/assets/{id}
PATCH  /api/assets/{id}
DELETE /api/assets/{id}
GET    /api/assets/{id}/analyses
POST   /api/assets/{id}/analyses
POST   /api/assets/{id}/analyses/auto
GET    /api/model-runs
GET    /api/model-runs/{run_id}
POST   /api/projects/{id}/assets
DELETE /api/projects/{id}/assets/{link_id}
POST   /api/projects/{id}/generations/{task_id}/assets

POST   /api/projects/{id}/plans
PATCH  /api/projects/{id}/plans/{plan_id}

POST   /api/projects/{id}/evaluations
POST   /api/projects/{id}/generations
GET    /api/projects/{id}/generations/{task_id}
GET    /api/projects/{id}/trace
GET    /api/provider
GET    /api/vision-provider
```

## 7. 前端结构

当前仍使用原生 HTML/CSS/JavaScript。实际文件为：

```text
app/web/
  index.html
  app.js
  styles.css
```

页面级状态：

```text
create:
  draft brief
  selected project
  selected assets

canvas:
  current plan
  selected shot
  local shot edits
  evaluation result
  evidence chain
  generation task

assets:
  filters
  selected asset
  visual condition review
  upload task
  active project

review:
  rule score
  check evidence
  pending visual similarity methods
  evidence chain entry

generation:
  current server task
  polling state
  output asset
```

前端只提交项目 ID 创建生成任务，不提交或回传 Provider 参数作为调用证据。任务有服务端
ID 且处于非终态时自动轮询，也可通过“查询状态”按钮手动查询；成功结果刷新项目后进入
资产库。

## 8. 一致性评估结构

一致性评估分为生成前和生成后，不让一个“总分”掩盖具体问题。

### 生成前

- 条件完整度：营销字段和输出规格是否完整。
- 叙事完整度：是否存在 Hook、价值证明、行动引导等必要环节。
- 时长覆盖：镜头起止时间是否连续并覆盖目标时长。
- 资产锚定：必需商品/人物是否绑定到相关镜头。
- 约束冲突：镜头提示词是否违反禁止项或缺失必选元素。

### 生成后（后续）

- 商品外观一致性。
- 人物身份一致性。
- 场景连续性。
- 字幕与画面对应。
- 与参考素材的视觉相似度。

评估结果必须保存为：

```text
检查项
状态
依据
涉及镜头
涉及资产
严重程度
```

不能只保存一个无法解释的分数。

## 9. 开发顺序

### 第一阶段：结构收口

- 导航只保留新建、画布、资产。
- 删除知识库、灵感、爆款、数据和工具入口。
- 建立全局资产与项目引用关系。
- 统一项目条件 Schema。

### 第二阶段：新建创作

- 完成营销任务输入和条件补全。
- 支持从资产库选择参考素材。
- 展示结构化条件包。
- 创建项目并进入画布。

### 第三阶段：视频画布

- 展示素材层、分镜卡和时间轴。
- 支持镜头局部编辑。
- 实现条件完整度、时长和约束检查。
- 完成 Provider 七态契约、提交、轮询与成功结果回存。

### 第四阶段：素材资产

- 完成全局资产列表、上传、筛选和详情。
- 支持资产加入项目、锁定为锚点。
- 生成结果可回存资产库。

### 第五阶段：实验与验证

- 准备真实营销短视频案例。
- 记录生成前和生成后一致性。
- 对比不同条件组合对叙事和一致性的影响。

## 10. 验收标准

- 三个主模块可以从导航直接进入。
- 新建页不存在“知识库已接入”的虚假能力。
- 项目可以引用多个跨项目资产。
- 每个镜头能追溯使用的资产和生成提示词。
- 一致性结果能定位到具体镜头和资产。
- Provider 未配置时不返回伪造视频。
- Provider 未配置时任务错误码为 `provider_not_configured`，任务状态仍属于七态契约。
- 生成任务保存服务端任务 ID、实际模型版本、实际提示词、参数快照、状态、回执和输出。
- Provider 成功结果查询后自动回存资产库，重复查询保持幂等。
- 1440×900 和 390×844 无全页横向溢出。
