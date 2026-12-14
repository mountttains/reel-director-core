const state = {
  projects: [],
  project: null,
  view: "home",
  uploading: false,
  scenario: "product",
  projectQuery: "",
  railView: "new",
  availableAssets: [],
  selectedAssets: [],
  assetQuery: "",
  assetLibraryQuery: "",
  assetCollection: "all",
  assetTypeFilter: "all",
  assetRoleFilter: "all",
  assetDefaultRole: "style",
  selectedAssetId: null,
  focusedCanvasAssetId: null,
  selectedShotIndex: null,
  trace: null,
};

let generationPollTimer = null;

const workflowState = {
  projectId: null,
  nodes: [],
  edges: [],
  viewport: { x: 24, y: 38, zoom: 0.88 },
  selectedId: null,
  runtime: {},
  history: [],
  future: [],
  pointer: null,
  saveTimer: null,
  panMoved: false,
};

const conversationState = {
  prompt: "",
  mode: "video",
  model: "seedance20-mini",
  ratio: "9:16",
  duration: 20,
  resolution: "720p",
  messages: [],
  pending: false,
  activeTemplateId: null,
  activeTemplateCategory: "全部",
  optionAnchor: null,
  draftProjectId: null,
  materialLabels: {},
  assetPicker: null,
  savedTemplates: [],
  savePromptTarget: null,
};

const viralState = {
  templates: [],
  selectedId: null,
  tab: "analysis",
  loading: false,
};

const CONVERSATION_VIDEO_MODELS = [
  {
    id: "seedance20-mini",
    label: "Seedance 2.0 Mini",
    description: "轻量、经济，适合快速出片和批量预览",
    durations: [5, 10, 15, 20, 30],
    ratios: ["9:16", "16:9", "1:1", "4:3", "3:4"],
    resolutions: ["480p", "720p"],
  },
  {
    id: "seedance20-fast",
    label: "Seedance 2.0 Fast",
    description: "速度优先，适合快速验证创意方向",
    durations: [5, 10, 15, 20, 30],
    ratios: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"],
    resolutions: ["480p", "720p", "1080p"],
  },
  {
    id: "seedance20-pro",
    label: "Seedance 2.0 Pro",
    description: "质量更稳定，适合需要细节和主体一致性的成片",
    durations: [5, 10, 15, 20, 30],
    ratios: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"],
    resolutions: ["720p", "1080p"],
  },
  {
    id: "wan30",
    label: "Wan 3.0",
    description: "支持文本、图片、视频和音频参考，长视频能力更强",
    durations: Array.from({ length: 29 }, (_, index) => index + 2),
    ratios: ["9:16", "16:9", "1:1", "4:3", "3:4"],
    resolutions: ["480p", "720p", "1080p"],
  },
];

const CONVERSATION_TEMPLATE_CATEGORIES = ["全部", "产品展示", "效果转化", "口播种草", "场景叙事"];

const CONVERSATION_TEMPLATE_LIBRARY = [
  {
    id: "product-selling-points",
    category: "产品展示",
    name: "商品卖点展示",
    description: "围绕一个核心卖点，用外观、细节和真实使用动作完成商品证明。",
    suitable: "新品发布、商品种草、卖点说明",
    durations: [5, 15, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "核心卖点", required: true },
      { key: "target_audience", label: "目标人群", required: false },
      { key: "use_scene", label: "使用场景", required: false },
    ],
    slots: [
      { label: "图片1", title: "完整商品主图", requirement: "必传", role: "product" },
      { label: "图片2", title: "卖点细节图", requirement: "选填", role: "product" },
    ],
  },
  {
    id: "pain-solution",
    category: "效果转化",
    name: "痛点解决方案",
    description: "先让问题可见，再展示使用过程和前后变化，形成清晰的因果关系。",
    suitable: "清洁、功效、使用效果展示",
    durations: [5, 15, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "解决的痛点", required: true },
      { key: "target_audience", label: "使用对象", required: false },
      { key: "use_scene", label: "使用场景", required: false },
      { key: "call_to_action", label: "行动引导", required: false },
    ],
    slots: [
      { label: "图片1", title: "完整商品图", requirement: "必传", role: "product" },
      { label: "图片2", title: "使用前状态", requirement: "推荐", role: "scene" },
      { label: "图片3", title: "使用后结果", requirement: "推荐", role: "scene" },
    ],
  },
  {
    id: "ugc-seeding",
    category: "口播种草",
    name: "UGC 真实种草",
    description: "以真实生活视角介绍商品，让口播、使用动作和即时反馈交替出现。",
    suitable: "生活好物、达人推荐、真实体验",
    durations: [15, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "种草卖点", required: true },
      { key: "target_audience", label: "人物设定", required: false },
      { key: "use_scene", label: "使用场景", required: false },
      { key: "call_to_action", label: "推荐语或 CTA", required: false },
    ],
    slots: [
      { label: "图片1", title: "完整商品图", requirement: "必传", role: "product" },
      { label: "图片2", title: "人物半身参考", requirement: "推荐", role: "person" },
    ],
  },
  {
    id: "talking-head",
    category: "口播种草",
    name: "真人口播推荐",
    description: "人物面对镜头表达推荐理由，商品特写和真实使用画面进行视觉佐证。",
    suitable: "商品介绍、好物推荐、卖点讲解",
    durations: [15, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "口播要点", required: true },
      { key: "target_audience", label: "目标人群", required: false },
      { key: "call_to_action", label: "行动引导", required: false },
    ],
    slots: [
      { label: "图片1", title: "完整商品图", requirement: "必传", role: "product" },
      { label: "图片2", title: "半身口播人物", requirement: "推荐", role: "person" },
      { label: "音频1", title: "声音参考", requirement: "选填", role: "generated_film" },
    ],
  },
  {
    id: "scene-story",
    category: "场景叙事",
    name: "场景故事短片",
    description: "通过人物、环境和连续动作表达使用场景，让商品自然进入故事。",
    suitable: "品牌叙事、生活方式、场景种草",
    durations: [15, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "核心表达", required: true },
      { key: "target_audience", label: "目标人物", required: false },
      { key: "use_scene", label: "故事场景", required: false },
      { key: "call_to_action", label: "收尾行动", required: false },
    ],
    slots: [
      { label: "图片1", title: "商品主图", requirement: "必传", role: "product" },
      { label: "图片2", title: "人物参考", requirement: "选填", role: "person" },
      { label: "图片3", title: "场景参考", requirement: "推荐", role: "scene" },
    ],
  },
  {
    id: "comparison",
    category: "效果转化",
    name: "前后对比证明",
    description: "保持对象、位置和光线一致，用可控的前后变化证明商品价值。",
    suitable: "效果展示、使用对比、卖点证明",
    durations: [10, 20, 30],
    fields: [
      { key: "product_name", label: "商品名称", required: true },
      { key: "primary_selling_point", label: "希望证明的变化", required: true },
      { key: "target_audience", label: "使用对象", required: false },
      { key: "use_scene", label: "对比场景", required: false },
    ],
    slots: [
      { label: "图片1", title: "完整商品图", requirement: "必传", role: "product" },
      { label: "图片2", title: "对比前状态", requirement: "推荐", role: "scene" },
      { label: "图片3", title: "对比后结果", requirement: "推荐", role: "scene" },
    ],
  },
];

const WORKFLOW_NODE_META = {
  material: { title: "输入素材", icon: "M", accent: "#0f766e", description: "图片、视频与一致性锚点" },
  conditions: { title: "营销条件", icon: "C", accent: "#2563eb", description: "结构化 Brief 与输出规格" },
  narrative: { title: "叙事规划", icon: "N", accent: "#7c3aed", description: "Hook、分镜、时长与提示词" },
  video: { title: "视频生成", icon: "V", accent: "#db2777", description: "Provider 提交与结果回存" },
  evaluation: { title: "一致性检查", icon: "Q", accent: "#ea580c", description: "条件、时长与资产定位" },
  delivery: { title: "结果交付", icon: "O", accent: "#16a34a", description: "生成成片与任务证据" },
  prompt: { title: "文本提示", icon: "T", accent: "#2563eb", description: "补充创作方向与约束" },
};

const WORKFLOW_DEFAULT_NODES = [
  { id: "workflow-material", kind: "material", x: 40, y: 100 },
  { id: "workflow-conditions", kind: "conditions", x: 360, y: 100 },
  { id: "workflow-narrative", kind: "narrative", x: 680, y: 100 },
  { id: "workflow-video", kind: "video", x: 1000, y: 100 },
  { id: "workflow-evaluation", kind: "evaluation", x: 680, y: 390 },
  { id: "workflow-delivery", kind: "delivery", x: 1000, y: 390 },
];

const WORKFLOW_DEFAULT_EDGES = [
  { id: "wf-edge-material-conditions", source: "workflow-material", target: "workflow-conditions" },
  { id: "wf-edge-conditions-narrative", source: "workflow-conditions", target: "workflow-narrative" },
  { id: "wf-edge-narrative-video", source: "workflow-narrative", target: "workflow-video" },
  { id: "wf-edge-conditions-evaluation", source: "workflow-conditions", target: "workflow-evaluation" },
  { id: "wf-edge-narrative-evaluation", source: "workflow-narrative", target: "workflow-evaluation" },
  { id: "wf-edge-video-delivery", source: "workflow-video", target: "workflow-delivery" },
  { id: "wf-edge-evaluation-delivery", source: "workflow-evaluation", target: "workflow-delivery" },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body instanceof FormData ? options.headers : { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const detail = typeof body === "object" ? body.detail : body;
    throw new Error(Array.isArray(detail) ? detail.map(item => item.msg).join("；") : detail || "请求失败");
  }
  return body;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function toast(message, type = "success") {
  const node = $("#toast");
  node.textContent = message;
  node.className = `toast show${type === "error" ? " error" : ""}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.className = "toast"; }, 2600);
}

function formatDate(value) {
  if (!value) return "刚刚";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "刚刚";
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function statusClass(status) {
  if (["planned", "ready", "succeeded"].includes(status)) return "success";
  if (["review", "draft", "pending", "queued", "running", "cancelled"].includes(status)) return "warning";
  if (["blocked", "failed", "expired"].includes(status)) return "danger";
  return "neutral";
}

function statusLabel(status) {
  return ({
    draft: "简报中",
    planned: "已规划",
    ready: "可生成",
    review: "待调整",
    blocked: "有阻断项",
    provider_not_configured: "Provider 未配置",
    pending: "待提交",
    queued: "已排队",
    running: "生成中",
    succeeded: "生成成功",
    failed: "失败",
    cancelled: "已取消",
    expired: "已过期",
  }[status] || String(status || "未检查"));
}

function stopGenerationPolling() {
  if (generationPollTimer) clearTimeout(generationPollTimer);
  generationPollTimer = null;
}

function setBusy(button, busy, label = "处理中…") {
  if (!button) return;
  if (busy) {
    button.dataset.original = button.textContent;
    button.disabled = true;
    button.textContent = label;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.original || button.textContent;
  }
}

async function loadProjects() {
  state.projects = await api("/api/projects");
  renderProjectList();
  const currentId = state.project?.id;
  if (currentId && state.projects.some(item => item.id === currentId)) {
    state.project = await api(`/api/projects/${currentId}`);
    showWorkspace();
    populateBrief();
    renderProject();
    return;
  }
  state.project = null;
  showEmpty();
  setSidebarCollapsed(false);
}

function renderProjectList() {
  const root = $("#project-list");
  const query = state.projectQuery.trim().toLowerCase();
  const projects = state.projects.filter(project =>
    !query || `${project.title || ""} ${project.product_name || ""} ${project.marketing_goal || ""}`.toLowerCase().includes(query)
  );
  if (!projects.length) {
    root.innerHTML = `<div class="project-empty">${query ? "没有匹配的项目" : "还没有创作项目"}</div>`;
    return;
  }
  root.innerHTML = projects.map(project => `
    <button class="project-task ${state.project?.id === project.id ? "active" : ""}" data-project-id="${project.id}" type="button" aria-label="${escapeHtml(project.title)}">
      <span class="project-cover">REEL</span>
      <span class="project-task-copy">
        <span class="project-task-title"><b title="${escapeHtml(project.title)}">${escapeHtml(project.title)}</b><span class="project-task-status" title="${statusLabel(project.status)}"></span></span>
        <small>${statusLabel(project.status)}</small>
      </span>
      <span class="project-task-more" aria-hidden="true">•••</span>
    </button>
  `).join("");
  $$("[data-project-id]", root).forEach(button => button.addEventListener("click", () => selectProject(button.dataset.projectId)));
}

async function selectProject(projectId) {
  try {
    stopGenerationPolling();
    state.project = await api(`/api/projects/${projectId}`);
    state.view = "chat";
    state.railView = "new";
    state.selectedShotIndex = null;
    conversationState.messages = conversationLoadMessages(state.project);
    conversationState.ratio = state.project.aspect_ratio || conversationState.ratio;
    conversationState.duration = Number(state.project.duration_seconds || conversationState.duration);
    conversationState.resolution = state.project.latest_task?.video_resolution || conversationState.resolution;
    conversationEnsureModelValues();
    conversationRewritePromptParameters();
    populateBrief();
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  }
}

function setSidebarCollapsed(collapsed) {
  $("#generate-history-sidebar")?.classList.toggle("collapsed", collapsed);
}

function setNavigationActive(menu) {
  $$("[data-nav-menu]", $(".main-navigation-rail")).forEach(button => {
    const active = button.dataset.navMenu === menu;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function setAccountMenuOpen(open) {
  $("#rail-account-menu")?.classList.toggle("hidden", !open);
  $("#account-menu-btn")?.setAttribute("aria-expanded", String(open));
}

function showEmpty() {
  $("#empty-state").classList.remove("hidden");
  $("#workspace").classList.add("hidden");
  $("#conversation-workspace")?.classList.add("hidden");
  $("#viral-workspace")?.classList.add("hidden");
  if ($("#top-project-name")) $("#top-project-name").textContent = "新项目";
  state.railView = "new";
  state.selectedShotIndex = null;
  setNavigationActive("generate");
  renderProjectList();
  renderInspector();
  renderCreateWorkbench();
  renderCreateAssets();
  renderConversationLanding();
}

function showLanding() {
  stopGenerationPolling();
  setAccountMenuOpen(false);
  state.project = null;
  state.view = "home";
  state.railView = "new";
  conversationState.messages = [];
  showEmpty();
  setSidebarCollapsed(false);
}

function showWorkspace() {
  $("#empty-state").classList.add("hidden");
  $("#conversation-workspace")?.classList.add("hidden");
  $("#viral-workspace")?.classList.add("hidden");
  $("#workspace").classList.remove("hidden");
}

function renderStandaloneAssetLibrary() {
  state.project = null;
  state.view = "assets";
  state.railView = "assets";
  $("#conversation-workspace")?.classList.add("hidden");
  $("#viral-workspace")?.classList.add("hidden");
  showWorkspace();
  $("#top-project-name").textContent = "素材资产";
  $("#project-title").textContent = "素材资产";
  $("#project-summary").textContent = "跨项目复用的文件事实、媒体事实与项目引用";
  const projectStatus = $("#project-status");
  projectStatus.textContent = "全局资产库";
  projectStatus.className = "status-pill neutral";
  $("#project-updated").textContent = "不随单个项目删除";
  $("#status-spec").textContent = "文件 / 媒体事实";
  $("#status-version").textContent = `${state.availableAssets.length} 项资产`;
  $("#status-completeness").textContent = "—";
  $("#status-completeness").className = "";
  $("#status-consistency").textContent = "项目隔离";
  $("#status-consistency").className = "";
  $$(".view-panel").forEach(panel => panel.classList.add("hidden"));
  $("#view-assets")?.classList.remove("hidden");
  setNavigationActive("assets");
  renderAssets();
  renderInspector();
}

function navigate(view) {
  if (!state.project) {
    if (view === "assets") {
      renderStandaloneAssetLibrary();
      return;
    }
    showLanding();
    $("#home-idea")?.focus();
    toast("先描述创作目标并创建项目，再进入对应工作区");
    return;
  }
  state.view = view;
  if (view === "plan" || view === "review") state.railView = "plan";
  if (view === "assets") state.railView = "assets";
  renderProject();
}

function workflowNodeMeta(node) {
  return WORKFLOW_NODE_META[node.kind] || WORKFLOW_NODE_META.prompt;
}

function workflowCreateDefaultGraph() {
  return {
    nodes: WORKFLOW_DEFAULT_NODES.map(item => ({
      ...item,
      title: WORKFLOW_NODE_META[item.kind].title,
      config: {},
    })),
    edges: WORKFLOW_DEFAULT_EDGES.map(item => ({ ...item })),
    viewport: { x: 24, y: 38, zoom: 0.88 },
  };
}

function workflowStorageKey() {
  return state.project?.id ? `reel-director-workflow:${state.project.id}` : "";
}

function workflowClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function workflowLoadGraph() {
  const defaults = workflowCreateDefaultGraph();
  workflowState.nodes = defaults.nodes;
  workflowState.edges = defaults.edges;
  workflowState.viewport = defaults.viewport;
  workflowState.selectedId = null;
  workflowState.history = [];
  workflowState.future = [];
  workflowState.runtime = {};
  const key = workflowStorageKey();
  if (!key || typeof localStorage === "undefined") return;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (!saved?.nodes?.length) return;
    const allowedKinds = new Set(Object.keys(WORKFLOW_NODE_META));
    const savedNodes = saved.nodes
      .filter(node => node?.id && allowedKinds.has(node.kind))
      .map(node => ({
        id: String(node.id),
        kind: node.kind,
        title: String(node.title || WORKFLOW_NODE_META[node.kind].title),
        x: Number(node.x) || 0,
        y: Number(node.y) || 0,
        config: node.config && typeof node.config === "object" ? node.config : {},
      }));
    const savedIds = new Set(savedNodes.map(node => node.id));
    defaults.nodes.forEach(node => {
      if (!savedIds.has(node.id)) savedNodes.push(node);
    });
    workflowState.nodes = savedNodes;
    const ids = new Set(savedNodes.map(node => node.id));
    workflowState.edges = Array.isArray(saved.edges)
      ? saved.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)).map(edge => ({ ...edge }))
      : defaults.edges;
    if (saved.viewport && [saved.viewport.x, saved.viewport.y, saved.viewport.zoom].every(Number.isFinite)) {
      workflowState.viewport = {
        x: Number(saved.viewport.x),
        y: Number(saved.viewport.y),
        zoom: Math.max(.32, Math.min(1.6, Number(saved.viewport.zoom))),
      };
    }
  } catch {
    localStorage.removeItem(key);
  }
}

function workflowPersistGraph({ announce = true } = {}) {
  const key = workflowStorageKey();
  if (!key || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify({
      nodes: workflowState.nodes,
      edges: workflowState.edges,
      viewport: workflowState.viewport,
    }));
    if (announce) {
      const status = $("#workflow-save-state");
      if (status) status.textContent = "保存中";
      clearTimeout(workflowState.saveTimer);
      workflowState.saveTimer = setTimeout(() => {
        if (status) status.textContent = "已保存";
      }, 350);
    }
  } catch {
    if (announce) toast("画布布局无法写入本地存储", "error");
  }
}

function workflowPushHistory() {
  workflowState.history.push(workflowClone({
    nodes: workflowState.nodes,
    edges: workflowState.edges,
    viewport: workflowState.viewport,
  }));
  if (workflowState.history.length > 50) workflowState.history.shift();
  workflowState.future = [];
  workflowSyncHistoryButtons();
}

function workflowSyncHistoryButtons() {
  const undo = $("#workflow-undo");
  const redo = $("#workflow-redo");
  if (undo) undo.disabled = !workflowState.history.length;
  if (redo) redo.disabled = !workflowState.future.length;
}

function workflowRestoreSnapshot(snapshot) {
  workflowState.nodes = workflowClone(snapshot.nodes);
  workflowState.edges = workflowClone(snapshot.edges);
  workflowState.viewport = workflowClone(snapshot.viewport);
  workflowState.selectedId = null;
  workflowPersistGraph();
  workflowRenderCanvas();
}

function workflowUndo() {
  const snapshot = workflowState.history.pop();
  if (!snapshot) return;
  workflowState.future.push(workflowClone({
    nodes: workflowState.nodes,
    edges: workflowState.edges,
    viewport: workflowState.viewport,
  }));
  workflowRestoreSnapshot(snapshot);
  workflowSyncHistoryButtons();
}

function workflowRedo() {
  const snapshot = workflowState.future.pop();
  if (!snapshot) return;
  workflowState.history.push(workflowClone({
    nodes: workflowState.nodes,
    edges: workflowState.edges,
    viewport: workflowState.viewport,
  }));
  workflowRestoreSnapshot(snapshot);
  workflowSyncHistoryButtons();
}

function workflowProjectReady() {
  return Boolean(state.project);
}

function workflowEnsureGraph() {
  if (!workflowProjectReady()) return false;
  if (workflowState.projectId !== state.project.id) {
    workflowState.projectId = state.project.id;
    workflowLoadGraph();
    const name = $("#workflow-name");
    if (name) name.value = `${state.project.title || "项目"} · 工作流`;
  }
  return true;
}

function workflowNodeStatus(node) {
  const runtime = workflowState.runtime[node.id];
  if (runtime) return { key: runtime, label: statusLabel(runtime) };
  if (node.kind === "material") {
    const count = state.project?.assets?.length || 0;
    return count ? { key: "succeeded", label: `${count} 项素材` } : { key: "idle", label: "等待素材" };
  }
  if (node.kind === "conditions") {
    const missing = state.project?.missing_conditions?.length || 0;
    return missing ? { key: "failed", label: `缺少 ${missing} 项` } : { key: "succeeded", label: "条件完整" };
  }
  if (node.kind === "narrative") {
    const plan = canvasPlan();
    return plan
      ? { key: "succeeded", label: `${plan.shots?.length || 0} 个镜头` }
      : { key: "idle", label: "等待规划" };
  }
  if (node.kind === "video") {
    const task = state.project?.latest_task;
    const provider = state.project?.provider || {};
    if (task) return { key: task.status, label: statusLabel(task.status) };
    return provider.configured
      ? { key: "idle", label: "Provider 已配置" }
      : { key: "failed", label: "Provider 未配置" };
  }
  if (node.kind === "evaluation") {
    const evaluation = state.project?.evaluation;
    if (!evaluation) return { key: "idle", label: "等待检查" };
    return {
      key: evaluation.scores?.verdict === "blocked" ? "failed" : "succeeded",
      label: `${evaluation.scores?.score ?? "--"} / 100`,
    };
  }
  if (node.kind === "delivery") {
    const task = state.project?.latest_task;
    return task?.status === "succeeded" && task.output_url
      ? { key: "succeeded", label: "成片可交付" }
      : { key: "idle", label: "等待生成结果" };
  }
  return { key: node.config?.text ? "succeeded" : "idle", label: node.config?.text ? "已填写" : "未填写" };
}

function workflowNodeBodyMarkup(node) {
  if (node.kind === "material") {
    const assets = state.project?.assets || [];
    return `
      <div class="workflow-node-media-strip">
        ${assets.slice(0, 4).map(asset => asset.asset_type === "image"
          ? `<img src="${escapeHtml(asset.file_url)}" alt="${escapeHtml(canvasAssetName(asset))}">`
          : `<span>${asset.asset_type === "video" ? "▶" : "◇"}</span>`).join("") || "<span>M</span>"}
      </div>
      <p>${assets.length ? `引用 ${assets.length} 项项目素材，锁定 ${assets.filter(asset => asset.is_locked).length} 项一致性锚点。` : "等待引用商品、人物、场景或风格素材。"}</p>
    `;
  }
  if (node.kind === "conditions") {
    return `
      <p>${escapeHtml(state.project?.product_name || "未填写产品")} · ${escapeHtml(state.project?.audience || "未填写受众")}</p>
      <div class="workflow-node-summary">
        <span>${escapeHtml(state.project?.duration_seconds || "--")} 秒</span>
        <span>${escapeHtml(state.project?.aspect_ratio || "--")}</span>
        <span>${escapeHtml(state.project?.platform || "平台待定")}</span>
      </div>
    `;
  }
  if (node.kind === "narrative") {
    const plan = canvasPlan();
    return `
      <p>${escapeHtml(plan?.hook || "根据营销条件生成开场钩子、分镜与镜头提示词。")}</p>
      <div class="workflow-node-summary">
        <span class="${plan ? "success" : "warning"}">${plan ? `${plan.shots?.length || 0} 个镜头` : "等待生成"}</span>
        <span>${escapeHtml(plan?.narrative_arc || "Hook → Value → CTA")}</span>
      </div>
    `;
  }
  if (node.kind === "video") {
    const provider = state.project?.provider || {};
    const task = state.project?.latest_task;
    return `
      <p>${escapeHtml(task?.error_message || provider.message || "检查通过后提交视频生成任务。")}</p>
      <div class="workflow-node-summary">
        <span>${escapeHtml(provider.model || "未选择模型")}</span>
        <span class="${provider.configured ? "success" : "warning"}">${provider.configured ? "已配置" : "未配置 Provider"}</span>
      </div>
    `;
  }
  if (node.kind === "evaluation") {
    const evaluation = state.project?.evaluation;
    return `
      <p>${escapeHtml(evaluation?.scores?.summary || "检查条件完整度、叙事结构、镜头时长、资产锚定和约束冲突。")}</p>
      <div class="workflow-node-summary">
        <span class="${evaluation ? "success" : "warning"}">${escapeHtml(evaluation ? `${evaluation.scores?.score ?? "--"} / 100` : "实时预检查")}</span>
        <span>${escapeHtml(evaluation?.scores?.verdict ? statusLabel(evaluation.scores.verdict) : "未保存检查")}</span>
      </div>
    `;
  }
  if (node.kind === "delivery") {
    const task = state.project?.latest_task;
    return `
      <p>${task?.output_url ? "生成结果已回存为全局资产，可进入项目引用和后续复核。" : "等待视频生成完成后回存资产库并形成交付结果。"}</p>
      <div class="workflow-node-summary">
        <span class="${task?.status === "succeeded" ? "success" : "warning"}">${escapeHtml(task ? statusLabel(task.status) : "等待生成")}</span>
        <span>${escapeHtml(state.project?.assets?.filter(asset => asset.source === "generated").length || 0)} 项生成资产</span>
      </div>
    `;
  }
  return `<p>${escapeHtml(node.config?.text || "点击节点后，在右侧属性面板补充提示词或约束。")}</p>`;
}

function workflowRenderNodes() {
  const root = $("#workflow-node-layer");
  if (!root) return;
  root.innerHTML = workflowState.nodes.map(node => {
    const meta = workflowNodeMeta(node);
    const status = workflowNodeStatus(node);
    return `
      <article class="workflow-node status-${escapeHtml(status.key)} ${workflowState.selectedId === node.id ? "selected" : ""}" data-workflow-node-id="${escapeHtml(node.id)}" style="left:${node.x}px;top:${node.y}px;--node-accent:${escapeHtml(meta.accent)}">
        ${node.kind !== "material" ? `<button class="workflow-port workflow-port-in" type="button" data-workflow-port-in="${escapeHtml(node.id)}" aria-label="连接到${escapeHtml(node.title)}"></button>` : ""}
        <header class="workflow-node-head" data-workflow-node-drag="${escapeHtml(node.id)}">
          <span class="workflow-node-kind">${escapeHtml(meta.icon)}</span>
          <span class="workflow-node-head-copy"><strong>${escapeHtml(node.title || meta.title)}</strong><small>${escapeHtml(status.label)}</small></span>
          <button class="workflow-node-run" type="button" data-workflow-run-node="${escapeHtml(node.id)}" title="运行当前节点">▶</button>
        </header>
        <div class="workflow-node-body">
          ${workflowNodeBodyMarkup(node)}
          ${status.key === "running" ? `<div class="workflow-node-progress"><i></i></div>` : ""}
        </div>
        ${node.kind !== "delivery" ? `<button class="workflow-port workflow-port-out" type="button" data-workflow-port-out="${escapeHtml(node.id)}" aria-label="从${escapeHtml(node.title)}连线"></button>` : ""}
      </article>
    `;
  }).join("");
}

function workflowNodePoint(node, side = "out") {
  return {
    x: node.x + (side === "out" ? 264 : 0),
    y: node.y + 24,
  };
}

function workflowEdgePath(source, target) {
  const start = workflowNodePoint(source, "out");
  const end = workflowNodePoint(target, "in");
  const bend = Math.max(65, Math.abs(end.x - start.x) * .42);
  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

function workflowRenderEdges() {
  const root = $("#workflow-edge-layer");
  if (!root) return;
  const nodeMap = new Map(workflowState.nodes.map(node => [node.id, node]));
  root.setAttribute("viewBox", "0 0 4000 2400");
  root.innerHTML = `
    <defs>
      <marker id="workflow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#93a2b5"></path>
      </marker>
    </defs>
    ${workflowState.edges.map(edge => {
      const source = nodeMap.get(edge.source);
      const target = nodeMap.get(edge.target);
      if (!source || !target) return "";
      return `<path class="workflow-edge" data-workflow-edge="${escapeHtml(edge.id)}" d="${workflowEdgePath(source, target)}" marker-end="url(#workflow-arrow)"></path>`;
    }).join("")}
    <path id="workflow-temp-edge" class="workflow-temp-edge" d=""></path>
  `;
}

function workflowBounds() {
  const nodeWidth = 264;
  const minX = Math.min(...workflowState.nodes.map(node => node.x), 0);
  const minY = Math.min(...workflowState.nodes.map(node => node.y), 0);
  const maxX = Math.max(...workflowState.nodes.map(node => node.x + nodeWidth), nodeWidth);
  const maxY = Math.max(...workflowState.nodes.map(node => node.y + 180), 180);
  return { minX, minY, maxX, maxY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

function workflowRenderMiniMap() {
  const root = $("#workflow-mini-map");
  if (!root) return;
  const bounds = workflowBounds();
  const viewWidth = 176;
  const viewHeight = 106;
  const padding = 10;
  const scale = Math.min((viewWidth - padding * 2) / bounds.width, (viewHeight - padding * 2) / bounds.height);
  const offsetX = padding - bounds.minX * scale;
  const offsetY = padding - bounds.minY * scale;
  const mapX = x => offsetX + x * scale;
  const mapY = y => offsetY + y * scale;
  const nodeMap = new Map(workflowState.nodes.map(node => [node.id, node]));
  const stage = $("#workflow-stage");
  const viewportLeft = (-workflowState.viewport.x / workflowState.viewport.zoom - bounds.minX) * scale + padding;
  const viewportTop = (-workflowState.viewport.y / workflowState.viewport.zoom - bounds.minY) * scale + padding;
  const viewportWidth = Math.max(20, (stage?.clientWidth || 600) / workflowState.viewport.zoom * scale);
  const viewportHeight = Math.max(16, (stage?.clientHeight || 500) / workflowState.viewport.zoom * scale);
  root.innerHTML = `
    <svg viewBox="0 0 ${viewWidth} ${viewHeight}" aria-hidden="true">
      ${workflowState.edges.map(edge => {
        const source = nodeMap.get(edge.source);
        const target = nodeMap.get(edge.target);
        if (!source || !target) return "";
        return `<path class="workflow-mini-map-edge" d="M ${mapX(source.x + 264)} ${mapY(source.y + 24)} L ${mapX(target.x)} ${mapY(target.y + 24)}"></path>`;
      }).join("")}
      ${workflowState.nodes.map(node => `<rect class="workflow-mini-map-node" x="${mapX(node.x)}" y="${mapY(node.y)}" width="${Math.max(8, 264 * scale)}" height="${Math.max(6, 120 * scale)}" rx="2" fill="${escapeHtml(workflowNodeMeta(node).accent)}"></rect>`).join("")}
      <rect class="workflow-mini-map-viewport" x="${viewportLeft}" y="${viewportTop}" width="${viewportWidth}" height="${viewportHeight}" rx="3"></rect>
    </svg>
  `;
}

function workflowApplyViewport() {
  const transform = `translate(${workflowState.viewport.x}px, ${workflowState.viewport.y}px) scale(${workflowState.viewport.zoom})`;
  const nodeLayer = $("#workflow-node-layer");
  const edgeLayer = $("#workflow-edge-layer");
  const background = $(".workflow-stage-background");
  if (nodeLayer) nodeLayer.style.transform = transform;
  if (edgeLayer) edgeLayer.style.transform = transform;
  if (background) {
    background.style.backgroundPosition = `${workflowState.viewport.x}px ${workflowState.viewport.y}px`;
    background.style.backgroundSize = `${20 * workflowState.viewport.zoom}px ${20 * workflowState.viewport.zoom}px`;
  }
  const zoomLabel = $("#workflow-zoom-label");
  if (zoomLabel) zoomLabel.textContent = `${Math.round(workflowState.viewport.zoom * 100)}%`;
}

function workflowShotSummaryMarkup() {
  const plan = canvasPlan();
  if (!plan?.shots?.length) return `<div class="workflow-inspector-note">尚未生成分镜。运行规划节点后，镜头会写入当前项目的叙事方案。</div>`;
  return `
    <div class="workflow-inspector-info">
      ${plan.shots.map(shot => `<div><span>镜头 ${String(shot.index).padStart(2, "0")}</span><b title="${escapeHtml(shot.title || "")}">${escapeHtml(shot.title || "未命名镜头")} · ${canvasSeconds(shot.duration_seconds)}s</b></div>`).join("")}
    </div>
  `;
}

function workflowInspectorMarkup(node) {
  const meta = workflowNodeMeta(node);
  const status = workflowNodeStatus(node);
  const provider = state.project?.provider || {};
  const task = state.project?.latest_task;
  const evaluation = state.project?.evaluation;
  let detail = "";
  if (node.kind === "material") {
    detail = `
      <section class="workflow-inspector-section"><header><b>项目素材</b><small>${state.project.assets?.length || 0} 项</small></header>
        <div class="workflow-inspector-info">
          ${(state.project.assets || []).map(asset => `<div><span>${escapeHtml(CANVAS_ASSET_ROLES[asset.role] || asset.role || "参考")}</span><b title="${escapeHtml(canvasAssetName(asset))}">${escapeHtml(canvasAssetName(asset))}${asset.is_locked ? " · 已锁定" : ""}</b></div>`).join("") || `<div><span>状态</span><b>尚未引用素材</b></div>`}
        </div>
      </section>`;
  } else if (node.kind === "conditions") {
    detail = `
      <section class="workflow-inspector-section"><header><b>结构化 Brief</b><small>${state.project.missing_conditions?.length ? `缺少 ${state.project.missing_conditions.length} 项` : "完整"}</small></header>
        <div class="workflow-inspector-info">
          <div><span>产品</span><b>${escapeHtml(state.project.product_name || "未填写")}</b></div>
          <div><span>目标</span><b>${escapeHtml(state.project.marketing_goal || "未填写")}</b></div>
          <div><span>受众</span><b>${escapeHtml(state.project.audience || "未填写")}</b></div>
          <div><span>平台</span><b>${escapeHtml(state.project.platform || "未填写")}</b></div>
          <div><span>规格</span><b>${escapeHtml(state.project.duration_seconds)} 秒 · ${escapeHtml(state.project.aspect_ratio)}</b></div>
        </div>
      </section>`;
  } else if (node.kind === "narrative") {
    detail = `
      <section class="workflow-inspector-section"><header><b>叙事与分镜</b><small>${canvasPlan()?.shots?.length || 0} 个镜头</small></header>
        ${canvasPlan() ? `<label class="workflow-inspector-field">叙事 Hook<textarea data-workflow-hook rows="4">${escapeHtml(canvasPlan().hook || "")}</textarea></label><button class="workflow-starter" type="button" data-workflow-save-hook>保存 Hook</button>` : ""}
        ${workflowShotSummaryMarkup()}
      </section>`;
  } else if (node.kind === "video") {
    detail = `
      <section class="workflow-inspector-section"><header><b>生成状态</b><small>${escapeHtml(provider.configured ? "已配置" : "未配置")}</small></header>
        <div class="workflow-inspector-info">
          <div><span>Provider</span><b>${escapeHtml(provider.name || "未配置")}</b></div>
          <div><span>模型</span><b>${escapeHtml(provider.model || "未选择")}</b></div>
          <div><span>任务</span><b>${escapeHtml(task?.id || "尚未提交")}</b></div>
          <div><span>状态</span><b>${escapeHtml(task?.error_message || provider.message || "等待生成")}</b></div>
        </div>
      </section>`;
  } else if (node.kind === "evaluation") {
    detail = `
      <section class="workflow-inspector-section"><header><b>规则检查</b><small>${escapeHtml(evaluation?.scores?.verdict ? statusLabel(evaluation.scores.verdict) : "未运行")}</small></header>
        <div class="workflow-inspector-info">
          <div><span>分数</span><b>${escapeHtml(evaluation?.scores?.score ?? "--")} / 100</b></div>
          <div><span>阻断</span><b>${(evaluation?.checks || []).filter(check => check.status === "fail").length}</b></div>
          <div><span>待确认</span><b>${(evaluation?.checks || []).filter(check => check.status === "warn").length}</b></div>
          <div><span>结论</span><b>${escapeHtml(evaluation?.scores?.summary || "等待运行一致性检查")}</b></div>
        </div>
      </section>`;
  } else if (node.kind === "delivery") {
    detail = `
      <section class="workflow-inspector-section"><header><b>结果交付</b><small>${task?.output_url ? "已回存" : "等待结果"}</small></header>
        <div class="workflow-inspector-info">
          <div><span>任务 ID</span><b>${escapeHtml(task?.id || "尚未生成")}</b></div>
          <div><span>输出</span><b>${task?.output_url ? `<a href="${escapeHtml(task.output_url)}" target="_blank" rel="noopener">打开生成视频</a>` : "暂无结果"}</b></div>
        </div>
      </section>`;
  } else {
    detail = `<label class="workflow-inspector-field">提示词与约束<textarea data-workflow-prompt rows="7">${escapeHtml(node.config?.text || "")}</textarea></label>`;
  }
  return `
    <section class="workflow-inspector-section">
      <label class="workflow-inspector-field">节点名称<input data-workflow-title value="${escapeHtml(node.title || meta.title)}" maxlength="60"></label>
      <div class="workflow-inspector-note">${escapeHtml(meta.description)}。当前状态：${escapeHtml(status.label)}。</div>
    </section>
    ${detail}
    <div class="workflow-inspector-actions">
      <button class="primary" type="button" data-workflow-run-node="${escapeHtml(node.id)}">运行当前节点</button>
      <button type="button" data-workflow-delete-node="${escapeHtml(node.id)}" class="danger">删除节点</button>
    </div>
  `;
}

function workflowRenderInspector() {
  const title = $("#workflow-inspector-title");
  const body = $("#workflow-inspector-body");
  if (!title || !body) return;
  const node = workflowState.nodes.find(item => item.id === workflowState.selectedId);
  if (!node) {
    title.textContent = "选择一个节点";
    body.innerHTML = `<div class="workflow-inspector-empty">从画布中选择节点，查看输入、输出、状态与可执行操作。</div>`;
    return;
  }
  title.textContent = node.title || workflowNodeMeta(node).title;
  body.innerHTML = workflowInspectorMarkup(node);
}

function workflowRenderCanvas() {
  if (!workflowEnsureGraph()) return;
  workflowRenderNodes();
  workflowRenderEdges();
  workflowRenderMiniMap();
  workflowApplyViewport();
  workflowRenderInspector();
  workflowSyncHistoryButtons();
}

function workflowSelectNode(nodeId) {
  workflowState.selectedId = workflowState.nodes.some(node => node.id === nodeId) ? nodeId : null;
  $$(".workflow-node", $("#workflow-node-layer")).forEach(node => {
    node.classList.toggle("selected", node.dataset.workflowNodeId === workflowState.selectedId);
  });
  workflowRenderInspector();
}

function workflowFitView() {
  const stage = $("#workflow-stage");
  if (!stage || !workflowState.nodes.length) return;
  const bounds = workflowBounds();
  const width = Math.max(1, stage.clientWidth - 72);
  const height = Math.max(1, stage.clientHeight - 72);
  const zoom = Math.max(.32, Math.min(1, Math.min(width / bounds.width, height / bounds.height)));
  workflowState.viewport = {
    zoom,
    x: (stage.clientWidth - bounds.width * zoom) / 2 - bounds.minX * zoom,
    y: (stage.clientHeight - bounds.height * zoom) / 2 - bounds.minY * zoom,
  };
  workflowApplyViewport();
  workflowRenderMiniMap();
  workflowPersistGraph();
}

function workflowZoomAt(factor, clientX, clientY) {
  const stage = $("#workflow-stage");
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  const pointX = clientX == null ? rect.width / 2 : clientX - rect.left;
  const pointY = clientY == null ? rect.height / 2 : clientY - rect.top;
  const current = workflowState.viewport.zoom;
  const next = Math.max(.32, Math.min(1.7, current * factor));
  const worldX = (pointX - workflowState.viewport.x) / current;
  const worldY = (pointY - workflowState.viewport.y) / current;
  workflowState.viewport = {
    zoom: next,
    x: pointX - worldX * next,
    y: pointY - worldY * next,
  };
  workflowApplyViewport();
  workflowRenderMiniMap();
  workflowPersistGraph();
}

function workflowClientToStage(clientX, clientY) {
  const stage = $("#workflow-stage");
  const rect = stage.getBoundingClientRect();
  return {
    x: (clientX - rect.left - workflowState.viewport.x) / workflowState.viewport.zoom,
    y: (clientY - rect.top - workflowState.viewport.y) / workflowState.viewport.zoom,
  };
}

function workflowAddNode(kind, point = null) {
  if (!WORKFLOW_NODE_META[kind]) return;
  workflowPushHistory();
  const stage = $("#workflow-stage");
  const center = point || workflowClientToStage(
    stage.getBoundingClientRect().left + stage.clientWidth / 2,
    stage.getBoundingClientRect().top + stage.clientHeight / 2,
  );
  const id = `${kind}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
  workflowState.nodes.push({
    id,
    kind,
    title: WORKFLOW_NODE_META[kind].title,
    x: Math.round((center.x - 132) / 16) * 16,
    y: Math.round((center.y - 70) / 16) * 16,
    config: {},
  });
  workflowState.selectedId = id;
  workflowPersistGraph();
  workflowRenderCanvas();
}

function workflowDeleteNode(nodeId) {
  const node = workflowState.nodes.find(item => item.id === nodeId);
  if (!node) return;
  workflowPushHistory();
  workflowState.nodes = workflowState.nodes.filter(item => item.id !== nodeId);
  workflowState.edges = workflowState.edges.filter(edge => edge.source !== nodeId && edge.target !== nodeId);
  workflowState.selectedId = null;
  workflowPersistGraph();
  workflowRenderCanvas();
  toast(`${node.title || workflowNodeMeta(node).title}已从画布删除`);
}

function workflowCanConnect(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return false;
  if (workflowState.edges.some(edge => edge.source === sourceId && edge.target === targetId)) return false;
  const children = new Map();
  workflowState.edges.forEach(edge => {
    if (!children.has(edge.source)) children.set(edge.source, []);
    children.get(edge.source).push(edge.target);
  });
  const stack = [targetId];
  const seen = new Set();
  while (stack.length) {
    const current = stack.pop();
    if (current === sourceId) return false;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(children.get(current) || []));
  }
  return true;
}

