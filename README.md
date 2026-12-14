# ReelDirector Core

面向营销短视频的多模态条件驱动叙事与一致性检查原型。系统把营销任务、参考素材、叙事结构和模型参数组织为统一条件包，并保留从项目条件到分镜、提示词、生成任务和检查结果的证据关系。

## 核心能力

- 营销项目、结构化创意简报和输出规格
- 全局素材库与项目多对多引用
- SHA256、可选 ffprobe 媒体事实和视觉条件版本
- 规则化叙事方案、镜头提示词和资产追溯
- 时长、叙事、提示词、锚定和内容冲突的生成前检查
- 视频 Provider 提交、轮询、七态状态规范化和结果回存
- 模型调用台账，记录版本、耗时、输入哈希和错误状态
- 安全下载边界，阻断私网、回环、保留地址和危险重定向
- FastAPI、SQLite 和原生 Web 工作台

## 架构

```text
营销条件
  -> 项目与参考资产
  -> 结构化叙事和分镜
  -> 一致性规则检查
  -> Provider 任务
  -> 结果资产与证据链
```

项目数据保存在 SQLite，视频与图片保存在本地数据目录。未配置视觉或视频 Provider 时，接口返回明确的未配置状态，不生成伪造分析或伪造成片。

设计说明见 [开发结构](docs/DEVELOPMENT_STRUCTURE.md) 与 [真实模型接入设计](docs/REAL_MODEL_ENGINEERING_DESIGN.md)。

## 本地运行

要求 Python 3.11+。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 7811
```

打开 `http://127.0.0.1:7811`。

## 测试

```powershell
python -m pytest -q
python -m compileall -q app tests
```

测试覆盖项目条件校验、资产复用、媒体事实、视觉条件版本、方案生成、一致性检查、Provider 契约、输出地址安全和模型运行台账。

## Provider 配置

视频 Provider 通过环境变量配置：

```dotenv
REEL_DIRECTOR_VIDEO_PROVIDER=your-provider
REEL_DIRECTOR_VIDEO_ENDPOINT=https://provider.example.com/v1/videos
REEL_DIRECTOR_VIDEO_API_KEY=replace-with-server-side-key
REEL_DIRECTOR_VIDEO_MODEL=video-model-name
```

不要把真实密钥提交到仓库。该适配器需要 Provider 符合仓库文档中的通用 HTTP 契约。

## 公开版范围

这是独立核心展示版，不包含企业内部平台源码、企业兼容接口、私有设计基线或品牌素材。当前仍是单用户工程原型，不是生产级多租户服务平台。