function workflowCreateConnection(sourceId, targetId) {
  if (!workflowCanConnect(sourceId, targetId)) {
    toast("不能连接相同节点、重复路径或形成循环", "error");
    return;
  }
  workflowPushHistory();
  workflowState.edges.push({
    id: `wf-edge-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
    source: sourceId,
    target: targetId,
  });
  workflowPersistGraph();
  workflowRenderCanvas();
}

function workflowAutoLayout() {
  workflowPushHistory();
  const defaultPositions = new Map(WORKFLOW_DEFAULT_NODES.map(node => [node.id, node]));
  let nextCustomIndex = 0;
  workflowState.nodes.forEach(node => {
    const preset = defaultPositions.get(node.id);
    if (preset) {
      node.x = preset.x;
      node.y = preset.y;
    } else {
      node.x = 40 + (nextCustomIndex % 3) * 320;
      node.y = 660 + Math.floor(nextCustomIndex / 3) * 230;
      nextCustomIndex += 1;
    }
  });
  workflowState.viewport = { x: 24, y: 28, zoom: .88 };
  workflowPersistGraph();
  workflowRenderCanvas();
  workflowFitView();
  toast("工作流已自动整理");
}

function workflowExport() {
  const payload = {
    version: 1,
    project_id: state.project?.id || "",
    name: $("#workflow-name")?.value || "营销短视频工作流",
    nodes: workflowState.nodes,
    edges: workflowState.edges,
    viewport: workflowState.viewport,
    exported_at: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${(state.project?.title || "workflow").replace(/[\\/:*?"<>|]/g, "-")}-workflow.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

async function workflowSaveHook() {
  const hook = $("[data-workflow-hook]")?.value.trim() || "";
  const base = canvasPlan();
  if (!base || !hook) {
    toast("请先生成叙事方案并填写 Hook", "error");
    return;
  }
  try {
    await api(`/api/projects/${state.project.id}/plan`, {
      method: "PATCH",
      body: JSON.stringify({
        title: base.title,
        summary: base.summary || "",
        hook,
        shots: base.shots,
      }),
    });
    state.project = await api(`/api/projects/${state.project.id}`);
    toast("叙事 Hook 已更新");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function workflowRunNode(nodeId) {
  const node = workflowState.nodes.find(item => item.id === nodeId);
  if (!node) return;
  if (node.kind === "material") {
    navigate("assets");
    return;
  }
  if (node.kind === "conditions") {
    navigate("brief");
    return;
  }
  if (node.kind === "narrative") {
    workflowState.runtime[node.id] = "running";
    workflowRenderCanvas();
    await createPlan();
    delete workflowState.runtime[node.id];
    workflowRenderCanvas();
    return;
  }
  if (node.kind === "evaluation") {
    workflowState.runtime[node.id] = "running";
    workflowRenderCanvas();
    await runEvaluation();
    delete workflowState.runtime[node.id];
    workflowRenderCanvas();
    return;
  }
  if (node.kind === "video") {
    workflowState.runtime[node.id] = "running";
    workflowRenderCanvas();
    await requestGeneration();
    delete workflowState.runtime[node.id];
    workflowRenderCanvas();
    return;
  }
  if (node.kind === "delivery") {
    const output = state.project?.latest_task?.output_url;
    if (output) window.open(output, "_blank", "noopener");
    else toast("当前还没有可交付的生成成片");
    return;
  }
  workflowSelectNode(node.id);
}

async function workflowRunAll() {
  if (!workflowProjectReady()) return;
  const button = $("#workflow-run");
  setBusy(button, true, "运行中…");
  button?.classList.add("running");
  const narrativeNode = workflowState.nodes.find(node => node.kind === "narrative");
  const evaluationNode = workflowState.nodes.find(node => node.kind === "evaluation");
  const videoNode = workflowState.nodes.find(node => node.kind === "video");
  try {
    if ((state.project.missing_conditions || []).length) {
      toast("营销条件不完整，已停止工作流", "error");
      navigate("brief");
      return;
    }
    if (!state.project.plan) {
      if (narrativeNode) workflowState.runtime[narrativeNode.id] = "running";
      workflowRenderCanvas();
      await api(`/api/projects/${state.project.id}/plan`, { method: "POST" });
      state.project = await api(`/api/projects/${state.project.id}`);
      if (narrativeNode) delete workflowState.runtime[narrativeNode.id];
      workflowRenderCanvas();
    }
    if (evaluationNode) workflowState.runtime[evaluationNode.id] = "running";
    workflowRenderCanvas();
    await api(`/api/projects/${state.project.id}/evaluate`, { method: "POST" });
    state.project = await api(`/api/projects/${state.project.id}`);
    if (evaluationNode) delete workflowState.runtime[evaluationNode.id];
    workflowRenderCanvas();
    if (state.project.provider?.configured) {
      if (videoNode) workflowState.runtime[videoNode.id] = "running";
      workflowRenderCanvas();
      await api(`/api/projects/${state.project.id}/generate`, { method: "POST" });
      state.project = await api(`/api/projects/${state.project.id}`);
      if (videoNode) delete workflowState.runtime[videoNode.id];
    }
    toast(
      state.project.provider?.configured
        ? "工作流已运行到视频生成节点"
        : "叙事与一致性检查已完成；视频 Provider 未配置"
    );
    renderProject();
  } catch (error) {
    toast(error.message, "error");
    Object.keys(workflowState.runtime).forEach(key => delete workflowState.runtime[key]);
    renderProject();
  } finally {
    button?.classList.remove("running");
    setBusy(button, false);
  }
}

function bindWorkflowCanvasEvents() {
  if (workflowState.eventsBound) return;
  workflowState.eventsBound = true;
  const stage = $("#workflow-stage");
  const nodeLayer = $("#workflow-node-layer");
  const inspector = $("#workflow-inspector-body");
  if (!stage || !nodeLayer || !inspector) return;

  $("#workflow-back")?.addEventListener("click", showLanding);
  $("#workflow-fit")?.addEventListener("click", workflowFitView);
  $("#workflow-zoom-in")?.addEventListener("click", () => workflowZoomAt(1.12));
  $("#workflow-zoom-out")?.addEventListener("click", () => workflowZoomAt(1 / 1.12));
  $("#workflow-auto-layout")?.addEventListener("click", workflowAutoLayout);
  $("#workflow-export")?.addEventListener("click", workflowExport);
  $("#workflow-save-layout")?.addEventListener("click", () => {
    workflowPersistGraph();
    toast("画布布局已保存");
  });
  $("#workflow-run")?.addEventListener("click", workflowRunAll);
  $("#workflow-undo")?.addEventListener("click", workflowUndo);
  $("#workflow-redo")?.addEventListener("click", workflowRedo);
  $("#workflow-starter")?.addEventListener("click", () => {
    workflowPushHistory();
    const defaults = workflowCreateDefaultGraph();
    workflowState.nodes = defaults.nodes;
    workflowState.edges = defaults.edges;
    workflowState.viewport = defaults.viewport;
    workflowState.selectedId = null;
    workflowPersistGraph();
    workflowRenderCanvas();
    toast("已载入示例工作流");
  });
  $$("[data-workflow-add-kind]").forEach(button => button.addEventListener("click", () => {
    workflowAddNode(button.dataset.workflowAddKind);
  }));
  $("#workflow-name")?.addEventListener("change", () => workflowPersistGraph());
  $("#workflow-inspector-close")?.addEventListener("click", () => workflowSelectNode(null));

  nodeLayer.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const outPort = event.target.closest("[data-workflow-port-out]");
    if (outPort) {
      event.preventDefault();
      event.stopPropagation();
      workflowState.pointer = {
        mode: "connect",
        sourceId: outPort.dataset.workflowPortOut,
        startClientX: event.clientX,
        startClientY: event.clientY,
      };
      stage.classList.add("connecting");
      return;
    }
    const nodeElement = event.target.closest("[data-workflow-node-id]");
    if (!nodeElement) return;
    const nodeId = nodeElement.dataset.workflowNodeId;
    workflowSelectNode(nodeId);
    if (event.target.closest("button") || event.target.closest("textarea, input, select")) return;
    const dragHandle = event.target.closest("[data-workflow-node-drag]");
    if (!dragHandle) return;
    const node = workflowState.nodes.find(item => item.id === nodeId);
    if (!node) return;
    event.preventDefault();
    workflowPushHistory();
    workflowState.pointer = {
      mode: "node",
      nodeId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: node.x,
      originY: node.y,
    };
  });

  nodeLayer.addEventListener("click", event => {
    const run = event.target.closest("[data-workflow-run-node]");
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    workflowRunNode(run.dataset.workflowRunNode);
  });

  stage.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    if (event.target.closest(".workflow-node, .workflow-stage-controls, .workflow-mini-map")) return;
    event.preventDefault();
    workflowState.panMoved = false;
    workflowState.pointer = {
      mode: "pan",
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: workflowState.viewport.x,
      originY: workflowState.viewport.y,
    };
    stage.classList.add("is-panning");
  });

  document.addEventListener("pointermove", event => {
    const pointer = workflowState.pointer;
    if (!pointer) return;
    if (pointer.mode === "node") {
      const node = workflowState.nodes.find(item => item.id === pointer.nodeId);
      const element = $(`[data-workflow-node-id="${CSS.escape(pointer.nodeId)}"]`, nodeLayer);
      if (!node || !element) return;
      const dx = (event.clientX - pointer.startClientX) / workflowState.viewport.zoom;
      const dy = (event.clientY - pointer.startClientY) / workflowState.viewport.zoom;
      node.x = Math.round((pointer.originX + dx) / 16) * 16;
      node.y = Math.round((pointer.originY + dy) / 16) * 16;
      element.style.left = `${node.x}px`;
      element.style.top = `${node.y}px`;
      workflowRenderEdges();
      workflowRenderMiniMap();
      return;
    }
    if (pointer.mode === "pan") {
      const dx = event.clientX - pointer.startClientX;
      const dy = event.clientY - pointer.startClientY;
      if (Math.abs(dx) + Math.abs(dy) > 3) workflowState.panMoved = true;
      workflowState.viewport.x = pointer.originX + dx;
      workflowState.viewport.y = pointer.originY + dy;
      workflowApplyViewport();
      workflowRenderMiniMap();
      return;
    }
    if (pointer.mode === "connect") {
      const source = workflowState.nodes.find(item => item.id === pointer.sourceId);
      const tempPath = $("#workflow-temp-edge");
      if (!source || !tempPath) return;
      const start = workflowNodePoint(source, "out");
      const end = workflowClientToStage(event.clientX, event.clientY);
      const bend = Math.max(65, Math.abs(end.x - start.x) * .42);
      tempPath.setAttribute("d", `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`);
    }
  });

  document.addEventListener("pointerup", event => {
    const pointer = workflowState.pointer;
    if (!pointer) return;
    if (pointer.mode === "connect") {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-workflow-port-in]");
      if (target) workflowCreateConnection(pointer.sourceId, target.dataset.workflowPortIn);
      stage.classList.remove("connecting");
      const tempPath = $("#workflow-temp-edge");
      if (tempPath) tempPath.setAttribute("d", "");
    }
    if (pointer.mode === "node") workflowPersistGraph();
    if (pointer.mode === "pan") {
      stage.classList.remove("is-panning");
      if (workflowState.panMoved) workflowPersistGraph();
      else workflowSelectNode(null);
    }
    workflowState.pointer = null;
  });

  stage.addEventListener("wheel", event => {
    if (event.target.closest(".workflow-node")) {
      const scrollable = event.target.closest("textarea, .workflow-node-inspector");
      if (scrollable) return;
    }
    event.preventDefault();
    workflowZoomAt(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX, event.clientY);
  }, { passive: false });

  stage.addEventListener("dblclick", event => {
    if (event.target.closest(".workflow-node, .workflow-stage-controls, .workflow-mini-map")) return;
    workflowAddNode("prompt", workflowClientToStage(event.clientX, event.clientY));
  });

  inspector.addEventListener("click", event => {
    const run = event.target.closest("[data-workflow-run-node]");
    if (run) {
      workflowRunNode(run.dataset.workflowRunNode);
      return;
    }
    const remove = event.target.closest("[data-workflow-delete-node]");
    if (remove) {
      workflowDeleteNode(remove.dataset.workflowDeleteNode);
      return;
    }
    if (event.target.closest("[data-workflow-save-hook]")) {
      workflowSaveHook();
    }
  });
  inspector.addEventListener("change", event => {
    const node = workflowState.nodes.find(item => item.id === workflowState.selectedId);
    if (!node) return;
    if (event.target.matches("[data-workflow-title]")) {
      node.title = event.target.value.trim() || workflowNodeMeta(node).title;
      workflowPersistGraph();
      workflowRenderCanvas();
    }
    if (event.target.matches("[data-workflow-prompt]")) {
      node.config.text = event.target.value;
      workflowPersistGraph();
      workflowRenderNodes();
    }
  });

  document.addEventListener("keydown", event => {
    if ($("#view-plan")?.classList.contains("hidden")) return;
    const editing = event.target.closest("input, textarea, select, [contenteditable=true]");
    if (editing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) workflowRedo();
      else workflowUndo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      workflowRedo();
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && workflowState.selectedId) {
      event.preventDefault();
      workflowDeleteNode(workflowState.selectedId);
    }
  });

  workflowSyncHistoryButtons();
}

function conversationModelDefinition(modelId = conversationState.model) {
  return CONVERSATION_VIDEO_MODELS.find(model => model.id === modelId) || CONVERSATION_VIDEO_MODELS[0];
}

function conversationModelLabel(value) {
  return CONVERSATION_VIDEO_MODELS.find(model => model.id === value || model.label === value)?.label || String(value || "");
}

function conversationDraftStorageKey() {
  return "reel-director-conversation-draft:v1";
}

function conversationMessagesStorageKey(projectId = state.project?.id || "") {
  return projectId ? `reel-director-conversation:${projectId}` : "";
}

function conversationSaveDraft() {
  try {
    const activeTemplate = conversationTemplateById(conversationState.activeTemplateId);
    localStorage.setItem(conversationDraftStorageKey(), JSON.stringify({
      prompt: conversationState.prompt,
      mode: conversationState.mode,
      model: conversationState.model,
      ratio: conversationState.ratio,
      duration: conversationState.duration,
      resolution: conversationState.resolution,
      selectedAssets: state.selectedAssets,
      materialLabels: conversationState.materialLabels,
      templateId: activeTemplate?.id || null,
      templateMaterials: activeTemplate?.selectedMaterials || {},
      savedAt: Date.now(),
    }));
  } catch {
    // Draft persistence is optional.
  }
}

function conversationRestoreDraft() {
  try {
    const data = JSON.parse(localStorage.getItem(conversationDraftStorageKey()) || "null");
    if (!data || typeof data !== "object") return;
    conversationState.prompt = String(data.prompt || "");
    conversationState.mode = ["video", "one_click", "agent"].includes(data.mode) ? data.mode : "video";
    conversationState.model = CONVERSATION_VIDEO_MODELS.some(model => model.id === data.model)
      ? data.model
      : "seedance20-mini";
    const model = conversationModelDefinition(data.model);
    conversationState.ratio = model.ratios.includes(data.ratio) ? data.ratio : model.ratios[0];
    conversationState.duration = model.durations.includes(Number(data.duration)) ? Number(data.duration) : model.durations[Math.min(3, model.durations.length - 1)];
    conversationState.resolution = model.resolutions.includes(data.resolution) ? data.resolution : model.resolutions[0];
    state.selectedAssets = Array.isArray(data.selectedAssets)
      ? data.selectedAssets.filter(item => item?.asset_id).map(item => ({
          asset_id: String(item.asset_id),
          role: String(item.role || "style"),
          is_locked: Boolean(item.is_locked),
        }))
      : [];
    conversationState.materialLabels = data.materialLabels && typeof data.materialLabels === "object"
      ? { ...data.materialLabels }
      : {};
    const template = conversationTemplateById(data.templateId);
    conversationState.activeTemplateId = template?.id || null;
    if (template) {
      template.selectedMaterials = data.templateMaterials && typeof data.templateMaterials === "object"
        ? { ...data.templateMaterials }
        : {};
    }
  } catch {
    localStorage.removeItem(conversationDraftStorageKey());
  }
}

function conversationSaveMessages() {
  const key = conversationMessagesStorageKey();
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(conversationState.messages.slice(-40)));
  } catch {
    // Message history is a convenience layer over persisted project/task facts.
  }
}

function conversationLoadMessages(project) {
  const key = conversationMessagesStorageKey(project?.id);
  if (key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {
      localStorage.removeItem(key);
    }
  }
  if (!project) return [];
  const firstMessage = {
    id: `seed-user-${project.id}`,
    role: "user",
    content: `${project.product_name} · ${project.marketing_goal}`,
    createdAt: project.created_at,
    params: {
      model: project.latest_task?.model || "项目记录",
      ratio: project.aspect_ratio,
      duration: project.duration_seconds,
      resolution: project.latest_task?.video_resolution || "未记录",
    },
  };
  const task = project.latest_task;
  return [
    firstMessage,
    {
      id: `seed-assistant-${project.id}`,
      role: "assistant",
      content: project.plan
        ? "已恢复当前项目的叙事方案和生成记录。可以继续描述修改要求，或按当前参数生成下一版。"
        : "已打开当前项目。补充创作要求后，我会先生成叙事方案，再提交视频任务。",
      createdAt: project.updated_at,
      steps: [
        { label: "项目条件已载入", status: "done" },
        { label: project.plan ? `已有 v${project.plan.version} 叙事方案` : "等待生成叙事方案", status: project.plan ? "done" : "pending" },
        { label: task ? statusLabel(task.status) : "尚未提交视频任务", status: task?.status === "succeeded" ? "done" : task?.status === "failed" ? "failed" : "pending" },
      ],
      task,
      actions: true,
    },
  ];
}

function conversationCurrentModel() {
  return conversationModelDefinition();
}

function conversationEnsureModelValues({ preserveCurrent = false } = {}) {
  const model = conversationCurrentModel();
  if (!preserveCurrent && !model.ratios.includes(conversationState.ratio)) conversationState.ratio = model.ratios[0];
  if (!preserveCurrent && !model.resolutions.includes(conversationState.resolution)) conversationState.resolution = model.resolutions[0];
  if (!preserveCurrent && !model.durations.includes(Number(conversationState.duration))) {
    conversationState.duration = model.durations.reduce((best, current) =>
      Math.abs(current - conversationState.duration) < Math.abs(best - conversationState.duration) ? current : best
    , model.durations[0]);
  }
}

function conversationAssetTypeLabel(asset) {
  return ({ image: "图片", video: "视频", audio: "音频", text: "文本", file: "文件" }[asset?.asset_type] || "素材");
}

function conversationEnsureAssetLabel(assetId) {
  if (conversationState.materialLabels[assetId]) return conversationState.materialLabels[assetId];
  const asset = state.availableAssets.find(item => item.id === assetId);
  const type = conversationAssetTypeLabel(asset);
  const count = Object.values(conversationState.materialLabels)
    .filter(label => String(label).startsWith(type)).length + 1;
  conversationState.materialLabels[assetId] = `${type}${count}`;
  return conversationState.materialLabels[assetId];
}

function renderConversationReferences() {
  const roots = [$("#landing-prompt-references"), $("#chat-prompt-references")].filter(Boolean);
  const items = state.selectedAssets.map(link => {
    const asset = state.availableAssets.find(candidate => candidate.id === link.asset_id);
    return { ...link, asset, label: conversationEnsureAssetLabel(link.asset_id) };
  });
  roots.forEach(root => {
    root.classList.toggle("hidden", !items.length);
    root.innerHTML = items.map(item => {
      const asset = item.asset;
      const preview = asset?.asset_type === "image"
        ? `<img src="${escapeHtml(asset.file_url)}" alt="">`
        : asset?.asset_type === "video"
          ? `<video src="${escapeHtml(asset.file_url)}" muted preload="metadata"></video>`
          : `<i>${escapeHtml(conversationAssetTypeLabel(asset).slice(0, 1))}</i>`;
      return `
        <span class="conversation-reference-chip" title="${escapeHtml(assetDisplayName(asset || { id: item.asset_id }))}">
          ${preview}<span>@${escapeHtml(item.label)} · ${escapeHtml(assetDisplayName(asset || { id: item.asset_id }))}</span>
          <button type="button" data-remove-composer-asset="${escapeHtml(item.asset_id)}" aria-label="移除素材">×</button>
        </span>
      `;
    }).join("");
  });
}

function renderConversationAssetPicker() {
  const grid = $("#conversation-asset-grid");
  if (!grid) return;
  const picker = conversationState.assetPicker || { mode: "composer", source: "landing" };
  const query = $("#conversation-asset-search")?.value.trim().toLowerCase() || "";
  const selectedIds = new Set(state.selectedAssets.map(item => item.asset_id));
  const assets = state.availableAssets.filter(asset => {
    const typeMatches = !picker.type || asset.asset_type === picker.type;
    const queryMatches = !query || `${assetDisplayName(asset)} ${asset.filename || ""} ${asset.description || ""}`.toLowerCase().includes(query);
    return typeMatches && queryMatches;
  });
  $("#conversation-asset-picker-title").textContent = picker.mode === "template-slot"
    ? `选择素材：@${picker.slotLabel} · ${picker.slotTitle || ""}`
    : "选择参考素材";
  $("#conversation-asset-role").disabled = picker.mode === "template-slot";
  if (picker.mode === "template-slot") $("#conversation-asset-role").value = picker.role || "style";
  grid.innerHTML = assets.length ? assets.map(asset => {
    const selected = picker.mode === "template-slot"
      ? picker.selectedAssetId === asset.id
      : selectedIds.has(asset.id);
    const media = asset.asset_type === "image"
      ? `<img src="${escapeHtml(asset.file_url)}" alt="">`
      : asset.asset_type === "video"
        ? `<video src="${escapeHtml(asset.file_url)}" muted preload="metadata"></video>`
        : `<span>${escapeHtml(conversationAssetTypeLabel(asset).slice(0, 1))}</span>`;
    return `
      <button class="conversation-asset-option ${selected ? "selected" : ""}" type="button" data-picker-asset="${escapeHtml(asset.id)}">
        <span class="conversation-asset-option-media">${media}</span>
        <span class="conversation-asset-option-copy">
          <b>${escapeHtml(assetDisplayName(asset))}</b>
          <small>${escapeHtml(conversationAssetTypeLabel(asset))} · ${asset.project_count || 0} 个项目使用</small>
          ${selected ? `<small class="conversation-asset-option-label">${escapeHtml(conversationEnsureAssetLabel(asset.id))}</small>` : ""}
        </span>
      </button>
    `;
  }).join("") : `<div class="asset-library-empty">${picker.type ? `当前没有可用的${escapeHtml(conversationAssetTypeLabel({ asset_type: picker.type }))}素材` : "资产库为空，请先上传素材"}</div>`;
}

function openConversationAssetPicker(options = {}) {
  conversationState.assetPicker = {
    mode: options.mode || "composer",
    source: options.source || "landing",
    type: options.type || null,
    role: options.role || "style",
    slotLabel: options.slotLabel || "",
    slotTitle: options.slotTitle || "",
    selectedAssetId: options.selectedAssetId || null,
  };
  $("#conversation-asset-search").value = "";
  $("#conversation-asset-role").value = conversationState.assetPicker.role;
  $("#conversation-asset-picker-backdrop")?.classList.remove("hidden");
  $("#conversation-asset-picker")?.classList.remove("hidden");
  renderConversationAssetPicker();
}

function closeConversationAssetPicker() {
  $("#conversation-asset-picker-backdrop")?.classList.add("hidden");
  $("#conversation-asset-picker")?.classList.add("hidden");
  conversationState.assetPicker = null;
}

function insertComposerReference(asset) {
  const picker = conversationState.assetPicker || {};
  const label = conversationEnsureAssetLabel(asset.id);
  const target = picker.source === "chat" ? $("#conversation-chat-idea") : $("#home-idea");
  if (!target) return;
  const token = `@${label}`;
  if (!target.value.includes(token)) {
    const start = Number.isFinite(target.selectionStart) ? target.selectionStart : target.value.length;
    const end = Number.isFinite(target.selectionEnd) ? target.selectionEnd : start;
    target.value = `${target.value.slice(0, start)}${token} ${target.value.slice(end)}`;
    target.selectionStart = target.selectionEnd = start + token.length + 1;
    conversationSetPrompt(target.value);
  }
}

function chooseConversationAsset(assetId) {
  const asset = state.availableAssets.find(item => item.id === assetId);
  const picker = conversationState.assetPicker;
  if (!asset || !picker) return;
  if (picker.mode === "template-slot") {
    const template = conversationTemplateById(conversationState.activeTemplateId);
    const slot = template?.slots.find(item => item.label === picker.slotLabel);
    if (!slot) return;
    if (picker.type && asset.asset_type !== picker.type) {
      toast(`该槽位需要${conversationAssetTypeLabel({ asset_type: picker.type })}素材`, "error");
      return;
    }
    const previousAssetId = template.selectedMaterials?.[slot.label];
    if (previousAssetId && previousAssetId !== asset.id) {
      const stillUsed = Object.entries(template.selectedMaterials || {})
        .some(([label, assetId]) => label !== slot.label && assetId === previousAssetId);
      if (!stillUsed) {
        state.selectedAssets = state.selectedAssets.filter(item => item.asset_id !== previousAssetId);
        if (conversationState.materialLabels[previousAssetId] === slot.label) {
          delete conversationState.materialLabels[previousAssetId];
        }
      }
    }
    conversationState.materialLabels[asset.id] = picker.slotLabel;
    const existing = state.selectedAssets.find(item => item.asset_id === asset.id);
    if (existing) {
      existing.role = slot.role || "style";
      existing.is_locked = slot.requirement === "必传" || slot.requirement === "推荐";
    } else {
      state.selectedAssets.push({
        asset_id: asset.id,
        role: slot.role || "style",
        is_locked: slot.requirement === "必传" || slot.requirement === "推荐",
      });
    }
    picker.selectedAssetId = asset.id;
    template.selectedMaterials = {
      ...(template.selectedMaterials || {}),
      [slot.label]: asset.id,
    };
    renderTemplateUseForm(template);
    closeConversationAssetPicker();
    conversationSaveDraft();
    return;
  }
  const role = $("#conversation-asset-role")?.value || "style";
  const existing = state.selectedAssets.find(item => item.asset_id === asset.id);
  if (existing) {
    state.selectedAssets = state.selectedAssets.filter(item => item.asset_id !== asset.id);
  } else {
    state.selectedAssets.push({ asset_id: asset.id, role, is_locked: false });
    insertComposerReference(asset);
  }
  renderConversationAssetPicker();
  conversationSyncComposer();
  conversationSaveDraft();
}

async function uploadConversationPickerAsset(file) {
  if (!file) return;
  const form = new FormData();
  form.append("file", file);
  try {
    const created = await api("/api/assets", { method: "POST", body: form });
    await loadAvailableAssets();
    const asset = state.availableAssets.find(item => item.id === created.id) || created;
    chooseConversationAsset(asset.id);
    toast("素材已上传并加入当前条件");
  } catch (error) {
    toast(error.message, "error");
  }
}

function conversationSyncComposer() {
  const model = conversationCurrentModel();
  const homePrompt = $("#home-idea");
  const chatPrompt = $("#conversation-chat-idea");
  if (homePrompt && document.activeElement !== homePrompt) homePrompt.value = conversationState.prompt;
  if (chatPrompt && document.activeElement !== chatPrompt) chatPrompt.value = conversationState.prompt;
  $("#landing-model-label").textContent = model.label;
  $("#chat-model-label").textContent = model.label;
  $("#landing-ratio-label").textContent = conversationState.ratio;
  $("#chat-ratio-label").textContent = conversationState.ratio;
  $("#landing-duration-label").textContent = `${conversationState.duration} 秒`;
  $("#chat-duration-label").textContent = `${conversationState.duration} 秒`;
  $("#landing-resolution-label").textContent = conversationState.resolution.toUpperCase();
  $("#chat-resolution-label").textContent = conversationState.resolution.toUpperCase();
  $$("[data-conversation-mode]").forEach(button => {
    const active = button.dataset.conversationMode === conversationState.mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  $$(".conversation-send-button").forEach(button => {
    button.disabled = !conversationState.prompt.trim() || conversationState.pending;
  });
  const send = $("#hero-create-btn");
  if (send) send.querySelector("span").textContent = conversationState.pending ? "…" : "↑";
  renderConversationReferences();
}

function conversationSetPrompt(value) {
  conversationState.prompt = String(value || "");
  conversationSyncComposer();
  conversationSaveDraft();
}

function conversationParameters() {
  const model = conversationCurrentModel();
  return {
    model: model.label,
    model_id: model.id,
    ratio: conversationState.ratio,
    duration: conversationState.duration,
    resolution: conversationState.resolution,
    mode: conversationState.mode,
  };
}

function conversationParamLabels(params = {}) {
  return [
    params.model ? `模型 ${params.model}` : "",
    params.ratio ? `比例 ${params.ratio}` : "",
    params.duration ? `时长 ${params.duration}s` : "",
    params.resolution ? `清晰度 ${params.resolution}` : "",
  ].filter(Boolean);
}

function conversationRewritePromptParameters() {
  conversationState.prompt = conversationState.prompt
    .replace(/生成一条\s*\d+\s*秒[、，,]\s*\d+:\d+/g, `生成一条${conversationState.duration}秒、${conversationState.ratio}`)
    .replace(/(?:视频时长|时长)\s*[：:]\s*\d+\s*秒/g, `视频时长：${conversationState.duration} 秒`)
    .replace(/(?:画幅|比例)\s*[：:]\s*\d+:\d+/g, `比例：${conversationState.ratio}`);
}

function renderConversationThemeLabel() {
  return conversationState.mode === "one_click"
    ? "一键成片"
    : conversationState.mode === "agent"
      ? "Agent 模式"
      : "生成视频";
}

function renderConversationTemplateCards(root, { limit = null } = {}) {
  if (!root) return;
  const items = limit ? CONVERSATION_TEMPLATE_LIBRARY.slice(0, limit) : CONVERSATION_TEMPLATE_LIBRARY;
  root.innerHTML = items.map(template => `
    <button class="conversation-template-card" type="button" data-template-open="${escapeHtml(template.id)}">
      <span class="panel-kicker">${escapeHtml(template.category)}</span>
      <b>${escapeHtml(template.name)}</b>
      <p>${escapeHtml(template.description)}</p>
      <footer><span>${escapeHtml(template.durations.map(value => `${value}s`).join(" / "))}</span><span>使用模板 →</span></footer>
    </button>
  `).join("");
}

function renderConversationRecentProjects() {
  const root = $("#conversation-recent-projects");
  if (!root) return;
  const projects = state.projects.slice(0, 6);
  root.innerHTML = projects.length ? projects.map(project => `
    <button class="conversation-recent-card" type="button" data-conversation-project="${escapeHtml(project.id)}">
      <span class="conversation-recent-cover">REEL</span>
      <span><b>${escapeHtml(project.title)}</b><small>${escapeHtml(project.product_name || "未填写产品")} · ${escapeHtml(statusLabel(project.status))}</small></span>
    </button>
  `).join("") : `
    <div class="conversation-result-placeholder"><span>＋</span><b>还没有创作记录</b><p>输入第一条视频需求，或从上方模板开始。</p></div>
  `;
}

function renderConversationLanding() {
  const landing = $("#empty-state");
  if (!landing) return;
  landing.classList.remove("hidden");
  $("#workspace")?.classList.add("hidden");
  $("#conversation-workspace")?.classList.add("hidden");
  $("#conversation-brief-panel") || $(".conversation-brief-panel")?.classList.add("hidden");
  renderConversationTemplateCards($("#conversation-template-grid"), { limit: 4 });
  renderConversationRecentProjects();
  conversationSyncComposer();
}

function conversationMessageStepsMarkup(message) {
  if (!message.steps?.length) return "";
  return `
    <div class="conversation-tool-steps">
      ${message.steps.map(step => `
        <div class="conversation-tool-step ${escapeHtml(step.status || "pending")}">
          <i>${step.status === "done" ? "✓" : step.status === "failed" ? "×" : "·"}</i>
          <span>${escapeHtml(step.label)}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function conversationResultMarkup(message) {
  if (!message.task) return "";
  const task = message.task;
  const hasVideo = Boolean(task.output_url);
  const status = String(task.status || "pending");
  const providerMessage = task.error_message || task.error?.message || "";
  return `
    <div class="conversation-result-card">
      <div class="conversation-result-media">
        ${hasVideo
          ? `<video src="${escapeHtml(task.output_url)}" controls playsinline preload="metadata"></video>`
          : `<div class="conversation-result-placeholder">
              <span>${status === "failed" ? "!" : status === "succeeded" ? "✓" : "▶"}</span>
              <b>${escapeHtml(hasVideo ? "生成成片" : status === "failed" ? "生成任务未完成" : statusLabel(status))}</b>
              <p>${escapeHtml(providerMessage || (hasVideo ? "视频已保存到本地工作区。" : "系统会保留任务状态、参数和错误信息，不会返回占位视频。"))}</p>
            </div>`}
      </div>
      <div class="conversation-result-meta">
        ${conversationParamLabels({
          model: conversationModelLabel(task.model) || message.params?.model,
          ratio: task.ratio || message.params?.ratio,
          duration: task.duration || message.params?.duration,
          resolution: task.video_resolution || message.params?.resolution,
        }).map(value => `<span>${escapeHtml(value)}</span>`).join("")}
        <span>任务 ${escapeHtml(String(task.id || "未创建").slice(0, 12))}</span>
      </div>
      <div class="conversation-result-actions">
        <button class="primary" type="button" data-result-action="continue-edit" data-message-id="${escapeHtml(message.id)}">继续编辑</button>
        <button type="button" data-result-action="partial-edit" data-message-id="${escapeHtml(message.id)}">局部修改</button>
        <button type="button" data-result-action="regenerate" data-message-id="${escapeHtml(message.id)}">重新生成</button>
        <button type="button" data-result-action="save-template" data-message-id="${escapeHtml(message.id)}">保存为我的模板</button>
        ${hasVideo ? `<button type="button" data-result-action="save-asset" data-message-id="${escapeHtml(message.id)}">保存到资产</button><a class="conversation-download-link" href="${escapeHtml(task.output_url)}" download>下载结果</a>` : ""}
        <button type="button" data-result-action="open-canvas">打开工作流</button>
        ${message.plan ? `<button type="button" data-result-action="review">查看检查结果</button>` : ""}
      </div>
    </div>
  `;
}

function conversationMessageMarkup(message) {
  if (message.role === "user") {
    return `
      <article class="conversation-message conversation-message-user" data-conversation-message="${escapeHtml(message.id)}">
        <span class="conversation-message-author">你 · ${escapeHtml(formatDate(message.createdAt))}</span>
        <div class="conversation-message-bubble">
          <p>${escapeHtml(message.content || "")}</p>
          ${message.params ? `<div class="conversation-message-params">${conversationParamLabels(message.params).map(value => `<span>${escapeHtml(value)}</span>`).join("")}</div>` : ""}
        </div>
      </article>
    `;
  }
  return `
    <article class="conversation-message conversation-message-assistant" data-conversation-message="${escapeHtml(message.id)}">
      <span class="conversation-agent-avatar">RD</span>
      <div class="conversation-assistant-main">
        <span class="conversation-message-author">ReelDirector Agent · ${escapeHtml(formatDate(message.createdAt))}</span>
        <div class="conversation-assistant-card">
          <p>${escapeHtml(message.content || "")}</p>
          ${message.missingFields?.length ? `<div class="conversation-message-params">${message.missingFields.map(field => `<span>缺少 ${escapeHtml(field)}</span>`).join("")}</div><div class="conversation-result-actions"><button class="primary" type="button" data-open-brief-panel>补充条件</button></div>` : ""}
          ${conversationMessageStepsMarkup(message)}
          ${conversationResultMarkup(message)}
        </div>
      </div>
    </article>
  `;
}

function renderConversationThread() {
  const root = $("#conversation-thread");
  if (!root) return;
  root.innerHTML = conversationState.messages.length
    ? conversationState.messages.map(conversationMessageMarkup).join("")
    : `<div class="conversation-empty-thread">还没有对话。描述你希望如何生成或修改这条视频。</div>`;
  requestAnimationFrame(() => {
    root.scrollTop = root.scrollHeight;
  });
}

function renderConversationContextSummary() {
  const root = $("#conversation-context-summary");
  if (!root) return;
  const project = state.project;
  const task = project?.latest_task;
  const model = conversationCurrentModel();
  root.innerHTML = `
    <div class="conversation-context-row"><span>项目</span><b>${escapeHtml(project?.title || "未创建")}</b></div>
    <div class="conversation-context-row"><span>产品</span><b>${escapeHtml(project?.product_name || "未填写")}</b></div>
    <div class="conversation-context-row"><span>模型</span><b>${escapeHtml(model.label)}</b></div>
    <div class="conversation-context-row"><span>规格</span><b>${escapeHtml(conversationState.ratio)} · ${escapeHtml(conversationState.duration)} 秒 · ${escapeHtml(conversationState.resolution)}</b></div>
    <div class="conversation-context-row"><span>方案</span><b>${project?.plan ? `v${project.plan.version}` : "未生成"}</b></div>
    <div class="conversation-context-row"><span>任务</span><b>${escapeHtml(task ? statusLabel(task.status) : "未提交")}</b></div>
  `;
}

function renderConversationProject() {
  if (!state.project) return;
  $("#empty-state")?.classList.add("hidden");
  $("#workspace")?.classList.add("hidden");
  $("#conversation-workspace")?.classList.remove("hidden");
  $("#conversation-project-title").textContent = state.project.title;
  $("#conversation-project-meta").textContent = `${state.project.product_name} · ${state.project.marketing_goal} · ${state.project.duration_seconds} 秒 · ${state.project.aspect_ratio}`;
  renderConversationThread();
  renderConversationContextSummary();
  conversationSyncComposer();
}

function openConversationBrief() {
  const panel = $(".conversation-brief-panel");
  if (!panel) return;
  populateBrief();
  renderCreateAssets();
  panel.classList.remove("hidden");
  panel.querySelector("input, textarea, select")?.focus();
}

function closeConversationBrief() {
  $(".conversation-brief-panel")?.classList.add("hidden");
}

function conversationAddMessage(message) {
  const created = {
    id: `msg-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    ...message,
  };
  conversationState.messages.push(created);
  conversationSaveMessages();
  renderConversationThread();
  return created;
}

function conversationUpdateMessage(messageId, patch) {
  const message = conversationState.messages.find(item => item.id === messageId);
  if (!message) return;
  Object.assign(message, patch);
  conversationSaveMessages();
  renderConversationThread();
}

function conversationTemplateById(templateId) {
  return CONVERSATION_TEMPLATE_LIBRARY.find(template => template.id === templateId) || null;
}

function conversationTemplateSlotType(slot) {
  if (slot?.type) return slot.type;
  if (String(slot?.label || "").startsWith("图片")) return "image";
  if (String(slot?.label || "").startsWith("视频")) return "video";
  if (String(slot?.label || "").startsWith("音频")) return "audio";
  return "file";
}

function conversationTemplateFields(template) {
  const fields = [...template.fields];
  if (!fields.some(field => field.key === "platform")) fields.push({ key: "platform", label: "发布平台", required: true });
  if (!fields.some(field => field.key === "visual_style")) fields.push({ key: "visual_style", label: "视觉风格", required: true });
  if (!fields.some(field => field.key === "call_to_action")) fields.push({ key: "call_to_action", label: "行动引导", required: true });
  return fields;
}

function conversationTemplateDefaultValues(template) {
  const form = $("#new-project-form");
  return Object.fromEntries(conversationTemplateFields(template).map(field => {
    const formName = field.key === "target_audience" ? "audience" : field.key === "use_scene" ? "visual_style" : field.key;
    return [field.key, form?.elements?.[formName]?.value || (
      field.key === "platform" ? "抖音" :
      field.key === "visual_style" ? "真实自然光、商业质感" :
      field.key === "call_to_action" ? "点击了解更多" : ""
    )];
  }));
}

function conversationBuildTemplatePrompt(template, values) {
  const duration = Number(conversationState.duration || 15);
  const ratio = conversationState.ratio;
  const product = values.product_name || "商品";
  const selling = values.primary_selling_point || "核心卖点";
  const audience = values.target_audience || "目标用户";
  const scene = values.use_scene || "真实使用场景";
  const style = values.visual_style || "真实自然光、商业质感";
  const cta = values.call_to_action || "点击了解更多";
  const platform = values.platform || "抖音";
  const goal = template.category === "效果转化" ? "购买转化" : "场景种草";
  const selectedMaterials = template.selectedMaterials || {};
  const materialLines = template.slots.flatMap(slot => {
    const assetId = selectedMaterials[slot.label];
    const asset = state.availableAssets.find(item => item.id === assetId);
    return asset ? [`@${slot.label}：${assetDisplayName(asset)}（${slot.title}）`] : [];
  });
  return `【视频信息】
生成一条${duration}秒、${ratio}营销短视频。

【营销任务】
产品：${product}。
营销目标：${goal}。
核心卖点：${selling}。
目标人群：${audience}。
主要内容：${template.name}。
使用场景：${scene}。
视觉风格：${style}。
发布平台：${platform}。
行动引导：${cta}。

【模板结构】
${template.description}

【时间轴】
0-3秒：用一个具体、可见的画面建立观看理由，直接围绕${selling}形成开场钩子。
中段：通过商品外观、真实使用动作或结果变化证明${selling}，商品必须保持外观和结构一致。
结尾：回到使用结果或行动引导，商品再次清晰露出，并完成一次${cta}。

【约束】
不编造未提供的产品功能、数据和功效；人物、商品、场景和动作保持连续；参考素材只用于对应的主体、场景和风格条件。
${materialLines.length ? `\n【素材绑定】\n${materialLines.join("\n")}` : ""}`;
}

function renderTemplateCatalog() {
  const category = conversationState.activeTemplateCategory;
  const root = $("#template-catalog");
  if (!root) return;
  if (category === "我的模板") {
    root.innerHTML = conversationState.savedTemplates.length
      ? conversationState.savedTemplates.map(item => `
          <article class="template-catalog-card">
            <span>我的模板 · ${escapeHtml((item.tags || []).join(" / ") || "未分类")}</span>
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.summary || item.content.slice(0, 180))}</p>
            <footer>
              <span>${escapeHtml(formatDate(item.updated_at))}</span>
              <span><button type="button" data-saved-prompt-id="${escapeHtml(item.id)}" data-saved-prompt-mode="replace">替换</button> <button type="button" data-saved-prompt-id="${escapeHtml(item.id)}" data-saved-prompt-mode="append">追加</button></span>
            </footer>
          </article>
        `).join("")
      : `<div class="conversation-inspector-note">还没有保存的个人模板。生成结果或提交提示词后可以保存到“我的模板”。</div>`;
    return;
  }
  const templates = category === "全部"
    ? CONVERSATION_TEMPLATE_LIBRARY
    : CONVERSATION_TEMPLATE_LIBRARY.filter(template => template.category === category);
  root.innerHTML = templates.map(template => `
    <button class="template-catalog-card" type="button" data-template-select="${escapeHtml(template.id)}">
      <span>${escapeHtml(template.category)} · ${escapeHtml(template.suitable)}</span>
      <h3>${escapeHtml(template.name)}</h3>
      <p>${escapeHtml(template.description)}</p>
      <footer><span>${escapeHtml(template.durations.map(value => `${value} 秒`).join(" / "))}</span><b>选择模板 →</b></footer>
    </button>
  `).join("");
  $$("[data-template-category]", $("#template-category-list")).forEach(button => {
    button.classList.toggle("active", button.dataset.templateCategory === category);
  });
}

function renderTemplateUseForm(template) {
  if (!template) return;
  conversationState.activeTemplateId = template.id;
  $("#template-dialog-title").textContent = template.name;
  $("#template-use-title").textContent = template.name;
  $("#template-use-description").textContent = template.description;
  const values = conversationTemplateDefaultValues(template);
  $("#template-use-fields").innerHTML = conversationTemplateFields(template).map(field => `
    <label class="template-use-field">
      <span>${escapeHtml(field.label)}${field.required ? "<em>必填</em>" : ""}</span>
      ${field.key === "use_scene" || field.key === "primary_selling_point"
        ? `<textarea rows="3" data-template-field="${escapeHtml(field.key)}">${escapeHtml(values[field.key] || "")}</textarea>`
        : `<input data-template-field="${escapeHtml(field.key)}" value="${escapeHtml(values[field.key] || "")}" maxlength="300">`}
    </label>
  `).join("");
  const selectedMaterials = template.selectedMaterials || {};
  $("#template-use-materials").innerHTML = template.slots.map(slot => {
    const selected = state.availableAssets.find(asset => asset.id === selectedMaterials[slot.label]);
    return `
      <button class="template-material-slot ${slot.requirement === "必传" ? "required" : ""}" type="button" data-template-slot="${escapeHtml(slot.label)}" data-template-slot-type="${escapeHtml(conversationTemplateSlotType(slot))}" data-template-slot-role="${escapeHtml(slot.role)}" data-template-slot-title="${escapeHtml(slot.title)}">
        <span>@${escapeHtml(slot.label)} · ${escapeHtml(slot.title)}</span>
        <small>${escapeHtml(selected ? assetDisplayName(selected) : slot.requirement)}</small>
      </button>
    `;
  }).join("");
  $("#template-prompt-preview").value = conversationBuildTemplatePrompt(template, values);
  $("#template-prompt-preview").dataset.lastRendered = $("#template-prompt-preview").value;
  $("#template-catalog").classList.add("hidden");
  $("#template-use-form").classList.remove("hidden");
}

function conversationTemplateFormValues() {
  return Object.fromEntries($$("[data-template-field]", $("#template-use-form")).map(input => [input.dataset.templateField, input.value.trim()]));
}

function refreshTemplatePromptPreview() {
  const template = conversationTemplateById(conversationState.activeTemplateId);
  const preview = $("#template-prompt-preview");
  if (!template || !preview) return;
  if (preview.value === preview.dataset.lastRendered || !preview.dataset.lastRendered) {
    preview.value = conversationBuildTemplatePrompt(template, conversationTemplateFormValues());
  }
  preview.dataset.lastRendered = preview.value;
}

function openTemplateDialog(templateId = null) {
  $("#template-dialog-backdrop")?.classList.remove("hidden");
  $("#template-dialog")?.classList.remove("hidden");
  const categories = [...new Set(CONVERSATION_TEMPLATE_LIBRARY.map(template => template.category))];
  $("#template-category-list").innerHTML = ["全部", ...categories, "我的模板"].map(category => `
    <button type="button" data-template-category="${escapeHtml(category)}">${escapeHtml(category)}</button>
  `).join("");
  $("#template-catalog").classList.remove("hidden");
  $("#template-use-form").classList.add("hidden");
  renderTemplateCatalog();
  if (templateId) renderTemplateUseForm(conversationTemplateById(templateId));
}

function closeTemplateDialog() {
  $("#template-dialog-backdrop")?.classList.add("hidden");
  $("#template-dialog")?.classList.add("hidden");
}

function applyConversationTemplate(mode) {
  const template = conversationTemplateById(conversationState.activeTemplateId);
  if (!template) return;
  const values = conversationTemplateFormValues();
  const missing = conversationTemplateFields(template).filter(field => field.required && !values[field.key]);
  if (missing.length) {
    toast(`请填写：${missing.map(field => field.label).join("、")}`, "error");
    return;
  }
  const missingMaterials = template.slots.filter(slot =>
    slot.requirement === "必传" && !template.selectedMaterials?.[slot.label]
  );
  if (missingMaterials.length) {
    toast(`请绑定：${missingMaterials.map(slot => `@${slot.label} ${slot.title}`).join("、")}`, "error");
    return;
  }
  const form = $("#new-project-form");
  const assign = (name, value) => {
    const field = form?.elements?.[name];
    if (field) field.value = value || "";
  };
  assign("title", `${values.product_name} · ${template.name}`);
  assign("product_name", values.product_name);
  assign("marketing_goal", template.category === "效果转化" ? "促进购买转化" : "商品推广与内容种草");
  assign("audience", values.target_audience || "");
  assign("primary_selling_point", values.primary_selling_point || "");
  assign("call_to_action", values.call_to_action || "");
  assign("platform", values.platform || "");
  assign("visual_style", values.visual_style || values.use_scene || "");
  assign("tone", "");
  assign("required_elements", "");
  assign("negative_constraints", "");
  assign("duration_seconds", String(conversationState.duration));
  assign("aspect_ratio", conversationState.ratio);
  const preview = $("#template-prompt-preview")?.value.trim() || conversationBuildTemplatePrompt(template, values);
  conversationSetPrompt(mode === "append" && conversationState.prompt.trim()
    ? `${conversationState.prompt.trim()}\n\n${preview}`
    : preview);
  renderCreateWorkbench();
  closeTemplateDialog();
  toast(`已应用「${template.name}」模板`);
}

function renderComposerOptions(kind) {
  const title = $("#composer-options-title");
  const body = $("#composer-options-body");
  if (!title || !body) return;
  const model = conversationCurrentModel();
  if (kind === "model") {
    title.textContent = "选择视频模型";
    body.innerHTML = CONVERSATION_VIDEO_MODELS.map(option => `
      <button class="composer-option-row ${option.id === conversationState.model ? "selected" : ""}" type="button" data-composer-option-value="model:${escapeHtml(option.id)}">
        <i>V</i><span><b>${escapeHtml(option.label)}</b><small>${escapeHtml(option.description)}</small></span>${option.id === conversationState.model ? "<em>✓</em>" : ""}
      </button>
    `).join("");
  } else if (kind === "ratio") {
    title.textContent = "选择视频比例";
    const ratios = [...new Set([...model.ratios, conversationState.ratio])];
    body.innerHTML = ratios.map(value => `
      <button class="composer-option-row ${value === conversationState.ratio ? "selected" : ""}" type="button" data-composer-option-value="ratio:${escapeHtml(value)}">
        <i>▣</i><span><b>${escapeHtml(value)}</b><small>${value === "9:16" ? "抖音、视频号竖屏" : value === "16:9" ? "横屏、官网与信息流" : value === "21:9" ? "宽银幕视觉" : "通用画幅"}</small></span>${value === conversationState.ratio ? "<em>✓</em>" : ""}
      </button>
    `).join("");
  } else if (kind === "duration") {
    title.textContent = "选择视频时长";
    const durations = [...new Set([...model.durations, Number(conversationState.duration)])].sort((left, right) => left - right);
    body.innerHTML = durations.map(value => `
      <button class="composer-option-row ${value === Number(conversationState.duration) ? "selected" : ""}" type="button" data-composer-option-value="duration:${value}">
        <i>◷</i><span><b>${value} 秒</b><small>${value <= 10 ? "短 Hook / 快速转化" : value <= 20 ? "常规营销视频" : "完整叙事与转化"}</small></span>${value === Number(conversationState.duration) ? "<em>✓</em>" : ""}
      </button>
    `).join("");
  } else if (kind === "resolution") {
    title.textContent = "选择输出清晰度";
    const resolutions = [...new Set([...model.resolutions, conversationState.resolution])];
    body.innerHTML = resolutions.map(value => `
      <button class="composer-option-row ${value === conversationState.resolution ? "selected" : ""}" type="button" data-composer-option-value="resolution:${escapeHtml(value)}">
        <i>◫</i><span><b>${escapeHtml(value.toUpperCase())}</b><small>${value === "480p" ? "低成本快速预览" : value === "720p" ? "常规短视频输出" : "高质量成片输出"}</small></span>${value === conversationState.resolution ? "<em>✓</em>" : ""}
      </button>
    `).join("");
  }
}

function openComposerOptions(kind, anchor) {
  if (kind === "template") {
    openTemplateDialog();
    return;
  }
  const popover = $("#composer-options-popover");
  if (!popover) return;
  conversationState.optionAnchor = anchor || null;
  renderComposerOptions(kind);
  popover.dataset.kind = kind;
  popover.classList.remove("hidden");
  const rect = anchor?.getBoundingClientRect?.();
  if (rect) {
    const width = Math.min(370, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const estimatedHeight = Math.min(520, Math.max(180, window.innerHeight - 40));
    const top = rect.bottom + estimatedHeight + 10 > window.innerHeight
      ? Math.max(12, rect.top - Math.min(430, estimatedHeight) - 8)
      : rect.bottom + 8;
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }
}

function closeComposerOptions() {
  $("#composer-options-popover")?.classList.add("hidden");
  conversationState.optionAnchor = null;
}

function applyComposerOptionValue(value) {
  const separator = String(value || "").indexOf(":");
  const kind = separator >= 0 ? String(value).slice(0, separator) : "";
  const raw = separator >= 0 ? String(value).slice(separator + 1) : "";
  if (kind === "model") {
    conversationState.model = raw;
    conversationEnsureModelValues();
  } else if (kind === "ratio") {
    conversationState.ratio = raw;
  } else if (kind === "duration") {
    conversationState.duration = Number(raw);
  } else if (kind === "resolution") {
    conversationState.resolution = raw;
  }
  if (kind === "ratio" || kind === "duration") {
    conversationRewritePromptParameters();
  }
  conversationSyncComposer();
  conversationSaveDraft();
  closeComposerOptions();
}

function conversationPrepareFormFromComposer(prompt, { deriveTitle = true } = {}) {
  const form = $("#new-project-form");
  if (!form) return;
  if ($("#home-idea")) $("#home-idea").value = prompt;
  const duration = form.elements.duration_seconds;
  if (duration && Array.from(duration.options).some(option => option.value === String(conversationState.duration))) {
    duration.value = String(conversationState.duration);
  }
  const ratio = form.elements.aspect_ratio;
  if (ratio && Array.from(ratio.options).some(option => option.value === conversationState.ratio)) {
    ratio.value = conversationState.ratio;
  }
  if (deriveTitle && !form.elements.title.value.trim()) {
    const product = form.elements.product_name.value.trim();
    form.elements.title.value = product ? `${product} · 营销视频` : prompt.replace(/\s+/g, " ").slice(0, 36) || "新营销视频";
  }
  renderCreateWorkbench();
}

async function conversationCreateProject() {
  const values = createFormValues();
  const data = {
    title: values.title,
    product_name: values.product_name,
    marketing_goal: values.marketing_goal,
    audience: values.audience,
    primary_selling_point: values.primary_selling_point,
    call_to_action: values.call_to_action,
    tone: values.tone || "",
    duration_seconds: Number(values.duration_seconds || conversationState.duration),
    aspect_ratio: values.aspect_ratio || conversationState.ratio,
    platform: values.platform,
    visual_style: values.visual_style,
    required_elements: values.required_elements || "",
    negative_constraints: values.negative_constraints || "",
    asset_links: state.selectedAssets.map((item, index) => ({
      asset_id: item.asset_id,
      role: item.role,
      is_locked: item.is_locked,
      sort_order: index,
    })),
  };
  state.project = await api("/api/projects", { method: "POST", body: JSON.stringify(data) });
  state.projects = await api("/api/projects");
  state.view = "chat";
  state.railView = "new";
  state.selectedShotIndex = null;
  populateBrief();
  renderProjectList();
  await loadAvailableAssets();
  return state.project;
}

async function conversationRunGeneration(messageId) {
  if (!state.project) return;
  const assistant = conversationState.messages.find(message => message.id === messageId);
  const taskSteps = [
    { label: "理解营销任务与参考条件", status: "done" },
    { label: "生成结构化叙事与分镜", status: "running" },
    { label: "执行生成前一致性检查", status: "pending" },
    { label: "提交视频生成任务", status: "pending" },
  ];
  if (assistant) {
    assistant.steps = taskSteps;
    assistant.task = null;
    renderConversationThread();
  }
  try {
    await api(`/api/projects/${state.project.id}/plan`, { method: "POST" });
    state.project = await api(`/api/projects/${state.project.id}`);
    assistant.steps[1].status = "done";
    assistant.steps[2].status = "running";
    renderConversationThread();

    let evaluation;
    try {
      evaluation = await api(`/api/projects/${state.project.id}/evaluate`, { method: "POST" });
      state.project = await api(`/api/projects/${state.project.id}`);
      assistant.steps[2].status = "done";
    } catch (error) {
      assistant.steps[2].status = "failed";
      assistant.steps[3].status = "pending";
      conversationUpdateMessage(messageId, {
        content: `叙事方案已生成，但生成前检查没有通过：${error.message}`,
        missingFields: [],
      });
      return;
    }
    assistant.steps[3].status = "running";
    renderConversationThread();
    const task = await api(`/api/projects/${state.project.id}/generate`, {
      method: "POST",
      body: JSON.stringify({
        model: conversationState.model,
        ratio: conversationState.ratio,
        duration_seconds: Number(conversationState.duration),
        resolution: conversationState.resolution,
      }),
    });
    state.project = await api(`/api/projects/${state.project.id}`);
    assistant.steps[3].status = task.status === "failed" ? "failed" : "done";
    conversationUpdateMessage(messageId, {
      content: task.status === "succeeded"
        ? "视频已生成并回存到素材资产。"
        : task.error_code === "provider_not_configured"
          ? "视频任务已记录，但当前没有配置视频 Provider。配置后可以从这条消息继续生成。"
          : `视频任务状态：${statusLabel(task.status)}${task.error_message ? `。${task.error_message}` : ""}`,
      task,
      plan: state.project.plan?.plan || null,
      params: assistant.params || conversationParameters(),
    });
    conversationState.prompt = "";
    try {
      localStorage.removeItem(conversationDraftStorageKey());
    } catch {
      // Ignore unavailable storage.
    }
    conversationSyncComposer();
    renderConversationContextSummary();
    await loadAvailableAssets();
    state.projects = await api("/api/projects");
    renderProjectList();
    renderConversationRecentProjects();
  } catch (error) {
    if (assistant) assistant.steps?.forEach(step => {
      if (step.status === "running") step.status = "failed";
    });
    conversationUpdateMessage(messageId, {
      content: `本次处理没有完成：${error.message}`,
      missingFields: [],
    });
    if (state.project?.id) {
      state.project = await api(`/api/projects/${state.project.id}`).catch(() => state.project);
      state.projects = await api("/api/projects").catch(() => state.projects);
      renderProjectList();
      renderConversationRecentProjects();
      renderConversationContextSummary();
    }
  }
}

async function sendConversationPrompt(source = "landing") {
  if (conversationState.pending) return;
  const activePrompt = source === "chat" ? $("#conversation-chat-idea")?.value || "" : $("#home-idea")?.value || "";
  const prompt = activePrompt.trim();
  if (!prompt) {
    toast("先描述希望生成的视频内容", "error");
    return;
  }
  conversationSetPrompt(prompt);
  conversationState.pending = true;
  conversationSyncComposer();
  if (!state.project) {
    conversationState.messages = [];
    conversationAddMessage({
      role: "user",
      content: prompt,
      params: conversationParameters(),
    });
    conversationPrepareFormFromComposer(prompt, { deriveTitle: false });
    recognizeExplicitConditions({ quiet: true });
    conversationPrepareFormFromComposer(prompt);
    const missing = createMissingFields();
    if (missing.length) {
      conversationAddMessage({
        role: "assistant",
        content: "我已经整理出这一轮任务，但还需要确认以下业务事实，避免系统编造产品或卖点。",
        missingFields: missing,
      });
      $("#empty-state")?.classList.add("hidden");
      $("#conversation-workspace")?.classList.remove("hidden");
      $("#conversation-project-title").textContent = "正在整理创作任务";
      $("#conversation-project-meta").textContent = "补充条件后将继续生成";
      renderConversationContextSummary();
      conversationState.pending = false;
      conversationSyncComposer();
      openConversationBrief();
      return;
    }
    conversationSetPrompt("");
    try {
      const project = await conversationCreateProject();
      conversationState.draftProjectId = project.id;
      conversationState.messages = conversationState.messages;
      conversationSaveMessages();
      const assistant = conversationAddMessage({
        role: "assistant",
        content: "已确认项目条件。我会先生成叙事与分镜，再提交这一轮的视频任务。",
        params: conversationParameters(),
        sourcePrompt: prompt,
        templateId: conversationState.activeTemplateId || null,
        selectedAssetIds: state.selectedAssets.map(item => item.asset_id),
      });
      renderConversationProject();
      await conversationRunGeneration(assistant.id);
    } catch (error) {
      conversationAddMessage({ role: "assistant", content: `项目创建失败：${error.message}` });
      toast(error.message, "error");
    } finally {
      conversationState.pending = false;
      conversationSyncComposer();
    }
    return;
  }

  conversationAddMessage({
    role: "user",
    content: prompt,
    params: conversationParameters(),
  });
  if (state.project.missing_conditions?.length) {
    conversationAddMessage({
      role: "assistant",
      content: "当前项目还有未确认的业务条件。补齐后我会继续生成叙事与视频。",
      missingFields: state.project.missing_conditions.map(item => item.label || item),
    });
    conversationState.pending = false;
    conversationSyncComposer();
    return;
  }
  const assistant = conversationAddMessage({
    role: "assistant",
    content: "我会按当前项目条件和这轮参数重新整理叙事方案，再提交视频生成。",
    params: conversationParameters(),
    sourcePrompt: prompt,
    templateId: conversationState.activeTemplateId || null,
    selectedAssetIds: state.selectedAssets.map(item => item.asset_id),
  });
  conversationSetPrompt("");
  await conversationRunGeneration(assistant.id);
  conversationState.pending = false;
  conversationSyncComposer();
}

function conversationAction(action) {
  if (action === "open-canvas") {
    state.view = "plan";
    renderProject();
    return;
  }
  if (action === "review") {
    state.view = "review";
    renderProject();
    return;
  }
  if (action === "regenerate") {
    const assistant = conversationAddMessage({
      role: "assistant",
      content: "正在根据当前模型、比例、时长和分辨率重新生成。",
      params: conversationParameters(),
    });
    conversationRunGeneration(assistant.id);
    return;
  }
  if (action === "shorter") {
    conversationState.duration = Math.max(5, Math.min(conversationState.duration - 5, 10));
    conversationSyncComposer();
    $("#conversation-chat-idea").value = "保持当前创意方向，生成一版更短、更紧凑的视频。";
    $("#conversation-chat-idea").focus();
    return;
  }
  if (action === "hook") {
    $("#conversation-chat-idea").value = "强化前三秒 Hook，让开场动作和视觉反差更快建立。";
    $("#conversation-chat-idea").focus();
    return;
  }
  if (action === "cta") {
    $("#conversation-chat-idea").value = "保留当前分镜，换一个更自然的行动引导结尾。";
    $("#conversation-chat-idea").focus();
  }
}

function conversationModelId(value) {
  return CONVERSATION_VIDEO_MODELS.find(model => model.id === value || model.label === value)?.id || conversationState.model;
}

function conversationMessageSource(messageId) {
  const index = conversationState.messages.findIndex(message => message.id === messageId);
  const message = conversationState.messages[index];
  if (!message) return null;
  if (message.sourcePrompt) return message;
  const taskPrompt = message.task?.actual_prompt || message.task?.prompt;
  if (taskPrompt) return { ...message, sourcePrompt: taskPrompt };
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (conversationState.messages[cursor].role === "user") {
      return { ...message, sourcePrompt: conversationState.messages[cursor].content };
    }
  }
  return message;
}

function restoreConversationMessage(messageId, partial = false) {
  const message = conversationMessageSource(messageId);
  if (!message) return;
  const taskParameters = message.task?.parameters || {};
  const params = {
    model: message.params?.model || message.task?.model || taskParameters.requested_model,
    ratio: message.params?.ratio || taskParameters.requested_aspect_ratio || taskParameters.aspect_ratio,
    duration: message.params?.duration || taskParameters.requested_duration_seconds || taskParameters.duration_seconds,
    resolution: message.params?.resolution || taskParameters.requested_resolution,
  };
  conversationState.model = conversationModelId(params.model);
  if (params.ratio) conversationState.ratio = params.ratio;
  if (params.duration) conversationState.duration = Number(params.duration);
  if (params.resolution) conversationState.resolution = String(params.resolution).toLowerCase();
  conversationEnsureModelValues({ preserveCurrent: true });
  conversationState.activeTemplateId = message.templateId || null;
  const historicalAssetIds = (taskParameters.references || [])
    .map(reference => reference?.asset_id)
    .filter(Boolean);
  const assetIds = message.selectedAssetIds?.length
    ? message.selectedAssetIds
    : historicalAssetIds.length
      ? historicalAssetIds
      : (state.project?.assets || []).map(asset => asset.id);
  state.selectedAssets = assetIds.map(assetId => {
    const linked = (state.project?.assets || []).find(asset => asset.id === assetId);
    const requested = (taskParameters.references || []).find(reference => reference?.asset_id === assetId);
    return {
      asset_id: assetId,
      role: linked?.role || requested?.role || "style",
      is_locked: Boolean(linked?.is_locked || requested?.is_locked),
    };
  });
  conversationState.prompt = partial
    ? "基于当前生成结果做局部修改。请保留其他镜头和参数，只修改我接下来指定的内容："
    : message.sourcePrompt || "";
  conversationSyncComposer();
  conversationSaveDraft();
  $("#conversation-chat-idea")?.focus();
  const thread = $("#conversation-thread");
  if (thread) thread.scrollTop = thread.scrollHeight;
}

function openSavePromptTemplate(messageId) {
  const message = conversationMessageSource(messageId);
  if (!message?.sourcePrompt) {
    toast("这条结果没有可保存的原始提示词", "error");
    return;
  }
  conversationState.savePromptTarget = {
    content: message.sourcePrompt,
    sourceTaskId: message.task?.id || null,
  };
  const form = $("#save-prompt-template-form");
  form?.reset();
  const firstLine = String(message.sourcePrompt).split("\n").find(line => line.trim())?.replace(/^[【#\s]+|[】\s]+$/g, "") || "";
  form.elements.title.value = firstLine.slice(0, 60) || "营销视频提示词";
  form.elements.content.value = message.sourcePrompt;
  $("#save-prompt-template-backdrop")?.classList.remove("hidden");
  $("#save-prompt-template-dialog")?.classList.remove("hidden");
  form.elements.title.focus();
}

function closeSavePromptTemplate() {
  $("#save-prompt-template-backdrop")?.classList.add("hidden");
  $("#save-prompt-template-dialog")?.classList.add("hidden");
  conversationState.savePromptTarget = null;
}

async function loadSavedPromptTemplates() {
  try {
    conversationState.savedTemplates = await api("/api/prompt-templates");
    if (!$("#template-dialog")?.classList.contains("hidden")) renderTemplateCatalog();
  } catch {
    conversationState.savedTemplates = [];
  }
}

async function savePromptTemplate(event) {
  event?.preventDefault();
  const form = $("#save-prompt-template-form");
  if (!form?.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form).entries());
  try {
    await api("/api/prompt-templates", {
      method: "POST",
      body: JSON.stringify({
        title: values.title,
        content: values.content,
        summary: values.summary || "",
        tags: viralItems(values.tags),
        source_task_id: conversationState.savePromptTarget?.sourceTaskId || null,
      }),
    });
    await loadSavedPromptTemplates();
    closeSavePromptTemplate();
    toast("已保存到我的模板");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function saveGeneratedAsset(messageId) {
  const message = conversationState.messages.find(item => item.id === messageId);
  const assetId = message?.task?.output?.asset_id;
  if (!assetId) {
    toast("生成结果还没有回存资产", "error");
    return;
  }
  navigate("assets");
  await loadAvailableAssets();
  openAssetDetail(assetId);
}

function handleConversationResultAction(action, messageId) {
  if (action === "continue-edit") {
    restoreConversationMessage(messageId, false);
    return;
  }
  if (action === "partial-edit") {
    restoreConversationMessage(messageId, true);
    return;
  }
  if (action === "save-template") {
    openSavePromptTemplate(messageId);
    return;
  }
  if (action === "save-asset") {
    saveGeneratedAsset(messageId);
    return;
  }
  if (action === "regenerate") {
    regenerateConversationMessage(messageId);
    return;
  }
  conversationAction(action);
}

async function regenerateConversationMessage(messageId) {
  if (conversationState.pending) return;
  const source = conversationMessageSource(messageId);
  if (!source) {
    toast("找不到这条结果的生成上下文", "error");
    return;
  }
  restoreConversationMessage(messageId, false);
  const assistant = conversationAddMessage({
    role: "assistant",
    content: "正在沿用这条结果的提示词、素材与生成参数重新生成。",
    params: conversationParameters(),
    sourcePrompt: source.sourcePrompt,
    templateId: source.templateId || conversationState.activeTemplateId || null,
    selectedAssetIds: state.selectedAssets.map(item => item.asset_id),
  });
  conversationState.pending = true;
  conversationSyncComposer();
  try {
    await conversationRunGeneration(assistant.id);
  } finally {
    conversationState.pending = false;
    conversationSyncComposer();
  }
}

function bindConversationEvents() {
  if (conversationState.eventsBound) return;
  conversationState.eventsBound = true;

  $("#home-idea")?.addEventListener("input", event => {
    conversationState.prompt = event.target.value;
    conversationSaveDraft();
    conversationSyncComposer();
  });
  $("#conversation-chat-idea")?.addEventListener("input", event => {
    conversationState.prompt = event.target.value;
    conversationSaveDraft();
    conversationSyncComposer();
  });
  $("#home-idea")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendConversationPrompt("landing");
    }
  });
  $("#conversation-chat-idea")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendConversationPrompt("chat");
    }
  });
  $("#hero-create-btn")?.addEventListener("click", () => sendConversationPrompt("landing"));
  $("#conversation-chat-send")?.addEventListener("click", () => sendConversationPrompt("chat"));
  $("#conversation-back-home")?.addEventListener("click", showLanding);
  $("#conversation-open-canvas")?.addEventListener("click", () => conversationAction("open-canvas"));
  $("#conversation-open-assets")?.addEventListener("click", () => navigate("assets"));
  $("#conversation-chat-add")?.addEventListener("click", () => openConversationAssetPicker({ mode: "composer", source: "chat" }));
  $("#conversation-edit-brief")?.addEventListener("click", openConversationBrief);
  $("#close-brief-panel")?.addEventListener("click", closeConversationBrief);
  $("#conversation-open-brief")?.addEventListener("click", openConversationBrief);
  $("#composer-options-close")?.addEventListener("click", closeComposerOptions);
  $("#conversation-asset-picker-close")?.addEventListener("click", closeConversationAssetPicker);
  $("#conversation-asset-picker-backdrop")?.addEventListener("click", closeConversationAssetPicker);
  $("#conversation-asset-search")?.addEventListener("input", renderConversationAssetPicker);
  $("#composer-options-body")?.addEventListener("click", event => {
    const option = event.target.closest("[data-composer-option-value]");
    if (!option) return;
    event.preventDefault();
    event.stopPropagation();
    applyComposerOptionValue(option.dataset.composerOptionValue);
  });
  $("#template-dialog-close")?.addEventListener("click", closeTemplateDialog);
  $("#template-dialog-backdrop")?.addEventListener("click", closeTemplateDialog);
  $("#template-back-catalog")?.addEventListener("click", () => {
    $("#template-catalog").classList.remove("hidden");
    $("#template-use-form").classList.add("hidden");
  });

  document.addEventListener("click", event => {
    const optionButton = event.target.closest("[data-composer-option]");
    if (optionButton) {
      event.preventDefault();
      event.stopPropagation();
      openComposerOptions(optionButton.dataset.composerOption, optionButton);
      return;
    }
    const opt = event.target.closest("[data-composer-option-value]");
    if (opt) {
      applyComposerOptionValue(opt.dataset.composerOptionValue);
      return;
    }
    if (!event.target.closest(".composer-options-popover") && !event.target.closest("[data-composer-option]")) {
      closeComposerOptions();
    }
    const mode = event.target.closest("[data-conversation-mode]");
    if (mode) {
      conversationState.mode = mode.dataset.conversationMode;
      conversationSyncComposer();
      conversationSaveDraft();
      return;
    }
    const templateOpen = event.target.closest("[data-template-open]");
    if (templateOpen) {
      openTemplateDialog(templateOpen.dataset.templateOpen);
      return;
    }
    const templateSelect = event.target.closest("[data-template-select]");
    if (templateSelect) {
      renderTemplateUseForm(conversationTemplateById(templateSelect.dataset.templateSelect));
      return;
    }
    const templateCategory = event.target.closest("[data-template-category]");
    if (templateCategory) {
      conversationState.activeTemplateCategory = templateCategory.dataset.templateCategory;
      renderTemplateCatalog();
      return;
    }
    const recentProject = event.target.closest("[data-conversation-project]");
    if (recentProject) {
      selectProject(recentProject.dataset.conversationProject);
      return;
    }
    if (event.target.closest("[data-open-brief-panel]")) {
      openConversationBrief();
      return;
    }
    const resultAction = event.target.closest("[data-result-action]");
    if (resultAction) {
      handleConversationResultAction(resultAction.dataset.resultAction, resultAction.dataset.messageId || "");
      return;
    }
    const savedPrompt = event.target.closest("[data-saved-prompt-id]");
    if (savedPrompt) {
      const item = conversationState.savedTemplates.find(template => template.id === savedPrompt.dataset.savedPromptId);
      if (!item) return;
      conversationState.activeTemplateId = null;
      conversationSetPrompt(savedPrompt.dataset.savedPromptMode === "append" && conversationState.prompt.trim()
        ? `${conversationState.prompt.trim()}\n\n${item.content}`
        : item.content);
      closeTemplateDialog();
      toast(`已${savedPrompt.dataset.savedPromptMode === "append" ? "追加" : "替换"}「${item.title}」`);
      return;
    }
    const removeAsset = event.target.closest("[data-remove-composer-asset]");
    if (removeAsset) {
      state.selectedAssets = state.selectedAssets.filter(item => item.asset_id !== removeAsset.dataset.removeComposerAsset);
      conversationSyncComposer();
      conversationSaveDraft();
      return;
    }
    const templateSlot = event.target.closest("[data-template-slot]");
    if (templateSlot) {
      const template = conversationTemplateById(conversationState.activeTemplateId);
      const slot = template?.slots.find(item => item.label === templateSlot.dataset.templateSlot);
      openConversationAssetPicker({
        mode: "template-slot",
        source: "landing",
        type: templateSlot.dataset.templateSlotType,
        role: templateSlot.dataset.templateSlotRole,
        slotLabel: templateSlot.dataset.templateSlot,
        slotTitle: templateSlot.dataset.templateSlotTitle,
        selectedAssetId: template?.selectedMaterials?.[templateSlot.dataset.templateSlot],
      });
      return;
    }
    const action = event.target.closest("[data-conversation-action]");
    if (action) {
      conversationAction(action.dataset.conversationAction);
    }
  });

  $("#template-use-form")?.addEventListener("input", event => {
    if (event.target.matches("[data-template-field]")) refreshTemplatePromptPreview();
  });
  $("#conversation-asset-grid")?.addEventListener("click", event => {
    const asset = event.target.closest("[data-picker-asset]");
    if (asset) chooseConversationAsset(asset.dataset.pickerAsset);
  });
  $("#conversation-asset-input")?.addEventListener("change", event => {
    uploadConversationPickerAsset(event.target.files?.[0]);
    event.target.value = "";
  });
  $("#template-reset")?.addEventListener("click", () => {
    const template = conversationTemplateById(conversationState.activeTemplateId);
    if (template) renderTemplateUseForm(template);
  });
  $("#template-apply-replace")?.addEventListener("click", () => applyConversationTemplate("replace"));
  $("#template-apply-append")?.addEventListener("click", () => applyConversationTemplate("append"));
  $("#save-prompt-template-close")?.addEventListener("click", closeSavePromptTemplate);
  $("#save-prompt-template-cancel")?.addEventListener("click", closeSavePromptTemplate);
  $("#save-prompt-template-backdrop")?.addEventListener("click", closeSavePromptTemplate);
  $("#save-prompt-template-form")?.addEventListener("submit", savePromptTemplate);
}

function viralItems(value) {
  return String(value || "")
    .split(/[、，,；;\n]+/)
    .map(item => item.trim())
    .filter(Boolean);
}

function viralTemplateById(templateId = viralState.selectedId) {
  return viralState.templates.find(template => template.id === templateId) || null;
}

function renderViralTemplateLibrary() {
  const root = $("#viral-template-list");
  const count = $("#viral-template-count");
  const select = $("#viral-replicate-template");
  if (count) count.textContent = String(viralState.templates.length);
  if (root) {
    root.innerHTML = viralState.templates.length ? viralState.templates.map(template => `
      <button class="viral-template-card ${template.id === viralState.selectedId ? "active" : ""}" type="button" data-viral-template-id="${escapeHtml(template.id)}">
        <b>${escapeHtml(template.title)}</b>
        <small>${escapeHtml(template.template?.hook || template.template?.structure || "尚未填写 Hook")}</small>
        <footer><span>${escapeHtml(template.source_asset_name || "无源视频")}</span><span>${escapeHtml(formatDate(template.updated_at))}</span></footer>
      </button>
    `).join("") : `<div class="conversation-inspector-note">还没有确认的爆款模板。请先完成一条解析。</div>`;
  }
  if (select) {
    select.innerHTML = viralState.templates.length
      ? viralState.templates.map(template => `<option value="${escapeHtml(template.id)}">${escapeHtml(template.title)}</option>`).join("")
      : `<option value="">请先保存爆款模板</option>`;
    if (viralState.selectedId && viralState.templates.some(template => template.id === viralState.selectedId)) {
      select.value = viralState.selectedId;
    } else if (viralState.templates[0]) {
      viralState.selectedId = viralState.templates[0].id;
      select.value = viralState.selectedId;
    }
  }
  renderViralReplicationPreview();
}

function renderViralSourceAssets() {
  const select = $("#viral-source-asset");
  const preview = $("#viral-source-preview");
  if (!select) return;
  const videos = state.availableAssets.filter(asset => asset.asset_type === "video");
  const current = select.value;
  select.innerHTML = `<option value="">不使用源视频</option>${videos.map(asset => `
    <option value="${escapeHtml(asset.id)}">${escapeHtml(assetDisplayName(asset))}</option>
  `).join("")}`;
  if (videos.some(asset => asset.id === current)) select.value = current;
  const asset = videos.find(item => item.id === select.value);
  if (preview) {
    preview.innerHTML = asset
      ? `<video src="${escapeHtml(asset.file_url)}" controls playsinline preload="metadata"></video>`
      : "尚未选择参考视频。可以先在资产库上传爆款参考视频。";
  }
}

function renderViralReplicationPreview() {
  const root = $("#viral-replicate-preview");
  const template = viralTemplateById($("#viral-replicate-template")?.value || viralState.selectedId);
  if (!root) return;
  if (!template) {
    root.textContent = "选择一个爆款模板后查看保留项与变化项。";
    return;
  }
  const keep = template.template?.keep_items || [];
  const change = template.template?.change_items || [];
  root.textContent = `保留：${keep.join("、") || "Hook 机制与叙事结构"}\n变化：${change.join("、") || "人物、场景、商品与品牌表达"}\n证明方式：${template.template?.visual_proof || "尚未填写"}`;
}

function renderViralWorkspace(tab = viralState.tab) {
  viralState.tab = tab;
  $("#empty-state")?.classList.add("hidden");
  $("#conversation-workspace")?.classList.add("hidden");
  $("#workspace")?.classList.add("hidden");
  $("#viral-workspace")?.classList.remove("hidden");
  $("#viral-workspace-title").textContent = tab === "replicate" ? "爆款复刻" : "爆款解析";
  $$("[data-viral-tab]", $("#viral-workspace")).forEach(button => button.classList.toggle("active", button.dataset.viralTab === tab));
  $("#viral-analysis-panel")?.classList.toggle("hidden", tab !== "analysis");
  $("#viral-replicate-panel")?.classList.toggle("hidden", tab !== "replicate");
  setNavigationActive("factory");
  renderViralTemplateLibrary();
  renderViralSourceAssets();
}

async function loadViralTemplates() {
  viralState.loading = true;
  try {
    viralState.templates = await api("/api/viral-templates");
    if (!viralState.selectedId && viralState.templates[0]) viralState.selectedId = viralState.templates[0].id;
    renderViralTemplateLibrary();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    viralState.loading = false;
  }
}

async function openViralWorkspace(tab = "analysis") {
  await loadViralTemplates();
  renderViralWorkspace(tab);
}

async function saveViralTemplate(event) {
  event?.preventDefault();
  const form = $("#viral-template-form");
  if (!form?.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form).entries());
  const payload = {
    title: values.title,
    source_asset_id: values.source_asset_id || null,
    status: "confirmed",
    hook: values.hook || "",
    structure: values.structure || "",
    rhythm: values.rhythm || "",
    visual_proof: values.visual_proof || "",
    copy_pattern: values.copy_pattern || "",
    call_to_action: values.call_to_action || "",
    keep_items: viralItems(values.keep_items),
    change_items: viralItems(values.change_items),
    applicable_boundaries: values.applicable_boundaries || "",
    reference_asset_ids: values.source_asset_id ? [values.source_asset_id] : [],
  };
  const status = $("#viral-form-status");
  if (status) status.textContent = "保存中…";
  try {
    const created = await api("/api/viral-templates", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    viralState.selectedId = created.id;
    await loadViralTemplates();
    form.reset();
    renderViralSourceAssets();
    if (status) status.textContent = "已保存";
    toast("爆款结构已保存，可进入复刻");
  } catch (error) {
    if (status) status.textContent = "保存失败";
    toast(error.message, "error");
  }
}

function viralReplicationPrompt(template, values) {
  const body = template.template || {};
  const keep = (body.keep_items || []).join("、") || "Hook 机制、叙事顺序和商品证明";
  const change = (body.change_items || []).join("、") || "人物、场景、商品和品牌表达";
  const product = values.product_name || "自家产品";
  const selling = values.primary_selling_point || "核心卖点";
  return `【爆款复刻任务】
参考爆款结构：${template.title}
生成一条面向${values.audience || "目标人群"}的${conversationState.duration}秒、${conversationState.ratio}营销短视频。

【自家产品】
产品：${product}
核心卖点：${selling}
使用场景：${values.use_scene || "真实使用场景"}
发布平台：${values.platform || "抖音"}
行动引导：${values.call_to_action || "点击了解更多"}

【必须保持】
${keep}
Hook：${body.hook || "用具体可见的画面建立观看理由"}
叙事结构：${body.structure || "Hook → 价值证明 → 行动引导"}
节奏：${body.rhythm || "前三秒建立注意力，中段完成证明，结尾收束"}
商品证明：${body.visual_proof || "通过真实使用动作和可见结果证明卖点"}

【必须改变】
${change}
不得复制原视频人物、品牌、文案、音乐或具体素材。

【约束】
${body.applicable_boundaries || "只复用内容机制，不复制原视频表达"}
不编造未提供的产品功能、数据和功效。`;
}

function beginViralReplication() {
  const form = $("#viral-replicate-form");
  if (!form?.reportValidity()) return;
  const template = viralTemplateById($("#viral-replicate-template")?.value);
  if (!template) {
    toast("请先选择或保存一条爆款模板", "error");
    return;
  }
  const values = Object.fromEntries(new FormData(form).entries());
  const prompt = viralReplicationPrompt(template, values);
  const projectForm = $("#new-project-form");
  const assign = (name, value) => {
    const field = projectForm?.elements?.[name];
    if (field) field.value = value || "";
  };
  assign("title", `${values.product_name} · ${template.title}复刻`);
  assign("product_name", values.product_name);
  assign("marketing_goal", "爆款结构复刻与转化");
  assign("audience", values.audience || "");
  assign("primary_selling_point", values.primary_selling_point);
  assign("call_to_action", values.call_to_action || "点击了解更多");
  assign("platform", values.platform || "抖音");
  assign("visual_style", values.use_scene ? `真实场景：${values.use_scene}` : "真实商业质感");
  assign("tone", "");
  assign("required_elements", "");
  assign("negative_constraints", "不得复制原视频人物、品牌、文案、音乐或具体素材");
  assign("duration_seconds", String(conversationState.duration));
  assign("aspect_ratio", conversationState.ratio);
  conversationSetPrompt(prompt);
  renderCreateWorkbench();
  showLanding();
  toast("已把爆款结构带入新对话");
}

function bindViralEvents() {
  if (viralState.eventsBound) return;
  viralState.eventsBound = true;
  $("#viral-factory-btn")?.addEventListener("click", () => openViralWorkspace("analysis"));
  $("#viral-new-template")?.addEventListener("click", () => renderViralWorkspace("analysis"));
  $("#viral-template-form")?.addEventListener("submit", saveViralTemplate);
  $("#viral-source-asset")?.addEventListener("change", renderViralSourceAssets);
  $("#viral-replicate-template")?.addEventListener("change", event => {
    viralState.selectedId = event.target.value || null;
    renderViralTemplateLibrary();
  });
  $("#viral-create-replication")?.addEventListener("click", beginViralReplication);
  $("#viral-reset-replicate")?.addEventListener("click", () => $("#viral-replicate-form")?.reset());
  $("#viral-template-list")?.addEventListener("click", event => {
    const card = event.target.closest("[data-viral-template-id]");
    if (!card) return;
    viralState.selectedId = card.dataset.viralTemplateId;
    renderViralTemplateLibrary();
    renderViralWorkspace("replicate");
  });
  $$("[data-viral-tab]", $("#viral-workspace")).forEach(button => {
    button.addEventListener("click", () => renderViralWorkspace(button.dataset.viralTab));
  });
}

function renderProject() {
  if (!state.project) {
    showEmpty();
    return;
  }
  $("#top-project-name").textContent = state.project.title;
  $("#project-title").textContent = state.project.title;
  $("#project-summary").textContent = `${state.project.product_name} · ${state.project.marketing_goal} · ${state.project.duration_seconds} 秒 · ${state.project.aspect_ratio}${state.project.platform ? ` · ${state.project.platform}` : ""}`;
  const projectStatus = $("#project-status");
  projectStatus.textContent = statusLabel(state.project.status);
  projectStatus.className = `status-pill ${statusClass(state.project.status)}`;
  $("#project-updated").textContent = `更新于 ${formatDate(state.project.updated_at)}`;
  $("#status-spec").textContent = `${state.project.duration_seconds || "--"} 秒 · ${state.project.aspect_ratio || "--"}`;
  $("#status-version").textContent = state.project.plan?.version ? `v${state.project.plan.version}` : "未生成";
  const conditionTotal = 9;
  const missingCount = (state.project.missing_conditions || []).length;
  const completeness = Math.max(0, Math.round((conditionTotal - missingCount) / conditionTotal * 100));
  const completenessNode = $("#status-completeness");
  completenessNode.textContent = `${completeness}%`;
  completenessNode.className = completeness === 100 ? "success" : completeness >= 60 ? "warning" : "danger";
  const consistencyNode = $("#status-consistency");
  const verdict = state.project.evaluation?.scores?.verdict;
  consistencyNode.textContent = verdict ? statusLabel(verdict) : "未检查";
  consistencyNode.className = verdict ? statusClass(verdict) : "";

  renderProjectList();
  renderHome();
  renderAssets();
  renderPlan();
  workflowRenderCanvas();
  renderEvaluation();
  renderGeneration();
  renderInspector();

  if (state.view === "chat") {
    $("#conversation-workspace")?.classList.remove("hidden");
    $("#empty-state")?.classList.add("hidden");
    $("#workspace")?.classList.add("hidden");
    $("#viral-workspace")?.classList.add("hidden");
    setNavigationActive("generate");
    renderConversationProject();
    return;
  }

  showWorkspace();
  setNavigationActive(
    state.railView === "assets"
      ? "assets"
      : state.view === "plan" || state.view === "review"
        ? "canvas"
        : "generate"
  );
  $$(".view-panel").forEach(panel => panel.classList.add("hidden"));
  $(`#view-${state.view}`)?.classList.remove("hidden");
}

function renderHome() {
  if (!state.project) return;
  const required = ["title", "product_name", "marketing_goal", "audience", "primary_selling_point", "call_to_action", "platform", "visual_style"];
  const complete = Math.round(required.filter(key => String(state.project[key] || "").trim()).length / required.length * 100);
  $("#home-brief-score").textContent = `${complete}%`;
  $("#home-assets-count").textContent = String(state.project.assets?.length || 0);
  $("#home-shots-count").textContent = String(state.project.plan?.plan?.shots?.length || 0);
  $("#home-eval-score").textContent = state.project.evaluation?.scores?.score ?? "--";
  $("#home-product").textContent = state.project.product_name || "--";
  $("#home-goal").textContent = state.project.marketing_goal || "--";
  $("#home-audience").textContent = state.project.audience || "--";
  $("#home-selling-point").textContent = state.project.primary_selling_point || "--";
  const pill = $("#home-ready-pill");
  const ready = state.project.plan && state.project.evaluation?.scores?.verdict === "ready";
  pill.textContent = ready ? "可进入生成" : state.project.plan ? "等待检查" : complete === 100 ? "条件已就绪" : "待完善";
  pill.className = `status-pill ${ready ? "success" : "neutral"}`;
}

function populateBrief() {
  const form = $("#brief-form");
  if (!state.project) return;
  Object.keys({
    title: 1, product_name: 1, marketing_goal: 1, audience: 1, tone: 1,
    primary_selling_point: 1, call_to_action: 1, duration_seconds: 1,
    aspect_ratio: 1, platform: 1, visual_style: 1, required_elements: 1, negative_constraints: 1,
  }).forEach(key => {
    const field = form.elements[key];
    if (field) field.value = state.project[key] ?? "";
  });
}

async function saveBrief() {
  if (!state.project) return;
  const form = $("#brief-form");
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form).entries());
  data.duration_seconds = Number(data.duration_seconds);
  const button = $("#save-brief");
  setBusy(button, true, "保存中…");
  try {
    state.project = await api(`/api/projects/${state.project.id}`, { method: "PATCH", body: JSON.stringify(data) });
    toast("创意条件已保存");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

const ASSET_TYPE_LABELS = {
  image: "图片",
  video: "视频",
  audio: "音频",
  text: "文本",
  file: "文件",
};

const ASSET_ROLE_LABELS = {
  product: "商品",
  person: "人物",
  scene: "场景",
  style: "风格参考",
  first_frame: "首帧",
  last_frame: "尾帧",
  reference_video: "参考视频",
  generated_film: "生成成片",
};

const ASSET_SOURCE_LABELS = {
  upload: "本地上传",
  generated: "视频生成",
  project_import: "项目导入",
};

const ANALYSIS_STATUS_LABELS = {
  unreviewed: "未分析",
  draft: "待确认",
  confirmed: "已确认",
};

function analysisStatus(analysis) {
  return analysis?.status || "unreviewed";
}

function analysisStatusLabel(analysis) {
  return ANALYSIS_STATUS_LABELS[analysisStatus(analysis)] || "未分析";
}

function analysisAttributes(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function attributePills(values, empty = "未提取") {
  const items = analysisAttributes(values);
  return items.length
    ? items.map(item => `<span>${escapeHtml(item)}</span>`).join("")
    : `<span class="muted">${escapeHtml(empty)}</span>`;
}

function assetRoles(asset) {
  if (Array.isArray(asset?.roles) && asset.roles.length) return asset.roles;
  if (Array.isArray(asset?.usage_roles) && asset.usage_roles.length) return asset.usage_roles;
  return asset?.role ? [asset.role] : [];
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!value) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function assetExtension(asset) {
  const suffix = String(asset?.filename || "").split(".").pop();
  return suffix && suffix !== asset?.filename ? suffix.toUpperCase().slice(0, 5) : "FILE";
}

function assetPreview(asset) {
  if (asset.asset_type === "image") {
    return `<img src="${escapeHtml(asset.file_url)}" alt="${escapeHtml(assetDisplayName(asset))}" loading="lazy">`;
  }
  if (asset.asset_type === "video") {
    return `
      <video src="${escapeHtml(asset.file_url)}" muted preload="metadata" aria-label="${escapeHtml(assetDisplayName(asset))}"></video>
      <span class="asset-preview-play">▶</span>
    `;
  }
  const glyph = asset.asset_type === "audio" ? "♫" : asset.asset_type === "text" ? "T" : assetExtension(asset);
  return `<span class="asset-preview-glyph">${escapeHtml(glyph)}</span>`;
}

function matchesAssetCollection(asset, collection) {
  if (collection === "recent") return Boolean(asset.last_used_at);
  if (collection === "favorites") return Boolean(asset.is_favorite);
  return true;
}

function renderAssets() {
  const root = $("#asset-library-grid");
  if (!root) return;
  const assets = state.availableAssets || [];
  const currentProjectId = state.project?.id;

  const collections = {
    all: assets.length,
    recent: assets.filter(asset => matchesAssetCollection(asset, "recent")).length,
    favorites: assets.filter(asset => matchesAssetCollection(asset, "favorites")).length,
  };
  Object.entries(collections).forEach(([key, count]) => {
    const node = $(`[data-collection-count="${key}"]`);
    if (node) node.textContent = String(count);
  });
  const typeCounts = { all: assets.length, image: 0, video: 0, audio: 0, text: 0, file: 0 };
  const roleCounts = { all: assets.length, product: 0, person: 0, scene: 0, style: 0, reference_video: 0, generated_film: 0 };
  assets.forEach(asset => {
    if (asset.asset_type in typeCounts) typeCounts[asset.asset_type] += 1;
    assetRoles(asset).forEach(role => {
      if (role in roleCounts) roleCounts[role] += 1;
    });
  });
  Object.entries(typeCounts).forEach(([key, count]) => {
    const node = $(`[data-type-count="${key}"]`);
    if (node) node.textContent = String(count);
  });
  Object.entries(roleCounts).forEach(([key, count]) => {
    const node = $(`[data-role-count="${key}"]`);
    if (node) node.textContent = String(count);
  });

  $$("[data-asset-collection]").forEach(button => {
    button.classList.toggle("active", button.dataset.assetCollection === state.assetCollection);
  });
  $$("[data-asset-type]").forEach(button => {
    button.classList.toggle("active", button.dataset.assetType === state.assetTypeFilter);
  });
  $$("[data-asset-role-filter]").forEach(button => {
    button.classList.toggle("active", button.dataset.assetRoleFilter === state.assetRoleFilter);
  });
  const nameNode = $("#asset-current-project-name");
  if (nameNode) nameNode.textContent = state.project?.title || "未选择";

  const query = state.assetLibraryQuery.trim().toLowerCase();
  let filtered = assets.filter(asset => {
    if (!matchesAssetCollection(asset, state.assetCollection)) return false;
    if (state.assetTypeFilter !== "all" && asset.asset_type !== state.assetTypeFilter) return false;
    if (state.assetRoleFilter !== "all" && !assetRoles(asset).includes(state.assetRoleFilter)) return false;
    if (!query) return true;
    return `${assetDisplayName(asset)} ${asset.filename || ""} ${asset.description || ""} ${asset.sha256 || ""}`
      .toLowerCase()
      .includes(query);
  });
  if (state.assetCollection === "recent") {
    filtered = filtered.sort((a, b) => String(b.last_used_at || "").localeCompare(String(a.last_used_at || "")));
  }

  const summary = $("#asset-filter-summary");
  if (summary) summary.textContent = `${filtered.length} 项资产`;
  const empty = $("#asset-library-empty");
  if (empty) {
    empty.classList.toggle("hidden", filtered.length > 0);
    empty.innerHTML = assets.length
      ? `<span>⌕</span><b>当前筛选下没有资产</b><p>调整素材类型、用途或搜索词后再查看。</p>`
      : `<span>＋</span><b>资产库还没有内容</b><p>上传图片、视频、音频、文本或文件，系统会计算 SHA256 并按可用条件运行 ffprobe。</p>`;
  }

  root.innerHTML = filtered.map(asset => {
    const roles = assetRoles(asset);
    const roleLabels = roles.length
      ? roles.map(role => ASSET_ROLE_LABELS[role] || role).join(" · ")
      : "用途未指定";
    const linkedCurrentProject = Boolean(
      currentProjectId && (state.project?.assets || []).some(item => item.id === asset.id)
    );
    const mediaStatus = asset.media?.status === "verified" ? "媒体事实已核验" : "仅文件事实";
    const visualStatus = analysisStatusLabel(asset.analysis);
    return `
      <article class="asset-card ${asset.is_favorite ? "is-favorite" : ""}" data-asset-card="${escapeHtml(asset.id)}">
        <button class="asset-card-open" type="button" data-asset-open="${escapeHtml(asset.id)}" aria-label="查看 ${escapeHtml(assetDisplayName(asset))} 详情">
          <span class="asset-card-media type-${escapeHtml(asset.asset_type || "file")}">
            ${assetPreview(asset)}
            <span class="asset-type-badge">${escapeHtml(ASSET_TYPE_LABELS[asset.asset_type] || "文件")}</span>
            ${asset.source === "generated" ? `<span class="asset-generated-badge">生成成片</span>` : ""}
          </span>
          <span class="asset-card-copy">
            <span class="asset-card-title"><b>${escapeHtml(assetDisplayName(asset))}</b><small>${escapeHtml(roleLabels)}</small></span>
            <span class="asset-card-facts">
              <span>${escapeHtml(asset.extension || assetExtension(asset))}</span>
              <span>${formatBytes(asset.size_bytes)}</span>
              <span>${escapeHtml(mediaStatus)}</span>
            </span>
            <span class="asset-card-footer">
              <span>${asset.project_count || 0} 个项目引用</span>
              <span class="asset-visual-status ${escapeHtml(analysisStatus(asset.analysis))}">视觉 · ${escapeHtml(visualStatus)}</span>
              ${linkedCurrentProject ? `<em>当前项目</em>` : ""}
            </span>
          </span>
        </button>
        <button class="asset-favorite-toggle ${asset.is_favorite ? "active" : ""}" type="button" data-asset-favorite="${escapeHtml(asset.id)}" aria-label="${asset.is_favorite ? "取消收藏" : "收藏资产"}" title="${asset.is_favorite ? "取消收藏" : "收藏资产"}">${asset.is_favorite ? "★" : "☆"}</button>
      </article>
    `;
  }).join("");
}

function closeAssetDetail() {
  $("#asset-detail-drawer")?.classList.add("hidden");
  $("#asset-detail-backdrop")?.classList.add("hidden");
  $("#asset-detail-drawer")?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("asset-detail-open");
  state.selectedAssetId = null;
}

function closeTrace() {
  $("#trace-drawer")?.classList.add("hidden");
  $("#trace-backdrop")?.classList.add("hidden");
  $("#trace-drawer")?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("trace-open");
}

function traceConditionRow(label, value) {
  return `<div class="trace-condition-row"><span>${escapeHtml(label)}</span><b>${escapeHtml(value || "未填写")}</b></div>`;
}

function renderTrace(trace) {
  const status = trace.integrity?.status || "review";
  const statusText = status === "complete" ? "证据链完整" : status === "blocked" ? "存在断裂关系" : "需要人工复核";
  const conditions = trace.project?.conditions || {};
  const plan = trace.plan;
  const assets = trace.assets || [];
  const shots = trace.shots || [];
  const task = trace.generation;
  const evaluation = trace.evaluation;
  const checks = trace.integrity?.checks || [];
  const summaries = {
    title: "项目名称",
    product_name: "产品",
    marketing_goal: "营销目标",
    audience: "目标受众",
    primary_selling_point: "核心卖点",
    call_to_action: "行动引导",
    visual_style: "视觉风格",
    required_elements: "必须出现",
    negative_constraints: "禁止出现",
    aspect_ratio: "画幅",
    duration_seconds: "时长",
    platform: "平台",
  };
  $("#trace-body").innerHTML = `
    <section class="trace-overview ${escapeHtml(status)}">
      <div>
        <span class="trace-overview-mark">${status === "complete" ? "✓" : status === "blocked" ? "×" : "!"}</span>
        <div>
          <b>${escapeHtml(statusText)}</b>
          <p>项目条件、方案、资产、提示词和任务状态由服务端一次读取并使用同一证据指纹封存。</p>
        </div>
      </div>
      <code>${escapeHtml(trace.trace_sha256 || "")}</code>
    </section>

    <section class="trace-integrity-grid">
      ${checks.map(check => `
        <article class="trace-integrity ${escapeHtml(check.status)}">
          <span>${check.status === "pass" ? "✓" : check.status === "fail" ? "×" : check.status === "warn" ? "!" : "i"}</span>
          <div><b>${escapeHtml(check.label)}</b><p>${escapeHtml(check.detail)}</p></div>
        </article>
      `).join("")}
    </section>

    <section class="trace-node">
      <header><span>01</span><div><b>项目条件</b><small>${escapeHtml(trace.project?.title || "")}</small></div></header>
      <div class="trace-condition-grid">
        ${Object.entries(summaries).map(([key, label]) => traceConditionRow(label, conditions[key])).join("")}
      </div>
    </section>

    <section class="trace-node">
      <header><span>02</span><div><b>叙事方案与镜头</b><small>${plan ? `v${escapeHtml(plan.version)} · ${shots.length} 个镜头` : "尚未形成方案"}</small></div></header>
      ${plan ? `
        <div class="trace-plan-meta">
          <span>方案 ID <code>${escapeHtml(plan.id)}</code></span>
          <span>创建时间 ${escapeHtml(formatDate(plan.created_at))}</span>
        </div>
        <div class="trace-shot-list">
          ${shots.map(shot => `
            <article class="trace-shot">
              <div class="trace-shot-head"><b>镜头 ${String(shot.index).padStart(2, "0")} · ${escapeHtml(shot.title || "未命名镜头")}</b><span>${escapeHtml(shot.start_seconds)}—${escapeHtml(shot.end_seconds)}s</span></div>
              <p>${escapeHtml(shot.prompt || "无提示词")}</p>
              <div class="trace-chip-row">
                ${shot.asset_ids.map(assetId => `<span>资产 ${escapeHtml(assetId.slice(0, 8))}</span>`).join("") || "<span>未绑定参考资产</span>"}
              </div>
            </article>
          `).join("")}
        </div>
      ` : `<div class="trace-empty">尚未形成镜头方案。</div>`}
    </section>

    <section class="trace-node">
      <header><span>03</span><div><b>参考资产与视觉条件</b><small>${assets.length} 个项目引用</small></div></header>
      <div class="trace-asset-list">
        ${assets.map(asset => `
          <article class="trace-asset">
            <div class="trace-asset-head">
              <b>${escapeHtml(asset.name || asset.id)}</b>
              <span class="status-pill ${asset.analysis?.status === "confirmed" ? "success" : "warning"}">${escapeHtml(analysisStatusLabel(asset.analysis))}</span>
            </div>
            <div class="trace-chip-row">
              <span>${escapeHtml(ASSET_ROLE_LABELS[asset.role] || asset.role || "未标注用途")}</span>
              ${asset.is_locked ? "<span>一致性锚点</span>" : ""}
              <span>SHA ${escapeHtml(String(asset.sha256 || "").slice(0, 12))}…</span>
            </div>
            <p>${escapeHtml(asset.analysis?.summary || "尚未形成视觉条件记录。")}</p>
          </article>
        `).join("") || `<div class="trace-empty">当前项目没有参考资产。</div>`}
      </div>
    </section>

    <section class="trace-node">
      <header><span>04</span><div><b>生成请求证据</b><small>${task ? statusLabel(task.status) : "尚未创建任务"}</small></div></header>
      ${task ? `
        <div class="trace-generation-grid">
          ${traceConditionRow("本地任务 ID", task.id)}
          ${traceConditionRow("使用方案", task.plan_id)}
          ${traceConditionRow("Provider", task.provider)}
          ${traceConditionRow("模型版本", task.model_version || "未回传")}
          ${traceConditionRow("服务端任务 ID", task.provider_task_id || "未返回")}
        </div>
        <details class="trace-prompt"><summary>查看实际提交提示词与参数</summary><pre>${escapeHtml(JSON.stringify({ prompt: task.prompt, parameters: task.parameters }, null, 2))}</pre></details>
      ` : `<div class="trace-empty">尚未创建真实视频任务，因此没有 Provider 证据。</div>`}
    </section>

    <section class="trace-node">
      <header><span>05</span><div><b>一致性检查</b><small>${evaluation ? statusLabel(evaluation.scores?.verdict) : "尚未运行"}</small></div></header>
      ${evaluation ? `
        <div class="trace-eval-summary">
          <b>${escapeHtml(evaluation.scores?.score ?? "--")}</b>
          <span>${escapeHtml(evaluation.scores?.summary || "")}</span>
        </div>
        ${(evaluation.checks || []).map(check => `
          <article class="trace-eval-check ${escapeHtml(check.status)}">
            <b>${escapeHtml(check.label)}</b>
            <span>${escapeHtml(check.detail)}</span>
          </article>
        `).join("")}
      ` : `<div class="trace-empty">尚未生成规则检查记录。</div>`}
    </section>
  `;
}

async function openTrace() {
  if (!state.project) return;
  $("#trace-drawer")?.classList.remove("hidden");
  $("#trace-backdrop")?.classList.remove("hidden");
  $("#trace-drawer")?.setAttribute("aria-hidden", "false");
  document.body.classList.add("trace-open");
  $("#trace-body").innerHTML = `<div class="asset-detail-loading">正在读取项目条件、视觉资产、镜头与生成依据…</div>`;
  try {
    state.trace = await api(`/api/projects/${state.project.id}/trace`);
    renderTrace(state.trace);
  } catch (error) {
    $("#trace-body").innerHTML = `<div class="asset-fact-notice"><b>无法读取证据链</b><p>${escapeHtml(error.message)}</p></div>`;
    toast(error.message, "error");
  }
}

function detailRow(label, value, options = {}) {
  return `<div class="asset-detail-row ${options.mono ? "mono" : ""}"><span>${escapeHtml(label)}</span><b>${options.html ? value : escapeHtml(value || "未取得")}</b></div>`;
}

function renderMediaFacts(media) {
  if (media?.status !== "verified") {
    const reason = media?.reason === "ffprobe_not_installed"
      ? "当前环境未安装 ffprobe。"
      : media?.reason === "ffprobe_failed"
        ? "ffprobe 无法解析该文件。"
        : "未取得可验证的媒体信息。";
    return `
      <div class="asset-fact-notice">
        <b>媒体信息暂不可用</b>
        <p>${escapeHtml(reason)} 系统不会补写宽高、时长或编码。</p>
      </div>
    `;
  }
  const rows = [];
  if (media.width && media.height) rows.push(detailRow("画面尺寸", `${media.width} × ${media.height} px`));
  if (media.duration_seconds !== undefined) rows.push(detailRow("时长", `${media.duration_seconds} 秒`));
  if (media.codec) rows.push(detailRow("编码", media.codec));
  if (media.fps) rows.push(detailRow("帧率", `${media.fps} fps`));
  if (media.format_name) rows.push(detailRow("封装格式", media.format_name));
  return `
    <div class="asset-fact-notice verified"><b>ffprobe 已验证</b><p>以下字段来自真实探测结果。</p></div>
    ${rows.length ? rows.join("") : detailRow("媒体字段", "探测器未返回可用数值")}
  `;
}

function renderVisualAnalysisSection(asset) {
  const analysis = asset.analysis;
  if (!analysis) {
    return `
      <section class="asset-detail-section visual-analysis-section">
        <div class="asset-detail-section-head">
          <h3>视觉条件核验</h3>
          <span class="status-pill neutral">未分析</span>
        </div>
        <div class="asset-fact-notice">
          <b>尚未形成可复核的视觉条件</b>
          <p>可以手工确认商品、人物、场景和风格特征，也可以在配置视觉模型后执行识别。未识别时不会自动补写资产事实。</p>
        </div>
        <div class="visual-analysis-actions">
          <button class="secondary-button compact" type="button" data-analysis-edit="${escapeHtml(asset.id)}">手工核验</button>
          <button class="primary-button compact" type="button" data-analysis-auto="${escapeHtml(asset.id)}">AI 识别</button>
        </div>
      </section>
    `;
  }
  return `
    <section class="asset-detail-section visual-analysis-section">
      <div class="asset-detail-section-head">
        <h3>视觉条件核验</h3>
        <span class="status-pill ${analysis.status === "confirmed" ? "success" : "warning"}">${escapeHtml(analysisStatusLabel(analysis))}</span>
      </div>
      <p class="visual-analysis-summary">${escapeHtml(analysis.summary || "未填写视觉摘要")}</p>
      <div class="visual-attribute-group"><span>身份特征</span><div>${attributePills(analysis.identity_attributes)}</div></div>
      <div class="visual-attribute-group"><span>外观特征</span><div>${attributePills(analysis.appearance_attributes)}</div></div>
      <div class="visual-attribute-group"><span>场景特征</span><div>${attributePills(analysis.scene_attributes)}</div></div>
      <div class="visual-attribute-group"><span>风格特征</span><div>${attributePills(analysis.style_attributes)}</div></div>
      <div class="visual-attribute-group"><span>必须保持</span><div>${attributePills(analysis.must_preserve)}</div></div>
      <div class="visual-attribute-group"><span>禁止变化</span><div>${attributePills(analysis.excluded_features)}</div></div>
      <div class="visual-analysis-meta">
        <span>来源：${escapeHtml(analysis.source === "vision" ? "视觉模型" : "手工核验")}</span>
        <span>版本：v${escapeHtml(analysis.version || "--")}</span>
        <span>模型：${escapeHtml(analysis.model || "未使用模型")}</span>
      </div>
      <div class="visual-analysis-actions">
        <button class="secondary-button compact" type="button" data-analysis-edit="${escapeHtml(asset.id)}">编辑并确认</button>
        <button class="secondary-button compact" type="button" data-analysis-auto="${escapeHtml(asset.id)}">重新识别</button>
      </div>
    </section>
  `;
}

function analysisTextarea(name, label, value, placeholder) {
  const text = analysisAttributes(value).join("\n");
  return `
    <label class="visual-analysis-field">
      <span>${escapeHtml(label)}</span>
      <textarea data-analysis-field="${escapeHtml(name)}" rows="3" placeholder="${escapeHtml(placeholder)}">${escapeHtml(text)}</textarea>
    </label>
  `;
}

function renderAssetAnalysisEditor(asset) {
  const analysis = asset.analysis || {};
  return `
    <section class="visual-analysis-editor">
      <div>
        <span class="panel-kicker">Visual condition review</span>
        <h3>核验视觉条件</h3>
        <p>这些字段将随镜头提示词和生成依据一起保存。AI 识别结果默认是草稿，必须人工确认。</p>
      </div>
      <div class="visual-analysis-editor-grid">
        <label class="visual-analysis-field full">
          <span>视觉摘要</span>
          <textarea data-analysis-field="summary" rows="4" placeholder="只写图片或视频中可观察到的内容">${escapeHtml(analysis.summary || "")}</textarea>
        </label>
        ${analysisTextarea("identity_attributes", "身份特征", analysis.identity_attributes, "例如：短发、黑色西装、固定人物身份")}
        ${analysisTextarea("appearance_attributes", "外观特征", analysis.appearance_attributes, "例如：透明磨砂瓶身、银色瓶盖")}
        ${analysisTextarea("scene_attributes", "场景特征", analysis.scene_attributes, "例如：室内自然光、浅色台面")}
        ${analysisTextarea("style_attributes", "风格特征", analysis.style_attributes, "例如：低饱和、留白、商业摄影")}
        ${analysisTextarea("must_preserve", "必须保持", analysis.must_preserve, "生成时不能漂移的细节")}
        ${analysisTextarea("excluded_features", "禁止变化", analysis.excluded_features, "不能新增或改变的内容")}
        <label class="visual-analysis-field">
          <span>核验状态</span>
          <select data-analysis-field="status">
            <option value="draft" ${analysis.status === "draft" ? "selected" : ""}>保存为待确认</option>
            <option value="confirmed" ${analysis.status !== "draft" ? "selected" : ""}>人工确认</option>
          </select>
        </label>
      </div>
      <div class="visual-analysis-editor-actions">
        <button class="secondary-button compact" type="button" data-analysis-cancel="${escapeHtml(asset.id)}">取消</button>
        <button class="primary-button compact" type="button" data-analysis-save="${escapeHtml(asset.id)}">保存新版本</button>
      </div>
    </section>
  `;
}

function renderAssetDetail(asset) {
  const roles = assetRoles(asset);
  const currentLinks = (asset.projects || []).filter(link => link.project_id === state.project?.id);
  const currentLink = currentLinks[0];
  const anyLocked = currentLinks.some(link => link.is_locked);
  const sourceTask = asset.source_task;
  const projects = asset.projects || [];
  const roleOptions = Object.entries(ASSET_ROLE_LABELS)
    .map(([value, label]) => `<option value="${escapeHtml(value)}" ${state.assetDefaultRole === value ? "selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");

  $("#asset-detail-title").textContent = assetDisplayName(asset);
  $("#asset-detail-body").innerHTML = `
    <section class="asset-detail-preview">
      <div class="asset-detail-visual type-${escapeHtml(asset.asset_type || "file")}">${assetPreview(asset)}</div>
      <div class="asset-detail-identity">
        <span class="asset-detail-type">${escapeHtml(ASSET_TYPE_LABELS[asset.asset_type] || "文件")} · ${escapeHtml(ASSET_SOURCE_LABELS[asset.source] || asset.source || "未知来源")}</span>
        <h3>${escapeHtml(assetDisplayName(asset))}</h3>
        <p>${escapeHtml(asset.description || "未填写资产说明。")}</p>
        <div class="asset-role-chips">${roles.length ? roles.map(role => `<span>${escapeHtml(ASSET_ROLE_LABELS[role] || role)}</span>`).join("") : `<span class="muted">用途未指定</span>`}</div>
      </div>
    </section>

    <section class="asset-detail-actions">
      <label><span>本次在项目中的用途</span><select id="asset-detail-role">${roleOptions}</select></label>
      <div>
        <button class="primary-button" type="button" data-asset-project-add="${escapeHtml(asset.id)}">加入当前项目</button>
        <button class="secondary-button" type="button" data-asset-project-lock="${escapeHtml(asset.id)}">${anyLocked ? "解除一致性锚点" : "锁定为一致性锚点"}</button>
        <button class="secondary-button" type="button" data-asset-to-canvas="${escapeHtml(asset.id)}">用于画布</button>
      </div>
      <div class="asset-detail-secondary-actions">
        <button type="button" data-asset-favorite="${escapeHtml(asset.id)}">${asset.is_favorite ? "★ 已收藏" : "☆ 收藏"}</button>
        <a href="${escapeHtml(asset.file_url)}" download="${escapeHtml(asset.filename)}">下载原文件</a>
        <button class="danger" type="button" data-asset-delete="${escapeHtml(asset.id)}">删除资产</button>
      </div>
    </section>

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>文件信息</h3><span>原始文件事实</span></div>
      ${detailRow("文件名", asset.filename)}
      ${detailRow("MIME", asset.content_type)}
      ${detailRow("大小", formatBytes(asset.size_bytes))}
      ${detailRow("SHA256", asset.sha256, { mono: true })}
      ${detailRow("存储路径", asset.storage_path, { mono: true })}
      ${detailRow("登记时间", formatDate(asset.created_at))}
    </section>

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>媒体信息</h3><span>${asset.media?.status === "verified" ? "ffprobe" : "未探测"}</span></div>
      ${renderMediaFacts(asset.media)}
    </section>

    ${renderVisualAnalysisSection(asset)}

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>资产角色</h3><span>${roles.length} 类用途</span></div>
      ${roles.length ? roles.map(role => detailRow(ASSET_ROLE_LABELS[role] || role, "资产级用途")).join("") : `<div class="asset-detail-empty">尚未指定用途；加入项目时会记录用途。</div>`}
    </section>

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>来源</h3><span>${escapeHtml(ASSET_SOURCE_LABELS[asset.source] || asset.source || "未知")}</span></div>
      ${detailRow("来源类型", ASSET_SOURCE_LABELS[asset.source] || asset.source || "未知")}
    </section>

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>来源生成任务</h3><span>${sourceTask ? "已关联" : "无"}</span></div>
      ${asset.source_task_id ? detailRow("来源任务 ID", asset.source_task_id, { mono: true }) : `<div class="asset-detail-empty">该资产来自本地上传，没有生成任务谱系。</div>`}
      ${sourceTask ? detailRow("任务状态", statusLabel(sourceTask.status)) : ""}
      ${sourceTask ? detailRow("任务项目", sourceTask.project_title || sourceTask.project_id) : ""}
      ${sourceTask ? detailRow("Provider / 模型", `${sourceTask.provider || "--"} / ${sourceTask.model || "--"}`) : ""}
    </section>

    <section class="asset-detail-section">
      <div class="asset-detail-section-head"><h3>关联项目</h3><span>${projects.length} 个引用</span></div>
      ${projects.length ? `<div class="asset-project-links">${projects.map(link => `
        <button type="button" data-asset-project-select="${escapeHtml(link.project_id)}">
          <span class="asset-project-mark">REEL</span>
          <span><b>${escapeHtml(link.project_title)}</b><small>${escapeHtml(ASSET_ROLE_LABELS[link.role] || link.role)} · ${link.is_locked ? "一致性锚点" : "普通引用"}</small></span>
          <i>›</i>
        </button>
      `).join("")}</div>` : `<div class="asset-detail-empty">尚无项目引用。资产仍保留在全局资产库中。</div>`}
    </section>

    <div class="asset-current-link-status ${currentLink ? "linked" : ""}">
      ${currentLink ? `当前项目已引用此资产（${escapeHtml(ASSET_ROLE_LABELS[currentLink.role] || currentLink.role)}${currentLink.is_locked ? " · 锚点" : ""}）` : "当前项目尚未引用此资产"}
    </div>
  `;
}

async function openAssetDetail(assetId) {
  state.selectedAssetId = assetId;
  $("#asset-detail-drawer")?.classList.remove("hidden");
  $("#asset-detail-backdrop")?.classList.remove("hidden");
  $("#asset-detail-drawer")?.setAttribute("aria-hidden", "false");
  document.body.classList.add("asset-detail-open");
  $("#asset-detail-title").textContent = "正在读取资产…";
  $("#asset-detail-body").innerHTML = `<div class="asset-detail-loading">读取文件、媒体与项目引用事实…</div>`;
  try {
    const asset = await api(`/api/assets/${encodeURIComponent(assetId)}`);
    if (state.selectedAssetId === assetId) renderAssetDetail(asset);
  } catch (error) {
    $("#asset-detail-body").innerHTML = `<div class="asset-fact-notice"><b>无法读取资产</b><p>${escapeHtml(error.message)}</p></div>`;
  }
}

async function openAssetAnalysisEditor(assetId) {
  try {
    const asset = await api(`/api/assets/${encodeURIComponent(assetId)}`);
    state.selectedAssetId = assetId;
    $("#asset-detail-title").textContent = `视觉条件 · ${assetDisplayName(asset)}`;
    $("#asset-detail-body").innerHTML = renderAssetAnalysisEditor(asset);
  } catch (error) {
    toast(error.message, "error");
  }
}

function collectAssetAnalysisEditor() {
  const body = $("#asset-detail-body");
  const values = Object.fromEntries(
    $$("[data-analysis-field]", body).map(input => [input.dataset.analysisField, input.value])
  );
  const lines = value => String(value || "")
    .split(/[\n；;]+/)
    .map(item => item.trim())
    .filter(Boolean);
  return {
    status: values.status || "draft",
    summary: String(values.summary || "").trim(),
    identity_attributes: lines(values.identity_attributes),
    appearance_attributes: lines(values.appearance_attributes),
    scene_attributes: lines(values.scene_attributes),
    style_attributes: lines(values.style_attributes),
    must_preserve: lines(values.must_preserve),
    excluded_features: lines(values.excluded_features),
  };
}

async function saveAssetAnalysis(assetId) {
  const body = collectAssetAnalysisEditor();
  if (!body.summary) {
    toast("请先填写视觉摘要", "error");
    return;
  }
  const button = $("[data-analysis-save]", $("#asset-detail-body"));
  setBusy(button, true, "保存中…");
  try {
    await api(`/api/assets/${encodeURIComponent(assetId)}/analyses`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    await refreshAssetLibrary();
    await openAssetDetail(assetId);
    toast(body.status === "confirmed" ? "视觉条件已确认并保存新版本" : "视觉条件已保存为待确认草稿");
  } catch (error) {
    toast(error.message, "error");
    setBusy(button, false);
  }
}

async function runAssetAnalysis(assetId) {
  const button = $(`[data-analysis-auto="${CSS.escape(assetId)}"]`, $("#asset-detail-body"));
  setBusy(button, true, "识别中…");
  try {
    await api(`/api/assets/${encodeURIComponent(assetId)}/analyses/auto`, {
      method: "POST",
    });
    await refreshAssetLibrary();
    await openAssetDetail(assetId);
    toast("视觉模型已生成待确认草稿");
  } catch (error) {
    toast(error.message, "error");
    setBusy(button, false);
  }
}

async function refreshAssetLibrary(options = {}) {
  await loadAvailableAssets();
  if (state.project && options.refreshProject !== false) {
    state.project = await api(`/api/projects/${state.project.id}`);
    renderProject();
  }
  if (state.selectedAssetId) {
    await openAssetDetail(state.selectedAssetId);
  }
}

async function toggleAssetFavorite(assetId) {
  const asset = state.availableAssets.find(item => item.id === assetId);
  if (!asset) return;
  try {
    await api(`/api/assets/${assetId}`, {
      method: "PATCH",
      body: JSON.stringify({ is_favorite: !asset.is_favorite }),
    });
    await refreshAssetLibrary({ refreshProject: false });
    toast(asset.is_favorite ? "已取消收藏" : "已加入我的收藏");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function addAssetToCurrentProject(assetId, role, isLocked = false) {
  if (!state.project) {
    toast("请先选择或创建项目", "error");
    return null;
  }
  const detail = await api(`/api/assets/${assetId}`);
  const existing = (detail.projects || []).find(
    link => link.project_id === state.project.id && link.role === role
  );
  const linked = await api(`/api/projects/${state.project.id}/assets`, {
    method: "POST",
    body: JSON.stringify({
      asset_id: assetId,
      role,
      is_locked: existing ? existing.is_locked : isLocked,
      sort_order: state.project.assets?.length || 0,
    }),
  });
  await refreshAssetLibrary();
  return linked;
}

async function lockAssetInCurrentProject(assetId) {
  if (!state.project) {
    toast("请先选择或创建项目", "error");
    return;
  }
  const role = $("#asset-detail-role")?.value || state.assetDefaultRole;
  const detail = await api(`/api/assets/${assetId}`);
  const links = (detail.projects || []).filter(link => link.project_id === state.project.id);
  if (!links.length) {
    await addAssetToCurrentProject(assetId, role, true);
    toast("已加入当前项目并锁定为一致性锚点");
    return;
  }
  const anyLocked = links.some(link => link.is_locked);
  for (const link of links) {
    await api(`/api/projects/${state.project.id}/assets/${link.link_id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_locked: !anyLocked }),
    });
  }
  await refreshAssetLibrary();
  toast(anyLocked ? "已解除一致性锚点" : "已锁定为一致性锚点");
}

async function useAssetInCanvas(assetId) {
  if (!state.project) {
    toast("请先选择或创建项目", "error");
    return;
  }
  const role = $("#asset-detail-role")?.value || state.assetDefaultRole;
  const detail = await api(`/api/assets/${assetId}`);
  const existing = (detail.projects || []).find(link => link.project_id === state.project.id);
  if (!existing) await addAssetToCurrentProject(assetId, role);
  else await refreshAssetLibrary();
  state.focusedCanvasAssetId = assetId;
  closeAssetDetail();
  navigate("plan");
  setTimeout(() => {
    const node = $(`[data-canvas-asset-id="${CSS.escape(assetId)}"]`);
    node?.scrollIntoView({ block: "center", behavior: "smooth" });
    node?.classList.add("is-focused");
  }, 80);
  toast("已带入当前项目的视频画布");
}

async function deleteAsset(assetId) {
  const asset = state.availableAssets.find(item => item.id === assetId);
  if (!asset) return;
  const confirmed = window.confirm(
    `删除“${assetDisplayName(asset)}”？这会将资产从 ${asset.project_count || 0} 个项目中解除引用，文件不可恢复。`
  );
  if (!confirmed) return;
  try {
    await api(`/api/assets/${assetId}`, { method: "DELETE" });
    closeAssetDetail();
    await refreshAssetLibrary();
    toast("资产已删除");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function uploadLibraryAssets(files) {
  const list = [...(files || [])].filter(Boolean);
  if (!list.length) return;
  const button = $("#asset-upload-btn");
  setBusy(button, true, `上传中 0/${list.length}`);
  let completed = 0;
  try {
    for (const file of list) {
      const form = new FormData();
      form.append("file", file);
      form.append("display_name", file.name);
      await api("/api/assets", { method: "POST", body: form });
      completed += 1;
      button.textContent = `上传中 ${completed}/${list.length}`;
    }
    await refreshAssetLibrary({ refreshProject: false });
    toast(`${completed} 个素材已登记到全局资产库`);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

const CANVAS_ASSET_ROLES = {
  product: "商品",
  person: "人物",
  scene: "场景",
  style: "风格",
  first_frame: "首帧",
  last_frame: "尾帧",
  reference_video: "参考视频",
  generated_film: "生成成片",
};

const CANVAS_NARRATIVE_ROLES = {
  hook: "Hook · 钩子",
  value: "价值证明",
  cta: "行动引导",
};

function canvasPlan() {
  return state.project?.plan?.plan || null;
}

function canvasShotRole(shot, shots) {
  if (CANVAS_NARRATIVE_ROLES[shot.narrative_role]) return shot.narrative_role;
  const index = Number(shot.index);
  if (index === Number(shots[0]?.index)) return "hook";
  if (index === Number(shots.at(-1)?.index)) return "cta";
  return "value";
}

function canvasSeconds(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function canvasAssetName(asset) {
  return asset?.display_name || asset?.filename || asset?.id || "未命名资产";
}

function renderCanvasAssets() {
  const root = $("#canvas-assets");
  const count = $("#canvas-asset-count");
  if (!root || !count) return;
  const assets = state.project?.assets || [];
  count.textContent = `${assets.length} 项`;
  root.innerHTML = assets.length ? assets.map(asset => {
    const role = CANVAS_ASSET_ROLES[asset.role] || asset.role || "参考";
    const isImage = asset.asset_type === "image" || String(asset.content_type || "").startsWith("image/");
    const thumb = isImage
      ? `<img src="${escapeHtml(asset.file_url)}" alt="${escapeHtml(canvasAssetName(asset))}" loading="lazy">`
      : `<span>${asset.asset_type === "video" ? "▶" : "◇"}</span>`;
    return `
      <article class="canvas-asset-card ${asset.is_locked ? "is-locked" : ""} ${state.focusedCanvasAssetId === asset.id ? "is-focused" : ""}" data-canvas-asset-id="${escapeHtml(asset.id)}">
        <div class="canvas-asset-thumb">
          ${thumb}
          <span class="canvas-asset-role">${escapeHtml(role)}</span>
          <button class="canvas-asset-lock ${asset.is_locked ? "locked" : ""}" type="button" data-canvas-lock="${escapeHtml(asset.link_id || "")}" aria-pressed="${asset.is_locked ? "true" : "false"}">
            ${asset.is_locked ? "已锁定" : "未锁定"}
          </button>
        </div>
        <div class="canvas-asset-copy">
          <b title="${escapeHtml(canvasAssetName(asset))}">${escapeHtml(canvasAssetName(asset))}</b>
          <small>${escapeHtml(role)} · 视觉 ${escapeHtml(analysisStatusLabel(asset.analysis))} · ${asset.media?.status === "verified" ? "媒体已核验" : "文件已登记"}</small>
        </div>
      </article>
    `;
  }).join("") : `
    <div class="canvas-assets-empty">
      尚未从 assets/project_assets 引用素材。可先按文字条件规划，再补充商品、人物或场景锚点。
    </div>
  `;
}

function renderCanvasNarrative(plan) {
  const root = $("#canvas-narrative");
  if (!root) return;
  const shots = plan?.shots || [];
  const hookShots = shots.filter(shot => canvasShotRole(shot, shots) === "hook");
  const valueShots = shots.filter(shot => canvasShotRole(shot, shots) === "value");
  const ctaShots = shots.filter(shot => canvasShotRole(shot, shots) === "cta");
  const shotLabel = items => items.length
    ? items.map(item => `镜头 ${String(item.index).padStart(2, "0")}`).join(" · ")
    : "等待分镜";
  const valueCopy = valueShots[0]?.purpose
    || state.project?.primary_selling_point
    || "用镜头动作与细节证明核心卖点。";
  const arc = $("#canvas-narrative-arc");
  if (arc) arc.textContent = plan?.narrative_arc || "Hook → 价值证明 → 行动引导";

  if (!plan) {
    root.innerHTML = `
      <article class="narrative-beat hook">
        <div class="narrative-beat-head"><span class="narrative-step">01 · HOOK</span><span class="narrative-shots">未被分镜占用</span></div>
        <b>先建立观看理由</b><p>根据受众、使用场景与核心卖点形成开场钩子。</p>
      </article>
      <article class="narrative-beat value">
        <div class="narrative-beat-head"><span class="narrative-step">02 · VALUE</span><span class="narrative-shots">未被分镜占用</span></div>
        <b>用画面证明价值</b><p>${escapeHtml(state.project?.primary_selling_point || "等待确认核心卖点。")}</p>
      </article>
      <article class="narrative-beat cta">
        <div class="narrative-beat-head"><span class="narrative-step">03 · ACTION</span><span class="narrative-shots">未被分镜占用</span></div>
        <b>完成行动引导</b><p>${escapeHtml(state.project?.call_to_action || "等待确认行动引导。")}</p>
      </article>
    `;
    return;
  }

  root.innerHTML = `
    <article class="narrative-beat hook">
      <div class="narrative-beat-head"><span class="narrative-step">01 · HOOK</span><span class="narrative-shots">${escapeHtml(shotLabel(hookShots))}</span></div>
      <textarea class="canvas-hook-editor" id="canvas-hook-input" data-canvas-hook maxlength="1000" aria-label="编辑开场 Hook">${escapeHtml(plan.hook || "")}</textarea>
      <div class="narrative-save-row">
        <small>只更新叙事 Hook，不改写其他镜头</small>
        <button type="button" data-save-canvas-hook>保存 Hook</button>
      </div>
    </article>
    <button class="narrative-beat value" type="button" data-open-shot="${valueShots[0]?.index || shots[1]?.index || shots[0]?.index || ""}">
      <span class="narrative-beat-head"><span class="narrative-step">02 · VALUE</span><span class="narrative-shots">${escapeHtml(shotLabel(valueShots))}</span></span>
      <b>${escapeHtml(valueShots[0]?.title || "价值证明")}</b>
      <p>${escapeHtml(valueCopy)}</p>
    </button>
    <button class="narrative-beat cta" type="button" data-open-shot="${ctaShots[0]?.index || shots.at(-1)?.index || ""}">
      <span class="narrative-beat-head"><span class="narrative-step">03 · ACTION</span><span class="narrative-shots">${escapeHtml(shotLabel(ctaShots))}</span></span>
      <b>${escapeHtml(ctaShots[0]?.title || "行动引导")}</b>
      <p>${escapeHtml(plan.conditions?.call_to_action || state.project?.call_to_action || "完成清晰行动引导。")}</p>
    </button>
  `;
}

function canvasShotEditor(shot, shots, assets) {
  return `
    <div class="shot-local-editor" data-editor-shot="${shot.index}">
      <div class="shot-local-editor-head">
        <div>
          <b>镜头 ${String(shot.index).padStart(2, "0")} 局部属性</b>
          <p>这里的保存只替换当前镜头；其他镜头保持原值。</p>
        </div>
        <span class="shot-local-scope">仅影响当前镜头</span>
      </div>
      <div class="shot-editor-grid">
        <label class="shot-editor-field wide"><span>镜头标题</span><input data-shot-field="title" value="${escapeHtml(shot.title)}" maxlength="120"></label>
        <label class="shot-editor-field narrow"><span>叙事职责</span>
          <select data-shot-field="narrative_role">
            ${Object.entries(CANVAS_NARRATIVE_ROLES).map(([value, label]) => `<option value="${value}" ${canvasShotRole(shot, shots) === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
        <label class="shot-editor-field narrow"><span>开始 / 秒</span><input type="number" min="0" step="0.1" data-shot-field="start_seconds" value="${Number(shot.start_seconds).toFixed(1)}"></label>
        <label class="shot-editor-field narrow"><span>结束 / 秒</span><input type="number" min="0.1" step="0.1" data-shot-field="end_seconds" value="${Number(shot.end_seconds).toFixed(1)}"></label>
        <div class="shot-editor-field narrow"><span>区间时长</span><input value="${Number(shot.duration_seconds).toFixed(1)} 秒" readonly data-editor-duration></div>
        <label class="shot-editor-field wide"><span>叙事职责说明</span><input data-shot-field="purpose" value="${escapeHtml(shot.purpose || "")}" maxlength="300"></label>
        <label class="shot-editor-field wide"><span>景别</span><input data-shot-field="framing" value="${escapeHtml(shot.framing || "")}" maxlength="120" placeholder="例如：近景 / 中景 / 特写"></label>
        <label class="shot-editor-field wide"><span>运镜</span><input data-shot-field="camera" value="${escapeHtml(shot.camera || "")}" maxlength="300" placeholder="例如：缓慢推进 / 横移跟拍"></label>
        <label class="shot-editor-field wide"><span>画面内容</span><textarea data-shot-field="visual" rows="3">${escapeHtml(shot.visual || "")}</textarea></label>
        <label class="shot-editor-field wide"><span>动作</span><textarea data-shot-field="action" rows="3">${escapeHtml(shot.action || "")}</textarea></label>
        <label class="shot-editor-field wide"><span>字幕</span><input data-shot-field="on_screen_text" value="${escapeHtml(shot.on_screen_text || "")}" maxlength="500"></label>
        <label class="shot-editor-field wide"><span>转场</span><input data-shot-field="transition" value="${escapeHtml(shot.transition || "")}" maxlength="300"></label>
        <label class="shot-editor-field full"><span>生成提示词</span><textarea data-shot-field="prompt" rows="3">${escapeHtml(shot.prompt || "")}</textarea></label>
        <div class="shot-editor-field full">
          <span>资产锚定 · 绑定到当前镜头</span>
          <div class="shot-asset-picker">
            ${assets.length ? assets.map(asset => `
              <label class="shot-asset-choice">
                <input type="checkbox" data-shot-asset value="${escapeHtml(asset.id)}" ${(shot.asset_ids || []).includes(asset.id) ? "checked" : ""}>
                <span>${escapeHtml(CANVAS_ASSET_ROLES[asset.role] || asset.role || "参考")} · ${escapeHtml(canvasAssetName(asset))}</span>
              </label>
            `).join("") : `<em style="color:#98a2b3;font-size:8px">当前项目没有可绑定资产</em>`}
          </div>
        </div>
      </div>
      <div class="shot-editor-actions">
        <small>检查会使用保存后的时间与镜头内容</small>
        <button class="secondary-button" type="button" data-cancel-shot>取消</button>
        <button class="primary-button" type="button" data-save-shot="${shot.index}">保存当前镜头</button>
      </div>
    </div>
  `;
}

function renderCanvasShots(plan) {
  const root = $("#shot-list");
  if (!root) return;
  const shots = plan?.shots || [];
  const summary = $("#canvas-shot-summary");
  if (summary) summary.textContent = `${shots.length} 个镜头 · ${canvasSeconds(state.project?.duration_seconds)} 秒`;
  const issueIndexes = new Set(
    (state.project?.evaluation?.checks || [])
      .filter(check => check.status !== "pass")
      .flatMap(check => check.shot_indexes || [])
      .map(Number)
  );
  root.innerHTML = shots.map((shot, position) => {
    const role = canvasShotRole(shot, shots);
    const isOpen = Number(state.selectedShotIndex) === Number(shot.index);
    const hue = [225, 248, 207, 274, 196][position % 5];
    return `
      <article class="canvas-shot-card ${isOpen ? "selected property-open" : ""} ${issueIndexes.has(Number(shot.index)) ? "has-issue" : ""}" data-shot="${shot.index}">
        <button class="canvas-shot-summary" type="button" data-open-shot="${shot.index}" aria-expanded="${isOpen ? "true" : "false"}">
          <div class="canvas-shot-visual" style="--shot-hue:${hue}">
            <span class="canvas-shot-role">${escapeHtml(CANVAS_NARRATIVE_ROLES[role])}</span>
            <span class="canvas-shot-time">${canvasSeconds(shot.start_seconds)}—${canvasSeconds(shot.end_seconds)}s</span>
            <span class="canvas-shot-index">${String(shot.index).padStart(2, "0")}</span>
          </div>
          <div class="canvas-shot-body">
            <div class="canvas-shot-title-row">
              <b>${escapeHtml(shot.title || "未命名镜头")}</b>
              <span class="canvas-shot-open">${isOpen ? "收起属性 ⌃" : "编辑属性 ⌄"}</span>
            </div>
            <p class="canvas-shot-purpose">${escapeHtml(shot.purpose || "未填写叙事职责")}</p>
            <div class="canvas-shot-facts">
              <div class="canvas-shot-fact"><span>景别 / 运镜</span><b>${escapeHtml(shot.framing || "未设景别")} · ${escapeHtml(shot.camera || "未设运镜")}</b></div>
              <div class="canvas-shot-fact"><span>字幕 / 转场</span><b>${escapeHtml(shot.on_screen_text || "无字幕")} · ${escapeHtml(shot.transition || "未设转场")}</b></div>
            </div>
          </div>
        </button>
        ${isOpen ? canvasShotEditor(shot, shots, state.project?.assets || []) : ""}
      </article>
    `;
  }).join("");
}

function renderCanvasTimeline(plan) {
  const root = $("#canvas-timeline");
  const ruler = $("#canvas-timeline-ruler");
  if (!root || !ruler) return;
  const target = Math.max(1, Number(state.project?.duration_seconds || 0));
  const shots = plan?.shots || [];
  const covered = shots.length ? Number(shots.at(-1).end_seconds || 0) : 0;
  const coverage = $("#canvas-coverage");
  if (coverage) coverage.textContent = `${canvasSeconds(covered)} / ${canvasSeconds(target)} 秒`;
  const caption = $("#canvas-timeline-caption");
  if (caption) {
    caption.textContent = shots.length
      ? covered === target
        ? "镜头时长、起止区间与目标总时长均已映射到同一条时间轴"
        : `当前分镜覆盖到 ${canvasSeconds(covered)} 秒，目标为 ${canvasSeconds(target)} 秒`
      : "尚未形成可映射的镜头区间";
  }
  ruler.innerHTML = [0, .25, .5, .75, 1].map(position => `
    <span class="canvas-timeline-tick" style="left:${position * 100}%">${canvasSeconds(target * position)}s</span>
  `).join("");
  if (!shots.length) {
    root.innerHTML = `<div class="canvas-assets-empty">生成分镜后显示镜头时长覆盖。</div>`;
    return;
  }
  let cursor = 0;
  const clips = [];
  shots.forEach((shot, position) => {
    const start = Number(shot.start_seconds || 0);
    const end = Number(shot.end_seconds || 0);
    const duration = Math.max(.1, end - start);
    if (start - cursor > .05) {
      clips.push(`<div class="canvas-timeline-gap" style="flex:${Math.max(.2, start - cursor)} 1 0">空档</div>`);
    }
    clips.push(`
      <button class="canvas-timeline-clip" type="button" data-open-shot="${shot.index}" style="--clip-hue:${[225, 248, 207, 274, 196][position % 5]};flex:${duration} 1 0">
        <b>${String(shot.index).padStart(2, "0")} · ${escapeHtml(shot.title || "镜头")}</b>
        <span>${canvasSeconds(start)}—${canvasSeconds(end)}s · ${canvasSeconds(duration)}s</span>
      </button>
    `);
    cursor = Math.max(cursor, end);
  });
  if (target - cursor > .05) {
    clips.push(`<div class="canvas-timeline-gap" style="flex:${Math.max(.2, target - cursor)} 1 0">未覆盖</div>`);
  }
  root.innerHTML = clips.join("");
}

function parseCheckTerms(value) {
  return String(value || "")
    .split(/[、，,；;。\n]+|(?:以及|和|与)/)
    .map(term => term.trim())
    .filter(term => term.length >= 2);
}

function buildCanvasLiveChecks() {
  const plan = canvasPlan();
  const shots = plan?.shots || [];
  const assets = state.project?.assets || [];
  const missing = state.project?.missing_conditions || [];
  const conditionStatus = missing.length ? "fail" : "pass";

  const narrativeProblems = [];
  if (!String(plan?.hook || "").trim()) narrativeProblems.push("缺少 Hook 文案");
  if (shots.length < 3) narrativeProblems.push(`仅 ${shots.length} 个镜头`);
  if (plan && !shots.some(shot => canvasShotRole(shot, shots) === "hook")) narrativeProblems.push("没有 Hook 镜头");
  if (plan && !shots.some(shot => canvasShotRole(shot, shots) === "value")) narrativeProblems.push("没有价值证明镜头");
  if (plan && !shots.some(shot => canvasShotRole(shot, shots) === "cta")) narrativeProblems.push("没有行动引导镜头");
  const narrativeProblemShots = shots
    .filter(shot => !String(shot.purpose || "").trim())
    .map(shot => Number(shot.index));

  const durationProblems = [];
  const durationProblemShots = [];
  let cursor = 0;
  shots.forEach(shot => {
    const start = Number(shot.start_seconds || 0);
    const end = Number(shot.end_seconds || 0);
    const declared = Number(shot.duration_seconds || 0);
    if (Math.abs(start - cursor) > .05 || Math.abs((end - start) - declared) > .05) {
      durationProblems.push(`镜头${shot.index} 区间 ${canvasSeconds(start)}—${canvasSeconds(end)}s 与前序或声明时长不一致`);
      durationProblemShots.push(Number(shot.index));
    }
    cursor = end;
  });
  if (!shots.length || Math.abs(cursor - Number(state.project?.duration_seconds || 0)) > .05) {
    durationProblems.push(`分镜覆盖 ${canvasSeconds(cursor)} 秒，目标 ${canvasSeconds(state.project?.duration_seconds)} 秒`);
  }

  const promptProblems = [];
  const promptProblemShots = [];
  shots.forEach(shot => {
    const prompt = String(shot.prompt || "").trim();
    if (!prompt) {
      promptProblems.push(`镜头${shot.index} 提示词为空`);
      promptProblemShots.push(Number(shot.index));
      return;
    }
    if (/(?:TODO|TBD|FIXME|待补充|待填写|占位)/i.test(prompt)) {
      promptProblems.push(`镜头${shot.index} 含未解析占位符`);
      promptProblemShots.push(Number(shot.index));
      return;
    }
    const hasDirection = /镜头|画面|景别|近景|中景|远景|特写|推进|拉远|横移|跟拍|摇镜|camera|shot/i.test(prompt);
    if (prompt.replace(/\s/g, "").length < 20 || !hasDirection) {
      promptProblems.push(`镜头${shot.index} 缺少可执行的技术指令或有效画面描述`);
      promptProblemShots.push(Number(shot.index));
    }
  });

  const plannedAssets = new Set(shots.flatMap(shot => shot.asset_ids || []).map(String));
  const unanchoredAssets = assets.filter(asset => !plannedAssets.has(String(asset.id)));
  const lockedUnanchored = unanchoredAssets.filter(asset => asset.is_locked);
  const assetStatus = !assets.length ? "warn" : lockedUnanchored.length ? "fail" : unanchoredAssets.length ? "warn" : "pass";

  const executionText = shots.map(shot => [
    shot.title,
    shot.visual,
    shot.action,
    shot.on_screen_text,
  ].join(" ")).join(" ");
  const requiredTerms = parseCheckTerms(state.project?.required_elements);
  const missingRequired = requiredTerms.filter(term => !executionText.includes(term));
  const forbiddenTerms = parseCheckTerms(state.project?.negative_constraints);
  const conflictShots = [];
  shots.forEach(shot => {
    const text = [shot.title, shot.visual, shot.action, shot.on_screen_text].join(" ");
    if (forbiddenTerms.some(term => text.includes(term))) conflictShots.push(Number(shot.index));
  });
  const constraintStatus = missingRequired.length || conflictShots.length ? "fail" : "pass";

  return [
    {
      id: "conditions",
      label: "条件完整度",
      status: conditionStatus,
      detail: missing.length
        ? `缺少：${missing.map(item => item.label).join("、")}。`
        : "项目事实与输出规格均已形成。",
      evidence: missing.length
        ? missing.map(item => `${item.label}：未填写`)
        : ["产品、营销目标、受众、卖点、行动引导和输出规格均已填写"],
      shot_indexes: missing.length ? shots.map(shot => Number(shot.index)) : [],
      asset_ids: [],
    },
    {
      id: "narrative",
      label: "叙事结构完整性",
      status: narrativeProblems.length || narrativeProblemShots.length ? "fail" : "pass",
      detail: narrativeProblems.length || narrativeProblemShots.length
        ? [...narrativeProblems, ...narrativeProblemShots.map(index => `镜头${index}缺少叙事职责`)].join("；")
        : "Hook、价值证明、行动引导均有对应镜头。",
      evidence: [`镜头数：${shots.length}`, `Hook：${plan?.hook || "未填写"}`],
      shot_indexes: narrativeProblemShots.length ? narrativeProblemShots : shots.map(shot => Number(shot.index)),
      asset_ids: [],
    },
    {
      id: "duration",
      label: "镜头时长覆盖",
      status: durationProblems.length ? "fail" : "pass",
      detail: durationProblems.length
        ? durationProblems.join("；")
        : `镜头连续覆盖 0—${canvasSeconds(state.project?.duration_seconds)} 秒，起止区间与声明时长一致。`,
      evidence: shots.map(shot => `镜头${shot.index}：${canvasSeconds(shot.start_seconds)}—${canvasSeconds(shot.end_seconds)} 秒（${canvasSeconds(shot.duration_seconds)} 秒）`),
      shot_indexes: durationProblemShots,
      asset_ids: [],
    },
    {
      id: "prompt",
      label: "提示词可执行性",
      status: promptProblems.length ? "fail" : "pass",
      detail: promptProblems.length
        ? promptProblems.join("；")
        : "每个镜头提示词均非空，并包含可定位的画面与技术指令。",
      evidence: promptProblems.length
        ? promptProblems
        : shots.map(shot => `镜头${shot.index}：提示词 ${String(shot.prompt || "").trim().length} 字符`),
      shot_indexes: promptProblemShots,
      asset_ids: [],
    },
    {
      id: "assets",
      label: "资产锚定",
      status: assetStatus,
      detail: !assets.length
        ? "项目尚未引用参考资产，当前生成条件仅包含文字。"
        : unanchoredAssets.length
          ? `${unanchoredAssets.length} 个资产未进入任何镜头${lockedUnanchored.length ? `，其中 ${lockedUnanchored.length} 个为锁定资产` : ""}。`
          : `${assets.length} 个引用资产均已绑定到镜头。`,
      evidence: assets.map(asset => `${canvasAssetName(asset)}：${plannedAssets.has(String(asset.id)) ? "已锚定" : "未锚定"}`),
      shot_indexes: [],
      asset_ids: unanchoredAssets.map(asset => asset.id),
    },
    {
      id: "constraints",
      label: "必选信息和禁止项冲突",
      status: constraintStatus,
      detail: [
        missingRequired.length ? `必选内容未出现：${missingRequired.join("、")}` : "",
        conflictShots.length ? `镜头 ${conflictShots.join("、")} 命中禁止项` : "",
      ].filter(Boolean).join("；") || "必选元素已出现，未发现禁止项文本冲突。",
      evidence: [
        `必选：${state.project?.required_elements || "未设置"}`,
        `禁止：${state.project?.negative_constraints || "未设置"}`,
      ],
      shot_indexes: conflictShots.length ? conflictShots : missingRequired.length ? shots.slice(0, 1).map(shot => Number(shot.index)) : [],
      asset_ids: [],
    },
  ];
}

const POST_GENERATION_METRIC_LABELS = {
  product_appearance: "商品外观一致性",
  person_identity: "人物身份一致性",
  scene_continuity: "场景连续性",
  subtitle_alignment: "字幕与画面一致性",
  reference_visual_similarity: "与参考素材的视觉相似度",
};

function renderCanvasPostGeneration(postGeneration) {
  const root = $("#canvas-post-generation-metrics");
  const status = $("#canvas-post-generation-status");
  if (!root || !status) return;
  const metrics = postGeneration?.metrics || Object.fromEntries(
    Object.keys(POST_GENERATION_METRIC_LABELS).map(id => [id, "unavailable"])
  );
  const labels = postGeneration?.metric_labels || POST_GENERATION_METRIC_LABELS;
  status.textContent = postGeneration?.status === "unavailable" ? "不可用" : "等待视频结果";
  status.className = `status-pill ${postGeneration ? "neutral" : "neutral"}`;
  root.innerHTML = Object.keys(POST_GENERATION_METRIC_LABELS).map(id => `
    <div class="canvas-post-metric" title="${escapeHtml(postGeneration?.reason || "当前没有可复核的视频结果")}">
      <span>${escapeHtml(labels[id] || POST_GENERATION_METRIC_LABELS[id])}</span>
      <b>${escapeHtml(metrics[id] || "unavailable")}</b>
    </div>
  `).join("");
}

function renderCanvasEvaluationSummary(evaluation) {
  const score = evaluation?.scores?.score;
  const basis = evaluation?.scores?.basis;
  if ($("#canvas-score-value")) $("#canvas-score-value").textContent = score ?? "--";
  if ($("#canvas-verdict")) {
    $("#canvas-verdict").textContent = evaluation
      ? statusLabel(evaluation.scores?.verdict)
      : "尚未运行规则检查";
  }
  if ($("#canvas-rule-version")) {
    $("#canvas-rule-version").textContent = basis
      ? `${basis.evaluator || "规则评估"} · ${basis.ruleset_version || "未标注版本"}`
      : "规则版本待定";
  }
  if ($("#canvas-score-summary")) {
    $("#canvas-score-summary").textContent = evaluation
      ? evaluation.scores?.summary || "规则检查已完成。"
      : "当前展示实时预检查；正式结果会同时保存总分、逐项原因与输入指纹。";
  }
  renderCanvasPostGeneration(evaluation?.scores?.post_generation || null);
}

function renderCanvasChecks(checks, evaluation = null) {
  const root = $("#canvas-checks");
  const status = $("#canvas-check-status");
  if (!root || !status) return;
  const evaluated = Boolean(evaluation);
  const items = checks?.length ? checks : buildCanvasLiveChecks();
  const failureCount = items.filter(item => item.status === "fail").length;
  const warningCount = items.filter(item => item.status === "warn").length;
  status.textContent = evaluated
    ? failureCount ? `${failureCount} 项阻断` : warningCount ? `${warningCount} 项待确认` : "检查通过"
    : "实时预检查";
  status.className = `status-pill ${failureCount ? "danger" : warningCount ? "warning" : "success"}`;
  renderCanvasEvaluationSummary(evaluation);
  const assetMap = new Map((state.project?.assets || []).map(asset => [String(asset.id), asset]));
  root.innerHTML = items.map(check => {
    const shotTargets = (check.shot_indexes || []).map(index => `
      <button class="canvas-target ${check.status !== "pass" ? "problem" : ""}" type="button" data-open-shot="${index}">
        镜头 ${String(index).padStart(2, "0")}
      </button>
    `).join("");
    const assetTargets = (check.asset_ids || []).map(id => `
      <span class="canvas-target asset ${check.status !== "pass" ? "problem" : ""}" title="${escapeHtml(id)}">
        ${escapeHtml(canvasAssetName(assetMap.get(String(id)) || { id }))}
      </span>
    `).join("");
    return `
      <article class="canvas-check ${escapeHtml(check.status)}">
        <div class="canvas-check-head">
          <span class="canvas-check-icon">${check.status === "pass" ? "✓" : check.status === "warn" ? "!" : "×"}</span>
          <b>${escapeHtml(check.label)}</b>
          ${check.severity ? `<small>${escapeHtml(check.severity)}</small>` : ""}
        </div>
        <p>${escapeHtml(check.detail)}</p>
        ${(check.evidence || []).length ? `
          <ul class="canvas-check-evidence">
            ${check.evidence.map(item => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
        ` : ""}
        <div class="canvas-check-targets">
          ${shotTargets}${assetTargets}
          ${!shotTargets && !assetTargets ? `<em>${check.status === "pass" ? "无问题对象" : "需补充项目条件"}</em>` : ""}
        </div>
      </article>
    `;
  }).join("");
}

function renderPlan() {
  const plan = canvasPlan();
  renderCanvasAssets();
  renderCanvasNarrative(plan);
  $("#plan-empty").classList.toggle("hidden", Boolean(plan));
  $("#plan-content").classList.toggle("hidden", !plan);
  if (!plan) {
    renderCanvasChecks(null, false);
    return;
  }
  const validIndexes = new Set((plan.shots || []).map(shot => Number(shot.index)));
  if (state.selectedShotIndex !== null && !validIndexes.has(Number(state.selectedShotIndex))) {
    state.selectedShotIndex = null;
  }
  renderCanvasShots(plan);
  renderCanvasTimeline(plan);
  renderCanvasChecks(null, false);
}

async function createPlan() {
  if (!state.project) return;
  const button = state.view === "plan" ? $("#regenerate-plan") : $("#create-plan");
  setBusy(button, true, "规划中…");
  try {
    await api(`/api/projects/${state.project.id}/plan`, { method: "POST" });
    state.project = await api(`/api/projects/${state.project.id}`);
    state.view = "plan";
    toast("叙事方案已生成");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

async function savePlan() {
  if (!state.project?.plan) {
    toast("请先生成叙事与分镜", "error");
    return;
  }
  if (state.selectedShotIndex === null) {
    toast("请先选择一个镜头；镜头属性会在卡片内展开");
    return;
  }
  await saveCanvasShot(Number(state.selectedShotIndex));
}

async function saveCanvasShot(index) {
  const editor = $(`[data-editor-shot="${index}"]`);
  if (!editor || !state.project?.plan) return;
  const fields = Object.fromEntries(
    $$("[data-shot-field]", editor).map(input => [input.dataset.shotField, input.value.trim()])
  );
  const start = Number(fields.start_seconds);
  const end = Number(fields.end_seconds);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    toast("镜头结束时间必须大于开始时间", "error");
    return;
  }
  if (!fields.title || !fields.visual || !fields.action || !fields.prompt) {
    toast("镜头标题、画面、动作和生成提示词不能为空", "error");
    return;
  }
  const assetIds = $$("[data-shot-asset]:checked", editor).map(input => input.value);
  const base = state.project.plan.plan;
  const shots = base.shots.map(shot => Number(shot.index) === index
    ? {
        ...shot,
        ...fields,
        start_seconds: start,
        end_seconds: end,
        duration_seconds: Math.round((end - start) * 100) / 100,
        asset_ids: assetIds,
      }
    : shot
  );
  const button = $(`[data-save-shot="${index}"]`, editor);
  setBusy(button, true, "保存中…");
  try {
    await api(`/api/projects/${state.project.id}/plan`, {
      method: "PATCH",
      body: JSON.stringify({
        title: base.title,
        summary: base.summary || "",
        hook: base.hook,
        shots,
      }),
    });
    state.project = await api(`/api/projects/${state.project.id}`);
    state.selectedShotIndex = index;
    toast(`镜头 ${String(index).padStart(2, "0")} 已保存，其他镜头未被修改`);
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

async function saveCanvasHook(button) {
  const hook = $("#canvas-hook-input")?.value.trim() || "";
  const base = canvasPlan();
  if (!base || !hook) {
    toast("Hook 不能为空", "error");
    return;
  }
  setBusy(button, true, "保存中…");
  try {
    await api(`/api/projects/${state.project.id}/plan`, {
      method: "PATCH",
      body: JSON.stringify({
        title: base.title,
        summary: base.summary || "",
        hook,
        shots: base.shots,
      }),
    });
    state.project = await api(`/api/projects/${state.project.id}`);
    toast("Hook 已更新，分镜内容保持不变");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

function selectCanvasShot(index) {
  const numericIndex = Number(index);
  if (!Number.isFinite(numericIndex)) return;
  state.selectedShotIndex = Number(state.selectedShotIndex) === numericIndex ? null : numericIndex;
  renderCanvasShots(canvasPlan());
}

function updateEditorDuration(editor) {
  if (!editor) return;
  const start = Number($('[data-shot-field="start_seconds"]', editor)?.value || 0);
  const end = Number($('[data-shot-field="end_seconds"]', editor)?.value || 0);
  const output = $("[data-editor-duration]", editor);
  if (output) output.value = end > start ? `${(end - start).toFixed(1)} 秒` : "区间无效";
}

async function toggleCanvasAssetLock(button) {
  const linkId = button.dataset.canvasLock;
  const asset = (state.project?.assets || []).find(item => item.link_id === linkId);
  if (!asset || !linkId) return;
  button.disabled = true;
  try {
    await api(`/api/projects/${state.project.id}/assets/${linkId}`, {
      method: "PATCH",
      body: JSON.stringify({ is_locked: !asset.is_locked }),
    });
    state.project = await api(`/api/projects/${state.project.id}`);
    toast(asset.is_locked ? "已解除资产锁定" : "已锁定为跨镜头一致性锚点");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
    button.disabled = false;
  }
}

function bindCanvasEvents() {
  const root = $("#view-plan");
  if (!root) return;
  root.addEventListener("click", event => {
    const saveShot = event.target.closest("[data-save-shot]");
    if (saveShot) {
      event.preventDefault();
      saveCanvasShot(Number(saveShot.dataset.saveShot));
      return;
    }
    const saveHook = event.target.closest("[data-save-canvas-hook]");
    if (saveHook) {
      event.preventDefault();
      saveCanvasHook(saveHook);
      return;
    }
    const lock = event.target.closest("[data-canvas-lock]");
    if (lock) {
      event.preventDefault();
      toggleCanvasAssetLock(lock);
      return;
    }
    if (event.target.closest("[data-cancel-shot]")) {
      state.selectedShotIndex = null;
      renderCanvasShots(canvasPlan());
      return;
    }
    const shotTrigger = event.target.closest("[data-open-shot]");
    if (shotTrigger) {
      event.preventDefault();
      selectCanvasShot(shotTrigger.dataset.openShot);
    }
  });
  root.addEventListener("input", event => {
    if (event.target.matches('[data-shot-field="start_seconds"], [data-shot-field="end_seconds"]')) {
      updateEditorDuration(event.target.closest("[data-editor-shot]"));
    }
  });
}

function renderEvaluation() {
  const evaluation = state.project?.evaluation;
  const score = evaluation?.scores?.score;
  const ring = $("#score-ring");
  if ($("#score-value")) $("#score-value").textContent = score ?? "--";
  if ($("#score-summary")) $("#score-summary").textContent = evaluation?.scores?.summary || "生成叙事方案后可运行一致性检查。";
  if (ring) ring.style.background = `conic-gradient(var(--blue) ${score ? score * 3.6 : 0}deg, #edf0f7 0deg)`;
  const verdict = $("#verdict-pill");
  if (verdict) {
    verdict.textContent = evaluation ? statusLabel(evaluation.scores?.verdict) : "未检查";
    verdict.className = `status-pill ${statusClass(evaluation?.scores?.verdict || "neutral")}`;
  }
  const legacyChecks = $("#checks-list");
  if (legacyChecks) {
    legacyChecks.innerHTML = evaluation ? (evaluation.checks || []).map(check => `
      <div class="check-row ${escapeHtml(check.status)}">
        <span class="check-icon">${check.status === "pass" ? "✓" : check.status === "warn" ? "!" : "×"}</span>
        <span class="check-copy">
          <b>${escapeHtml(check.label)}</b>
          <small>${escapeHtml(check.detail)}</small>
          ${(check.evidence || []).length ? `<small>依据：${check.evidence.map(escapeHtml).join("；")}</small>` : ""}
          ${(check.shot_indexes || []).length ? `<small>涉及镜头：${check.shot_indexes.map(index => `镜头 ${index}`).join("、")}</small>` : ""}
          ${(check.asset_ids || []).length ? `<small>涉及资产：${check.asset_ids.map(escapeHtml).join("、")}</small>` : ""}
        </span>
      </div>
    `).join("") : `<div class="check-row warn"><span class="check-icon">!</span><span class="check-copy"><b>尚未运行检查</b><small>系统将检查简报、分镜时长、提示词、素材与约束边界。</small></span></div>`;
  }
  renderCanvasChecks(evaluation?.checks || null, evaluation || null);
}

async function runEvaluation() {
  if (!state.project) return;
  if (!state.project.plan) {
    toast("请先生成叙事方案", "error");
    navigate("plan");
    return;
  }
  const button = state.view === "review" ? $("#legacy-evaluate-plan") : $("#evaluate-plan");
  setBusy(button, true, "检查中…");
  try {
    await api(`/api/projects/${state.project.id}/evaluate`, { method: "POST" });
    state.project = await api(`/api/projects/${state.project.id}`);
    toast("一致性检查完成");
    renderProject();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

function renderGeneration() {
  const task = state.project?.latest_task;
  const provider = state.project?.provider || {};
  const status = $("#generation-status");
  const providerName = provider.name && provider.name !== "none" ? provider.name : "Provider 未配置";
  if (status) {
    status.textContent = task ? statusLabel(task.status) : (provider.configured ? "等待提交" : "Provider 未配置");
    status.className = `status-pill ${statusClass(task?.status || (provider.configured ? "ready" : "provider_not_configured"))}`;
  }
  if ($("#canvas-provider-name")) $("#canvas-provider-name").textContent = providerName;
  if ($("#provider-message")) $("#provider-message").textContent = task?.error_message || provider.message || "配置 Seedance 或免费视频模型后可提交生成任务。";
  if ($("#task-meta")) $("#task-meta").innerHTML = task ? `
    <span>本地任务 ID：${escapeHtml(task.id)}</span>
    <span>服务端任务 ID：${escapeHtml(task.provider_task_id || "等待 Provider 回执")}</span>
    <span>模型版本：${escapeHtml(task.model_version || task.model || "--")}</span>
    <span>证据指纹：${escapeHtml(task.parameters?.evidence_sha256 || "--")}</span>
    <span>错误码：${escapeHtml(task.error_code || "无")}</span>
    <span>输出：${task.output_url ? `<a href="${escapeHtml(task.output_url)}" target="_blank" rel="noopener">查看并回存资产库</a>` : task.status === "succeeded" ? "Provider 成功，等待结果回存" : "未返回视频"}</span>
  ` : `<span>当前模型：${escapeHtml(provider.model || "未选择")}</span><span>参数与提示词由服务端根据当前方案生成</span>`;
  const refreshButton = $("#refresh-generation");
  if (refreshButton) {
    const canPoll = Boolean(task?.provider_task_id && !["succeeded", "failed", "cancelled", "expired"].includes(task.status));
    refreshButton.disabled = !canPoll;
    refreshButton.textContent = canPoll ? "查询状态" : "状态已确定";
  }
  const legacyStatus = $("#legacy-generation-status");
  if (legacyStatus) {
    legacyStatus.textContent = task ? statusLabel(task.status) : "Provider 未配置";
    legacyStatus.className = `status-pill ${statusClass(task?.status || "provider_not_configured")}`;
  }
  if ($("#legacy-provider-message")) $("#legacy-provider-message").textContent = task?.error_message || provider.message || "尚未配置 Provider。";
  if ($("#legacy-task-meta")) $("#legacy-task-meta").innerHTML = task ? `<span>任务 ID：${escapeHtml(task.id)}</span>` : "";
  const providerMini = $("#provider-mini");
  if (providerMini) providerMini.textContent = provider.configured ? `${providerName} · 已配置` : "Provider 未配置";
}

async function refreshGenerationTask({ automatic = false } = {}) {
  const task = state.project?.latest_task;
  if (!state.project || !task?.provider_task_id) {
    if (!automatic) toast("当前任务还没有 Provider 服务端任务 ID", "error");
    return;
  }
  const button = $("#refresh-generation");
  if (!automatic) setBusy(button, true, "查询中…");
  try {
    const updated = await api(`/api/projects/${state.project.id}/generations/${task.id}`);
    const terminal = ["succeeded", "failed", "cancelled", "expired"].includes(updated.status);
    if (terminal) {
      stopGenerationPolling();
      await loadAvailableAssets();
      state.project = await api(`/api/projects/${state.project.id}`);
      renderProject();
      if (updated.status === "succeeded" && updated.output_url) {
        toast("生成成功，视频已回存资产库");
      } else {
        toast(`生成任务${statusLabel(updated.status)}`);
      }
    } else {
      state.project.latest_task = updated;
      state.project.status = updated.status;
      renderProjectList();
      renderGeneration();
      stopGenerationPolling();
      generationPollTimer = setTimeout(() => refreshGenerationTask({ automatic: true }), 4000);
    }
  } catch (error) {
    if (!automatic) toast(error.message, "error");
  } finally {
    if (!automatic) setBusy(button, false);
  }
}

async function requestGeneration() {
  if (!state.project) return;
  if (!state.project.plan) {
    toast("请先生成叙事方案", "error");
    navigate("plan");
    return;
  }
  const button = $("#generate-video");
  setBusy(button, true, "提交中…");
  try {
    const task = await api(`/api/projects/${state.project.id}/generate`, { method: "POST" });
    state.project = await api(`/api/projects/${state.project.id}`);
    toast(
      task?.error_code === "provider_not_configured"
        ? "Provider 未配置：任务失败并记录 provider_not_configured"
        : task?.error_code
          ? `生成任务失败：${task.error_code}`
          : `生成任务已提交：${statusLabel(task?.status)}`
    );
    renderProject();
    stopGenerationPolling();
    if (task?.provider_task_id && !["succeeded", "failed", "cancelled", "expired"].includes(task.status)) {
      generationPollTimer = setTimeout(() => refreshGenerationTask({ automatic: true }), 1000);
    }
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

function renderInspector() {
  if (!state.project) {
    $("#signal-conditions").textContent = "--";
    $("#signal-plan").textContent = "--";
    $("#signal-score").textContent = "--";
    [[$("#signal-conditions-bar"), 0], [$("#signal-plan-bar"), 0], [$("#signal-score-bar"), 0]].forEach(([bar, value]) => bar.style.width = `${value}%`);
    if ($("#provider-mini")) $("#provider-mini").textContent = "等待项目";
    return;
  }
  const conditionTotal = 9;
  const missingConditions = (state.project.missing_conditions || []).length;
  const condition = Math.max(0, Math.round((conditionTotal - missingConditions) / conditionTotal * 100));
  const plan = state.project.plan ? 100 : 0;
  const score = state.project.evaluation?.scores?.score || 0;
  $("#signal-conditions").textContent = `${condition}%`;
  $("#signal-plan").textContent = state.project.plan ? "已形成" : "--";
  $("#signal-score").textContent = score ? `${score}` : "--";
  $("#signal-conditions-bar").style.width = `${condition}%`;
  $("#signal-plan-bar").style.width = `${state.project.plan ? Math.min(100, plan) : 0}%`;
  $("#signal-score-bar").style.width = `${score}%`;
  if ($("#home-provider-state")) {
    $("#home-provider-state").textContent = state.project.provider?.configured ? "PROVIDER READY" : "LOCAL MODE";
  }
}

const CREATE_REQUIRED_FIELDS = [
  ["title", "项目名称"],
  ["product_name", "产品"],
  ["marketing_goal", "营销目标"],
  ["audience", "目标受众"],
  ["primary_selling_point", "核心卖点"],
  ["call_to_action", "行动引导"],
  ["platform", "发布平台"],
  ["visual_style", "视觉风格"],
];

const ASSET_ROLE_OPTIONS = [
  ["product", "商品主体"],
  ["person", "人物主体"],
  ["scene", "场景"],
  ["style", "风格参考"],
  ["first_frame", "首帧"],
  ["last_frame", "尾帧"],
  ["reference_video", "参考视频"],
  ["generated_film", "生成成片"],
];

function createFormValues() {
  const form = $("#new-project-form");
  if (!form) return {};
  return Object.fromEntries(new FormData(form).entries());
}

function createMissingFields() {
  const values = createFormValues();
  return CREATE_REQUIRED_FIELDS
    .filter(([key]) => !String(values[key] || "").trim())
    .map(([, label]) => label);
}

function understandingGroup(title, rows, note = "") {
  return `
    <section class="understanding-group">
      <header><b>${escapeHtml(title)}</b><span>${escapeHtml(note)}</span></header>
      ${rows.join("")}
    </section>
  `;
}

function understandingRow(label, value, missing = false) {
  return `<div class="understanding-row ${missing ? "missing" : ""}"><span>${escapeHtml(label)}</span><b>${escapeHtml(String(value || "").trim() || "未填写")}</b></div>`;
}

function renderCreateWorkbench() {
  const form = $("#new-project-form");
  if (!form) return;
  const values = createFormValues();
  const missing = createMissingFields();
  const completed = CREATE_REQUIRED_FIELDS.length - missing.length;
  const completeness = $("#create-completeness");
  if (completeness) {
    completeness.textContent = missing.length ? `待补 ${missing.length} 项` : "条件完整";
    completeness.className = `status-pill ${missing.length ? "warning" : "success"}`;
  }

  const facts = understandingGroup("营销任务", [
    understandingRow("项目", values.title, !String(values.title || "").trim()),
    understandingRow("产品", values.product_name, !String(values.product_name || "").trim()),
    understandingRow("营销目标", values.marketing_goal, !String(values.marketing_goal || "").trim()),
    understandingRow("目标受众", values.audience, !String(values.audience || "").trim()),
    understandingRow("核心卖点", values.primary_selling_point, !String(values.primary_selling_point || "").trim()),
    understandingRow("行动引导", values.call_to_action, !String(values.call_to_action || "").trim()),
  ], `${completed}/${CREATE_REQUIRED_FIELDS.length} 必填`);

  const aspect = $("#new-project-form [name=aspect_ratio]")?.selectedOptions?.[0]?.textContent || values.aspect_ratio || "未填写";
  const output = understandingGroup("输出条件", [
    understandingRow("时长", `${values.duration_seconds || ""} 秒`),
    understandingRow("画幅", aspect),
    understandingRow("发布平台", values.platform, !String(values.platform || "").trim()),
    understandingRow("视觉风格", values.visual_style, !String(values.visual_style || "").trim()),
  ], "生成规格");

  const constraints = understandingGroup("约束条件", [
    understandingRow("必须出现", values.required_elements),
    understandingRow("禁止出现", values.negative_constraints),
    understandingRow("品牌语气", values.tone),
  ], "选填项保持为空");

  const selectedRows = state.selectedAssets.map(item => {
    const asset = state.availableAssets.find(candidate => candidate.id === item.asset_id);
    const roleLabel = ASSET_ROLE_OPTIONS.find(([role]) => role === item.role)?.[1] || "使用用途待确认";
    return `<span class="${item.is_locked ? "locked" : ""}" title="${escapeHtml(asset?.display_name || asset?.filename || "参考资产")}">${escapeHtml(roleLabel)} · ${escapeHtml(asset?.display_name || asset?.filename || item.asset_id)}${item.is_locked ? " · 锚点" : ""}</span>`;
  });
  const assets = understandingGroup("参考条件", [
    `<div class="understanding-row"><span>已选资产</span><b class="understanding-assets">${selectedRows.length ? selectedRows.join("") : "<em>未选择参考资产</em>"}</b></div>`,
  ], `${selectedRows.length} 项`);

  const root = $("#condition-understanding");
  if (root) root.innerHTML = `${facts}${output}${constraints}${assets}`;

  const submit = $("#submit-project");
  submit?.classList.toggle("needs-conditions", missing.length > 0);
}

function setCreateErrors(messages) {
  const node = $("#create-error-summary");
  if (!node) return;
  node.classList.toggle("hidden", !messages.length);
  node.innerHTML = messages.length
    ? `<b>还不能创建项目</b><br>${messages.map(escapeHtml).join("；")}。`
    : "";
  $$(".create-field-grid .field").forEach(field => field.classList.remove("is-invalid"));
  messages.forEach(message => {
    const match = CREATE_REQUIRED_FIELDS.find(([, label]) => message.includes(label));
    if (!match) return;
    const field = $(`#new-project-form [name="${match[0]}"]`)?.closest(".field");
    field?.classList.add("is-invalid");
  });
}

function recognizeExplicitConditions({ quiet = false } = {}) {
  const form = $("#new-project-form");
  const text = $("#home-idea")?.value.trim() || "";
  if (!text) {
    $("#home-idea")?.focus();
    toast("先写一句营销需求，再识别明确条件", "error");
    return;
  }
  const recognized = new Set();
  const setIfEmpty = (name, value) => {
    const field = form.elements[name];
    if (!field || !value?.trim() || field.value.trim()) return;
    field.value = value.trim();
    recognized.add(name === "title" ? "项目名称" : form.elements[name].closest(".field")?.querySelector("span")?.textContent?.replace("必填", "").trim() || name);
  };
  const capture = (pattern) => text.match(pattern)?.[1]?.trim() || "";

  setIfEmpty("product_name", capture(/(?:产品|商品)(?:是|为|：|:)\s*([^，。；,\n]{2,36})/));
  if (!form.elements.product_name.value.trim()) {
    setIfEmpty("product_name", capture(/(?:推广|介绍|宣传|销售)(?:一款|一个)?\s*([^，。；,\n]{2,28})/));
  }
  const goals = [
    ["新品发布", /新品发布|新品上市/],
    ["购买转化", /购买转化|促进转化|促购|下单/],
    ["场景种草", /场景种草|种草/],
    ["品牌认知", /品牌认知|品牌传播/],
  ].filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
  setIfEmpty("marketing_goal", goals.join("、"));
  const audience = capture(/(?:面向|针对)([^，。；,\n]{2,40}?)(?=推广|介绍|宣传|主打|突出|强调|，|。|；|,|$)/) || capture(/(\d{1,2}\s*[—\-~至到]\s*\d{1,2}\s*岁[^，。；,\n]{0,16})/);
  setIfEmpty("audience", audience?.replace(/^为\s*/, ""));
  setIfEmpty("primary_selling_point", capture(/(?:主打|卖点|亮点|突出|强调)(?:是|为|：|:)?\s*([^，。；\n]{2,70})/));
  setIfEmpty("call_to_action", capture(/((?:点击|立即|关注|进入|前往|扫码|购买|领取|收藏)[^，。；\n]{0,34})/));
  setIfEmpty("required_elements", capture(/(?:必须出现|必须包含|必须展示)([^，。；\n]{2,70})/));
  setIfEmpty("negative_constraints", capture(/(?:禁止出现|禁止|不得出现|不得|不能出现|不要出现)([^，。；\n]{2,70})/));
  setIfEmpty("visual_style", capture(/(?:视觉风格|画面风格|风格)(?:是|为|：|:)\s*([^，。；\n]{2,50})/));
  setIfEmpty("tone", capture(/(?:品牌语气|语气|调性)(?:是|为|：|:)\s*([^，。；\n]{2,30})/));

  const duration = Number(capture(/(\d{1,2})\s*秒/));
  if (duration && form.elements.duration_seconds.querySelector(`option[value="${duration}"]`)) {
    form.elements.duration_seconds.value = String(duration);
    recognized.add("时长");
  }
  if (/竖版|9:16/.test(text)) {
    form.elements.aspect_ratio.value = "9:16";
    recognized.add("画幅");
  } else if (/横版|16:9/.test(text)) {
    form.elements.aspect_ratio.value = "16:9";
    recognized.add("画幅");
  } else if (/方形|1:1/.test(text)) {
    form.elements.aspect_ratio.value = "1:1";
    recognized.add("画幅");
  }
  const platform = ["抖音", "小红书", "微信视频号", "B 站", "快手"].find(name => text.includes(name));
  if (platform) {
    form.elements.platform.value = platform;
    recognized.add("发布平台");
  } else if (/B站|bilibili/i.test(text)) {
    form.elements.platform.value = "B 站";
    recognized.add("发布平台");
  }

  setCreateErrors([]);
  renderCreateWorkbench();
  if (recognized.size && !quiet) {
    toast(`已提取 ${recognized.size} 项明确条件，请核对剩余字段`);
  } else if (!recognized.size && !quiet) {
    toast("句中没有可直接确认的条件，请手工补充", "error");
  }
}

function assetDisplayName(asset) {
  return asset.display_name || asset.filename || asset.id;
}

function renderCreateAssets() {
  const root = $("#create-asset-library");
  const selectedRoot = $("#selected-assets");
  if (!root || !selectedRoot) return;
  const query = state.assetQuery.trim().toLowerCase();
  const assets = state.availableAssets.filter(asset =>
    !query || `${assetDisplayName(asset)} ${asset.filename || ""} ${asset.description || ""}`.toLowerCase().includes(query)
  );
  const selectedIds = new Set(state.selectedAssets.map(item => item.asset_id));
  root.innerHTML = assets.length ? assets.map(asset => {
    const selected = selectedIds.has(asset.id);
    const thumb = asset.asset_type === "image"
      ? `<img src="${escapeHtml(asset.file_url)}" alt="" loading="lazy">`
      : `<span>${escapeHtml(asset.asset_type || "file")}</span>`;
    return `
      <button class="library-asset ${selected ? "selected" : ""}" type="button" data-library-asset="${escapeHtml(asset.id)}" aria-pressed="${selected}">
        <span class="library-asset-thumb">${thumb}</span>
        <span class="library-asset-copy"><b>${escapeHtml(assetDisplayName(asset))}</b><small>${escapeHtml(asset.asset_type || "file")} · ${asset.project_count || 0} 个项目使用</small></span>
        <span class="library-asset-check">${selected ? "✓" : ""}</span>
      </button>
    `;
  }).join("") : `<div class="asset-library-empty">${query ? "没有匹配的资产" : "资产库为空，可上传图片或视频作为参考条件"}</div>`;

  selectedRoot.innerHTML = state.selectedAssets.length ? state.selectedAssets.map((item, index) => {
    const asset = state.availableAssets.find(candidate => candidate.id === item.asset_id);
    return `
      <div class="selected-asset-row" data-selected-asset="${escapeHtml(item.asset_id)}">
        <span class="selected-asset-index">${String(index + 1).padStart(2, "0")}</span>
        <span class="selected-asset-name"><b>${escapeHtml(assetDisplayName(asset || { id: item.asset_id }))}</b><small>指定该资产在本次创作中的条件用途</small></span>
        <select aria-label="资产用途" data-asset-role="${escapeHtml(item.asset_id)}">
          <option value="">选择用途</option>
          ${ASSET_ROLE_OPTIONS.map(([role, label]) => `<option value="${role}" ${item.role === role ? "selected" : ""}>${label}</option>`).join("")}
        </select>
        <button class="anchor-toggle ${item.is_locked ? "locked" : ""}" type="button" data-anchor-asset="${escapeHtml(item.asset_id)}" aria-pressed="${item.is_locked}">${item.is_locked ? "已锁定锚点" : "锁定为锚点"}</button>
        <button class="selected-asset-remove" type="button" data-remove-asset="${escapeHtml(item.asset_id)}" aria-label="移除参考资产">×</button>
      </div>
    `;
  }).join("") : `<div class="selected-assets-empty">尚未选择参考资产；产品外观、人物和场景条件将以文字描述为准。</div>`;

  const count = $("#selected-asset-count");
  if (count) count.textContent = `${state.selectedAssets.length} 项`;

  $$("[data-library-asset]", root).forEach(button => button.addEventListener("click", () => {
    const assetId = button.dataset.libraryAsset;
    const existing = state.selectedAssets.find(item => item.asset_id === assetId);
    if (existing) {
      state.selectedAssets = state.selectedAssets.filter(item => item.asset_id !== assetId);
    } else {
      state.selectedAssets.push({ asset_id: assetId, role: "", is_locked: false });
    }
    renderCreateAssets();
    renderCreateWorkbench();
  }));
  $$("[data-asset-role]", selectedRoot).forEach(select => select.addEventListener("change", () => {
    const item = state.selectedAssets.find(candidate => candidate.asset_id === select.dataset.assetRole);
    if (item) item.role = select.value;
    renderCreateWorkbench();
  }));
  $$("[data-anchor-asset]", selectedRoot).forEach(button => button.addEventListener("click", () => {
    const item = state.selectedAssets.find(candidate => candidate.asset_id === button.dataset.anchorAsset);
    if (item) item.is_locked = !item.is_locked;
    renderCreateAssets();
    renderCreateWorkbench();
  }));
  $$("[data-remove-asset]", selectedRoot).forEach(button => button.addEventListener("click", () => {
    state.selectedAssets = state.selectedAssets.filter(item => item.asset_id !== button.dataset.removeAsset);
    renderCreateAssets();
    renderCreateWorkbench();
  }));
  renderCreateWorkbench();
}

async function loadAvailableAssets() {
  try {
    state.availableAssets = await api("/api/assets");
    renderCreateAssets();
    renderAssets();
    if (!$("#viral-workspace")?.classList.contains("hidden")) renderViralSourceAssets();
  } catch (error) {
    const root = $("#create-asset-library");
    if (root) root.innerHTML = `<div class="asset-library-empty">资产库暂时无法读取</div>`;
    toast(error.message, "error");
  }
}

async function uploadCreateAsset(file) {
  if (!file) return;
  const button = $("#create-upload-btn");
  setBusy(button, true, "上传中…");
  try {
    const form = new FormData();
    form.append("file", file);
    await api("/api/assets", { method: "POST", body: form });
    await loadAvailableAssets();
    toast("资产已加入资产库，请选择用途后继续");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

function fillComposerScenario(kind) {
  const samples = {
    product: "面向 22—35 岁城市女性推广轻雾香氛，营销目标是新品发布与场景种草，主打轻盈不甜腻、适合通勤与夏日使用，视觉风格为自然光、通透、真实商业质感，必须出现产品瓶身和夏日自然光，引导点击了解更多香调信息，生成 20 秒竖版抖音视频。",
    conversion: "面向每日通勤的职场女性推广 AirFold 通勤包，营销目标是购买转化，突出轻量分层收纳、电脑与随身物品分区清晰，视觉风格为真实办公室和通勤场景、产品细节清晰，必须出现分区收纳演示和行动引导，引导点击商品卡查看颜色与容量，生成 20 秒竖版小红书视频。",
    story: "面向注重品质和户外体验的年轻消费者推广山野冷萃，营销目标是品牌认知与生活方式传播，突出便携冷萃包装与清爽口感，视觉风格为清晨户外、自然纪实、柔和阳光，必须出现产品包装和户外饮用场景，引导关注品牌、发现更多饮用方式，生成 20 秒竖版微信视频号视频。",
  };
  state.scenario = kind;
  const idea = $("#home-idea");
  if (idea) {
    idea.value = samples[kind] || samples.product;
    idea.focus();
  }
  $$(".preset-card").forEach(card => card.classList.toggle("active", card.dataset.preset === kind));
  renderCreateWorkbench();
}

function assistantReply(input = "") {
  if (!state.project) {
    return "先创建一个营销项目。我会根据产品、受众和卖点检查后续叙事方案。";
  }
  if (!state.project.plan) {
    return "当前项目已经有营销条件。下一步建议进入叙事工作台，生成开场钩子、叙事弧线和镜头分工。";
  }
  if (!state.project.assets?.length) {
    return "叙事方案已经具备。补充产品图或参考视频后，商品外观和视觉风格会进入生成条件。";
  }
  if (!state.project.evaluation) {
    return "现在可以运行一致性检查，确认时长覆盖、分镜完整性和约束边界，再提交视频生成任务。";
  }
  if (/镜头|分镜/.test(input)) {
    return state.project.evaluation
      ? "请以一致性检查中的镜头编号和依据为准，重点核对被标记镜头的时长、提示词与资产引用。"
      : "当前还未运行一致性检查，系统不会在检查前断言分镜时长或约束已经通过。";
  }
  if (/模型|provider|生成/i.test(input)) {
    return state.project.provider?.configured
      ? `目前配置的是 ${state.project.provider.name}。可以进入视频生成模块创建任务。`
      : "目前没有配置视频模型。系统会保留任务记录，但不会生成伪造视频。";
  }
  return "当前项目条件、叙事和评估都已记录。你可以继续修改分镜，或进入视频生成模块提交任务。";
}

function sendAssistantMessage(text) {
  const value = String(text || "").trim();
  if (!value) return;
  const chat = $("#assistant-chat");
  chat.insertAdjacentHTML("beforeend", `<div class="assistant-message user"><p>${escapeHtml(value)}</p></div>`);
  chat.insertAdjacentHTML("beforeend", `<div class="assistant-message"><b>ReelDirector</b><p>${escapeHtml(assistantReply(value))}</p><small>刚刚</small></div>`);
  chat.scrollIntoView({ block: "nearest", behavior: "smooth" });
  $("#assistant-input").value = "";
}

async function submitProject(event) {
  event?.preventDefault();
  const form = $("#new-project-form");
  if (!form) return;
  const values = createFormValues();
  const submittedAssetIds = state.selectedAssets.map(item => item.asset_id);
  const errors = [];
  const missing = createMissingFields();
  if (missing.length) errors.push(`请补全：${missing.join("、")}`);
  const unassigned = state.selectedAssets.filter(item => !item.role);
  if (unassigned.length) errors.push(`请为 ${unassigned.length} 个参考资产选择用途`);
  if (errors.length) {
    setCreateErrors(errors);
    $$(".create-condition-group").forEach(group => group.open = true);
    form.reportValidity();
    const firstMissing = CREATE_REQUIRED_FIELDS.find(([key]) => !String(values[key] || "").trim());
    if (firstMissing) form.elements[firstMissing[0]]?.focus();
    toast(errors[0], "error");
    return;
  }
  setCreateErrors([]);
  const data = {
    title: values.title,
    product_name: values.product_name,
    marketing_goal: values.marketing_goal,
    audience: values.audience,
    primary_selling_point: values.primary_selling_point,
    call_to_action: values.call_to_action,
    tone: values.tone || "",
    duration_seconds: Number(values.duration_seconds),
    aspect_ratio: values.aspect_ratio,
    platform: values.platform,
    visual_style: values.visual_style,
    required_elements: values.required_elements || "",
    negative_constraints: values.negative_constraints || "",
    asset_links: state.selectedAssets.map((item, index) => ({
      asset_id: item.asset_id,
      role: item.role,
      is_locked: item.is_locked,
      sort_order: index,
    })),
  };
  const button = $("#submit-project");
  const editingExistingProject = Boolean(state.project?.id && state.view === "chat");
  setBusy(button, true, "创建中…");
  try {
    state.project = editingExistingProject
      ? await api(`/api/projects/${state.project.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: data.title,
            product_name: data.product_name,
            marketing_goal: data.marketing_goal,
            audience: data.audience,
            primary_selling_point: data.primary_selling_point,
            call_to_action: data.call_to_action,
            tone: data.tone,
            duration_seconds: data.duration_seconds,
            aspect_ratio: data.aspect_ratio,
            platform: data.platform,
            visual_style: data.visual_style,
            required_elements: data.required_elements,
            negative_constraints: data.negative_constraints,
          }),
        })
      : await api("/api/projects", { method: "POST", body: JSON.stringify(data) });
    state.view = "chat";
    state.railView = "new";
    state.projects = await api("/api/projects");
    if (!conversationState.prompt.trim()) {
      conversationState.prompt = $("#home-idea")?.value.trim() || `${values.product_name} · ${values.marketing_goal}`;
    }
    if (!conversationState.messages.some(message => message.role === "user")) {
      conversationState.messages.push({
        id: `msg-${Date.now()}-user`,
        role: "user",
        content: conversationState.prompt,
        createdAt: new Date().toISOString(),
        params: conversationParameters(),
      });
    }
    conversationSaveMessages();
    populateBrief();
    renderProject();
    closeConversationBrief();
    form.reset();
    state.selectedAssets = [];
    state.assetQuery = "";
    const search = $("#create-asset-search");
    if (search) search.value = "";
    await loadAvailableAssets();
    const assistant = conversationAddMessage({
      role: "assistant",
      content: editingExistingProject
        ? "条件已更新。我会重新整理叙事，并按当前模型参数提交视频任务。"
        : "项目条件已保存。我会先生成叙事与分镜，再按当前模型参数提交视频任务。",
      params: conversationParameters(),
      sourcePrompt: conversationState.prompt,
      templateId: conversationState.activeTemplateId || null,
      selectedAssetIds: submittedAssetIds,
    });
    toast(editingExistingProject ? "项目条件已更新，正在生成视频" : "项目已创建，正在生成视频");
    await conversationRunGeneration(assistant.id);
  } catch (error) {
    setCreateErrors([error.message]);
    toast(error.message, "error");
  } finally {
    setBusy(button, false);
  }
}

function bindEvents() {
  bindWorkflowCanvasEvents();
  bindConversationEvents();
  bindViralEvents();
  const syncConditionBuilder = () => {
    const groups = $$(".create-condition-group");
    const allOpen = groups.length > 0 && groups.every(group => group.open);
    const toggle = $("#toggle-condition-builder");
    if (toggle) {
      toggle.setAttribute("aria-expanded", String(allOpen));
      toggle.innerHTML = `${allOpen ? "收起" : "展开"}全部条件 <span>${allOpen ? "⌃" : "⌄"}</span>`;
    }
    groups.forEach(group => {
      const glyph = group.querySelector(".condition-toggle");
      if (glyph) glyph.textContent = group.open ? "⌃" : "⌄";
    });
  };
  $$(".create-condition-group").forEach(group => group.addEventListener("toggle", syncConditionBuilder));
  $("#toggle-condition-builder")?.addEventListener("click", () => {
    const groups = $$(".create-condition-group");
    const shouldOpen = !groups.every(group => group.open);
    groups.forEach(group => group.open = shouldOpen);
    syncConditionBuilder();
  });
  $("#composer-add")?.addEventListener("click", () => {
    openConversationAssetPicker({ mode: "composer", source: "landing" });
  });
  $$("[data-home-mode]").forEach(button => button.addEventListener("click", () => {
    $$("[data-home-mode]").forEach(item => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
  }));
  syncConditionBuilder();
  bindCanvasEvents();
  $("#new-project-btn").addEventListener("click", showLanding);
  $("#inspiration-buddy-btn")?.addEventListener("click", () => {
    setNavigationActive("inspiration");
    loadSavedPromptTemplates().finally(() => openTemplateDialog());
  });
  $("#account-menu-btn")?.addEventListener("click", event => {
    event.stopPropagation();
    setAccountMenuOpen($("#rail-account-menu")?.classList.contains("hidden"));
  });
  $("#rail-account-menu")?.addEventListener("click", event => {
    const action = event.target.closest("[data-account-action]")?.dataset.accountAction;
    if (!action) return;
    setAccountMenuOpen(false);
    if (action === "records") {
      showLanding();
      setSidebarCollapsed(false);
      return;
    }
    toast("视频、素材与任务记录都保存在当前本地工作区");
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".rail-workbench-profile")) setAccountMenuOpen(false);
  });
  $("#new-project-mini").addEventListener("click", showLanding);
  $("#new-project-mini-folder").addEventListener("click", showLanding);
  $("#all-projects-btn").addEventListener("click", showLanding);
  $("#brand-home").addEventListener("click", () => {
    showLanding();
  });
  $("#new-project-form").addEventListener("submit", submitProject);
  $("#new-project-form").addEventListener("input", () => {
    setCreateErrors([]);
    renderCreateWorkbench();
  });
  $("#new-project-form").addEventListener("change", renderCreateWorkbench);
  $("#create-asset-search").addEventListener("input", event => {
    state.assetQuery = event.target.value;
    renderCreateAssets();
  });
  $("#create-upload-btn").addEventListener("click", () => $("#create-asset-input").click());
  $("#create-asset-input").addEventListener("change", event => {
    uploadCreateAsset(event.target.files?.[0]);
    event.target.value = "";
  });
  $$(".preset-card").forEach(card => card.addEventListener("click", () => fillComposerScenario(card.dataset.preset)));
  $$(".rail-button[data-view]").forEach(button => button.addEventListener("click", () => {
    state.railView = button.dataset.railView || button.dataset.view;
    navigate(button.dataset.view);
  }));
  $$("[data-unavailable]").forEach(button => button.addEventListener("click", () => toast(`${button.dataset.unavailable}模块尚未纳入当前论文系统`)));
  $("#edit-brief-btn").addEventListener("click", () => navigate("brief"));
  $("#canvas-edit-brief").addEventListener("click", () => navigate("brief"));
  $("#canvas-manage-assets").addEventListener("click", () => navigate("assets"));
  $("#home-to-assets").addEventListener("click", () => navigate("assets"));
  $("#home-to-plan").addEventListener("click", () => navigate("plan"));
  $("#home-to-review").addEventListener("click", () => navigate("review"));
  $("#save-brief").addEventListener("click", saveBrief);
  $("#brief-form").addEventListener("submit", event => { event.preventDefault(); saveBrief(); });
  $("#asset-upload-btn").addEventListener("click", () => $("#asset-input").click());
  $("#asset-input").addEventListener("change", event => {
    uploadLibraryAssets(event.target.files);
    event.target.value = "";
  });
  $("#asset-search").addEventListener("input", event => {
    state.assetLibraryQuery = event.target.value;
    renderAssets();
  });
  $("#asset-default-role").addEventListener("change", event => {
    state.assetDefaultRole = event.target.value;
  });
  $$("[data-asset-collection]").forEach(button => button.addEventListener("click", () => {
    state.assetCollection = button.dataset.assetCollection;
    renderAssets();
  }));
  $$("[data-asset-type]").forEach(button => button.addEventListener("click", () => {
    state.assetTypeFilter = button.dataset.assetType;
    renderAssets();
  }));
  $$("[data-asset-role-filter]").forEach(button => button.addEventListener("click", () => {
    state.assetRoleFilter = button.dataset.assetRoleFilter;
    renderAssets();
  }));
  $("#asset-library-grid").addEventListener("click", event => {
    const favorite = event.target.closest("[data-asset-favorite]");
    if (favorite) {
      toggleAssetFavorite(favorite.dataset.assetFavorite);
      return;
    }
    const open = event.target.closest("[data-asset-open]");
    if (open) openAssetDetail(open.dataset.assetOpen);
  });
  $("#asset-detail-close").addEventListener("click", closeAssetDetail);
  $("#asset-detail-backdrop").addEventListener("click", closeAssetDetail);
  $("#asset-detail-body").addEventListener("change", event => {
    if (event.target.matches("#asset-detail-role")) state.assetDefaultRole = event.target.value;
  });
  $("#asset-detail-body").addEventListener("click", async event => {
    try {
      const editAnalysis = event.target.closest("[data-analysis-edit]");
      if (editAnalysis) {
        await openAssetAnalysisEditor(editAnalysis.dataset.analysisEdit);
        return;
      }
      const autoAnalysis = event.target.closest("[data-analysis-auto]");
      if (autoAnalysis) {
        await runAssetAnalysis(autoAnalysis.dataset.analysisAuto);
        return;
      }
      const saveAnalysis = event.target.closest("[data-analysis-save]");
      if (saveAnalysis) {
        await saveAssetAnalysis(saveAnalysis.dataset.analysisSave);
        return;
      }
      const cancelAnalysis = event.target.closest("[data-analysis-cancel]");
      if (cancelAnalysis) {
        await openAssetDetail(cancelAnalysis.dataset.analysisCancel);
        return;
      }
      const roleSelect = $("#asset-detail-role");
      const add = event.target.closest("[data-asset-project-add]");
      if (add) {
        await addAssetToCurrentProject(add.dataset.assetProjectAdd, roleSelect?.value || state.assetDefaultRole);
        toast("资产已加入当前项目");
        return;
      }
      const lock = event.target.closest("[data-asset-project-lock]");
      if (lock) {
        await lockAssetInCurrentProject(lock.dataset.assetProjectLock);
        return;
      }
      const canvas = event.target.closest("[data-asset-to-canvas]");
      if (canvas) {
        await useAssetInCanvas(canvas.dataset.assetToCanvas);
        return;
      }
      const favorite = event.target.closest("[data-asset-favorite]");
      if (favorite) {
        await toggleAssetFavorite(favorite.dataset.assetFavorite);
        return;
      }
      const remove = event.target.closest("[data-asset-delete]");
      if (remove) {
        await deleteAsset(remove.dataset.assetDelete);
        return;
      }
      const project = event.target.closest("[data-asset-project-select]");
      if (project) {
        closeAssetDetail();
        await selectProject(project.dataset.assetProjectSelect);
      }
    } catch (error) {
      toast(error.message, "error");
    }
  });
  $("#create-plan").addEventListener("click", createPlan);
  $("#regenerate-plan").addEventListener("click", createPlan);
  $("#save-plan").addEventListener("click", savePlan);
  $("#evaluate-plan").addEventListener("click", runEvaluation);
  $("#legacy-evaluate-plan")?.addEventListener("click", runEvaluation);
  $("#open-review")?.addEventListener("click", () => navigate("review"));
  $("#open-trace")?.addEventListener("click", openTrace);
  $("#review-open-trace")?.addEventListener("click", openTrace);
  $("#review-back-canvas")?.addEventListener("click", () => navigate("plan"));
  $("#trace-close")?.addEventListener("click", closeTrace);
  $("#trace-backdrop")?.addEventListener("click", closeTrace);
  $("#generate-video").addEventListener("click", requestGeneration);
  $("#refresh-generation")?.addEventListener("click", () => refreshGenerationTask());
  $("#legacy-generate-video")?.addEventListener("click", requestGeneration);
  $("#inspector-next").addEventListener("click", () => navigate("brief"));
  $("#inspector-plan").addEventListener("click", () => navigate("plan"));
  $("#inspector-review").addEventListener("click", async () => {
    navigate("review");
    await runEvaluation();
  });
  $("#sidebar-collapse").addEventListener("click", () => setSidebarCollapsed(true));
  $("#sidebar-expand").addEventListener("click", () => setSidebarCollapsed(false));
  $("#project-search").addEventListener("input", event => {
    state.projectQuery = event.target.value;
    renderProjectList();
  });
  $("#project-search-btn").addEventListener("click", () => $("#project-search").focus());
  $("#assistant-send").addEventListener("click", () => sendAssistantMessage($("#assistant-input").value));
  $("#assistant-input").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      sendAssistantMessage($("#assistant-input").value);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      setAccountMenuOpen(false);
      if ($("#asset-detail-drawer") && !$("#asset-detail-drawer").classList.contains("hidden")) {
        closeAssetDetail();
        return;
      }
      if ($("#trace-drawer") && !$("#trace-drawer").classList.contains("hidden")) {
        closeTrace();
        return;
      }
      setSidebarCollapsed(false);
    }
  });
}

async function init() {
  conversationRestoreDraft();
  bindEvents();
  try {
    await loadProjects();
    await loadAvailableAssets();
    await loadSavedPromptTemplates();
  } catch (error) {
    toast(error.message, "error");
  }
}

init();
