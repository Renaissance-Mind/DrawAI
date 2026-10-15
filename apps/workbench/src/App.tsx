import { DragEvent, MouseEvent, PointerEvent, WheelEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import DrawAiBrand from "./components/DrawAiBrand";
import {
  approveAssets,
  cancelCase,
  composeV2Case,
  createUploadBatch,
  deleteBatch,
  downloadBatchPptx,
  forkV2FromSource,
  getApiPresets,
  getAssetPackage,
  getAssets,
  getBatch,
  getCase,
  getCaseArtifacts,
  getCaseProgress,
  getElements,
  getHealth,
  getRunPackage,
  getSvgSource,
  getPageDocument,
  savePageDocument,
  getWorkbenchAgentSettings,
  getWorkbenchStatusOverview,
  getWorkflowNodeViewer,
  getProcessorSettings,
  isDrawAiApiStatus,
  listBatches,
  processAssetElements,
  processV2Asset,
  renameBatch,
  resolveApiPresetLogo,
  runCaseStage,
  runBatch,
  saveAssetDraft,
  saveApiPresets,
  saveProcessorSettings,
  saveWorkbenchAgentSettings,
  setActiveAssetResult,
  setWorkflowBreakpoint,
  clearWorkflowBreakpoint,
  continueWorkflowCase,
  type WorkbenchRerunStage,
} from "./api";
import "./nativePage.css";
import ImageGenStudio from "./ImageGenStudio";
import WorkflowWorkspace from "./WorkflowWorkspace";
import {
  agentLogEntryVisible,
  agentLogStats,
  agentLogSummaryItem,
  buildAgentLogDisplayItem,
  type AgentLogEntry
} from "./agentLogPresentation";
import {
  API_PRESET_TEMPLATES,
  apiPresetDraftFromTemplate,
  apiPresetIconForPreset,
  apiPresetTemplateSearchText,
  blankApiPresetDraft,
  blankLlmPresetDraft,
  uniqueApiPresetId,
  type ApiPresetTemplate
} from "./apiPresetTemplates";
import { agentProviderIconForId, sortWorkbenchAgentsForDisplay } from "./agentProviderPresentation";
import {
  agentSettingsWithLlmSelection,
  compatibleAgentsForEndpoint,
  compatibleEndpointsForAgent,
  compatibleLlmPresetsForAgent,
  isLlmApiPreset,
  llmEndpointProtocolLabel,
  llmPresetEndpoints,
  preferredCompatibleEndpoint,
  selectedLlmEndpoint
} from "./llmPresetCompatibility";
import {
  imageGenApiPresets,
  imageGenConnectionFromMethod,
  imageGenConnectionFromMethodCard,
  imageGenMethodCards,
  imageGenMethodPickerOptions,
  normalizeImageGenConnection,
  resolveImageGenConnectionDraft,
  type ImageGenConnectionSettings,
  type ImageGenMethodCard,
  type ImageGenMethodSelection
} from "./imageGenSettings";
import { ProcessorIcon } from "./processorIcons";
import { selectedWorkbenchAgent, workbenchAgentPickerChoices } from "./settingsAgentSelection";
import { buildWorkflowPreviewLayout, type WorkflowPreviewLayout } from "./workflowPreviewLayout";
import { WorkflowNodeIcon } from "./workflowNodeIcons";
import {
  canonicalPipelineStage,
  currentCaseRecord,
  dagRunEdgeState,
  errorDetailText,
  latestStageRun,
  mergedStageRuns,
  stageMatchesNode,
  uniqueErrorDetails,
  workflowNodeRuntimeState,
  workflowStageSpecState,
  type DagRunNodeState
} from "./workflowRunState";
import { listWorkflowTemplates } from "./workflowApi";
import {
  dagRunCaseIdentifier,
  latestWorkflowNodeRunForNode,
  workflowNodeExtraInfoRows
} from "./workflowNodeDisplay";
import { workflowNodeRerunActions, type WorkflowNodeRerunAction } from "./workflowRerunActions";
import { defaultWorkflowNodeArtifactId, selectableWorkflowNodeArtifacts } from "./nodeArtifactSelection";
import {
  buildUploadConfirmation,
  isSupportedUpload,
  selectedUploadFilesFromDrop,
  selectedUploadFilesFromFileList,
  type SelectedUploadFile,
  type UploadConfirmation
} from "./uploadFiles";
import type {
  ArtifactRecord,
  ApiPreset,
  ApiPresetEndpoint,
  ApiPresetsResponse,
  AssetElement,
  AssetGeometry,
  AssetPlan,
  BatchDetail,
  BatchRecord,
  CaseDetail,
  CaseRecord,
  CaseProgress,
  CaseProgressFile,
  HealthResponse,
  ProcessorSettingsResponse,
  RuntimeActivityStatus,
  RuntimeServiceStatus,
  SourceStrategy,
  StageRunRecord,
  RunCompatibilityMode,
  V2AssetPackage,
  V2AssetResult,
  V2AssetStatus,
  V2ElementPlan,
  V2RunPackage,
  WorkbenchAgentDiscovery,
  WorkbenchAgentSettings,
  WorkbenchAgentSettingsResponse,
  WorkbenchStatusOverviewAction,
  WorkbenchStatusOverviewResponse,
  WorkflowNodeRunRecord,
  WorkflowNodeMetadata,
  WorkflowNodeArtifact,
  WorkflowNodeViewer
} from "./types";
import type { WorkflowTemplate } from "./workflowTypes";

type AppView = "board" | "editor" | "svg" | "nodeArtifact";
type BoardMode = "generate" | "process" | "workflow";
type CanvasMode = "select" | "add" | "polygon";
type AssetEditorView = "extraction" | "processing";
type WorkbenchSettingsCategory = "overview" | "api" | "agent" | "llm" | "imagegen" | "processor";
type WorkbenchSettingsDetailCategory = Exclude<WorkbenchSettingsCategory, "overview">;
type ApiPresetDialogMode = "choose_provider" | "edit";
type ImageGenDialogMode = "choose_method" | "edit";
type CloseSettingsDetailOptions = { discardApiDraft?: boolean };
type SaveSettingsOptions = {
  agentSettingsOverride?: WorkbenchAgentSettings;
  closeDetailOnSuccess?: boolean;
};
type PipelineNodeState = DagRunNodeState;
type AssetPlanChangeOptions = { track?: boolean };
type V2FilterDropdownId = "elementTypes" | "processingTypes" | "statuses";
type V2ElementFilter = {
  query: string;
  elementTypes: string[] | null;
  processingTypes: string[] | null;
  statuses: string[] | null;
};
type V2ProcessorType = "crop" | "crop_nobg" | "image_generate" | "image_edit" | "chart_rebuild_reserved";
type SvgEditableElement = { path: string; tag: string; label: string; detail: string; text: string; textEditable: boolean };
type SvgDragState =
  | { kind: "move"; path: string; baseText: string; startClientX: number; startClientY: number; scaleX: number; scaleY: number }
  | { kind: "resize"; path: string; baseText: string; center: { x: number; y: number } | null; startClientX: number; startClientY: number; startDistance: number };
type SvgPreviewModel = { svg: string; elements: SvgEditableElement[]; error: string };
type SvgSelectionOverlay = { left: number; top: number; width: number; height: number; centerClientX: number; centerClientY: number };
type TaskContextMenuState = { caseId: string; caseName: string; x: number; y: number };
type BatchContextMenuState = { batchId: string; batchName: string; caseCount: number; running: boolean; x: number; y: number };
type TaskDialogTarget = { batchId: string; name: string };
type NodeArtifactNavigationItem = { node_id: string; label: string; detail: string };
type WorkbenchSettingsNavItem = { id: WorkbenchSettingsCategory; label: string; icon: WorkbenchSettingsCategory };
type WorkbenchSettingsNavSection = { label?: string; items: WorkbenchSettingsNavItem[] };
type UploadEngineMode = "agent" | "llm";

const CASE_DETAIL_LAYOUT_MS = 420;
const CASE_CARD_LAYOUT_MS = 560;
const CASE_CARD_LAYOUT_ANIMATION_ID = "case-card-layout";

type TaskDetailExitSnapshot = {
  caseDetail: CaseDetail;
  progress: CaseProgress | null;
  workflowTemplateId: string;
  runCompatibility: RunCompatibilityMode;
  runPackage: V2RunPackage | null;
  v2Elements: V2ElementPlan[];
  selectedV2ElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  v2PackageError: string;
  v2AssetLoadingElementId: string;
  v2ActionPending: string;
  runInProgress: boolean;
  canRunFromAssets: boolean;
  caseActionPendingId: string;
  caseCancelPendingIds: string[];
};

type DragState =
  | { kind: "move"; id: string; startX: number; startY: number; bbox: [number, number, number, number]; geometry?: AssetGeometry }
  | { kind: "resize"; id: string; handle: string; startX: number; startY: number; bbox: [number, number, number, number]; geometry?: AssetGeometry }
  | { kind: "add"; startX: number; startY: number; currentX: number; currentY: number };
type RuntimeStatusRow = {
  key: string;
  label: string;
  online: boolean;
  statusLabel: string;
  detail: string;
  activity: RuntimeActivityStatus;
};
const IMAGEGEN_SETTINGS_STORAGE_KEY = "drawai.imagegen.connection";
const PPTX_EXPORT_POLL_INTERVAL_MS = 1000;
const PPTX_EXPORT_TIMEOUT_MS = 180_000;
const WORKBENCH_SETTINGS_NAV_SECTIONS: WorkbenchSettingsNavSection[] = [
  {
    items: [{ id: "overview", label: "总览", icon: "overview" }]
  },
  {
    label: "引擎",
    items: [
      { id: "api", label: "API 预设", icon: "api" },
      { id: "agent", label: "Agent", icon: "agent" },
      { id: "llm", label: "LLM 配置", icon: "llm" },
      { id: "imagegen", label: "图像生成", icon: "imagegen" }
    ]
  },
  {
    label: "节点",
    items: [{ id: "processor", label: "处理器", icon: "processor" }]
  }
];
const BOARD_NAV_ITEMS: { id: BoardMode; label: string; icon: BoardMode }[] = [
  { id: "generate", label: "图像生成", icon: "generate" },
  { id: "process", label: "可编辑化任务", icon: "process" },
  { id: "workflow", label: "工作流配置", icon: "workflow" }
];
const DEFAULT_IMAGEGEN_CONNECTION: ImageGenConnectionSettings = {
  provider: "codex",
  baseUrl: "",
  apiKey: "",
  model: "gpt-image-2",
  methodId: "codex_builtin",
  apiPresetId: "",
  label: "Codex 内置"
};
const DEFAULT_WORKBENCH_AGENT_SETTINGS: WorkbenchAgentSettings = {
  selected_provider_id: "codex_sdk",
  model: "",
  reasoning_effort: "",
  fast: false,
  timeout_seconds: 3600,
  llm_api_preset_id: "",
  llm_endpoint_id: "",
  llm_model: "",
  llm_base_url: "",
  llm_api_key: "",
  llm_api_key_env: "OPENAI_API_KEY",
  llm_wire_api: "chat_completions",
  llm_extra_body: {}
};

const strategyLabels: Record<SourceStrategy, string> = {
  svg_self_draw: "SVG",
  crop: "保留背景",
  crop_nobg: "去背景"
};

const strategyClass: Record<SourceStrategy, string> = {
  svg_self_draw: "strategy-svg",
  crop: "strategy-crop",
  crop_nobg: "strategy-nobg"
};

const EDITOR_SOURCE_STRATEGIES = ["crop", "crop_nobg"] as const;
type EditorSourceStrategy = (typeof EDITOR_SOURCE_STRATEGIES)[number];
type AssetProcessingMode = EditorSourceStrategy | "gen";

const ASSET_PROCESSING_MODES: Array<{ mode: AssetProcessingMode; label: string; disabled?: boolean }> = [
  { mode: "crop", label: "保留背景" },
  { mode: "crop_nobg", label: "去背景" },
  { mode: "gen", label: "生成", disabled: true }
];
const V2_PROCESSABLE_PROCESSORS: V2ProcessorType[] = ["crop", "crop_nobg", "image_generate", "image_edit"];
const WORKBENCH_PROCESSING_APPLIED_REASON = "工作台处理结果为";
const WORKBENCH_PROCESSING_MODE_REASON = "工作台处理模式设为";
const EMPTY_V2_ELEMENT_FILTER: V2ElementFilter = {
  query: "",
  elementTypes: null,
  processingTypes: null,
  statuses: null
};

function dagRunEdgeGradientId(caseId: string, edgeId: string, edgeIndex: number): string {
  const safeCaseId = caseId.replace(/[^a-zA-Z0-9_-]+/g, "-") || "case";
  const safeEdgeId = edgeId.replace(/[^a-zA-Z0-9_-]+/g, "-") || "edge";
  return `dag-edge-flow-${safeCaseId}-${edgeIndex}-${safeEdgeId}`;
}

function svgNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

const PIPELINE_GROUPS = [
  {
    title: "元素解析",
    subtitle: "统一输入并融合解析器结果",
    nodes: [
      { stage: "prepare", title: "准备输入", detail: "统一画布", description: "归一化源图像和画布尺寸，生成 v2 run 的基础运行上下文。" },
      { stage: "parse_elements", title: "元素解析", detail: "SAM / OCR", description: "调用一个或多个解析器，输出统一格式的候选元素。" },
      { stage: "fuse_elements", title: "候选融合", detail: "优先级 / NMS", description: "按融合规则合并候选框，保留来源、置信度和几何信息。" }
    ]
  },
  {
    title: "Assets 规划",
    subtitle: "校正类型并生成资产计划",
    nodes: [
      { stage: "refine_elements", title: "Agent 校验", detail: "可选 refine", description: "可选地用 Agent 校正元素位置、大小和类型。" },
      { stage: "plan_assets", title: "资产计划", detail: "处理意图", description: "为每个元素写入处理类型和资产初始状态。" },
      { stage: "process_assets", title: "资产处理", detail: "裁剪 / 去背景 / 生成", description: "按元素级处理器写入可追踪结果，单个资产失败不会吞掉错误。" }
    ]
  },
  {
    title: "可编辑输出",
    subtitle: "组合、导出并封装运行包",
    nodes: [
      { stage: "compose_svg", title: "SVG 组合", detail: "可编辑重建", description: "基于 active asset result 组合可编辑 SVG 与预览图。" },
      { stage: "export", title: "PPT 导出", detail: "PPTX", description: "将 SVG 输出为 PPTX；默认拒绝 failed / unsupported 资产。" },
      { stage: "package_run", title: "运行包封装", detail: "完整数据包", description: "保留最终渲染结果、资产记录和后续可修改的运行上下文。" }
    ]
  }
] as const;

const PIPELINE_STAGE_ORDER = [
  "prepare",
  "parse_elements",
  "fuse_elements",
  "refine_elements",
  "plan_assets",
  "process_assets",
  "compose_svg",
  "export",
  "package_run"
] as const;

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState("");
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [activeBatch, setActiveBatch] = useState<BatchDetail | null>(null);
  const [activeCase, setActiveCase] = useState<CaseDetail | null>(null);
  const [caseProgress, setCaseProgress] = useState<CaseProgress | null>(null);
  const [assetPlan, setAssetPlan] = useState<AssetPlan | null>(null);
  const [undoStack, setUndoStack] = useState<AssetPlan[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [runPackage, setRunPackage] = useState<V2RunPackage | null>(null);
  const [runCompatibility, setRunCompatibility] = useState<RunCompatibilityMode>("none");
  const [canForkV2FromSource, setCanForkV2FromSource] = useState(false);
  const [v2Elements, setV2Elements] = useState<V2ElementPlan[]>([]);
  const [selectedV2ElementId, setSelectedV2ElementId] = useState("");
  const [selectedAssetPackage, setSelectedAssetPackage] = useState<V2AssetPackage | null>(null);
  const [v2PackageError, setV2PackageError] = useState("");
  const [v2AssetLoadingElementId, setV2AssetLoadingElementId] = useState("");
  const [v2ActionPending, setV2ActionPending] = useState("");
  const [nodeArtifactViewer, setNodeArtifactViewer] = useState<WorkflowNodeViewer | null>(null);
  const [activeView, setActiveView] = useState<AppView>("board");
  const [boardMode, setBoardMode] = useState<BoardMode>(() => initialBoardMode());
  const [submitOpen, setSubmitOpen] = useState(false);
  const [workbenchSettingsOpen, setWorkbenchSettingsOpen] = useState(false);
  const [workbenchSettingsInitialCategory, setWorkbenchSettingsInitialCategory] = useState<WorkbenchSettingsCategory>("overview");
  const [submitSettingsRefreshToken, setSubmitSettingsRefreshToken] = useState(0);
  const [imageGenConnection, setImageGenConnection] = useState<ImageGenConnectionSettings>(() => loadImageGenConnectionSettings());
  const [imageGenApiPresetCache, setImageGenApiPresetCache] = useState<ApiPreset[]>([]);
  const [imageGenAgentCache, setImageGenAgentCache] = useState<WorkbenchAgentDiscovery[]>([]);
  const [error, setError] = useState("");
  const [assetsRunPendingCaseId, setAssetsRunPendingCaseId] = useState("");
  const [caseCancelPendingIds, setCaseCancelPendingIds] = useState<string[]>([]);
  const [pptxExportPendingCaseId, setPptxExportPendingCaseId] = useState("");
  const [batchPptxDownloadPendingId, setBatchPptxDownloadPendingId] = useState("");
  const [batchRunPendingId, setBatchRunPendingId] = useState("");
  const [taskRenameTarget, setTaskRenameTarget] = useState<TaskDialogTarget | null>(null);
  const [taskDeleteTarget, setTaskDeleteTarget] = useState<TaskDialogTarget | null>(null);
  const autoSelectedBatchId = useRef("");

  async function refreshBatches(): Promise<BatchRecord[]> {
    const response = await listBatches();
    setBatches(response.batches);
    return response.batches;
  }

  async function refreshHealth() {
    try {
      const response = await getHealth();
      setHealth(response);
      setHealthError("");
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    let canceled = false;
    Promise.all([getApiPresets(), getWorkbenchAgentSettings(true)])
      .then(([apiResponse, agentResponse]) => {
        if (canceled) return;
        setImageGenApiPresetCache(apiPresetsWithImageGenMigration(apiResponse.presets || [], imageGenConnection));
        setImageGenAgentCache(agentResponse.agents || []);
      })
      .catch((err) => {
        if (canceled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      canceled = true;
    };
  }, [imageGenConnection]);

  const selectImageGenMethodCard = useCallback((method: ImageGenMethodCard) => {
    if (!method.available && !method.selected) return;
    const nextConnection = imageGenConnectionFromMethodCard(method, imageGenApiPresetCache, imageGenConnection);
    setImageGenConnection(nextConnection);
    saveImageGenConnectionSettings(nextConnection);
  }, [imageGenApiPresetCache, imageGenConnection]);

  async function selectBatch(batchId: string): Promise<BatchDetail> {
    const detail = await getBatch(batchId);
    setActiveBatch(detail);
    if (activeCase && !detail.cases.some((item) => item.case_id === activeCase.case.case_id)) {
      setActiveCase(null);
      setCaseProgress(null);
      setNodeArtifactViewer(null);
      clearAssetEditingState();
    }
    return detail;
  }

  function applyAssetPlan(plan: AssetPlan, preferredAssetId = "") {
    setAssetPlan(plan);
    setSelectedAssetId(
      preferredAssetId && plan.elements.some((element) => element.box_id === preferredAssetId)
        ? preferredAssetId
        : plan.elements.find((element) => isEditorSourceStrategy(element.source_strategy))?.box_id || plan.elements[0]?.box_id || ""
    );
  }

  function mergeCaseStatus(caseRecord: CaseRecord) {
    setActiveCase((current) => {
      if (!current || current.case.case_id !== caseRecord.case_id) return current;
      return { ...current, case: { ...current.case, ...caseRecord } };
    });
    setCaseProgress((current) => {
      if (!current || current.case.case_id !== caseRecord.case_id) return current;
      return { ...current, case: { ...current.case, ...caseRecord } };
    });
    setActiveBatch((current) => {
      if (!current || current.batch.batch_id !== caseRecord.batch_id) return current;
      return {
        ...current,
        cases: current.cases.map((item) => (item.case_id === caseRecord.case_id ? { ...item, ...caseRecord } : item))
      };
    });
  }

  function optimisticRunCaseStatus(caseRecord: CaseRecord, stage: WorkbenchRerunStage): CaseRecord {
    const canonicalStage = canonicalPipelineStage(stage) || stage;
    const reconstruction = canonicalStage === "process_assets" || canonicalStage === "compose_page" || canonicalStage === "compose_svg" || canonicalStage === "export";
    return {
      ...caseRecord,
      status: reconstruction ? (caseRecord.compatibility_mode === "page" || canonicalStage === "compose_page" ? "page_running" : "svg_running") : "analysis_running",
      phase: reconstruction ? "reconstruction" : "analysis",
      stage: canonicalStage,
      error_message: "",
      stale_from_stage: ""
    };
  }

  function optimisticCancelCaseStatus(caseRecord: CaseRecord): CaseRecord {
    return {
      ...caseRecord,
      status: "canceled",
      error_message: "",
      stale_from_stage: ""
    };
  }

  function currentCaseForOptimisticUpdate(target: Pick<CaseRecord, "case_id" | "batch_id">): CaseRecord | null {
    if (activeCase?.case.case_id === target.case_id) return activeCase.case;
    return activeBatch?.cases.find((item) => item.case_id === target.case_id) || null;
  }

  async function loadAssetsForCase(caseId: string, preferredAssetId = ""): Promise<AssetPlan> {
    const assets = await getAssets(caseId);
    applyAssetPlan(assets.asset_plan, preferredAssetId);
    return assets.asset_plan;
  }

  function clearV2PackageState() {
    setRunPackage(null);
    setRunCompatibility("none");
    setCanForkV2FromSource(false);
    setV2Elements([]);
    setSelectedV2ElementId("");
    setSelectedAssetPackage(null);
    setV2PackageError("");
    setV2AssetLoadingElementId("");
  }

  function clearAssetEditingState() {
    setAssetPlan(null);
    setSelectedAssetId("");
    setUndoStack([]);
    clearV2PackageState();
  }

  function applyLegacyCompatibility(detail: CaseDetail) {
    setRunPackage(null);
    setRunCompatibility("legacy_readonly");
    setCanForkV2FromSource(Boolean(detail.case.can_fork_from_source));
    setV2Elements([]);
    setSelectedV2ElementId("");
    setSelectedAssetPackage(null);
    setV2PackageError("");
  }

  async function loadV2PackageForCase(caseId: string, preferredElementId = "", options: { quiet?: boolean } = {}): Promise<boolean> {
    try {
      const packagePayload = await getRunPackage(caseId);
      const elementsPayload = await getElements(caseId);
      const elements = elementsPayload.elements.length > 0 ? elementsPayload.elements : packagePayload.package.elements || [];
      const nextElementId = preferredElementId && elements.some((element) => element.element_id === preferredElementId)
        ? preferredElementId
        : elements[0]?.element_id || "";
      const packageFromRun = nextElementId ? assetPackageFromRunPackage(packagePayload.package, nextElementId) : null;
      let nextAssetPackage = packageFromRun;
      if (nextElementId) {
        setV2AssetLoadingElementId(nextElementId);
        try {
          nextAssetPackage = (await getAssetPackage(caseId, nextElementId)).asset_package;
        } finally {
          setV2AssetLoadingElementId((current) => (current === nextElementId ? "" : current));
        }
      }
      setRunPackage(packagePayload.package);
      setRunCompatibility(packagePayload.compatibility.mode === "v2" ? "v2" : packagePayload.compatibility.mode);
      setCanForkV2FromSource(packagePayload.compatibility.can_fork_from_source);
      setV2Elements(elements);
      setSelectedV2ElementId(nextElementId);
      setSelectedAssetPackage(nextAssetPackage);
      setV2PackageError("");
      return true;
    } catch (err) {
      setV2AssetLoadingElementId("");
      if (isDrawAiApiStatus(err, 404)) {
        return false;
      }
      const message = err instanceof Error ? err.message : String(err);
      setV2PackageError(message);
      if (!options.quiet) throw err;
      return false;
    }
  }

  async function selectV2Element(elementId: string) {
    if (!activeCase || !runPackage) return;
    setSelectedV2ElementId(elementId);
    setV2PackageError("");
    setV2AssetLoadingElementId(elementId);
    try {
      const response = await getAssetPackage(activeCase.case.case_id, elementId);
      setSelectedAssetPackage(response.asset_package);
    } catch (err) {
      if (isDrawAiApiStatus(err, 404)) {
        setSelectedAssetPackage(assetPackageFromRunPackage(runPackage, elementId));
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      setV2PackageError(message);
      throw err;
    } finally {
      setV2AssetLoadingElementId((current) => (current === elementId ? "" : current));
    }
  }

  async function selectCase(caseId: string): Promise<{ detail: CaseDetail; hasAssetPlan: boolean; compatibility: RunCompatibilityMode }> {
    const detail = await getCase(caseId);
    setActiveCase(detail);
    setCaseProgress(await getCaseProgress(caseId));
    setNodeArtifactViewer(null);
    clearAssetEditingState();
    if (detail.case.compatibility_mode === "page") {
      setRunCompatibility("page");
      return { detail, hasAssetPlan: false, compatibility: "page" };
    }
    const hasV2Package = await loadV2PackageForCase(caseId);
    if (hasV2Package) {
      return { detail, hasAssetPlan: false, compatibility: "v2" };
    }
    if (detail.case.compatibility_mode === "legacy_readonly" || caseHasLegacyArtifacts(detail)) {
      applyLegacyCompatibility(detail);
      return { detail, hasAssetPlan: false, compatibility: "legacy_readonly" };
    }
    try {
      await loadAssetsForCase(caseId);
      return { detail, hasAssetPlan: true, compatibility: "none" };
    } catch {
      setAssetPlan(null);
      return { detail, hasAssetPlan: false, compatibility: "none" };
    }
  }

  function closeCaseDetailPanel() {
    setActiveCase(null);
    setCaseProgress(null);
    setNodeArtifactViewer(null);
    clearAssetEditingState();
  }

  function clearActiveBatchSelection() {
    setActiveBatch(null);
    closeCaseDetailPanel();
  }

  useEffect(() => {
    refreshHealth();
    refreshBatches().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (activeCase) return;
    const preferredBatch = batches.find((batch) => caseCountTotal(batch.case_counts) > 0) || batches[0];
    if (!preferredBatch || activeBatch?.batch.batch_id === preferredBatch.batch_id || autoSelectedBatchId.current === preferredBatch.batch_id) return;
    autoSelectedBatchId.current = preferredBatch.batch_id;
    selectBatch(preferredBatch.batch_id).catch((err) => setError(err.message));
  }, [batches, activeBatch, activeCase]);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      await refreshHealth();
      try {
        await refreshBatches();
        if (activeBatch) {
          const detail = await getBatch(activeBatch.batch.batch_id);
          setActiveBatch(detail);
        }
        if (activeCase) {
          const detail = await getCase(activeCase.case.case_id);
          setActiveCase(detail);
          setCaseProgress(await getCaseProgress(activeCase.case.case_id));
          if (detail.case.compatibility_mode === "page") {
            setRunCompatibility("page");
          } else if (detail.case.compatibility_mode === "v2" || runCompatibility === "v2") {
            await loadV2PackageForCase(activeCase.case.case_id, selectedV2ElementId, { quiet: true });
          } else if (detail.case.compatibility_mode === "legacy_readonly" && runCompatibility !== "legacy_readonly") {
            applyLegacyCompatibility(detail);
          }
        }
      } catch (err) {
        if (isDrawAiApiStatus(err, 404)) {
          clearActiveBatchSelection();
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeBatch?.batch.batch_id, activeCase?.case.case_id, runCompatibility, selectedV2ElementId]);

  useEffect(() => {
    if (activeView !== "nodeArtifact" || !nodeArtifactViewer) return;
    const nodeRunStatus = String(nodeArtifactViewer.node_run?.status || "");
    if (nodeRunStatus !== "running") return;
    let canceled = false;
    const refreshViewer = async () => {
      try {
        const viewer = await getWorkflowNodeViewer(nodeArtifactViewer.case_id, nodeArtifactViewer.node_id);
        if (!canceled) setNodeArtifactViewer(viewer);
      } catch (err) {
        if (!canceled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    const timer = window.setInterval(refreshViewer, 2500);
    return () => {
      canceled = true;
      window.clearInterval(timer);
    };
  }, [
    activeView,
    nodeArtifactViewer?.case_id,
    nodeArtifactViewer?.node_id,
    nodeArtifactViewer?.attempt_id,
    nodeArtifactViewer?.node_run?.status
  ]);

  const activeAssetPlan = activeCase && assetPlan?.case_id === activeCase.case.case_id ? assetPlan : null;
  const activeRunPackage = activeCase && runPackage?.run_id === activeCase.case.case_id ? runPackage : null;
  const legacyReadOnly = runCompatibility === "legacy_readonly";
  const v2PackageReady = Boolean(activeCase && activeRunPackage && runCompatibility === "v2");
  const selectedAsset = activeAssetPlan?.elements.find((item) => item.box_id === selectedAssetId) || null;
  const figureArtifact = latestArtifact(activeCase?.artifacts || [], "figure");
  const renderedArtifact = latestArtifact(activeCase?.artifacts || [], "rendered_png");
  const activeBatchCase = activeBatch?.cases.find((item) => item.case_id === activeCase?.case.case_id) || null;
  const activeCaseRunning = Boolean(
    activeCase &&
      (isCaseActivelyRunning(activeCase, caseProgress) ||
        assetsRunPendingCaseId === activeCase.case.case_id ||
        Boolean(v2ActionPending))
  );
  const assetsReady = Boolean(
    activeCase &&
      !legacyReadOnly &&
      (v2PackageReady ||
        activeAssetPlan ||
        activeBatchCase?.editor_ready ||
        latestProgressFile(caseProgress, "asset_draft")?.exists ||
        latestArtifact(activeCase.artifacts, "asset_draft"))
  );
  const canvasReady = Boolean(activeCase && caseCanOpenCanvas(activeCase, caseProgress) && !activeCaseRunning);
  const canRunFromAssets = Boolean(activeCase && assetsReady && !activeCaseRunning && !legacyReadOnly);

  useEffect(() => {
    if (!activeCase || activeAssetPlan || !assetsReady || activeCaseRunning || runCompatibility !== "none") return;
    let canceled = false;
    getAssets(activeCase.case.case_id)
      .then((assets) => {
        if (canceled) return;
        applyAssetPlan(assets.asset_plan, selectedAssetId);
      })
      .catch((err) => {
        if (!canceled && activeView === "editor") {
          setError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      canceled = true;
    };
  }, [activeCase?.case.case_id, activeAssetPlan, activeCaseRunning, activeView, assetsReady, runCompatibility, selectedAssetId]);

  const deleteSelectedAsset = useCallback(() => {
    if (!activeAssetPlan || !selectedAsset) return;
    setUndoStack((items) => [...items.slice(-49), cloneAssetPlan(activeAssetPlan)]);
    const next = { ...activeAssetPlan, elements: activeAssetPlan.elements.filter((item) => item.box_id !== selectedAsset.box_id) };
    setAssetPlan(next);
    setSelectedAssetId(next.elements[0]?.box_id || "");
  }, [activeAssetPlan, selectedAsset]);

  const recordUndoSnapshot = useCallback(() => {
    if (!activeAssetPlan) return;
    setUndoStack((items) => [...items.slice(-49), cloneAssetPlan(activeAssetPlan)]);
  }, [activeAssetPlan]);

  const undoAssetPlan = useCallback(() => {
    setUndoStack((items) => {
      const previous = items[items.length - 1];
      if (!previous) return items;
      setAssetPlan(previous);
      setSelectedAssetId((current) => (previous.elements.some((element) => element.box_id === current) ? current : previous.elements[0]?.box_id || ""));
      return items.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return;
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoAssetPlan();
        return;
      }
      if (activeView === "editor" && (event.key === "Backspace" || event.key === "Delete") && selectedAsset) {
        event.preventDefault();
        deleteSelectedAsset();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeView, deleteSelectedAsset, selectedAsset, undoAssetPlan]);

  async function updateAssetPlan(nextPlan: AssetPlan, options: AssetPlanChangeOptions = {}) {
    if (options.track !== false && activeAssetPlan) {
      setUndoStack((items) => [...items.slice(-49), cloneAssetPlan(activeAssetPlan)]);
    }
    setAssetPlan(nextPlan);
  }

  async function processAssetPlanItems(assetIds: string[], plan: AssetPlan): Promise<AssetPlan> {
    if (!activeCase) return plan;
    const response = await processAssetElements(activeCase.case.case_id, plan, assetIds);
    setAssetPlan(response.asset_plan);
    return response.asset_plan;
  }

  async function refreshCaseAfterV2Mutation(caseId: string, preferredElementId = selectedV2ElementId) {
    const detail = await getCase(caseId);
    setActiveCase(detail);
    setCaseProgress(await getCaseProgress(caseId));
    if (activeBatch?.batch.batch_id === detail.case.batch_id) {
      setActiveBatch(await getBatch(detail.case.batch_id));
    }
    await refreshBatches();
    await loadV2PackageForCase(caseId, preferredElementId, { quiet: true });
    return detail;
  }

  async function processSelectedV2Asset(processor: V2ProcessorType, elementId = selectedV2ElementId) {
    if (!activeCase || !elementId || processor === "chart_rebuild_reserved") return;
    const caseId = activeCase.case.case_id;
    setSelectedV2ElementId(elementId);
    setV2ActionPending(`process:${elementId}:${processor}`);
    setV2PackageError("");
    try {
      const response = await processV2Asset(caseId, elementId, processor);
      setSelectedAssetPackage(response.asset_package);
      mergeCaseStatus(response.case);
      await refreshCaseAfterV2Mutation(caseId, elementId);
    } catch (err) {
      await loadV2PackageForCase(caseId, elementId, { quiet: true });
      const message = err instanceof Error ? err.message : String(err);
      setV2PackageError(message);
      throw err;
    } finally {
      setV2ActionPending("");
    }
  }

  async function activateV2AssetResult(resultId: string) {
    if (!activeCase || !selectedV2ElementId) return;
    const caseId = activeCase.case.case_id;
    setV2ActionPending(`active:${resultId}`);
    setV2PackageError("");
    try {
      const response = await setActiveAssetResult(caseId, selectedV2ElementId, resultId);
      setSelectedAssetPackage(response.asset_package);
      mergeCaseStatus(response.case);
      await refreshCaseAfterV2Mutation(caseId, selectedV2ElementId);
    } finally {
      setV2ActionPending("");
    }
  }

  async function composeActiveV2Case() {
    if (!activeCase || runCompatibility !== "v2") return;
    const caseId = activeCase.case.case_id;
    setV2ActionPending("compose");
    setAssetsRunPendingCaseId(caseId);
    setV2PackageError("");
    try {
      const response = await composeV2Case(caseId);
      mergeCaseStatus(response.case);
      await refreshCaseAfterV2Mutation(caseId, selectedV2ElementId);
    } finally {
      setV2ActionPending("");
      setAssetsRunPendingCaseId((current) => (current === caseId ? "" : current));
    }
  }

  async function forkActiveCaseToV2() {
    if (!activeCase || !canForkV2FromSource) return;
    const currentCase = activeCase.case;
    setV2ActionPending("fork");
    setV2PackageError("");
    try {
      const response = await forkV2FromSource(currentCase.case_id);
      const batchDetail = await getBatch(response.case.batch_id);
      setActiveBatch(batchDetail);
      await refreshBatches();
      await selectCase(response.case.case_id);
      setActiveView("board");
    } finally {
      setV2ActionPending("");
    }
  }

  async function runFromAssets() {
    if (!activeCase) return;
    if (activeCaseRunning) {
      setError("这张图正在运行。");
      return;
    }
    if (runCompatibility === "legacy_readonly") {
      setError("这是历史只读结果。请先从源图创建 v2 run，再进行处理。");
      return;
    }
    if (runCompatibility === "v2") {
      await composeActiveV2Case();
      return;
    }
    if (!assetsReady) {
      setError("素材还没准备好。");
      return;
    }
    const caseId = activeCase.case.case_id;
    const batchId = activeCase.case.batch_id;
    setAssetsRunPendingCaseId(caseId);
    try {
      let plan = activeAssetPlan;
      if (!plan) {
        const loaded = await getAssets(caseId);
        plan = loaded.asset_plan;
        setAssetPlan(plan);
      }
      const saved = await saveAssetDraft(caseId, plan);
      setAssetPlan(saved.asset_plan);
      const approved = await approveAssets(caseId, true);
      setAssetPlan(approved.asset_plan);
      mergeCaseStatus(approved.case);
      setUndoStack([]);
      setActiveView("board");
      await selectCase(caseId);
      await selectBatch(batchId);
      await refreshBatches();
    } finally {
      setAssetsRunPendingCaseId((current) => (current === caseId ? "" : current));
    }
  }

  function runFromEditor() {
    setActiveView("board");
    runFromAssets().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }

  async function openAssetsEditorForCase(caseId: string) {
    const selected = activeCase?.case.case_id === caseId;
    const selection = selected
      ? { hasAssetPlan: Boolean(activeAssetPlan), compatibility: runCompatibility }
      : await selectCase(caseId);
    if (selection.compatibility === "legacy_readonly") {
      setError("这是历史只读结果，不能继续编辑素材。");
      return;
    }
    if (selection.compatibility === "v2") {
      setActiveView("editor");
      return;
    }
    if (selected && !activeAssetPlan) {
      await loadAssetsForCase(caseId, selectedAssetId);
    } else if (!selected && !selection.hasAssetPlan) {
      setError("素材还没准备好。");
      return;
    }
    setActiveView("editor");
  }

  async function openWorkflowNodeArtifactCanvas(caseId: string, nodeId: string) {
    const selected = activeCase?.case.case_id === caseId;
    if (!selected) {
      await selectCase(caseId);
    }
    const viewer = await getWorkflowNodeViewer(caseId, nodeId);
    setNodeArtifactViewer(viewer);
    setActiveView("nodeArtifact");
  }

  async function renameTaskBatch(batchId: string, name: string) {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("任务名称不能为空。");
      return;
    }
    const detail = await renameBatch(batchId, cleanName);
    setBatches((items) => items.map((item) => (item.batch_id === detail.batch.batch_id ? detail.batch : item)));
    if (activeBatch?.batch.batch_id === batchId) {
      setActiveBatch(detail);
    }
    setTaskRenameTarget(null);
  }

  async function deleteTaskBatch(batchId: string) {
    const deletingActiveBatch = activeBatch?.batch.batch_id === batchId;
    await deleteBatch(batchId);
    setTaskDeleteTarget(null);
    if (deletingActiveBatch) {
      clearActiveBatchSelection();
    }
    const nextBatches = await refreshBatches();
    if (!deletingActiveBatch) return;
    const nextBatch = nextBatches.find((batch) => caseCountTotal(batch.case_counts) > 0) || nextBatches[0];
    if (nextBatch) {
      await selectBatch(nextBatch.batch_id);
      return;
    }
  }

  async function runTaskBatch(batchId: string) {
    if (batchRunPendingId) return;
    setBatchRunPendingId(batchId);
    try {
      const detail = await runBatch(batchId);
      setActiveBatch(detail);
      if (detail.cases.length > 0) {
        const nextCase = detail.cases.find((item) => item.case_id === activeCase?.case.case_id) || detail.cases[0];
        await selectCase(nextCase.case_id);
      }
      await refreshBatches();
      setActiveView("board");
    } finally {
      setBatchRunPendingId((current) => (current === batchId ? "" : current));
    }
  }

  async function retryFailedCase(item: CaseRecord) {
    if (assetsRunPendingCaseId) return;
    const stage = retryStageForCase(item);
    setAssetsRunPendingCaseId(item.case_id);
    mergeCaseStatus(optimisticRunCaseStatus(item, stage));
    try {
      const response = await runCaseStage(item.case_id, stage);
      mergeCaseStatus(response.case);
      await selectBatch(item.batch_id);
      await selectCase(item.case_id);
      await refreshBatches();
      setActiveView("board");
    } finally {
      setAssetsRunPendingCaseId((current) => (current === item.case_id ? "" : current));
    }
  }

  async function rerunAnalysisForCase(item?: Pick<CaseRecord, "case_id" | "batch_id"> | null) {
    const target = item || activeCase?.case;
    if (!target || assetsRunPendingCaseId) return;
    setAssetsRunPendingCaseId(target.case_id);
    const optimisticCase = currentCaseForOptimisticUpdate(target);
    if (optimisticCase) {
      mergeCaseStatus(optimisticRunCaseStatus(optimisticCase, "analysis"));
    }
    try {
      const response = await runCaseStage(target.case_id, "analysis");
      mergeCaseStatus(response.case);
      await selectBatch(target.batch_id);
      await selectCase(target.case_id);
      await refreshBatches();
      setActiveView("board");
    } finally {
      setAssetsRunPendingCaseId((current) => (current === target.case_id ? "" : current));
    }
  }

  async function rerunAnalysisForCases(items: Array<Pick<CaseRecord, "case_id" | "batch_id">>) {
    const seen = new Set<string>();
    const targets = items.filter((item) => {
      if (!item || seen.has(item.case_id)) return false;
      seen.add(item.case_id);
      return true;
    });
    if (targets.length === 0 || assetsRunPendingCaseId) return;
    const activeCaseId = activeCase?.case.case_id || "";
    const refreshActiveCase = Boolean(activeCaseId && targets.some((item) => item.case_id === activeCaseId));
    let latestBatchId = targets[0].batch_id;
    try {
      for (const target of targets) {
        latestBatchId = target.batch_id;
        setAssetsRunPendingCaseId(target.case_id);
        const optimisticCase = currentCaseForOptimisticUpdate(target);
        if (optimisticCase) {
          mergeCaseStatus(optimisticRunCaseStatus(optimisticCase, "analysis"));
        }
        const response = await runCaseStage(target.case_id, "analysis");
        latestBatchId = response.case.batch_id;
        mergeCaseStatus(response.case);
      }
      await selectBatch(latestBatchId);
      if (refreshActiveCase) {
        await selectCase(activeCaseId);
      }
      await refreshBatches();
      setActiveView("board");
    } finally {
      setAssetsRunPendingCaseId("");
    }
  }

  async function cancelCases(items: Array<Pick<CaseRecord, "case_id" | "batch_id">>) {
    const seen = new Set<string>();
    const targets = items.filter((item) => {
      if (!item || seen.has(item.case_id)) return false;
      seen.add(item.case_id);
      return true;
    });
    if (targets.length === 0) return;
    const targetIds = targets.map((item) => item.case_id);
    const activeCaseId = activeCase?.case.case_id || "";
    const refreshActiveCase = Boolean(activeCaseId && targetIds.includes(activeCaseId));
    setCaseCancelPendingIds((current) => Array.from(new Set([...current, ...targetIds])));
    for (const target of targets) {
      const optimisticCase = currentCaseForOptimisticUpdate(target);
      if (optimisticCase) {
        mergeCaseStatus(optimisticCancelCaseStatus(optimisticCase));
      }
    }
    try {
      const responses = await Promise.all(targets.map((target) => cancelCase(target.case_id)));
      let latestBatchId = targets[0].batch_id;
      for (const response of responses) {
        latestBatchId = response.case.batch_id;
        mergeCaseStatus(response.case);
      }
      await selectBatch(latestBatchId);
      if (refreshActiveCase) {
        await selectCase(activeCaseId);
      }
      await refreshBatches();
    } finally {
      setCaseCancelPendingIds((current) => current.filter((caseId) => !targetIds.includes(caseId)));
    }
  }

  async function rerunStageForCase(item: Pick<CaseRecord, "case_id" | "batch_id">, stage: WorkbenchRerunStage, nodeId = "") {
    if (!item || assetsRunPendingCaseId) return;
    setAssetsRunPendingCaseId(item.case_id);
    const optimisticCase = currentCaseForOptimisticUpdate(item);
    if (optimisticCase) {
      mergeCaseStatus(optimisticRunCaseStatus(optimisticCase, stage));
    }
    try {
      const response = await runCaseStage(item.case_id, stage, { nodeId });
      mergeCaseStatus(response.case);
      await selectBatch(item.batch_id);
      await selectCase(item.case_id);
      await refreshBatches();
      setActiveView("board");
    } finally {
      setAssetsRunPendingCaseId((current) => (current === item.case_id ? "" : current));
    }
  }

  async function setBreakpointForCase(item: Pick<CaseRecord, "case_id" | "batch_id">, nodeId: string) {
    if (!item || assetsRunPendingCaseId) return;
    setAssetsRunPendingCaseId(item.case_id);
    try {
      const response = await setWorkflowBreakpoint(item.case_id, nodeId);
      mergeCaseStatus(response.case);
      await selectBatch(item.batch_id);
      await selectCase(item.case_id);
    } finally {
      setAssetsRunPendingCaseId((current) => (current === item.case_id ? "" : current));
    }
  }

  async function clearBreakpointForCase(item: Pick<CaseRecord, "case_id" | "batch_id">) {
    if (!item || assetsRunPendingCaseId) return;
    setAssetsRunPendingCaseId(item.case_id);
    try {
      const response = await clearWorkflowBreakpoint(item.case_id);
      mergeCaseStatus(response.case);
      await selectBatch(item.batch_id);
      await selectCase(item.case_id);
    } finally {
      setAssetsRunPendingCaseId((current) => (current === item.case_id ? "" : current));
    }
  }

  async function continueWorkflowForCase(item: Pick<CaseRecord, "case_id" | "batch_id">) {
    if (!item || assetsRunPendingCaseId) return;
    setAssetsRunPendingCaseId(item.case_id);
    const optimisticCase = currentCaseForOptimisticUpdate(item);
    if (optimisticCase) {
      mergeCaseStatus(optimisticRunCaseStatus(optimisticCase, "prepare"));
    }
    try {
      const response = await continueWorkflowCase(item.case_id);
      mergeCaseStatus(response.case);
      await selectBatch(item.batch_id);
      await selectCase(item.case_id);
      await refreshBatches();
      setActiveView("board");
    } finally {
      setAssetsRunPendingCaseId((current) => (current === item.case_id ? "" : current));
    }
  }

  async function exportPptxForCase(caseId: string): Promise<ArtifactRecord[]> {
    if (pptxExportPendingCaseId) return [];
    setPptxExportPendingCaseId(caseId);
    try {
      const beforeDetail = await getCase(caseId);
      const previousExportRunCount = exportStageRunCount(beforeDetail);
      await runCaseStage(caseId, "export");
      const detail = await waitForPptxExport(caseId, previousExportRunCount);
      const progress = await getCaseProgress(caseId);
      if (activeCase?.case.case_id === caseId) setActiveCase(detail);
      if (activeCase?.case.case_id === caseId) setCaseProgress(progress);
      if (activeBatch?.batch.batch_id === detail.case.batch_id) {
        setActiveBatch(await getBatch(detail.case.batch_id));
      }
      await refreshBatches();
      const pptx = latestArtifact(detail.artifacts, "pptx");
      if (!pptx) {
        throw new Error("PPTX 导出完成，但没有找到可下载的 PPTX artifact。");
      }
      await downloadPptxArtifactForCase(caseId, pptx, progress);
      return detail.artifacts;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      setPptxExportPendingCaseId((current) => (current === caseId ? "" : current));
    }
  }

  async function downloadBatchPptxForBatch(batchId: string) {
    if (batchPptxDownloadPendingId) return;
    const batch = activeBatch?.batch.batch_id === batchId ? activeBatch.batch : batches.find((item) => item.batch_id === batchId);
    setBatchPptxDownloadPendingId(batchId);
    try {
      const blob = await downloadBatchPptx(batchId);
      downloadBlob(blob, `${safeDownloadStem(batch?.name || "drawai_batch")}.pptx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBatchPptxDownloadPendingId((current) => (current === batchId ? "" : current));
    }
  }

  async function waitForPptxExport(caseId: string, previousExportRunCount: number): Promise<CaseDetail> {
    const deadline = Date.now() + PPTX_EXPORT_TIMEOUT_MS;
    let detail = await getCase(caseId);
    while (Date.now() <= deadline) {
      if (latestArtifact(detail.artifacts, "pptx")) return detail;
      if (hasNewFailedExportRun(detail, previousExportRunCount)) {
        throw new Error(detail.case.error_message || "PPTX 导出失败。");
      }
      await delay(PPTX_EXPORT_POLL_INTERVAL_MS);
      detail = await getCase(caseId);
    }
    throw new Error("PPTX 导出超时，请稍后刷新任务状态后重试下载。");
  }

  async function downloadPptxArtifactForCase(
    caseId: string,
    artifact: ArtifactRecord,
    knownProgress?: CaseProgress
  ): Promise<void> {
    const progress = knownProgress || (await getCaseProgress(caseId));
    if (activeCase?.case.case_id === caseId) setCaseProgress(progress);
    downloadArtifact(artifact);
  }

  async function openCaseFromTask(caseId: string) {
    await selectCase(caseId);
  }

  async function activateCreatedBatch(detail: BatchDetail) {
    setActiveView("board");
    setBoardMode("process");
    autoSelectedBatchId.current = detail.batch.batch_id;
    setBatches((items) => [detail.batch, ...items.filter((item) => item.batch_id !== detail.batch.batch_id)]);
    setActiveBatch(detail);
    closeCaseDetailPanel();
  }

  return (
    <div className={activeView === "board" ? "app-root" : "app-root editor-mode"}>
      <header className={activeView === "board" ? "app-topbar board-topbar" : "app-topbar"}>
        <DrawAiBrand />
        <div id="drawai-view-controls" className={activeView === "board" ? "topbar-view-controls board-view-controls" : "topbar-view-controls"}>
          {activeView === "board" && (
            <nav className={`board-mode-switch is-${boardMode}`} role="tablist" aria-label="工作模式">
              {BOARD_NAV_ITEMS.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  role="tab"
                  aria-selected={boardMode === item.id}
                  className={boardMode === item.id ? "active" : ""}
                  onClick={() => setBoardMode(item.id)}
                >
                  <span className="board-mode-icon" aria-hidden="true">
                    <BoardModeIcon mode={item.icon} />
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
        <div className="topbar-links">
          <button
            type="button"
            className="topbar-icon-button"
            title="Workbench 设置"
            aria-label="Workbench 设置"
            onClick={() => {
              setWorkbenchSettingsInitialCategory("overview");
              setWorkbenchSettingsOpen(true);
            }}
          >
            <SettingsIcon />
          </button>
          <BackendStatusIndicator health={health} healthError={healthError} />
          <a
            className="github-link"
            href="https://github.com/Renaissance-Mind/DrawAI"
            target="_blank"
            rel="noreferrer"
            aria-label="在 GitHub 打开 DrawAI"
            title="GitHub"
          >
            <svg className="github-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2.25c-5.38 0-9.75 4.37-9.75 9.75 0 4.3 2.79 7.95 6.66 9.24.49.09.67-.21.67-.47v-1.66c-2.71.59-3.28-1.31-3.28-1.31-.44-1.13-1.08-1.43-1.08-1.43-.88-.6.07-.59.07-.59.98.07 1.5 1.01 1.5 1.01.87 1.49 2.28 1.06 2.84.81.09-.63.34-1.06.62-1.31-2.16-.25-4.43-1.08-4.43-4.82 0-1.07.38-1.94 1-2.62-.1-.25-.43-1.24.1-2.58 0 0 .82-.26 2.68 1a9.32 9.32 0 0 1 4.88 0c1.86-1.26 2.68-1 2.68-1 .53 1.34.2 2.33.1 2.58.62.68 1 1.55 1 2.62 0 3.75-2.28 4.57-4.45 4.81.35.3.66.89.66 1.8v2.67c0 .26.18.56.67.47A9.76 9.76 0 0 0 21.75 12c0-5.38-4.37-9.75-9.75-9.75Z"
              />
            </svg>
          </a>
        </div>
      </header>

      {error && (
        <div className="error-bar">
          <span>{error}</span>
          <button onClick={() => setError("")}>关闭</button>
        </div>
      )}

      {activeView === "board" ? (
        <div className="board-mode-panels">
          <main className="board-workspace board-generate-workspace" hidden={boardMode !== "generate"}>
            <ImageGenStudio
              connection={imageGenConnection}
              methodCards={imageGenMethodCards(imageGenConnection, imageGenApiPresetCache, imageGenAgentCache)}
              onSelectMethod={selectImageGenMethodCard}
              onOpenSettings={() => {
                setWorkbenchSettingsInitialCategory("imagegen");
                setWorkbenchSettingsOpen(true);
              }}
              onCreated={activateCreatedBatch}
              onError={setError}
            />
          </main>
          <div className="board-mode-panel" hidden={boardMode !== "workflow"}>
            <WorkflowWorkspace onError={setError} />
          </div>
          <div className="board-mode-panel" hidden={boardMode !== "process"}>
            <BoardWorkspace
              batches={batches}
              activeBatch={activeBatch}
              activeCase={activeCase}
              caseProgress={caseProgress}
              assetsReady={assetsReady}
              canvasReady={canvasReady}
              runInProgress={activeCaseRunning}
              canRunFromAssets={canRunFromAssets}
              runCompatibility={runCompatibility}
              runPackage={activeRunPackage}
              v2Elements={v2Elements}
              selectedV2ElementId={selectedV2ElementId}
              selectedAssetPackage={selectedAssetPackage}
              v2PackageError={v2PackageError}
              v2AssetLoadingElementId={v2AssetLoadingElementId}
              v2ActionPending={v2ActionPending}
              canForkV2FromSource={canForkV2FromSource}
              caseActionPendingId={assetsRunPendingCaseId}
              caseCancelPendingIds={caseCancelPendingIds}
              pptxExportPendingCaseId={pptxExportPendingCaseId}
              batchPptxDownloadPendingId={batchPptxDownloadPendingId}
              batchRunPendingId={batchRunPendingId}
              onOpenSubmit={() => setSubmitOpen(true)}
              onOpenCaseAssets={(caseId) => openAssetsEditorForCase(caseId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onOpenSvgEditor={() => setActiveView("svg")}
              onRenameBatch={(batch) => setTaskRenameTarget({ batchId: batch.batch_id, name: batch.name })}
              onDeleteBatch={(batch) => setTaskDeleteTarget({ batchId: batch.batch_id, name: batch.name })}
              onRunBatch={(batchId) => runTaskBatch(batchId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onSelectBatch={(batchId) => selectBatch(batchId).catch((err) => setError(err.message))}
              onFocusCase={(caseId) => selectCase(caseId).then(() => undefined).catch((err) => setError(err.message))}
              onSelectCase={(caseId) => openCaseFromTask(caseId).catch((err) => setError(err.message))}
              onCloseCaseDetail={closeCaseDetailPanel}
              onRunFromAssets={() => runFromAssets().catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onRetryCase={(item) => retryFailedCase(item).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onRerunAnalysis={(item) => rerunAnalysisForCase(item).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onRerunCases={(items) => rerunAnalysisForCases(items).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onRerunStage={(item, stage, nodeId) => rerunStageForCase(item, stage, nodeId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onSetWorkflowBreakpoint={(item, nodeId) => setBreakpointForCase(item, nodeId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onClearWorkflowBreakpoint={(item) => clearBreakpointForCase(item).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onContinueWorkflow={(item) => continueWorkflowForCase(item).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onCancelCases={(items) => cancelCases(items).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onExportPptx={(caseId) => exportPptxForCase(caseId)}
              onDownloadPptx={(caseId, artifact) => downloadPptxArtifactForCase(caseId, artifact).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onDownloadBatchPptx={(batchId) => downloadBatchPptxForBatch(batchId)}
              onSelectV2Element={(elementId) => selectV2Element(elementId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onProcessV2Asset={(processor, elementId) => processSelectedV2Asset(processor, elementId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onSetActiveV2Result={(resultId) => activateV2AssetResult(resultId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onForkV2FromSource={() => forkActiveCaseToV2().catch((err) => setError(err instanceof Error ? err.message : String(err)))}
              onOpenWorkflowNodeArtifact={(caseId, nodeId) => openWorkflowNodeArtifactCanvas(caseId, nodeId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
            />
          </div>
        </div>
      ) : activeView === "editor" && runCompatibility === "v2" ? (
        <V2AssetsWorkspace
          activeCase={activeCase}
          runPackage={activeRunPackage}
          elements={v2Elements}
          selectedElementId={selectedV2ElementId}
          selectedAssetPackage={selectedAssetPackage}
          packageError={v2PackageError}
          loadingElementId={v2AssetLoadingElementId}
          actionPending={v2ActionPending}
          figureUrl={figureArtifact?.url || activeCase?.case.preview_url || ""}
          runInProgress={activeCaseRunning}
          onBackToBoard={() => setActiveView("board")}
          onSelectElement={(elementId) => selectV2Element(elementId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
          onProcessAsset={(processor, elementId) => processSelectedV2Asset(processor, elementId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
          onSetActiveResult={(resultId) => activateV2AssetResult(resultId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
          onRun={runFromEditor}
        />
      ) : activeView === "nodeArtifact" && nodeArtifactViewer ? (
        <WorkflowNodeArtifactWorkspace
          viewer={nodeArtifactViewer}
          activeCase={activeCase}
          workflowTemplateId={activeBatch?.batch.workflow_template_id || ""}
          workflowNodes={caseProgress?.workflow_nodes || []}
          onBackToBoard={() => setActiveView("board")}
          onSelectNode={(nodeId) => openWorkflowNodeArtifactCanvas(nodeArtifactViewer.case_id, nodeId)}
        />
      ) : activeView === "editor" ? (
        <EditorWorkspace
          activeCase={activeCase}
          assetPlan={activeAssetPlan}
          selectedAssetId={selectedAssetId}
          figureUrl={figureArtifact?.url || ""}
          canUndo={undoStack.length > 0}
          onBackToBoard={() => setActiveView("board")}
          onSelectAsset={setSelectedAssetId}
          onChangeAssetPlan={updateAssetPlan}
          onBeginAssetEdit={recordUndoSnapshot}
          onUndo={undoAssetPlan}
          onNext={runFromEditor}
          onProcessAssets={(assetIds, plan) => processAssetPlanItems(assetIds, plan)}
          onDelete={deleteSelectedAsset}
          onRerunAnalysis={() => rerunAnalysisForCase(activeCase?.case).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
          runInProgress={activeCaseRunning}
        />
      ) : (
        <SvgWorkspace
          activeCase={activeCase}
          progress={caseProgress}
          onBackToBoard={() => setActiveView("board")}
          onError={setError}
          onExportPptx={(caseId) => exportPptxForCase(caseId)}
          onDownloadPptx={(caseId, artifact) => downloadPptxArtifactForCase(caseId, artifact)}
          pptxExporting={Boolean(activeCase && pptxExportPendingCaseId === activeCase.case.case_id)}
          canRunFromAssets={canRunFromAssets}
          runInProgress={activeCaseRunning}
          onRunFromAssets={() => runFromAssets().catch((err) => setError(err instanceof Error ? err.message : String(err)))}
          readOnly={legacyReadOnly}
        />
      )}
      {submitOpen && (
        <SubmitDialog
          settingsRefreshToken={submitSettingsRefreshToken}
          onSubmitted={() => setSubmitOpen(false)}
          onClose={() => setSubmitOpen(false)}
          onOpenSettings={() => {
            setWorkbenchSettingsInitialCategory("overview");
            setWorkbenchSettingsOpen(true);
          }}
          onCreated={async (detail) => {
            setSubmitOpen(false);
            await activateCreatedBatch(detail);
          }}
          onError={setError}
        />
      )}
      {workbenchSettingsOpen && (
        <WorkbenchSettingsCenter
          initialCategory={workbenchSettingsInitialCategory}
          imageGenConnection={imageGenConnection}
          onClose={() => {
            setWorkbenchSettingsOpen(false);
            if (submitOpen) setSubmitSettingsRefreshToken((current) => current + 1);
          }}
          onSaved={(nextConnection) => {
            if (nextConnection) {
              setImageGenConnection(nextConnection);
              saveImageGenConnectionSettings(nextConnection);
            }
            if (submitOpen) setSubmitSettingsRefreshToken((current) => current + 1);
          }}
          onError={setError}
        />
      )}
      {taskRenameTarget && (
        <TaskRenameDialog
          target={taskRenameTarget}
          onClose={() => setTaskRenameTarget(null)}
          onSave={(name) => renameTaskBatch(taskRenameTarget.batchId, name).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
        />
      )}
      {taskDeleteTarget && (
        <TaskDeleteDialog
          target={taskDeleteTarget}
          onClose={() => setTaskDeleteTarget(null)}
          onDelete={() => deleteTaskBatch(taskDeleteTarget.batchId).catch((err) => setError(err instanceof Error ? err.message : String(err)))}
        />
      )}
    </div>
  );
}

function BoardWorkspace({
  batches,
  activeBatch,
  activeCase,
  caseProgress,
  assetsReady,
  canvasReady,
  runInProgress,
  canRunFromAssets,
  runCompatibility,
  runPackage,
  v2Elements,
  selectedV2ElementId,
  selectedAssetPackage,
  v2PackageError,
  v2AssetLoadingElementId,
  v2ActionPending,
  canForkV2FromSource,
  caseActionPendingId,
  caseCancelPendingIds,
  pptxExportPendingCaseId,
  batchPptxDownloadPendingId,
  batchRunPendingId,
  onOpenSubmit,
  onOpenCaseAssets,
  onOpenSvgEditor,
  onRenameBatch,
  onDeleteBatch,
  onRunBatch,
  onSelectBatch,
  onFocusCase,
  onSelectCase,
  onCloseCaseDetail,
  onRunFromAssets,
  onRetryCase,
  onRerunAnalysis,
  onRerunCases,
  onRerunStage,
  onSetWorkflowBreakpoint,
  onClearWorkflowBreakpoint,
  onContinueWorkflow,
  onCancelCases,
  onExportPptx,
  onDownloadPptx,
  onDownloadBatchPptx,
  onSelectV2Element,
  onProcessV2Asset,
  onSetActiveV2Result,
  onForkV2FromSource,
  onOpenWorkflowNodeArtifact
}: {
  batches: BatchRecord[];
  activeBatch: BatchDetail | null;
  activeCase: CaseDetail | null;
  caseProgress: CaseProgress | null;
  assetsReady: boolean;
  canvasReady: boolean;
  runInProgress: boolean;
  canRunFromAssets: boolean;
  runCompatibility: RunCompatibilityMode;
  runPackage: V2RunPackage | null;
  v2Elements: V2ElementPlan[];
  selectedV2ElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  v2PackageError: string;
  v2AssetLoadingElementId: string;
  v2ActionPending: string;
  canForkV2FromSource: boolean;
  caseActionPendingId: string;
  caseCancelPendingIds: string[];
  pptxExportPendingCaseId: string;
  batchPptxDownloadPendingId: string;
  batchRunPendingId: string;
  onOpenSubmit: () => void;
  onOpenCaseAssets: (caseId: string) => void;
  onOpenSvgEditor: () => void;
  onRenameBatch: (batch: BatchRecord) => void;
  onDeleteBatch: (batch: BatchRecord) => void;
  onRunBatch: (batchId: string) => void;
  onSelectBatch: (batchId: string) => void;
  onFocusCase: (caseId: string) => void | Promise<void>;
  onSelectCase: (caseId: string) => void;
  onCloseCaseDetail: () => void;
  onRunFromAssets: () => void;
  onRetryCase: (item: CaseRecord) => void;
  onRerunAnalysis: (item: CaseRecord) => void;
  onRerunCases: (items: CaseRecord[]) => void;
  onRerunStage: (item: Pick<CaseRecord, "case_id" | "batch_id">, stage: WorkbenchRerunStage, nodeId?: string) => void;
  onSetWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">, nodeId: string) => void;
  onClearWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void;
  onContinueWorkflow: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void;
  onCancelCases: (items: CaseRecord[]) => void | Promise<void>;
  onExportPptx: (caseId: string) => Promise<ArtifactRecord[]>;
  onDownloadPptx: (caseId: string, artifact: ArtifactRecord) => void | Promise<void>;
  onDownloadBatchPptx: (batchId: string) => void | Promise<void>;
  onSelectV2Element: (elementId: string) => void;
  onProcessV2Asset: (processor: V2ProcessorType, elementId?: string) => void;
  onSetActiveV2Result: (resultId: string) => void;
  onForkV2FromSource: () => void;
  onOpenWorkflowNodeArtifact: (caseId: string, nodeId: string) => void;
}) {
  const [detailClosing, setDetailClosing] = useState(false);
  const [detailExitSnapshot, setDetailExitSnapshot] = useState<TaskDetailExitSnapshot | null>(null);
  const boardRef = useRef<HTMLElement | null>(null);
  const detailCloseTimerRef = useRef<number | null>(null);
  const previousCaseCardRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const previousCaseLayoutKeyRef = useRef("");
  const closedTaskListScrollTopRef = useRef(0);
  const detailOpen = Boolean(activeCase);
  const caseLayoutKey = detailOpen ? `open:${activeCase?.case.case_id || ""}` : "closed";
  const activeDetailSnapshot = activeCase
    ? {
        caseDetail: activeCase,
        progress: caseProgress,
        workflowTemplateId: activeBatch?.batch.workflow_template_id || "",
        runCompatibility,
        runPackage,
        v2Elements,
        selectedV2ElementId,
        selectedAssetPackage,
        v2PackageError,
        v2AssetLoadingElementId,
        v2ActionPending,
        runInProgress,
        canRunFromAssets,
        caseActionPendingId,
        caseCancelPendingIds
      }
    : null;
  const renderedDetailSnapshot = activeDetailSnapshot || detailExitSnapshot;

  useLayoutEffect(() => {
    const root = boardRef.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-case-card-id]"));
    const taskList = root.querySelector<HTMLElement>(".case-lane .task-list");
    const previousRects = previousCaseCardRectsRef.current;
    const previousLayoutKey = previousCaseLayoutKeyRef.current;
    const layoutChanged = previousLayoutKey !== "" && previousLayoutKey !== caseLayoutKey;
    const activeLayoutAnimations = caseCardLayoutAnimations(cards);

    if (layoutChanged && taskList) {
      if (detailOpen) {
        if (previousLayoutKey === "closed") {
          closedTaskListScrollTopRef.current = taskList.scrollTop;
        }
        centerCaseCardInTaskList(taskList, activeCase?.case.case_id || "");
      } else if (previousLayoutKey.startsWith("open:")) {
        taskList.scrollTop = closedTaskListScrollTopRef.current;
      }
    } else if (previousLayoutKey === "" && detailOpen && taskList) {
      centerCaseCardInTaskList(taskList, activeCase?.case.case_id || "");
    }

    const currentRects = measureCaseCardRects(cards);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (layoutChanged && !reducedMotion && previousRects.size > 0) {
      activeLayoutAnimations.forEach((animation) => animation.cancel());
      const animations = cards.flatMap((card) => {
        const caseId = card.dataset.caseCardId || "";
        const previous = previousRects.get(caseId);
        const current = currentRects.get(caseId);
        if (!previous || !current) return [];
        const deltaX = previous.left - current.left;
        const deltaY = previous.top - current.top;
        if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) return [];
        const distance = Math.hypot(deltaX, deltaY);
        const animation = card.animate(
          [
            { transform: `translate(${deltaX}px, ${deltaY}px)` },
            { transform: "translate(0, 0)" }
          ],
          {
            duration: CASE_CARD_LAYOUT_MS + Math.min(160, distance * 0.08),
            easing: "cubic-bezier(0.22, 1, 0.36, 1)"
          }
        );
        animation.id = CASE_CARD_LAYOUT_ANIMATION_ID;
        animation.finished
          .then(() => {
            if (previousCaseLayoutKeyRef.current !== caseLayoutKey) return;
            previousCaseCardRectsRef.current = measureCaseCardRects(Array.from(root.querySelectorAll<HTMLElement>("[data-case-card-id]")));
          })
          .catch(() => undefined);
        return [animation];
      });
      previousCaseCardRectsRef.current = currentRects;
    } else if (activeLayoutAnimations.some(isActiveAnimation)) {
      previousCaseLayoutKeyRef.current = caseLayoutKey;
      return;
    } else {
      previousCaseCardRectsRef.current = currentRects;
    }

    previousCaseLayoutKeyRef.current = caseLayoutKey;
  });

  useEffect(() => {
    if (!activeCase) return;
    setDetailClosing(false);
    setDetailExitSnapshot(null);
    if (detailCloseTimerRef.current !== null) {
      window.clearTimeout(detailCloseTimerRef.current);
      detailCloseTimerRef.current = null;
    }
  }, [activeCase?.case.case_id]);

  useEffect(() => {
    return () => {
      if (detailCloseTimerRef.current !== null) {
        window.clearTimeout(detailCloseTimerRef.current);
      }
    };
  }, []);

  function closeDetailPanel() {
    if (!activeDetailSnapshot || detailClosing) return;
    setDetailExitSnapshot(activeDetailSnapshot);
    setDetailClosing(true);
    onCloseCaseDetail();
    detailCloseTimerRef.current = window.setTimeout(() => {
      detailCloseTimerRef.current = null;
      setDetailClosing(false);
      setDetailExitSnapshot(null);
    }, CASE_DETAIL_LAYOUT_MS);
  }

  return (
    <main ref={boardRef} className={`board-workspace ${detailOpen ? "case-detail-open" : "case-detail-closed"} ${detailClosing ? "case-detail-closing" : ""}`}>
      <div className="board-grid">
        <TaskSelectionWorkspace
          batches={batches}
          activeBatch={activeBatch}
          activeCase={activeCase}
          assetsReady={assetsReady}
          canvasReady={canvasReady}
          runInProgress={runInProgress}
          canRunFromAssets={canRunFromAssets}
          runCompatibility={runCompatibility}
          caseActionPendingId={caseActionPendingId}
          caseCancelPendingIds={caseCancelPendingIds}
          pptxExportPendingCaseId={pptxExportPendingCaseId}
          batchPptxDownloadPendingId={batchPptxDownloadPendingId}
          batchRunPendingId={batchRunPendingId}
          onOpenSubmit={onOpenSubmit}
          onOpenCaseAssets={onOpenCaseAssets}
          onOpenSvgEditor={onOpenSvgEditor}
          onRenameBatch={onRenameBatch}
          onDeleteBatch={onDeleteBatch}
          onRunBatch={onRunBatch}
          onSelectBatch={onSelectBatch}
          onFocusCase={onFocusCase}
          onSelectCase={onSelectCase}
          onRunFromAssets={onRunFromAssets}
          onRetryCase={onRetryCase}
          onRerunAnalysis={onRerunAnalysis}
          onRerunCases={onRerunCases}
          onContinueWorkflow={onContinueWorkflow}
          onCancelCases={onCancelCases}
          onExportPptx={onExportPptx}
          onDownloadPptx={onDownloadPptx}
          onDownloadBatchPptx={onDownloadBatchPptx}
        />
        {renderedDetailSnapshot && (
          <TaskDetailPanel
            caseDetail={renderedDetailSnapshot.caseDetail}
            progress={renderedDetailSnapshot.progress}
            workflowTemplateId={renderedDetailSnapshot.workflowTemplateId}
            runCompatibility={renderedDetailSnapshot.runCompatibility}
            runPackage={renderedDetailSnapshot.runPackage}
            v2Elements={renderedDetailSnapshot.v2Elements}
            selectedV2ElementId={renderedDetailSnapshot.selectedV2ElementId}
            selectedAssetPackage={renderedDetailSnapshot.selectedAssetPackage}
            v2PackageError={renderedDetailSnapshot.v2PackageError}
            v2AssetLoadingElementId={renderedDetailSnapshot.v2AssetLoadingElementId}
            v2ActionPending={renderedDetailSnapshot.v2ActionPending}
            closing={detailClosing && !activeCase}
            onClose={closeDetailPanel}
            onOpenCaseAssets={onOpenCaseAssets}
            onOpenWorkflowNodeArtifact={onOpenWorkflowNodeArtifact}
            runInProgress={renderedDetailSnapshot.runInProgress}
            canRunFromAssets={renderedDetailSnapshot.canRunFromAssets}
            caseActionPendingId={renderedDetailSnapshot.caseActionPendingId}
            caseCancelPendingIds={renderedDetailSnapshot.caseCancelPendingIds}
            onRunFromAssets={onRunFromAssets}
            onRerunStage={onRerunStage}
            onSetWorkflowBreakpoint={onSetWorkflowBreakpoint}
            onClearWorkflowBreakpoint={onClearWorkflowBreakpoint}
            onContinueWorkflow={onContinueWorkflow}
            onCancelCases={onCancelCases}
          />
        )}
      </div>
    </main>
  );
}

function measureCaseCardRects(cards: HTMLElement[]): Map<string, DOMRect> {
  return new Map(cards.map((card) => [card.dataset.caseCardId || "", card.getBoundingClientRect()]));
}

function caseCardLayoutAnimations(cards: HTMLElement[]): Animation[] {
  return cards.flatMap((card) => card.getAnimations().filter((animation) => animation.id === CASE_CARD_LAYOUT_ANIMATION_ID));
}

function isActiveAnimation(animation: Animation): boolean {
  return animation.playState === "running";
}

function centerCaseCardInTaskList(taskList: HTMLElement, caseId: string) {
  if (!caseId) return;
  const card = Array.from(taskList.querySelectorAll<HTMLElement>("[data-case-card-id]")).find((item) => item.dataset.caseCardId === caseId);
  if (!card) return;
  const listRect = taskList.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const cardCenter = taskList.scrollTop + cardRect.top - listRect.top + cardRect.height / 2;
  const maxScrollTop = Math.max(0, taskList.scrollHeight - taskList.clientHeight);
  taskList.scrollTop = clamp(cardCenter - taskList.clientHeight / 2, 0, maxScrollTop);
}

function SubmitDialog({
  settingsRefreshToken,
  onSubmitted,
  onClose,
  onOpenSettings,
  onCreated,
  onError
}: {
  settingsRefreshToken: number;
  onSubmitted: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  onCreated: (detail: BatchDetail) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  return (
    <div className="modal-backdrop batch-create-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="submit-dialog submit-dialog-drop-only" role="dialog" aria-modal="true" aria-label="提交任务" onMouseDown={(event) => event.stopPropagation()}>
        <NewBatchForm
          settingsRefreshToken={settingsRefreshToken}
          onSubmitted={onSubmitted}
          onOpenSettings={onOpenSettings}
          onCreated={onCreated}
          onError={onError}
        />
      </section>
    </div>
  );
}

function WorkbenchSettingsCenter({
  initialCategory,
  imageGenConnection,
  onClose,
  onSaved,
  onError
}: {
  initialCategory: WorkbenchSettingsCategory;
  imageGenConnection: ImageGenConnectionSettings;
  onClose: () => void;
  onSaved: (connection?: ImageGenConnectionSettings) => void;
  onError: (message: string) => void;
}) {
  const [overviewResponse, setOverviewResponse] = useState<WorkbenchStatusOverviewResponse | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [response, setResponse] = useState<WorkbenchAgentSettingsResponse | null>(null);
  const [apiResponse, setApiResponse] = useState<ApiPresetsResponse | null>(null);
  const [processorResponse, setProcessorResponse] = useState<ProcessorSettingsResponse | null>(null);
  const [draft, setDraft] = useState<WorkbenchAgentSettings>(DEFAULT_WORKBENCH_AGENT_SETTINGS);
  const [apiDrafts, setApiDrafts] = useState<ApiPreset[]>([]);
  const [apiPresetLogoUrls, setApiPresetLogoUrls] = useState<Record<string, string | null>>({});
  const [processorDrafts, setProcessorDrafts] = useState<ProcessorSettingsResponse["settings"]["processors"]>({});
  const [llmExtraBodyText, setLlmExtraBodyText] = useState(formatWorkbenchAgentJsonObject({}));
  const [loading, setLoading] = useState(true);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");
  const [settingsCategory, setSettingsCategory] = useState<WorkbenchSettingsCategory>(initialCategory);
  const [settingsDetailTarget, setSettingsDetailTarget] = useState<WorkbenchSettingsDetailCategory | null>(null);
  const [selectedApiPresetIndex, setSelectedApiPresetIndex] = useState(0);
  const [apiPresetDialogMode, setApiPresetDialogMode] = useState<ApiPresetDialogMode>("edit");
  const [imageGenDialogMode, setImageGenDialogMode] = useState<ImageGenDialogMode>("edit");
  const [newApiPresetDraftIndex, setNewApiPresetDraftIndex] = useState<number | null>(null);
  const [apiTemplateSearch, setApiTemplateSearch] = useState("");
  const [imageGenConnectionDraft, setImageGenConnectionDraft] = useState<ImageGenConnectionSettings>(() =>
    normalizeImageGenConnection(imageGenConnection)
  );
  const [selectedLlmPresetId, setSelectedLlmPresetId] = useState("");
  const [selectedProcessorId, setSelectedProcessorId] = useState("");
  const [selectedAgentConfigProviderId, setSelectedAgentConfigProviderId] = useState("");
  const [agentPickerOpen, setAgentPickerOpen] = useState(false);

  useEffect(() => {
    setImageGenConnectionDraft(normalizeImageGenConnection(imageGenConnection));
  }, [imageGenConnection]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLocalError("");
    try {
      const [nextOverview, nextResponse, nextApiResponse, nextProcessorResponse] = await Promise.all([
        getWorkbenchStatusOverview()
          .then((payload) => ({ payload, error: "" }))
          .catch((err) => ({ payload: null, error: err instanceof Error ? err.message : String(err) })),
        getWorkbenchAgentSettings(true),
        getApiPresets(),
        getProcessorSettings()
      ]);
      const normalizedSettings = normalizeWorkbenchAgentDraft(nextResponse.settings);
      const nextApiDrafts = apiPresetsWithImageGenMigration(nextApiResponse.presets || [], imageGenConnection);
      const nextImageGenConnection = resolveImageGenConnectionDraft(imageGenConnection, nextApiDrafts);
      setOverviewResponse(nextOverview.payload);
      setOverviewError(nextOverview.error);
      setResponse(nextResponse);
      setApiResponse(nextApiResponse);
      setProcessorResponse(nextProcessorResponse);
      setDraft(normalizedSettings);
      setApiDrafts(nextApiDrafts);
      setImageGenConnectionDraft(nextImageGenConnection);
      setProcessorDrafts({ ...(nextProcessorResponse.settings?.processors || {}) });
      setLlmExtraBodyText(formatWorkbenchAgentJsonObject(normalizedSettings.llm_extra_body));
      setSelectedApiPresetIndex(0);
      setSelectedLlmPresetId(matchingLlmPresetId(nextApiDrafts, normalizedSettings));
      setSelectedProcessorId(Object.keys(nextProcessorResponse.definitions.processors || {})[0] || "");
      setSelectedAgentConfigProviderId((current) => current || normalizedSettings.selected_provider_id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setLocalError(message);
      onError(message);
    } finally {
      setLoading(false);
    }
  }, [imageGenConnection, onError]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const refreshAgentDiscovery = useCallback(async () => {
    setAgentsLoading(true);
    setLocalError("");
    try {
      const nextResponse = await getWorkbenchAgentSettings(true, true);
      setResponse((current) => ({
        settings: current?.settings || nextResponse.settings,
        agents: nextResponse.agents || []
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setLocalError(message);
      onError(message);
    } finally {
      setAgentsLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    if (selectedApiPresetIndex >= apiDrafts.length && selectedApiPresetIndex !== 0) {
      setSelectedApiPresetIndex(Math.max(0, apiDrafts.length - 1));
    }
  }, [apiDrafts.length, selectedApiPresetIndex]);

  useEffect(() => {
    const unresolvedPresets = apiDrafts.filter((preset) => {
      const key = apiPresetLogoCacheKey(preset);
      return key && !(key in apiPresetLogoUrls) && !apiPresetIconForPreset(preset);
    });
    if (unresolvedPresets.length === 0) return;
    setApiPresetLogoUrls((current) => {
      const next = { ...current };
      unresolvedPresets.forEach((preset) => {
        const key = apiPresetLogoCacheKey(preset);
        if (key) next[key] = null;
      });
      return next;
    });
    unresolvedPresets.forEach((preset) => {
      const key = apiPresetLogoCacheKey(preset);
      if (!key) return;
      void resolveApiPresetLogo(preset.base_url)
        .then((response) => {
          setApiPresetLogoUrls((current) => ({ ...current, [key]: response.icon_url || null }));
        })
        .catch(() => {
          setApiPresetLogoUrls((current) => ({ ...current, [key]: null }));
        });
    });
  }, [apiDrafts, apiPresetLogoUrls]);

  const agents = response?.agents || [];
  const sortedAgents = sortWorkbenchAgentsForDisplay(agents);
  const presetTypes = apiResponse?.preset_types || ["images_api", "llm"];
  const endpointTypes = apiResponse?.endpoint_types || ["llm_chat_completions", "llm_responses", "llm_anthropic"];
  const selectedApiPreset = apiDrafts[selectedApiPresetIndex] || null;
  const llmPresets = apiDrafts.filter(isLlmApiPreset);
  const selectedLlmPreset = llmPresets.find((preset) => preset.id === selectedLlmPresetId) || null;
  const selectedEndpoint = selectedLlmEndpoint(selectedLlmPreset, draft.llm_endpoint_id);
  const selectedLlmPresetIcon = selectedLlmPreset
    ? apiPresetIconForPreset(selectedLlmPreset, apiPresetResolvedLogo(apiPresetLogoUrls, selectedLlmPreset))
    : null;
  const selectedLlmPresetIndex = selectedLlmPreset ? apiDrafts.findIndex((preset) => preset.id === selectedLlmPreset.id) : -1;
  const imageApiPresets = imageGenApiPresets(apiDrafts);
  const imageGenMethodCardsList = imageGenMethodCards(imageGenConnectionDraft, apiDrafts, sortedAgents);
  const selectedImageGenMethod = imageGenMethodCardsList.find((method) => method.selected) || imageGenMethodCardsList[0] || null;
  const selectedImageGenApiPresetIndex = imageGenConnectionDraft.apiPresetId
    ? apiDrafts.findIndex((preset) => preset.id === imageGenConnectionDraft.apiPresetId)
    : -1;
  const selectedImageGenApiPreset = selectedImageGenApiPresetIndex >= 0 ? apiDrafts[selectedImageGenApiPresetIndex] : null;
  const selectedImageGenApiPresetIcon = selectedImageGenApiPreset
    ? apiPresetIconForPreset(selectedImageGenApiPreset, apiPresetResolvedLogo(apiPresetLogoUrls, selectedImageGenApiPreset))
    : null;
  const processorDefinitions = processorResponse?.definitions.processors || {};
  const processorDrivers = processorResponse?.definitions.drivers || {};
  const processorIds = Object.keys(processorDefinitions);
  const selectedProcessor = selectedProcessorId && processorDefinitions[selectedProcessorId] ? processorDefinitions[selectedProcessorId] : null;
  const selectedProcessorSetting = selectedProcessor ? processorDrafts[selectedProcessor.processing_type] : null;
  const selectedProcessorValidation = selectedProcessor ? processorResponse?.validation.processors[selectedProcessor.processing_type] : null;
  const currentAgent = selectedWorkbenchAgent(sortedAgents, draft.selected_provider_id);
  const selectedAgent =
    (selectedAgentConfigProviderId ? selectedWorkbenchAgent(sortedAgents, selectedAgentConfigProviderId) : null) ||
    currentAgent ||
    sortedAgents[0] ||
    null;
  const selectedAgentApiPresetTypes = selectedAgent?.api_preset_types || [];
  const selectedAgentUsesApiPreset = selectedAgentApiPresetTypes.length > 0;
  const selectedAgentLlmPresets = compatibleLlmPresetsForAgent(selectedAgent, llmPresets);
  const selectedAgentLlmPreset = selectedAgentLlmPresets.find((preset) => preset.id === draft.llm_api_preset_id) || null;
  const selectedAgentLlmEndpoints = selectedAgentLlmPreset
    ? compatibleEndpointsForAgent(selectedAgent, selectedAgentLlmPreset)
    : [];
  const selectedAgentLlmEndpoint = preferredCompatibleEndpoint(
    selectedAgent,
    selectedAgentLlmPreset,
    draft.llm_endpoint_id
  );
  const compatibleSelectedEndpointAgents = compatibleAgentsForEndpoint(sortedAgents, selectedEndpoint);
  const selectedAgentLlmPresetIcon = selectedAgentLlmPreset
    ? apiPresetIconForPreset(selectedAgentLlmPreset, apiPresetResolvedLogo(apiPresetLogoUrls, selectedAgentLlmPreset))
    : null;
  const selectedAgentLlmPresetIndex = selectedAgentLlmPreset
    ? apiDrafts.findIndex((preset) => preset.id === selectedAgentLlmPreset.id)
    : -1;
  const agentPickerChoices = workbenchAgentPickerChoices(sortedAgents, draft.selected_provider_id);
  const selectAgentProvider = (providerId: string): WorkbenchAgentSettings => {
    const agent = selectedWorkbenchAgent(sortedAgents, providerId);
    let nextDraft = { ...draft, selected_provider_id: providerId };
    if (agent?.api_preset_types.length) {
      const presets = compatibleLlmPresetsForAgent(agent, llmPresets);
      const preset =
        presets.find((item) => item.id === draft.llm_api_preset_id) ||
        presets.find((item) => item.id === selectedLlmPresetId) ||
        presets[0] ||
        null;
      const endpoint = preferredCompatibleEndpoint(agent, preset, draft.llm_endpoint_id);
      if (preset && endpoint) {
        nextDraft = agentSettingsWithLlmSelection(nextDraft, preset, endpoint);
        setSelectedLlmPresetId(preset.id);
      }
    }
    setDraft(nextDraft);
    return nextDraft;
  };

  const createApiPresetDraft = (source?: ApiPresetTemplate | Partial<ApiPreset>) => {
    const nextPreset =
      source && "description" in source
        ? apiPresetDraftFromTemplate(source, apiDrafts)
        : { ...blankApiPresetDraft(apiDrafts), ...(source || {}) };
    const nextIndex = apiDrafts.length;
    setApiDrafts((current) => [...current, nextPreset]);
    setSelectedApiPresetIndex(nextIndex);
    setNewApiPresetDraftIndex(nextIndex);
    setApiPresetDialogMode("edit");
    setApiTemplateSearch("");
    return nextIndex;
  };

  const createLlmPresetDraft = () => {
    const nextPreset = blankLlmPresetDraft(apiDrafts);
    const endpoint = llmPresetEndpoints(nextPreset)[0];
    const nextIndex = apiDrafts.length;
    setApiDrafts((current) => [...current, nextPreset]);
    setSelectedApiPresetIndex(nextIndex);
    setSelectedLlmPresetId(nextPreset.id);
    if (endpoint) {
      setDraft((current) => agentSettingsWithLlmSelection(current, nextPreset, endpoint));
    }
    setNewApiPresetDraftIndex(nextIndex);
    setSettingsCategory("llm");
    setSettingsDetailTarget("llm");
  };

  const discardNewApiPresetDraft = () => {
    if (newApiPresetDraftIndex === null) return;
    const draftToRemove = apiDrafts[newApiPresetDraftIndex];
    const maxNextIndex = Math.max(0, apiDrafts.length - 2);
    setApiDrafts((current) => current.filter((_, presetIndex) => presetIndex !== newApiPresetDraftIndex));
    setSelectedApiPresetIndex((current) => Math.min(current, maxNextIndex));
    if (draftToRemove) {
      setSelectedLlmPresetId((current) => (current === draftToRemove.id ? "" : current));
      setImageGenConnectionDraft((current) =>
        current.apiPresetId === draftToRemove.id ? imageGenConnectionFromMethod({ kind: "custom" }, current) : current
      );
      setProcessorDrafts((current) => retargetProcessorApiPresetDrafts(current, draftToRemove.id, ""));
    }
    setNewApiPresetDraftIndex(null);
  };

  const returnToApiProviderSelection = () => {
    discardNewApiPresetDraft();
    setApiPresetDialogMode("choose_provider");
    setApiTemplateSearch("");
  };

  const closeSettingsDetail = (options: CloseSettingsDetailOptions = {}) => {
    if ((options.discardApiDraft ?? true) && settingsDetailTarget === "api") {
      discardNewApiPresetDraft();
    }
    setApiPresetDialogMode("edit");
    setImageGenDialogMode("edit");
    setApiTemplateSearch("");
    setSettingsDetailTarget(null);
  };

  const normalizedApiTemplateSearch = apiTemplateSearch.trim().toLowerCase();
  const filteredApiPresetTemplates = normalizedApiTemplateSearch
    ? API_PRESET_TEMPLATES.filter((template) => apiPresetTemplateSearchText(template).includes(normalizedApiTemplateSearch))
    : API_PRESET_TEMPLATES;

  const currentSettingsItem =
    WORKBENCH_SETTINGS_NAV_SECTIONS.flatMap((section) => section.items).find((item) => item.id === settingsCategory) ||
    WORKBENCH_SETTINGS_NAV_SECTIONS[0].items[0];
  const settingsDetailTitle =
    settingsCategory === "overview"
      ? "状态总览"
      : settingsCategory === "api"
        ? apiPresetDialogMode === "choose_provider"
          ? "选择供应商"
          : selectedApiPreset?.label || selectedApiPreset?.id || "API 预设"
      : settingsCategory === "agent"
        ? selectedAgent?.label || "Agent"
        : settingsCategory === "llm"
          ? selectedLlmPreset?.label || selectedLlmPreset?.id || "LLM 配置"
          : settingsCategory === "imagegen"
            ? imageGenDialogMode === "choose_method"
              ? "选择图像生成方式"
              : selectedImageGenMethod?.label || "图像生成"
            : selectedProcessor?.label || "Processor";

  const openApiPresetSettings = (presetIndex: number) => {
    setSettingsCategory("api");
    setSelectedApiPresetIndex(presetIndex);
    setNewApiPresetDraftIndex(null);
    setApiPresetDialogMode("edit");
    setApiTemplateSearch("");
    setSettingsDetailTarget("api");
  };

  const beginApiPresetCreation = () => {
    setSettingsCategory("api");
    setNewApiPresetDraftIndex(null);
    setApiPresetDialogMode("choose_provider");
    setApiTemplateSearch("");
    setSettingsDetailTarget("api");
  };

  const openAgentSettings = (providerId: string) => {
    setSettingsCategory("agent");
    setSelectedAgentConfigProviderId(providerId);
    setSettingsDetailTarget("agent");
  };

  const openLlmSettings = (presetId: string) => {
    setSettingsCategory("llm");
    setSelectedLlmPresetId(presetId);
    const presetIndex = apiDrafts.findIndex((preset) => preset.id === presetId);
    if (presetIndex >= 0) {
      const preset = apiDrafts[presetIndex];
      const endpoint = selectedLlmEndpoint(
        preset,
        draft.llm_api_preset_id === preset.id ? draft.llm_endpoint_id : ""
      );
      setSelectedApiPresetIndex(presetIndex);
      if (endpoint) {
        setDraft((current) => agentSettingsWithLlmSelection(current, preset, endpoint));
      }
    }
    setSettingsDetailTarget("llm");
  };

  const openImageGenSettings = () => {
    setSettingsCategory("imagegen");
    setImageGenDialogMode("edit");
    setSettingsDetailTarget("imagegen");
  };

  const beginImageGenMethodSelection = () => {
    setSettingsCategory("imagegen");
    setImageGenDialogMode("choose_method");
    setSettingsDetailTarget("imagegen");
  };

  const selectImageGenMethod = (selection: ImageGenMethodSelection) => {
    setImageGenConnectionDraft((current) => imageGenConnectionFromMethod(selection, current));
    setImageGenDialogMode("edit");
  };

  const openProcessorSettings = (processorId: string) => {
    setSettingsCategory("processor");
    setSelectedProcessorId(processorId);
    setSettingsDetailTarget("processor");
  };

  const openSettingsOverviewAction = (action?: WorkbenchStatusOverviewAction) => {
    if (!action) return;
    setSettingsDetailTarget(null);
    if (action.category === "api") {
      const targetIndex = apiDrafts.findIndex((preset) => preset.id === action.target_id);
      if (targetIndex >= 0) {
        openApiPresetSettings(targetIndex);
        return;
      }
      if (action.mode === "create_images_api") {
        createApiPresetDraft({
          id: uniqueApiPresetId(apiDrafts, "images_api"),
          label: "Images API",
          type: "images_api",
          model: "gpt-image-2"
        });
        setSettingsCategory("api");
        setSettingsDetailTarget("api");
        return;
      }
      if (action.mode === "create_llm_api") {
        createLlmPresetDraft();
        return;
      }
      setSettingsCategory("api");
      return;
    }
    if (action.category === "agent") {
      openAgentSettings(action.target_id || draft.selected_provider_id);
      return;
    }
    if (action.category === "llm") {
      setSettingsCategory("llm");
      if (action.target_id) setSelectedLlmPresetId(action.target_id);
      return;
    }
    if (action.category === "processor") {
      openProcessorSettings(action.target_id);
      return;
    }
    setSettingsCategory("overview");
  };

  const saveSettings = async (options: SaveSettingsOptions = {}) => {
    setSaving(true);
    setLocalError("");
    try {
      const sourceDraft = options.agentSettingsOverride || draft;
      const agentPayload = normalizeWorkbenchAgentDraft({
        ...sourceDraft,
        llm_extra_body: parseWorkbenchAgentJsonObject(llmExtraBodyText, "LLM extra body")
      });
      const normalizedApiDrafts = normalizeApiPresetDrafts(apiDrafts);
      const sourceAgent = selectedWorkbenchAgent(sortedAgents, sourceDraft.selected_provider_id);
      const normalizedLlmPresets = normalizedApiDrafts.filter(isLlmApiPreset);
      const chosenPreset = normalizedLlmPresets.find((preset) => preset.id === sourceDraft.llm_api_preset_id) || null;
      const sourceAgentUsesPreset = Boolean(sourceAgent?.api_preset_types.length);
      const effectiveEndpoint = sourceAgentUsesPreset
        ? preferredCompatibleEndpoint(sourceAgent, chosenPreset, sourceDraft.llm_endpoint_id)
        : selectedLlmEndpoint(chosenPreset, sourceDraft.llm_endpoint_id);
      if (chosenPreset && effectiveEndpoint) {
        Object.assign(agentPayload, agentSettingsWithLlmSelection(agentPayload, chosenPreset, effectiveEndpoint));
      } else if (!sourceAgentUsesPreset) {
        Object.assign(agentPayload, {
          llm_api_preset_id: "",
          llm_endpoint_id: "",
          llm_model: "",
          llm_base_url: "",
          llm_api_key: "",
          llm_api_key_env: "",
          llm_wire_api: "chat_completions"
        });
      }
      if (sourceAgentUsesPreset && (!chosenPreset || !effectiveEndpoint)) {
        throw new Error(`${sourceAgent?.label || sourceDraft.selected_provider_id} 需要选择兼容的 LLM 预设和 Endpoint`);
      }
      const nextApiResponse = await saveApiPresets(normalizedApiDrafts);
      const [nextProcessorResponse, nextResponse] = await Promise.all([
        saveProcessorSettings(processorDrafts),
        saveWorkbenchAgentSettings(agentPayload, false)
      ]);
      const normalizedSettings = normalizeWorkbenchAgentDraft(nextResponse.settings);
      const nextApiDrafts = nextApiResponse.presets || [];
      const nextImageGenConnection = resolveImageGenConnectionDraft(imageGenConnectionDraft, nextApiDrafts);
      setResponse((current) => ({
        settings: nextResponse.settings,
        agents: nextResponse.agents?.length ? nextResponse.agents : current?.agents || []
      }));
      setApiResponse(nextApiResponse);
      setProcessorResponse(nextProcessorResponse);
      setDraft(normalizedSettings);
      setApiDrafts(nextApiDrafts);
      setImageGenConnectionDraft(nextImageGenConnection);
      setProcessorDrafts({ ...(nextProcessorResponse.settings?.processors || {}) });
      setLlmExtraBodyText(formatWorkbenchAgentJsonObject(normalizedSettings.llm_extra_body));
      setNewApiPresetDraftIndex(null);
      if (options.closeDetailOnSuccess) {
        closeSettingsDetail({ discardApiDraft: false });
      }
      try {
        const nextOverviewResponse = await getWorkbenchStatusOverview();
        setOverviewResponse(nextOverviewResponse);
        setOverviewError("");
      } catch (err) {
        setOverviewError(err instanceof Error ? err.message : String(err));
      }
      onSaved(nextImageGenConnection);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setLocalError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop workbench-settings-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="settings-dialog workbench-agent-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Workbench 设置"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-dialog-head">
          <div>
            <span>Workbench</span>
            <strong>设置中心</strong>
          </div>
          <button type="button" className="settings-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="agent-settings-body">
          {localError && <div className="agent-settings-error">{localError}</div>}
          <div className="settings-full-layout">
            <aside className="settings-full-sidebar">
              <div className="settings-full-title">
                <span>DrawAI</span>
                <strong>设置</strong>
              </div>
              <nav className="settings-nav" aria-label="设置导航">
                {WORKBENCH_SETTINGS_NAV_SECTIONS.map((section) => (
                  <div className="settings-nav-section" key={section.label || section.items[0]?.id}>
                    {section.label && <div className="settings-nav-heading">{section.label}</div>}
                    <div className="settings-nav-group">
                      {section.items.map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          className={`settings-nav-item${settingsCategory === item.id ? " active" : ""}`}
                          aria-current={settingsCategory === item.id ? "page" : undefined}
                          onClick={() => {
                            closeSettingsDetail();
                            setSettingsCategory(item.id);
                          }}
                        >
                          <span className="settings-nav-icon" aria-hidden="true">
                            <SettingsNavIcon icon={item.icon} />
                          </span>
                          <span className="settings-nav-label">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </nav>
            </aside>
            <div className="settings-full-main">
              <div className={`agent-settings-shell category-${settingsCategory}`}>
                <div className="settings-card-board">
                  <div className="settings-card-heading">
                    <div className="settings-card-heading-copy">
                      <span>{currentSettingsItem.label}</span>
                      <strong>
                        {settingsCategory === "overview"
                          ? "状态与能力总览"
                          : settingsCategory === "api"
                            ? "API 预设管理"
                            : settingsCategory === "agent"
                              ? "Agent 运行配置"
                              : settingsCategory === "llm"
                                ? "默认 LLM 配置"
                                : settingsCategory === "imagegen"
                                  ? "图像生成方式"
                                  : "处理器配置"}
                      </strong>
                      <p>
                        {settingsCategory === "overview"
                          ? overviewResponse
                            ? `${overviewResponse.overall.error_count} 个错误 · ${overviewResponse.overall.warning_count} 个提醒`
                            : "读取当前 workspace 状态"
                          : settingsCategory === "api"
                            ? `${apiDrafts.length} 个 API 预设`
                            : settingsCategory === "agent"
                              ? `${agents.length} 个 Agent`
                              : settingsCategory === "llm"
                                ? `${llmPresets.length} 个 LLM 预设`
                                : settingsCategory === "imagegen"
                                  ? `${imageGenMethodCardsList.length} 个生成方式`
                                  : `${processorIds.length} 个处理器`}
                      </p>
                    </div>
                    {settingsCategory === "agent" && (
                      <button
                        type="button"
                        className="settings-card-refresh"
                        aria-label="刷新 Agent 运行配置"
                        title="刷新 Agent 运行配置"
                        onClick={() => void refreshAgentDiscovery()}
                        disabled={loading || agentsLoading}
                      >
                        <RefreshIcon />
                      </button>
                    )}
                  </div>
                  {settingsCategory === "overview" && (
                    <SettingsOverviewPage
                      overview={overviewResponse}
                      loading={loading}
                      error={overviewError}
                      selectedProviderId={draft.selected_provider_id}
                      selectedAgent={currentAgent}
                      availableAgentCount={agentPickerChoices.length}
                      selectedLlmPreset={selectedLlmPreset}
                      apiPresetLogoUrls={apiPresetLogoUrls}
                      llmPresetCount={llmPresets.length}
                      processorDefinitions={processorDefinitions}
                      processorDrafts={processorDrafts}
                      processorIds={processorIds}
                      saving={saving}
                      onChooseAgent={() => setAgentPickerOpen(true)}
                      onChooseLlm={() => openLlmSettings(selectedLlmPresetId)}
                      onOpenProcessorSettings={() => {
                        setSelectedProcessorId(selectedProcessorId || processorIds[0] || "");
                        setSettingsDetailTarget(null);
                        setSettingsCategory("processor");
                      }}
                    />
                  )}
                  {settingsCategory === "api" && (
                    <div className="settings-model-grid" aria-label="API 预设">
                      {apiDrafts.map((preset, presetIndex) => {
                        const presetIcon = apiPresetIconForPreset(preset, apiPresetResolvedLogo(apiPresetLogoUrls, preset));
                        return (
                            <article
                              key={`${presetIndex}:${preset.id}`}
                              className={`settings-model-card${selectedApiPresetIndex === presetIndex ? " active" : ""}`}
                            >
                              <div className="settings-model-card-head">
                                <span
                                  className={`settings-model-icon${presetIcon ? " settings-provider-logo-mini" : ""}`}
                                  style={presetIcon ? ({ "--provider-color": presetIcon.accent_color } as CSSProperties) : undefined}
                                  aria-hidden="true"
                                >
                                  <PresetIconImage icon={presetIcon} fallback={<SettingsNavIcon icon="api" />} />
                                </span>
                                <div>
                                  <strong>{preset.label || preset.id}</strong>
                                  <span>{preset.type}</span>
                                </div>
                              </div>
                              <dl className="settings-model-meta">
                                <div>
                                  <dt>模型</dt>
                                  <dd>{preset.model || "未设置"}</dd>
                                </div>
                                <div>
                                  <dt>Base URL</dt>
                                  <dd>{preset.base_url || "未设置"}</dd>
                                </div>
                              </dl>
                              <button type="button" className="settings-model-action" onClick={() => openApiPresetSettings(presetIndex)}>
                                设置
                              </button>
                            </article>
                          );
                      })}
                      <button
                        type="button"
                        className="settings-model-card settings-model-card-add"
                        onClick={beginApiPresetCreation}
                      >
                        <span className="settings-add-icon" aria-hidden="true">
                          <PlusIcon />
                        </span>
                        <strong>新建空白预设</strong>
                        <span>API 预设</span>
                      </button>
                    </div>
                  )}
                  {settingsCategory === "agent" && (
                    <div className="settings-model-grid" aria-label="Agent">
                      {(loading || agentsLoading) && <div className="agent-settings-empty">加载中</div>}
                      {!loading && !agentsLoading && agents.length === 0 && <div className="agent-settings-empty">未发现 Agent</div>}
                      {sortedAgents.map((agent) => {
                        const agentIcon = agentProviderIconForId(agent.provider_id);
                        return (
                          <article
                            key={agent.provider_id}
                            className={`settings-model-card${selectedAgent?.provider_id === agent.provider_id ? " active" : ""}${agent.available ? "" : " missing"}`}
                          >
                            <div className="settings-model-card-head">
                              <span
                                className={`settings-model-icon${agentIcon ? " settings-provider-logo-mini" : ""}`}
                                style={agentIcon ? ({ "--provider-color": agentIcon.accent_color } as CSSProperties) : undefined}
                                aria-hidden="true"
                              >
                                {agentIcon ? <img src={agentIcon.icon_url} alt="" /> : <SettingsNavIcon icon="agent" />}
                              </span>
                              <div>
                                <strong>{agent.label}</strong>
                                <span>{agent.kind.toUpperCase()}</span>
                              </div>
                              <em className={`settings-card-status ${agent.available ? "ok" : "missing"}`}>
                                {agent.available ? "可用" : "未通过"}
                              </em>
                            </div>
                            <div className="settings-model-card-bottom">
                              <dl className="settings-model-meta">
                                <div>
                                  <dt>命令</dt>
                                  <dd>{agentRuntimeLabel(agent)}</dd>
                                </div>
                                {agent.version && (
                                  <div>
                                    <dt>版本</dt>
                                    <dd>{agent.version}</dd>
                                  </div>
                                )}
                              </dl>
                              <button type="button" className="settings-model-action" onClick={() => openAgentSettings(agent.provider_id)}>
                                设置
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {settingsCategory === "llm" && (
                    <div className="settings-model-grid" aria-label="LLM 预设">
                      {llmPresets.length === 0 && <div className="agent-settings-empty">未发现 LLM API 预设</div>}
                      {llmPresets.map((preset) => {
                        const presetIcon = apiPresetIconForPreset(preset, apiPresetResolvedLogo(apiPresetLogoUrls, preset));
                        const endpoints = llmPresetEndpoints(preset);
                        return (
                          <article
                            key={preset.id}
                            className={`settings-model-card${selectedLlmPresetId === preset.id ? " active" : ""}`}
                          >
                            <div className="settings-model-card-head">
                              <span
                                className={`settings-model-icon${presetIcon ? " settings-provider-logo-mini" : ""}`}
                                style={presetIcon ? ({ "--provider-color": presetIcon.accent_color } as CSSProperties) : undefined}
                                aria-hidden="true"
                              >
                                <PresetIconImage icon={presetIcon} fallback={<SettingsNavIcon icon="llm" />} />
                              </span>
                              <div>
                                <strong>{preset.label || preset.id}</strong>
                                <span>{endpoints.length} Endpoints</span>
                              </div>
                            </div>
                            <dl className="settings-model-meta">
                              <div>
                                <dt>模型</dt>
                                <dd>{endpoints.map((endpoint) => endpoint.model).join(" · ") || "未设置"}</dd>
                              </div>
                              <div>
                                <dt>协议</dt>
                                <dd>{endpoints.map((endpoint) => llmEndpointProtocolLabel(endpoint.type)).join(" · ") || "未设置"}</dd>
                              </div>
                            </dl>
                            <button type="button" className="settings-model-action" onClick={() => openLlmSettings(preset.id)}>
                              设置
                            </button>
                          </article>
                        );
                      })}
                      <button type="button" className="settings-model-card settings-model-card-add" onClick={createLlmPresetDraft}>
                        <span className="settings-model-add-icon" aria-hidden="true">+</span>
                        <strong>新建 LLM 预设</strong>
                        <span>添加一个或多个 API Endpoint</span>
                      </button>
                    </div>
                  )}
                  {settingsCategory === "imagegen" && (
                    <div className="settings-model-grid" aria-label="图像生成方式">
                      {imageGenMethodCardsList.map((method) => {
                        const preset = method.apiPresetId ? apiDrafts.find((item) => item.id === method.apiPresetId) || null : null;
                        const presetIcon = preset ? apiPresetIconForPreset(preset, apiPresetResolvedLogo(apiPresetLogoUrls, preset)) : null;
                        const codexIcon = method.kind === "codex_builtin" ? agentProviderIconForId("codex_sdk") : null;
                        const methodIcon = presetIcon || codexIcon;
                        return (
                          <article
                            key={method.id}
                            className={`settings-model-card settings-imagegen-method-card${method.selected ? " active" : ""}${method.available ? "" : " missing"}`}
                          >
                            <div className="settings-model-card-head">
                              <span
                                className={`settings-model-icon${methodIcon ? " settings-provider-logo-mini" : ""}`}
                                style={methodIcon ? ({ "--provider-color": methodIcon.accent_color } as CSSProperties) : undefined}
                                aria-hidden="true"
                              >
                                <PresetIconImage icon={methodIcon} fallback={<SettingsNavIcon icon="imagegen" />} />
                              </span>
                              <div>
                                <strong>{method.label}</strong>
                                <span>{method.kind === "codex_builtin" ? "Codex SDK" : method.kind === "api_preset" ? "Images API 预设" : "自定义 API"}</span>
                              </div>
                              <em className={`settings-card-status ${method.available ? "ok" : "missing"}`}>
                                {method.available ? (method.selected ? "当前" : "可用") : "未检测到"}
                              </em>
                            </div>
                            <dl className="settings-model-meta">
                              <div>
                                <dt>模型</dt>
                                <dd>{method.model || "未设置"}</dd>
                              </div>
                              <div>
                                <dt>连接</dt>
                                <dd>{method.detail || method.baseUrl || "内置"}</dd>
                              </div>
                            </dl>
                            <button
                              type="button"
                              className="settings-model-action"
                              onClick={() => {
                                setImageGenConnectionDraft((current) => imageGenConnectionFromMethodCard(method, apiDrafts, current));
                                openImageGenSettings();
                              }}
                              disabled={!method.available && !method.selected}
                            >
                              {method.selected ? "设置" : "使用"}
                            </button>
                          </article>
                        );
                      })}
                      <button
                        type="button"
                        className="settings-model-card settings-model-card-add"
                        onClick={beginImageGenMethodSelection}
                      >
                        <span className="settings-add-icon" aria-hidden="true">
                          <PlusIcon />
                        </span>
                        <strong>添加生成方式</strong>
                        <span>自定义、Codex 或 API 预设</span>
                      </button>
                    </div>
                  )}
                  {settingsCategory === "processor" && (
                    <div className="settings-model-grid" aria-label="Processors">
                      {processorIds.map((processorId) => {
                        const definition = processorDefinitions[processorId];
                        const setting = processorDrafts[processorId];
                        const status = processorResponse?.validation.processors[processorId];
                        const driver = processorDrivers[setting?.driver_id || definition.default_driver_id];
                        const processorEnabled = Boolean(setting?.enabled);
                        const processorAvailable = processorCardAvailable(setting, status, driver, apiDrafts);
                        return (
                          <article
                            key={processorId}
                            className={`settings-model-card settings-processor-card${selectedProcessorId === processorId ? " active" : ""}${processorAvailable ? "" : " disabled"}`}
                          >
                            <div className="settings-model-card-head">
                              <span className="settings-model-icon" aria-hidden="true">
                                <ProcessorIcon
                                  processorId={processorId}
                                  className="settings-processor-icon-image"
                                  fallback={<SettingsNavIcon icon="processor" />}
                                />
                              </span>
                              <div>
                                <strong>{definition.label}</strong>
                                <span>{processorId}</span>
                              </div>
                              <label className="settings-processor-toggle">
                                <input
                                  type="checkbox"
                                  checked={processorEnabled}
                                  disabled={!processorAvailable}
                                  aria-label={`${processorEnabled ? "关闭" : "启用"}${definition.label}`}
                                  onChange={(event) => {
                                    if (!setting) return;
                                    updateProcessorDraft(setProcessorDrafts, processorId, {
                                      ...setting,
                                      enabled: event.target.checked
                                    });
                                  }}
                                />
                                <span aria-hidden="true" />
                              </label>
                            </div>
                            <dl className="settings-model-meta">
                              <div>
                                <dt>Driver</dt>
                                <dd>{driver?.driver_id || setting?.driver_id || definition.default_driver_id}</dd>
                              </div>
                              <div>
                                <dt>API 预设</dt>
                                <dd>{setting?.api_preset_id || "未选择"}</dd>
                              </div>
                            </dl>
                            <button type="button" className="settings-model-action" onClick={() => openProcessorSettings(processorId)}>
                              设置
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
                {agentPickerOpen && (
                  <div className="settings-detail-backdrop settings-agent-picker" role="presentation" onMouseDown={() => setAgentPickerOpen(false)}>
                    <section
                      className="settings-detail-modal settings-agent-picker-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-label="选择当前 Agent"
                      onMouseDown={(event) => event.stopPropagation()}
                    >
                      <header className="settings-detail-modal-head">
                        <div className="settings-detail-title-row">
                          <div>
                            <span>总览</span>
                            <strong>选择当前 Agent</strong>
                          </div>
                        </div>
                        <button type="button" className="settings-detail-close" aria-label="关闭选择 Agent" onClick={() => setAgentPickerOpen(false)}>
                          ×
                        </button>
                      </header>
                      <div className="settings-provider-picker choose">
                        <div className="settings-provider-option-grid choose settings-agent-picker-grid">
                          {agentPickerChoices.map((agent) => {
                            const agentIcon = agentProviderIconForId(agent.provider_id);
                            return (
                              <button
                                type="button"
                                key={agent.provider_id}
                                className={`settings-provider-option${agent.selected ? " active" : ""}`}
                                onClick={() => {
                                  const nextDraft = selectAgentProvider(agent.provider_id);
                                  setAgentPickerOpen(false);
                                  if (!agent.selected) {
                                    const hasCompatiblePreset = llmPresets.some(
                                      (preset) =>
                                        preset.id === nextDraft.llm_api_preset_id &&
                                        compatibleEndpointsForAgent(agent, preset).some(
                                          (endpoint) => endpoint.id === nextDraft.llm_endpoint_id
                                        )
                                    );
                                    if (agent.api_preset_types.length > 0 && !hasCompatiblePreset) {
                                      openAgentSettings(agent.provider_id);
                                      return;
                                    }
                                    void saveSettings({ agentSettingsOverride: nextDraft });
                                  }
                                }}
                                disabled={saving}
                              >
                                <span
                                  className={`settings-provider-logo${agentIcon ? "" : " settings-provider-logo-custom"}`}
                                  style={agentIcon ? ({ "--provider-color": agentIcon.accent_color } as CSSProperties) : undefined}
                                  aria-hidden="true"
                                >
                                  {agentIcon ? <img src={agentIcon.icon_url} alt="" /> : <SettingsNavIcon icon="agent" />}
                                </span>
                                <span className="settings-provider-option-copy">
                                  <strong>{agent.label}</strong>
                                  <span>{agent.kind.toUpperCase()} · {agentRuntimeLabel(agent)}</span>
                                </span>
                                {agent.selected && <em className="settings-agent-picker-current">当前</em>}
                              </button>
                            );
                          })}
                          {agentPickerChoices.length === 0 && <div className="settings-provider-option-empty">暂无可用 Agent</div>}
                        </div>
                      </div>
                    </section>
                  </div>
                )}
                {settingsDetailTarget && (
                  <div className="settings-detail-backdrop" role="presentation" onMouseDown={() => closeSettingsDetail()}>
                    <section
                      className="settings-detail-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-label={`${currentSettingsItem.label}设置`}
                      onMouseDown={(event) => event.stopPropagation()}
                    >
                      <header className="settings-detail-modal-head">
                        <div className="settings-detail-title-row">
                          {settingsCategory === "api" && apiPresetDialogMode === "edit" && newApiPresetDraftIndex !== null && (
                            <button
                              type="button"
                              className="settings-detail-back"
                              aria-label="返回选择供应商"
                              onClick={returnToApiProviderSelection}
                            >
                              <BackIcon />
                            </button>
                          )}
                          <div>
                            <span>{currentSettingsItem.label}</span>
                            <strong>{settingsDetailTitle}</strong>
                          </div>
                        </div>
                        <button type="button" className="settings-detail-close" aria-label="关闭设置" onClick={() => closeSettingsDetail()}>
                          ×
                        </button>
                      </header>
                      <div className="agent-settings-panel settings-detail-panel">
              {settingsCategory === "api" && (
                apiPresetDialogMode === "choose_provider" ? (
                  <div className="settings-provider-picker choose" aria-label="选择供应商模板">
                    <input
                      className="settings-provider-search"
                      value={apiTemplateSearch}
                      onChange={(event) => setApiTemplateSearch(event.target.value)}
                      placeholder="搜索供应商、模型或 endpoint"
                      autoComplete="off"
                    />
                    <div className="settings-provider-option-grid choose">
                      <button
                        type="button"
                        className="settings-provider-option settings-provider-option-custom"
                        onClick={() => createApiPresetDraft()}
                      >
                        <span className="settings-provider-logo settings-provider-logo-custom" aria-hidden="true">
                          <PlusIcon />
                        </span>
                        <span className="settings-provider-option-copy">
                          <strong>自定义</strong>
                          <span>手动填写 endpoint 和模型</span>
                        </span>
                      </button>
                      {filteredApiPresetTemplates.map((template) => (
                        <button
                          type="button"
                          key={template.id}
                          className="settings-provider-option"
                          style={{ "--provider-color": template.accent_color } as CSSProperties}
                          onClick={() => createApiPresetDraft(template)}
                        >
                          <span
                            className="settings-provider-logo"
                            style={{ "--provider-color": template.accent_color } as CSSProperties}
                            aria-hidden="true"
                          >
                            <img src={template.icon_url} alt="" />
                          </span>
                          <span className="settings-provider-option-copy">
                            <strong>{template.label}</strong>
                            <span>{template.badge_label} · {template.api_key_env || "本地免 Key"}</span>
                          </span>
                        </button>
                      ))}
                      {filteredApiPresetTemplates.length === 0 && <div className="settings-provider-option-empty">无匹配供应商</div>}
                    </div>
                  </div>
                ) : (
                  <div className="agent-settings-section">
                    <div className="agent-settings-section-title">
                      <span>API 预设</span>
                      {selectedApiPreset && newApiPresetDraftIndex === null && (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          const removeIndex = selectedApiPresetIndex;
                          const removeId = selectedApiPreset.id;
                          const next = apiDrafts.filter((_, presetIndex) => presetIndex !== removeIndex);
                          setApiDrafts(next);
                          setSelectedApiPresetIndex(Math.min(removeIndex, Math.max(0, next.length - 1)));
                          setSelectedLlmPresetId((current) => (current === removeId ? "" : current));
                          setDraft((current) => ({
                            ...current,
                            llm_api_preset_id: current.llm_api_preset_id === removeId ? "" : current.llm_api_preset_id,
                            llm_endpoint_id: current.llm_api_preset_id === removeId ? "" : current.llm_endpoint_id
                          }));
                          setProcessorDrafts((current) => retargetProcessorApiPresetDrafts(current, removeId, ""));
                        }}
                      >
                        删除
                      </button>
                    )}
                    </div>
                    {selectedApiPreset ? (
                    <>
                      <div className="settings-form-row">
                        <label className="settings-field">
                          <span>ID</span>
                          <input
                            value={selectedApiPreset.id}
                            onChange={(event) => {
                              const previousId = selectedApiPreset.id;
                              const nextId = event.target.value;
                              updateApiPresetDraft(setApiDrafts, selectedApiPresetIndex, { id: nextId });
                              setSelectedLlmPresetId((current) => (current === previousId ? nextId : current));
                              setDraft((current) => ({
                                ...current,
                                llm_api_preset_id: current.llm_api_preset_id === previousId ? nextId : current.llm_api_preset_id
                              }));
                              setProcessorDrafts((current) => retargetProcessorApiPresetDrafts(current, previousId, nextId));
                            }}
                            autoComplete="off"
                          />
                        </label>
                        <label className="settings-field">
                          <span>名称</span>
                          <input
                            value={selectedApiPreset.label}
                            onChange={(event) => updateApiPresetDraft(setApiDrafts, selectedApiPresetIndex, { label: event.target.value })}
                            autoComplete="off"
                          />
                        </label>
                      </div>
                      <label className="settings-field">
                        <span>类型</span>
                        <select
                          value={selectedApiPreset.type}
                          onChange={(event) =>
                            updateApiPresetTypeDraft(
                              setApiDrafts,
                              selectedApiPresetIndex,
                              event.target.value,
                              endpointTypes
                            )
                          }
                        >
                          {presetTypes.map((type) => (
                            <option key={type} value={type}>{type}</option>
                          ))}
                        </select>
                      </label>
                      {selectedApiPreset.type === "llm" ? (
                        <LlmPresetEndpointsEditor
                          preset={selectedApiPreset}
                          endpointTypes={endpointTypes}
                          onChangeEndpoint={(endpointIndex, patch) => {
                            const previousEndpointId = llmPresetEndpoints(selectedApiPreset)[endpointIndex]?.id || "";
                            updateApiPresetEndpointDraft(setApiDrafts, selectedApiPresetIndex, endpointIndex, patch);
                            if (patch.id && draft.llm_api_preset_id === selectedApiPreset.id && draft.llm_endpoint_id === previousEndpointId) {
                              setDraft((current) => ({ ...current, llm_endpoint_id: patch.id || current.llm_endpoint_id }));
                            }
                          }}
                          onAddEndpoint={() => addApiPresetEndpointDraft(setApiDrafts, selectedApiPresetIndex)}
                          onRemoveEndpoint={(endpointIndex) => {
                            const endpoints = llmPresetEndpoints(selectedApiPreset);
                            const removedEndpoint = endpoints[endpointIndex];
                            removeApiPresetEndpointDraft(setApiDrafts, selectedApiPresetIndex, endpointIndex);
                            if (removedEndpoint && draft.llm_api_preset_id === selectedApiPreset.id && draft.llm_endpoint_id === removedEndpoint.id) {
                              const fallback = endpoints.find((_, index) => index !== endpointIndex);
                              setDraft((current) => fallback ? agentSettingsWithLlmSelection(current, selectedApiPreset, fallback) : current);
                            }
                          }}
                        />
                      ) : (
                        <ApiPresetConnectionFields
                          preset={selectedApiPreset}
                          onChange={(patch) => updateApiPresetDraft(setApiDrafts, selectedApiPresetIndex, patch)}
                        />
                      )}
                    </>
                    ) : (
                    <EmptyState label="选择或新建一个 API 预设" />
                    )}
                  </div>
                )
              )}
              {settingsCategory === "agent" && (
                <div className="agent-settings-section">
                  <div className="agent-settings-section-title">
                    <span>Agent</span>
                  </div>
                  <div className="settings-summary-row">
                    <span>配置目标</span>
                    <strong>{selectedAgent?.label || draft.selected_provider_id}</strong>
                    <em>{selectedAgent?.provider_id || draft.selected_provider_id}</em>
                  </div>
                  {selectedAgentUsesApiPreset ? (
                    <>
                      <label className="settings-field">
                        <span>LLM 预设</span>
                        <select
                          value={selectedAgentLlmPreset?.id || ""}
                          onChange={(event) => {
                            const preset = selectedAgentLlmPresets.find((item) => item.id === event.target.value) || null;
                            const endpoint = preferredCompatibleEndpoint(selectedAgent, preset, draft.llm_endpoint_id);
                            setSelectedLlmPresetId(event.target.value);
                            if (preset && endpoint) {
                              setDraft((current) => agentSettingsWithLlmSelection(current, preset, endpoint));
                            }
                          }}
                        >
                          <option value="">未选择</option>
                          {selectedAgentLlmPresets.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label || preset.id}
                            </option>
                          ))}
                        </select>
                      </label>
                      {selectedAgentLlmPreset && (
                        <label className="settings-field">
                          <span>Endpoint</span>
                          <select
                            value={selectedAgentLlmEndpoint?.id || ""}
                            onChange={(event) => {
                              const endpoint = selectedAgentLlmEndpoints.find((item) => item.id === event.target.value);
                              if (endpoint) {
                                setDraft((current) => agentSettingsWithLlmSelection(current, selectedAgentLlmPreset, endpoint));
                              }
                            }}
                          >
                            {selectedAgentLlmEndpoints.map((endpoint) => (
                              <option key={endpoint.id} value={endpoint.id}>
                                {endpoint.label} · {endpoint.model}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {selectedAgentLlmPresets.length === 0 && (
                        <div className="agent-settings-empty">
                          请先在 API 预设里新建 {selectedAgentApiPresetTypes.join(" / ")} 预设
                        </div>
                      )}
                      {selectedAgentLlmPreset && (
                        <div className="settings-summary-row settings-llm-summary">
                          <span
                            className={`settings-summary-logo${selectedAgentLlmPresetIcon ? " settings-provider-logo-mini" : ""}`}
                            style={selectedAgentLlmPresetIcon ? ({ "--provider-color": selectedAgentLlmPresetIcon.accent_color } as CSSProperties) : undefined}
                            aria-hidden="true"
                          >
                            <PresetIconImage icon={selectedAgentLlmPresetIcon} fallback={<SettingsNavIcon icon="llm" />} />
                          </span>
                          <div>
                            <span>{selectedAgentLlmEndpoint ? llmEndpointProtocolLabel(selectedAgentLlmEndpoint.type) : "Endpoint"}</span>
                            <strong>{selectedAgentLlmPreset.label || selectedAgentLlmPreset.id}</strong>
                            <em>{selectedAgentLlmEndpoint?.model || "未选择 Endpoint"}</em>
                          </div>
                          {selectedAgentLlmPresetIndex >= 0 && (
                            <button type="button" className="settings-model-action" onClick={() => openApiPresetSettings(selectedAgentLlmPresetIndex)}>
                              编辑
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <label className="settings-field">
                      <span>模型</span>
                      <input
                        value={draft.model}
                        onChange={(event) => setDraft((current) => ({ ...current, model: event.target.value }))}
                        placeholder={selectedAgent?.provider_id === "codex_sdk" ? "留空使用默认模型" : "例如 kimi-code/kimi-for-coding"}
                        autoComplete="off"
                      />
                    </label>
                  )}
                  <div className="settings-form-row">
                    <label className="settings-field">
                      <span>推理强度</span>
                      <select
                        value={draft.reasoning_effort}
                        onChange={(event) => setDraft((current) => ({ ...current, reasoning_effort: event.target.value }))}
                      >
                        <option value="">默认</option>
                        <option value="none">none</option>
                        <option value="minimal">minimal</option>
                        <option value="low">low</option>
                        <option value="medium">medium</option>
                        <option value="high">high</option>
                        <option value="xhigh">xhigh</option>
                      </select>
                    </label>
                    <label className="settings-field">
                      <span>超时秒数</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={draft.timeout_seconds || ""}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, timeout_seconds: Number(event.target.value || 0) }))
                        }
                        placeholder="默认"
                      />
                    </label>
                  </div>
                  {!selectedAgentUsesApiPreset && (
                    <label className="settings-toggle-row">
                      <input
                        type="checkbox"
                        checked={draft.fast}
                        onChange={(event) => setDraft((current) => ({ ...current, fast: event.target.checked }))}
                      />
                      <span>Fast 模式</span>
                    </label>
                  )}
                  {selectedAgent && <AgentValidationCard agent={selectedAgent} />}
                </div>
              )}
              {settingsCategory === "llm" && (
                <div className="agent-settings-section">
                  <div className="agent-settings-section-title">
                    <span>LLM 预设</span>
                    {selectedLlmPreset && (
                      <button type="button" className="link-button" onClick={createLlmPresetDraft}>
                        新建
                      </button>
                    )}
                  </div>
                  <label className="settings-field">
                    <span>预设</span>
                    <select
                      value={selectedLlmPresetId}
                      onChange={(event) => openLlmSettings(event.target.value)}
                    >
                      <option value="">未选择</option>
                      {llmPresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label || preset.id} · {llmPresetEndpoints(preset).length} endpoints
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedLlmPreset && (
                    <>
                      <div className="settings-summary-row settings-llm-summary">
                        <span
                          className={`settings-summary-logo${selectedLlmPresetIcon ? " settings-provider-logo-mini" : ""}`}
                          style={selectedLlmPresetIcon ? ({ "--provider-color": selectedLlmPresetIcon.accent_color } as CSSProperties) : undefined}
                          aria-hidden="true"
                        >
                          <PresetIconImage icon={selectedLlmPresetIcon} fallback={<SettingsNavIcon icon="llm" />} />
                        </span>
                        <div>
                          <span>{llmPresetEndpoints(selectedLlmPreset).length} Endpoints</span>
                          <strong>{selectedLlmPreset.label || selectedLlmPreset.id}</strong>
                          <em>{llmPresetEndpoints(selectedLlmPreset).map((endpoint) => llmEndpointProtocolLabel(endpoint.type)).join(" · ")}</em>
                        </div>
                      </div>
                      <div className="settings-form-row">
                        <label className="settings-field">
                          <span>ID</span>
                          <input
                            value={selectedLlmPreset.id}
                            onChange={(event) => {
                              const previousId = selectedLlmPreset.id;
                              const nextId = event.target.value;
                              updateApiPresetDraft(setApiDrafts, selectedLlmPresetIndex, { id: nextId });
                              setSelectedLlmPresetId(nextId);
                              setDraft((current) => ({
                                ...current,
                                llm_api_preset_id: current.llm_api_preset_id === previousId ? nextId : current.llm_api_preset_id
                              }));
                            }}
                            autoComplete="off"
                          />
                        </label>
                        <label className="settings-field">
                          <span>名称</span>
                          <input
                            value={selectedLlmPreset.label}
                            onChange={(event) =>
                              updateApiPresetDraft(setApiDrafts, selectedLlmPresetIndex, { label: event.target.value })
                            }
                            autoComplete="off"
                          />
                        </label>
                      </div>
                      <LlmPresetEndpointsEditor
                        preset={selectedLlmPreset}
                        endpointTypes={endpointTypes}
                        onChangeEndpoint={(endpointIndex, patch) => {
                          const previousEndpointId = llmPresetEndpoints(selectedLlmPreset)[endpointIndex]?.id || "";
                          updateApiPresetEndpointDraft(setApiDrafts, selectedLlmPresetIndex, endpointIndex, patch);
                          if (patch.id && draft.llm_api_preset_id === selectedLlmPreset.id && draft.llm_endpoint_id === previousEndpointId) {
                            setDraft((current) => ({ ...current, llm_endpoint_id: patch.id || current.llm_endpoint_id }));
                          }
                        }}
                        onAddEndpoint={() => addApiPresetEndpointDraft(setApiDrafts, selectedLlmPresetIndex)}
                        onRemoveEndpoint={(endpointIndex) => {
                          const endpoints = llmPresetEndpoints(selectedLlmPreset);
                          const removedEndpoint = endpoints[endpointIndex];
                          removeApiPresetEndpointDraft(setApiDrafts, selectedLlmPresetIndex, endpointIndex);
                          if (removedEndpoint && draft.llm_api_preset_id === selectedLlmPreset.id && draft.llm_endpoint_id === removedEndpoint.id) {
                            const fallback = endpoints.find((_, index) => index !== endpointIndex);
                            setDraft((current) => fallback ? agentSettingsWithLlmSelection(current, selectedLlmPreset, fallback) : current);
                          }
                        }}
                      />
                      <div className="agent-settings-section-title settings-subsection-title">
                        <span>运行组合</span>
                      </div>
                      <label className="settings-field">
                        <span>Endpoint</span>
                        <select
                          value={selectedEndpoint?.id || ""}
                          onChange={(event) => {
                            const endpoint = llmPresetEndpoints(selectedLlmPreset).find((item) => item.id === event.target.value);
                            if (endpoint) {
                              setDraft((current) => agentSettingsWithLlmSelection(current, selectedLlmPreset, endpoint));
                            }
                          }}
                        >
                          {llmPresetEndpoints(selectedLlmPreset).map((endpoint) => (
                            <option key={endpoint.id} value={endpoint.id}>
                              {endpoint.label} · {endpoint.model}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="settings-field">
                        <span>兼容 Harness</span>
                        <select
                          value={compatibleSelectedEndpointAgents.some((agent) => agent.provider_id === draft.selected_provider_id) ? draft.selected_provider_id : ""}
                          onChange={(event) => {
                            if (!event.target.value || !selectedEndpoint) return;
                            setDraft((current) => ({
                              ...agentSettingsWithLlmSelection(current, selectedLlmPreset, selectedEndpoint),
                              selected_provider_id: event.target.value
                            }));
                            setSelectedAgentConfigProviderId(event.target.value);
                          }}
                        >
                          <option value="">未选择</option>
                          {compatibleSelectedEndpointAgents.map((agent) => (
                            <option key={agent.provider_id} value={agent.provider_id}>{agent.label}</option>
                          ))}
                        </select>
                      </label>
                      {compatibleSelectedEndpointAgents.length === 0 && (
                        <div className="agent-settings-empty">当前 Endpoint 没有已安装且兼容的 Harness</div>
                      )}
                    </>
                  )}
                  <label className="settings-field">
                    <span>Extra Body</span>
                    <textarea
                      className="settings-json-textarea"
                      value={llmExtraBodyText}
                      onChange={(event) => setLlmExtraBodyText(event.target.value)}
                      spellCheck={false}
                      rows={5}
                      placeholder='{"reasoning":{"enabled":true}}'
                    />
                  </label>
                </div>
              )}
              {settingsCategory === "imagegen" && (
                imageGenDialogMode === "choose_method" ? (
                  <div className="settings-provider-picker choose" aria-label="选择图像生成方式">
                    <div className="settings-provider-option-grid choose">
                      {imageGenMethodPickerOptions(imageApiPresets, sortedAgents).map((option) => {
                        const preset = option.apiPresetId ? imageApiPresets.find((item) => item.id === option.apiPresetId) || null : null;
                        const presetIcon = preset ? apiPresetIconForPreset(preset, apiPresetResolvedLogo(apiPresetLogoUrls, preset)) : null;
                        const codexIcon = option.kind === "codex_builtin" ? agentProviderIconForId("codex_sdk") : null;
                        const optionIcon = presetIcon || codexIcon;
                        return (
                          <button
                            type="button"
                            key={option.id}
                            className={`settings-provider-option${selectedImageGenMethod?.id === option.id ? " active" : ""}`}
                            onClick={() => {
                              if (option.kind === "codex_builtin") {
                                selectImageGenMethod({ kind: "codex_builtin" });
                                return;
                              }
                              if (option.kind === "api_preset" && preset) {
                                selectImageGenMethod({ kind: "api_preset", preset });
                                return;
                              }
                              selectImageGenMethod({ kind: "custom" });
                            }}
                          >
                            <span
                              className={`settings-provider-logo${optionIcon ? "" : " settings-provider-logo-custom"}`}
                              style={optionIcon ? ({ "--provider-color": optionIcon.accent_color } as CSSProperties) : undefined}
                              aria-hidden="true"
                            >
                              <PresetIconImage icon={optionIcon} fallback={<PlusIcon />} />
                            </span>
                            <span className="settings-provider-option-copy">
                              <strong>{option.label}</strong>
                              <span>{option.detail || option.model}</span>
                            </span>
                          </button>
                        );
                      })}
                      {imageGenMethodPickerOptions(imageApiPresets, sortedAgents).length === 0 && (
                        <div className="settings-provider-option-empty">暂无可选图像生成方式</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="agent-settings-section">
                    <div className="agent-settings-section-title">
                      <span>图像生成</span>
                      <button type="button" className="link-button" onClick={beginImageGenMethodSelection}>
                        切换方式
                      </button>
                    </div>
                    <div className="settings-summary-row settings-imagegen-summary">
                      <span
                        className={`settings-summary-logo${
                          selectedImageGenMethod?.kind === "api_preset" && selectedImageGenApiPresetIcon
                            ? " settings-provider-logo-mini"
                            : ""
                        }`}
                        style={
                          selectedImageGenMethod?.kind === "api_preset" && selectedImageGenApiPresetIcon
                            ? ({ "--provider-color": selectedImageGenApiPresetIcon.accent_color } as CSSProperties)
                            : undefined
                        }
                        aria-hidden="true"
                      >
                        <PresetIconImage
                          icon={selectedImageGenMethod?.kind === "api_preset" ? selectedImageGenApiPresetIcon : null}
                          fallback={<SettingsNavIcon icon="imagegen" />}
                        />
                      </span>
                      <div>
                        <span>{imageGenConnectionDraft.provider === "codex" ? "Codex SDK" : selectedImageGenApiPreset ? "Images API 预设" : "自定义 API"}</span>
                        <strong>{selectedImageGenMethod?.label || imageGenConnectionDraft.label || "图像生成"}</strong>
                        <em>{imageGenConnectionDraft.provider === "codex" ? "使用检测到的 Codex 内置能力" : imageGenConnectionDraft.baseUrl || "未设置 Base URL"}</em>
                      </div>
                    </div>
                    <label className="settings-field">
                      <span>模型</span>
                      <input
                        value={imageGenConnectionDraft.model}
                        onChange={(event) => {
                          const nextModel = event.target.value;
                          setImageGenConnectionDraft((current) => ({ ...current, model: nextModel }));
                          if (selectedImageGenApiPresetIndex >= 0) {
                            updateApiPresetDraft(setApiDrafts, selectedImageGenApiPresetIndex, { model: nextModel });
                          }
                        }}
                        placeholder="gpt-image-2"
                        autoComplete="off"
                      />
                    </label>
                    {imageGenConnectionDraft.provider === "api" && selectedImageGenApiPreset && (
                      <div className="settings-summary-row settings-imagegen-summary">
                        <span>API</span>
                        <div>
                          <span>{selectedImageGenApiPreset.type}</span>
                          <strong>{selectedImageGenApiPreset.label || selectedImageGenApiPreset.id}</strong>
                          <em>{selectedImageGenApiPreset.base_url || "未设置 Base URL"}</em>
                        </div>
                        <button
                          type="button"
                          className="settings-model-action"
                          onClick={() => openApiPresetSettings(selectedImageGenApiPresetIndex)}
                        >
                          编辑预设
                        </button>
                      </div>
                    )}
                    {imageGenConnectionDraft.provider === "api" && !selectedImageGenApiPreset && (
                      <>
                        <label className="settings-field">
                          <span>Base URL</span>
                          <input
                            value={imageGenConnectionDraft.baseUrl}
                            onChange={(event) =>
                              setImageGenConnectionDraft((current) => ({
                                ...current,
                                provider: "api",
                                baseUrl: event.target.value,
                                methodId: "custom",
                                apiPresetId: "",
                                label: current.label || "自定义"
                              }))
                            }
                            placeholder="https://api.openai.com/v1"
                            autoComplete="off"
                          />
                        </label>
                        <label className="settings-field">
                          <span>API Key</span>
                          <input
                            type="password"
                            value={imageGenConnectionDraft.apiKey}
                            onChange={(event) =>
                              setImageGenConnectionDraft((current) => ({
                                ...current,
                                provider: "api",
                                apiKey: event.target.value,
                                methodId: "custom",
                                apiPresetId: "",
                                label: current.label || "自定义"
                              }))
                            }
                            placeholder="留空则使用后端环境变量"
                            autoComplete="off"
                          />
                        </label>
                      </>
                    )}
                  </div>
                )
              )}
              {settingsCategory === "processor" && (
                <div className="agent-settings-section">
                  <div className="agent-settings-section-title">
                    <span>{selectedProcessor?.label || "Processor"}</span>
                  </div>
                  {selectedProcessor && selectedProcessorSetting ? (
                    <>
                      {selectedProcessorValidation?.message && (
                        <div className="agent-settings-error">{selectedProcessorValidation.message}</div>
                      )}
                      <label className="settings-field">
                        <span>Driver</span>
                        <select
                          value={selectedProcessorSetting.driver_id}
                          onChange={(event) =>
                            updateProcessorDraft(setProcessorDrafts, selectedProcessor.processing_type, {
                              ...selectedProcessorSetting,
                              driver_id: event.target.value,
                              api_preset_id: ""
                            })
                          }
                        >
                          {selectedProcessor.supported_driver_ids.map((driverId) => {
                            const driver = processorDrivers[driverId];
                            return <option key={driverId} value={driverId}>{driver?.label || driverId}</option>;
                          })}
                        </select>
                      </label>
                      {processorDrivers[selectedProcessorSetting.driver_id]?.required_api_preset_type && (
                        <label className="settings-field">
                          <span>API 预设</span>
                          <select
                            value={selectedProcessorSetting.api_preset_id}
                            onChange={(event) =>
                              updateProcessorDraft(setProcessorDrafts, selectedProcessor.processing_type, {
                                ...selectedProcessorSetting,
                                api_preset_id: event.target.value
                              })
                            }
                          >
                            <option value="">未选择</option>
                            {apiDrafts
                              .filter((preset) => preset.type === processorDrivers[selectedProcessorSetting.driver_id]?.required_api_preset_type)
                              .map((preset) => (
                                <option key={preset.id} value={preset.id}>{preset.label || preset.id}</option>
                              ))}
                          </select>
                        </label>
                      )}
                      <label className="settings-field">
                        <span>Meaning</span>
                        <textarea
                          className="settings-json-textarea"
                          rows={3}
                          value={selectedProcessorSetting.operation.meaning}
                          onChange={(event) =>
                            updateProcessorOperationDraft(setProcessorDrafts, selectedProcessor.processing_type, "meaning", event.target.value)
                          }
                        />
                      </label>
                      <label className="settings-field">
                        <span>Choose when</span>
                        <textarea
                          className="settings-json-textarea"
                          rows={3}
                          value={selectedProcessorSetting.operation.choose_when}
                          onChange={(event) =>
                            updateProcessorOperationDraft(setProcessorDrafts, selectedProcessor.processing_type, "choose_when", event.target.value)
                          }
                        />
                      </label>
                      <label className="settings-field">
                        <span>Avoid when</span>
                        <textarea
                          className="settings-json-textarea"
                          rows={3}
                          value={selectedProcessorSetting.operation.avoid_when}
                          onChange={(event) =>
                            updateProcessorOperationDraft(setProcessorDrafts, selectedProcessor.processing_type, "avoid_when", event.target.value)
                          }
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateProcessorDraft(setProcessorDrafts, selectedProcessor.processing_type, {
                            ...selectedProcessorSetting,
                            operation: { ...selectedProcessor.default_operation }
                          })
                        }
                      >
                        恢复默认描述
                      </button>
                    </>
                  ) : (
                    <EmptyState label="选择一个 processor" />
                  )}
                </div>
              )}
                      </div>
                      <footer className="settings-detail-modal-actions">
                        <button type="button" onClick={() => closeSettingsDetail()} disabled={saving}>
                          取消
                        </button>
                        {!(
                          (settingsCategory === "api" && apiPresetDialogMode === "choose_provider") ||
                          (settingsCategory === "imagegen" && imageGenDialogMode === "choose_method")
                        ) && (
                          <button
                            type="button"
                            className="primary"
                            onClick={() =>
                              void saveSettings({
                                agentSettingsOverride:
                                  settingsCategory === "agent" && selectedAgent
                                    ? { ...draft, selected_provider_id: selectedAgent.provider_id }
                                    : undefined,
                                closeDetailOnSuccess: settingsCategory === "api" || settingsCategory === "imagegen"
                              })
                            }
                            disabled={loading || saving}
                          >
                            {saving ? "保存中" : "保存"}
                          </button>
                        )}
                      </footer>
                    </section>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function SettingsOverviewPage({
  overview,
  loading,
  error,
  selectedProviderId,
  selectedAgent,
  availableAgentCount,
  selectedLlmPreset,
  apiPresetLogoUrls,
  llmPresetCount,
  processorDefinitions,
  processorDrafts,
  processorIds,
  saving,
  onChooseAgent,
  onChooseLlm,
  onOpenProcessorSettings
}: {
  overview: WorkbenchStatusOverviewResponse | null;
  loading: boolean;
  error: string;
  selectedProviderId: string;
  selectedAgent: WorkbenchAgentDiscovery | null;
  availableAgentCount: number;
  selectedLlmPreset: ApiPreset | null;
  apiPresetLogoUrls: Record<string, string | null>;
  llmPresetCount: number;
  processorDefinitions: ProcessorSettingsResponse["definitions"]["processors"];
  processorDrafts: ProcessorSettingsResponse["settings"]["processors"];
  processorIds: string[];
  saving: boolean;
  onChooseAgent: () => void;
  onChooseLlm: () => void;
  onOpenProcessorSettings: () => void;
}) {
  if (loading) return <div className="agent-settings-empty">加载中</div>;
  const agentSeverity = selectedAgent?.available ? "ok" : "warning";
  const selectedAgentIcon = selectedAgent ? agentProviderIconForId(selectedAgent.provider_id) : null;
  const selectedLlmPresetIcon = selectedLlmPreset
    ? apiPresetIconForPreset(selectedLlmPreset, apiPresetResolvedLogo(apiPresetLogoUrls, selectedLlmPreset))
    : null;
  const llmSeverity = selectedLlmPreset ? "ok" : "warning";
  const statusSeverity = error ? "warning" : overview?.overall.severity || "ok";
  const statusLabel = error || overview?.overall.label || "状态已读取";
  const enabledOverviewProcessors = processorIds.filter((processorId) => processorDrafts[processorId]?.enabled);
  return (
    <div className="settings-overview">
      <section className="settings-overview-section settings-overview-engines" aria-label="引擎">
        <header className="settings-overview-section-head">
          <div>
            <span>引擎</span>
            <strong>默认执行配置</strong>
          </div>
          <em className={`settings-overview-status ${statusSeverity}`}>{statusLabel}</em>
        </header>
        <div className="settings-overview-engine-grid">
          <button
            type="button"
            className={`settings-overview-engine ${agentSeverity}`}
            aria-label="选择默认 Agent"
            onClick={onChooseAgent}
            disabled={availableAgentCount === 0 || saving}
          >
            <span
              className={`settings-overview-engine-icon${selectedAgentIcon ? " settings-provider-logo-mini" : ""}`}
              style={selectedAgentIcon ? ({ "--provider-color": selectedAgentIcon.accent_color } as CSSProperties) : undefined}
              aria-hidden="true"
            >
              {selectedAgentIcon ? <img src={selectedAgentIcon.icon_url} alt="" /> : <SettingsNavIcon icon="agent" />}
            </span>
            <span className="settings-overview-engine-copy">
              <span>默认 Agent</span>
              <strong>{selectedAgent?.label || selectedProviderId}</strong>
              <em>
                {selectedAgent
                  ? selectedAgent.available
                    ? `${selectedAgent.kind.toUpperCase()} · 可用`
                    : `${selectedAgent.kind.toUpperCase()} · 未通过`
                  : "未发现"}
              </em>
            </span>
            <span className="settings-overview-engine-action">选择</span>
          </button>
          <button
            type="button"
            className={`settings-overview-engine ${llmSeverity}`}
            aria-label="选择默认 LLM 配置"
            onClick={onChooseLlm}
            disabled={saving}
          >
            <span
              className={`settings-overview-engine-icon${selectedLlmPresetIcon ? " settings-provider-logo-mini" : ""}`}
              style={selectedLlmPresetIcon ? ({ "--provider-color": selectedLlmPresetIcon.accent_color } as CSSProperties) : undefined}
              aria-hidden="true"
            >
              <PresetIconImage icon={selectedLlmPresetIcon} fallback={<SettingsNavIcon icon="llm" />} />
            </span>
            <span className="settings-overview-engine-copy">
              <span>默认 LLM 配置</span>
              <strong>{selectedLlmPreset?.label || selectedLlmPreset?.id || "未选择"}</strong>
              <em>{selectedLlmPreset ? selectedLlmPreset.model || selectedLlmPreset.type : `${llmPresetCount} 个预设可选`}</em>
            </span>
            <span className="settings-overview-engine-action">选择</span>
          </button>
        </div>
      </section>
      <section className="settings-overview-section settings-overview-nodes" aria-label="节点">
        <header className="settings-overview-section-head">
          <div>
            <span>节点</span>
            <strong>节点设置</strong>
          </div>
        </header>
        <article className="settings-overview-node-group">
          <div className="settings-overview-node-copy">
            <span>处理器</span>
            <strong>{enabledOverviewProcessors.length} 个启用节点</strong>
            <span>
              {processorIds.length ? `${processorIds.length} 个处理器可配置` : "暂无处理器配置"}
            </span>
          </div>
          <div className="settings-overview-node-icons" aria-label="已启用处理器节点">
            {enabledOverviewProcessors.map((processorId) => {
              const definition = processorDefinitions[processorId];
              return (
                <span
                  key={processorId}
                  className="settings-overview-node-icon"
                  title={definition?.label || processorId}
                  aria-label={definition?.label || processorId}
                >
                  <ProcessorIcon
                    processorId={processorId}
                    className="settings-overview-node-icon-image"
                    fallback={<SettingsNavIcon icon="processor" />}
                  />
                </span>
              );
            })}
            {enabledOverviewProcessors.length === 0 && <span className="settings-overview-node-empty">未启用</span>}
          </div>
          <button type="button" className="settings-model-action" aria-label="打开处理器设置" onClick={onOpenProcessorSettings}>
            设置
          </button>
        </article>
      </section>
    </div>
  );
}

function PresetIconImage({ icon, fallback }: { icon: { icon_url: string } | null; fallback: ReactNode }) {
  const [failedIconUrl, setFailedIconUrl] = useState("");
  useEffect(() => {
    if (!failedIconUrl || failedIconUrl === icon?.icon_url) return;
    setFailedIconUrl("");
  }, [failedIconUrl, icon?.icon_url]);
  if (!icon || icon.icon_url === failedIconUrl) return <>{fallback}</>;
  return <img src={icon.icon_url} alt="" onError={() => setFailedIconUrl(icon.icon_url)} />;
}

function apiPresetLogoCacheKey(preset: ApiPreset): string {
  return preset.base_url.trim().replace(/\/+$/, "");
}

function apiPresetResolvedLogo(logoUrls: Record<string, string | null>, preset: ApiPreset): string {
  return logoUrls[apiPresetLogoCacheKey(preset)] || "";
}

function apiPresetsWithImageGenMigration(presets: ApiPreset[], connection: ImageGenConnectionSettings): ApiPreset[] {
  if (connection.provider !== "api") return presets;
  if (!connection.baseUrl.trim() || !connection.model.trim()) return presets;
  if (presets.some((preset) => preset.type === "images_api")) return presets;
  const base_url = connection.baseUrl.trim().replace(/\/+$/, "");
  return [
    ...presets,
    {
      id: uniqueApiPresetId(presets, "imagegen_api"),
      label: "ImageGen API",
      type: "images_api",
      base_url,
      model: connection.model.trim(),
      api_key_env: connection.apiKey.trim() ? "" : "OPENAI_API_KEY",
      api_key: connection.apiKey.trim(),
      endpoints: []
    }
  ];
}

function matchingLlmPresetId(presets: ApiPreset[], settings: WorkbenchAgentSettings): string {
  if (
    settings.llm_api_preset_id &&
    presets.some((preset) => preset.id === settings.llm_api_preset_id && isLlmApiPreset(preset))
  ) {
    return settings.llm_api_preset_id;
  }
  const llmBaseUrl = settings.llm_base_url.trim().replace(/\/+$/, "");
  const llmModel = settings.llm_model.trim();
  const match = presets.find(
    (preset) =>
      isLlmApiPreset(preset) &&
      llmPresetEndpoints(preset).some(
        (endpoint) =>
          endpoint.base_url.trim().replace(/\/+$/, "") === llmBaseUrl &&
          endpoint.model.trim() === llmModel
      )
  );
  return match?.id || "";
}

function normalizeApiPresetDrafts(presets: ApiPreset[]): ApiPreset[] {
  return presets.map((preset) => {
    const id = preset.id.trim();
    if (isLlmApiPreset(preset)) {
      const endpoints = llmPresetEndpoints(preset).map((endpoint) => ({
        id: endpoint.id.trim(),
        label: endpoint.label.trim() || endpoint.id.trim(),
        type: endpoint.type,
        base_url: endpoint.base_url.trim().replace(/\/+$/, ""),
        model: endpoint.model.trim(),
        api_key_env: endpoint.api_key_env.trim(),
        api_key: endpoint.api_key.trim()
      }));
      const primary = endpoints[0];
      return {
        id,
        label: preset.label.trim() || id,
        type: "llm",
        base_url: primary?.base_url || "",
        model: primary?.model || "",
        api_key_env: primary?.api_key_env || "",
        api_key: primary?.api_key || "",
        endpoints
      };
    }
    return {
      id,
      label: preset.label.trim() || id,
      type: preset.type.trim(),
      base_url: preset.base_url.trim().replace(/\/+$/, ""),
      model: preset.model.trim(),
      api_key_env: preset.api_key_env.trim(),
      api_key: preset.api_key.trim(),
      endpoints: []
    };
  });
}

function updateApiPresetDraft(
  setter: (updater: (current: ApiPreset[]) => ApiPreset[]) => void,
  presetIndex: number,
  patch: Partial<ApiPreset>
): void {
  setter((current) => current.map((preset, index) => (index === presetIndex ? { ...preset, ...patch } : preset)));
}

function updateApiPresetTypeDraft(
  setter: (updater: (current: ApiPreset[]) => ApiPreset[]) => void,
  presetIndex: number,
  type: string,
  endpointTypes: string[]
): void {
  setter((current) => current.map((preset, index) => {
    if (index !== presetIndex) return preset;
    if (type === "llm") {
      const existing = llmPresetEndpoints(preset);
      const fallbackType = endpointTypes.includes("llm_chat_completions")
        ? "llm_chat_completions"
        : endpointTypes[0] || "llm_chat_completions";
      const endpoints = existing.length > 0
        ? existing
        : [blankApiPresetEndpoint(preset, fallbackType, "chat_completions")];
      return { ...preset, type: "llm", endpoints };
    }
    const primary = llmPresetEndpoints(preset)[0];
    return {
      ...preset,
      type,
      base_url: primary?.base_url || preset.base_url,
      model: primary?.model || preset.model,
      api_key_env: primary?.api_key_env || preset.api_key_env,
      api_key: primary?.api_key || preset.api_key,
      endpoints: []
    };
  }));
}

function updateApiPresetEndpointDraft(
  setter: (updater: (current: ApiPreset[]) => ApiPreset[]) => void,
  presetIndex: number,
  endpointIndex: number,
  patch: Partial<ApiPresetEndpoint>
): void {
  setter((current) => current.map((preset, index) => {
    if (index !== presetIndex) return preset;
    const endpoints = llmPresetEndpoints(preset).map((endpoint, currentEndpointIndex) =>
      currentEndpointIndex === endpointIndex ? { ...endpoint, ...patch } : endpoint
    );
    return { ...preset, endpoints };
  }));
}

function addApiPresetEndpointDraft(
  setter: (updater: (current: ApiPreset[]) => ApiPreset[]) => void,
  presetIndex: number
): void {
  setter((current) => current.map((preset, index) => {
    if (index !== presetIndex) return preset;
    const endpoints = llmPresetEndpoints(preset);
    let suffix = endpoints.length + 1;
    while (endpoints.some((endpoint) => endpoint.id === `endpoint_${suffix}`)) suffix += 1;
    return {
      ...preset,
      endpoints: [...endpoints, blankApiPresetEndpoint(preset, "llm_chat_completions", `endpoint_${suffix}`)]
    };
  }));
}

function removeApiPresetEndpointDraft(
  setter: (updater: (current: ApiPreset[]) => ApiPreset[]) => void,
  presetIndex: number,
  endpointIndex: number
): void {
  setter((current) => current.map((preset, index) => {
    if (index !== presetIndex) return preset;
    const endpoints = llmPresetEndpoints(preset);
    if (endpoints.length <= 1) return preset;
    return { ...preset, endpoints: endpoints.filter((_, index) => index !== endpointIndex) };
  }));
}

function blankApiPresetEndpoint(
  preset: ApiPreset,
  type: string,
  id: string
): ApiPresetEndpoint {
  const endpointType = type === "llm_anthropic" || type === "llm_responses"
    ? type
    : "llm_chat_completions";
  return {
    id,
    label: llmEndpointProtocolLabel(endpointType),
    type: endpointType,
    base_url: preset.base_url,
    model: preset.model,
    api_key_env: preset.api_key_env,
    api_key: preset.api_key
  };
}

function ApiPresetConnectionFields({
  preset,
  onChange
}: {
  preset: ApiPreset;
  onChange: (patch: Partial<ApiPreset>) => void;
}) {
  return (
    <>
      <label className="settings-field">
        <span>Base URL</span>
        <input value={preset.base_url} onChange={(event) => onChange({ base_url: event.target.value })} autoComplete="off" />
      </label>
      <label className="settings-field">
        <span>模型</span>
        <input value={preset.model} onChange={(event) => onChange({ model: event.target.value })} autoComplete="off" />
      </label>
      <div className="settings-form-row">
        <label className="settings-field">
          <span>API Key 环境变量</span>
          <input value={preset.api_key_env} onChange={(event) => onChange({ api_key_env: event.target.value })} autoComplete="off" />
        </label>
        <label className="settings-field">
          <span>API Key</span>
          <input type="password" value={preset.api_key} onChange={(event) => onChange({ api_key: event.target.value })} autoComplete="new-password" />
        </label>
      </div>
    </>
  );
}

function LlmPresetEndpointsEditor({
  preset,
  endpointTypes,
  onChangeEndpoint,
  onAddEndpoint,
  onRemoveEndpoint
}: {
  preset: ApiPreset;
  endpointTypes: string[];
  onChangeEndpoint: (endpointIndex: number, patch: Partial<ApiPresetEndpoint>) => void;
  onAddEndpoint: () => void;
  onRemoveEndpoint: (endpointIndex: number) => void;
}) {
  const endpoints = llmPresetEndpoints(preset);
  return (
    <div className="settings-endpoint-list">
      <div className="settings-endpoint-list-heading">
        <span>Endpoints</span>
        <button type="button" className="link-button" onClick={onAddEndpoint}>添加 Endpoint</button>
      </div>
      {endpoints.map((endpoint, endpointIndex) => (
        <section className="settings-endpoint-card" key={`${endpoint.id}-${endpointIndex}`}>
          <div className="settings-endpoint-head">
            <strong>{endpoint.label || endpoint.id || `Endpoint ${endpointIndex + 1}`}</strong>
            <span>{llmEndpointProtocolLabel(endpoint.type)}</span>
            <button
              type="button"
              className="link-button"
              disabled={endpoints.length <= 1}
              onClick={() => onRemoveEndpoint(endpointIndex)}
            >
              删除
            </button>
          </div>
          <div className="settings-form-row">
            <label className="settings-field">
              <span>ID</span>
              <input value={endpoint.id} onChange={(event) => onChangeEndpoint(endpointIndex, { id: event.target.value })} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>名称</span>
              <input value={endpoint.label} onChange={(event) => onChangeEndpoint(endpointIndex, { label: event.target.value })} autoComplete="off" />
            </label>
          </div>
          <label className="settings-field">
            <span>API 协议</span>
            <select
              value={endpoint.type}
              onChange={(event) => onChangeEndpoint(endpointIndex, {
                type: event.target.value as ApiPresetEndpoint["type"]
              })}
            >
              {endpointTypes.map((type) => (
                <option key={type} value={type}>{llmEndpointProtocolLabel(type)}</option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Base URL</span>
            <input value={endpoint.base_url} onChange={(event) => onChangeEndpoint(endpointIndex, { base_url: event.target.value })} autoComplete="off" />
          </label>
          <label className="settings-field">
            <span>模型</span>
            <input value={endpoint.model} onChange={(event) => onChangeEndpoint(endpointIndex, { model: event.target.value })} autoComplete="off" />
          </label>
          <div className="settings-form-row">
            <label className="settings-field">
              <span>API Key 环境变量</span>
              <input value={endpoint.api_key_env} onChange={(event) => onChangeEndpoint(endpointIndex, { api_key_env: event.target.value })} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>API Key</span>
              <input type="password" value={endpoint.api_key} onChange={(event) => onChangeEndpoint(endpointIndex, { api_key: event.target.value })} autoComplete="new-password" />
            </label>
          </div>
        </section>
      ))}
    </div>
  );
}

function retargetProcessorApiPresetDrafts(
  current: ProcessorSettingsResponse["settings"]["processors"],
  previousId: string,
  nextId: string
): ProcessorSettingsResponse["settings"]["processors"] {
  if (!previousId) return current;
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(current).map(([processingType, setting]) => {
      if (setting.api_preset_id !== previousId) return [processingType, setting];
      changed = true;
      return [processingType, { ...setting, api_preset_id: nextId }];
    })
  );
  return changed ? next : current;
}

function processorCardAvailable(
  setting: ProcessorSettingsResponse["settings"]["processors"][string] | undefined,
  status: ProcessorSettingsResponse["validation"]["processors"][string] | undefined,
  driver: ProcessorSettingsResponse["definitions"]["drivers"][string] | undefined,
  apiPresets: ApiPreset[]
): boolean {
  if (!setting || !driver || driver.kind === "reserved") return false;
  if (status && !status.valid) return false;
  if (!driver.required_api_preset_type) return true;
  return apiPresets.some((preset) => preset.id === setting.api_preset_id && preset.type === driver.required_api_preset_type);
}

function updateProcessorDraft(
  setter: (updater: (current: ProcessorSettingsResponse["settings"]["processors"]) => ProcessorSettingsResponse["settings"]["processors"]) => void,
  processingType: string,
  nextSetting: ProcessorSettingsResponse["settings"]["processors"][string]
): void {
  setter((current) => ({ ...current, [processingType]: nextSetting }));
}

function updateProcessorOperationDraft(
  setter: (updater: (current: ProcessorSettingsResponse["settings"]["processors"]) => ProcessorSettingsResponse["settings"]["processors"]) => void,
  processingType: string,
  field: "meaning" | "choose_when" | "avoid_when",
  value: string
): void {
  setter((current) => {
    const existing = current[processingType];
    if (!existing) return current;
    return {
      ...current,
      [processingType]: {
        ...existing,
        operation: {
          ...existing.operation,
          [field]: value
        }
      }
    };
  });
}

function AgentValidationCard({ agent }: { agent: WorkbenchAgentDiscovery }) {
  return (
    <div className={`agent-validation-card${agent.available ? " ok" : " missing"}`}>
      <div className="agent-validation-title">
        <span>{agent.available ? "验证通过" : "需要处理"}</span>
        <strong>{agent.label}</strong>
      </div>
      <dl>
        <div>
          <dt>命令</dt>
          <dd>{agentRuntimeLabel(agent)}</dd>
        </div>
        {agent.executable_path && (
          <div>
            <dt>路径</dt>
            <dd>{agent.executable_path}</dd>
          </div>
        )}
        {agent.version && (
          <div>
            <dt>版本</dt>
            <dd>{agent.version}</dd>
          </div>
        )}
        <div>
          <dt>状态</dt>
          <dd>{agent.detail}</dd>
        </div>
        {agent.auth.detail && (
          <div>
            <dt>认证</dt>
            <dd>{agent.auth.detail}</dd>
          </div>
        )}
        {agent.fix && (
          <div>
            <dt>处理</dt>
            <dd>{agent.fix}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function agentRuntimeLabel(agent: WorkbenchAgentDiscovery): string {
  if (agent.api_preset_types.length > 0 || agent.kind === "api") {
    return "API 预设";
  }
  return agent.command.length ? agent.command.join(" ") : "SDK";
}

function normalizeWorkbenchAgentDraft(settings: WorkbenchAgentSettings): WorkbenchAgentSettings {
  const timeout = Number(settings.timeout_seconds || 0);
  const llmExtraBody = isWorkbenchAgentJsonObject(settings.llm_extra_body) ? settings.llm_extra_body : {};
  return {
    selected_provider_id: settings.selected_provider_id || DEFAULT_WORKBENCH_AGENT_SETTINGS.selected_provider_id,
    model: (settings.model || "").trim(),
    reasoning_effort: (settings.reasoning_effort || "").trim(),
    fast: Boolean(settings.fast),
    timeout_seconds:
      Number.isFinite(timeout) && timeout > 0
        ? Math.floor(timeout)
        : DEFAULT_WORKBENCH_AGENT_SETTINGS.timeout_seconds,
    llm_api_preset_id: (settings.llm_api_preset_id || "").trim(),
    llm_endpoint_id: (settings.llm_endpoint_id || "").trim(),
    llm_model: (settings.llm_model || "").trim(),
    llm_base_url: (settings.llm_base_url || "").trim().replace(/\/+$/, ""),
    llm_api_key: (settings.llm_api_key || "").trim(),
    llm_api_key_env: (settings.llm_api_key_env ?? "OPENAI_API_KEY").trim(),
    llm_wire_api:
      settings.llm_wire_api === "responses"
        ? "responses"
        : settings.llm_wire_api === "anthropic"
          ? "anthropic"
          : "chat_completions",
    llm_extra_body: { ...llmExtraBody }
  };
}

function formatWorkbenchAgentJsonObject(value: Record<string, unknown>): string {
  if (Object.keys(value).length === 0) return "{}";
  return JSON.stringify(value, null, 2);
}

function parseWorkbenchAgentJsonObject(text: string, label: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) return {};
  const parsed = JSON.parse(trimmed) as unknown;
  if (!isWorkbenchAgentJsonObject(parsed)) {
    throw new Error(`${label} 必须是 JSON object`);
  }
  return parsed;
}

function isWorkbenchAgentJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function TaskRenameDialog({
  target,
  onClose,
  onSave
}: {
  target: TaskDialogTarget;
  onClose: () => void;
  onSave: (name: string) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState(target.name);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="settings-dialog task-action-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="重命名任务"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-dialog-head">
          <div>
            <span>任务</span>
            <strong>重命名</strong>
          </div>
          <button type="button" className="settings-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>
        <form
          className="settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="settings-field">
            <span>名称</span>
            <input
              value={draft}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
        </form>
        <footer className="settings-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary" disabled={saving || !draft.trim()} onClick={() => void submit()}>
            {saving ? "保存中" : "保存"}
          </button>
        </footer>
      </section>
    </div>
  );
}

function TaskDeleteDialog({
  target,
  onClose,
  onDelete
}: {
  target: TaskDialogTarget;
  onClose: () => void;
  onDelete: () => void | Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  async function submit() {
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="settings-dialog task-action-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="删除任务"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-dialog-head">
          <div>
            <span>任务</span>
            <strong>删除</strong>
          </div>
          <button type="button" className="settings-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="settings-form">
          <p className="task-action-copy">
            删除 <strong>{target.name}</strong> 会移除这个任务的记录和本地运行文件。
          </p>
        </div>
        <footer className="settings-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="danger" disabled={deleting} onClick={() => void submit()}>
            {deleting ? "删除中" : "删除"}
          </button>
        </footer>
      </section>
    </div>
  );
}

function TaskDetailPanel({
  caseDetail,
  progress,
  workflowTemplateId,
  runCompatibility,
  runPackage,
  v2Elements,
  selectedV2ElementId,
  selectedAssetPackage,
  v2PackageError,
  v2AssetLoadingElementId,
  v2ActionPending,
  closing,
  onClose,
  onOpenCaseAssets,
  onOpenWorkflowNodeArtifact,
  runInProgress,
  canRunFromAssets,
  caseActionPendingId,
  caseCancelPendingIds,
  onRunFromAssets,
  onRerunStage,
  onSetWorkflowBreakpoint,
  onClearWorkflowBreakpoint,
  onContinueWorkflow,
  onCancelCases
}: {
  caseDetail: CaseDetail | null;
  progress: CaseProgress | null;
  workflowTemplateId: string;
  runCompatibility: RunCompatibilityMode;
  runPackage: V2RunPackage | null;
  v2Elements: V2ElementPlan[];
  selectedV2ElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  v2PackageError: string;
  v2AssetLoadingElementId: string;
  v2ActionPending: string;
  closing: boolean;
  onClose: () => void;
  onOpenCaseAssets: (caseId: string) => void;
  onOpenWorkflowNodeArtifact: (caseId: string, nodeId: string) => void;
  runInProgress: boolean;
  canRunFromAssets: boolean;
  caseActionPendingId: string;
  caseCancelPendingIds: string[];
  onRunFromAssets: () => void;
  onRerunStage: (item: Pick<CaseRecord, "case_id" | "batch_id">, stage: WorkbenchRerunStage, nodeId?: string) => void | Promise<void>;
  onSetWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">, nodeId: string) => void | Promise<void>;
  onClearWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void | Promise<void>;
  onContinueWorkflow: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void | Promise<void>;
  onCancelCases: (items: CaseRecord[]) => void | Promise<void>;
}) {
  if (!caseDetail) {
    return (
      <aside className={`task-detail-panel${closing ? " closing" : ""}`}>
        <EmptyState label="从任务里选择一张图" />
      </aside>
    );
  }
  const currentCase = currentCaseRecord(caseDetail.case, progress?.case);
  const currentDetail = { ...caseDetail, case: currentCase };
  return (
    <aside className={`task-detail-panel${closing ? " closing" : ""}`} aria-live="polite">
      <DagRunPanel
        caseDetail={currentDetail}
        progress={progress}
        workflowTemplateId={workflowTemplateId}
        onClose={onClose}
        onOpenAssetsReview={() => onOpenCaseAssets(currentCase.case_id)}
        onOpenNodeArtifact={(nodeId) => onOpenWorkflowNodeArtifact(currentCase.case_id, nodeId)}
        runInProgress={runInProgress}
        canRunFromAssets={canRunFromAssets}
        caseActionPendingId={caseActionPendingId}
        caseCancelPendingIds={caseCancelPendingIds}
        onContinueFromReview={onRunFromAssets}
        onRerunStage={onRerunStage}
        onSetWorkflowBreakpoint={onSetWorkflowBreakpoint}
        onClearWorkflowBreakpoint={onClearWorkflowBreakpoint}
        onContinueWorkflow={onContinueWorkflow}
        onCancelCases={onCancelCases}
      />
      {runCompatibility === "v2" && v2PackageError && <ErrorDetail message={v2PackageError} />}
      {currentCase.error_message && <ErrorDetail message={currentCase.error_message} />}
    </aside>
  );
}

type DagNodeView = {
  node: WorkflowTemplate["nodes"][number];
  state: PipelineNodeState;
  stage: string;
  meta: string;
  error: string;
  run: WorkflowNodeRunRecord | null;
  metadata: WorkflowNodeMetadata | null;
  x: number;
  y: number;
  width: number;
  height: number;
};

function DagRunPanel({
  caseDetail,
  progress,
  workflowTemplateId,
  onClose,
  onOpenAssetsReview,
  onOpenNodeArtifact,
  runInProgress,
  canRunFromAssets,
  caseActionPendingId,
  caseCancelPendingIds,
  onContinueFromReview,
  onRerunStage,
  onSetWorkflowBreakpoint,
  onClearWorkflowBreakpoint,
  onContinueWorkflow,
  onCancelCases
}: {
  caseDetail: CaseDetail;
  progress: CaseProgress | null;
  workflowTemplateId: string;
  onClose: () => void;
  onOpenAssetsReview: () => void;
  onOpenNodeArtifact: (nodeId: string) => void | Promise<void>;
  runInProgress: boolean;
  canRunFromAssets: boolean;
  caseActionPendingId: string;
  caseCancelPendingIds: string[];
  onContinueFromReview: () => void;
  onRerunStage: (item: Pick<CaseRecord, "case_id" | "batch_id">, stage: WorkbenchRerunStage, nodeId?: string) => void | Promise<void>;
  onSetWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">, nodeId: string) => void | Promise<void>;
  onClearWorkflowBreakpoint: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void | Promise<void>;
  onContinueWorkflow: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void | Promise<void>;
  onCancelCases: (items: CaseRecord[]) => void | Promise<void>;
}) {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [loadError, setLoadError] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [viewerError, setViewerError] = useState("");
  const [viewerLoadingNodeId, setViewerLoadingNodeId] = useState("");

  useEffect(() => {
    let canceled = false;
    listWorkflowTemplates()
      .then((response) => {
        if (canceled) return;
        setTemplates(response.templates);
        setLoadError("");
      })
      .catch((err) => {
        if (canceled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      canceled = true;
    };
  }, [workflowTemplateId]);

  const template = templates.find((item) => item.template_id === workflowTemplateId) || templates.find((item) => item.template_id === "default_drawai_dag") || null;
  const currentCase = currentCaseRecord(caseDetail.case, progress?.case);
  const currentDetail = { ...caseDetail, case: currentCase };
  const stageRuns = mergedStageRuns(progress?.stage_runs, caseDetail.stage_runs);
  const nodeRuns = progress?.workflow_node_runs || [];
  const nodeMetadataById = useMemo(() => new Map((progress?.workflow_nodes || []).map((item) => [item.node_id, item])), [progress?.workflow_nodes]);
  const files = progress?.files || [];
  const layout = useMemo(() => (template ? buildWorkflowPreviewLayout(template) : null), [template]);
  const views = useMemo(() => buildDagNodeViews(template, layout, currentDetail, stageRuns, nodeRuns, nodeMetadataById, files), [template, layout, currentDetail, stageRuns, nodeRuns, nodeMetadataById, files]);
  const selectedView =
    views.find((item) => item.node.node_id === selectedNodeId) ||
    views.find((item) => item.state === "running") ||
    views.find((item) => item.state === "review") ||
    views.find((item) => item.state === "failed") ||
    views[0] ||
    null;
  const viewByNodeId = useMemo(() => new Map(views.map((view) => [view.node.node_id, view])), [views]);
  const selectedRerunStage = workflowStageRerunStage(selectedView?.stage || "");
  const rerunActions = useMemo(
    () =>
      workflowNodeRerunActions({
        stage: selectedRerunStage,
        nodeId: selectedView?.node.node_id || "",
        nodeState: selectedView?.state || ""
      }),
    [selectedRerunStage, selectedView?.node.node_id, selectedView?.state]
  );
  const primaryRerunAction = rerunActions[0] || null;
  const actionPending = runInProgress || caseActionPendingId === currentCase.case_id;
  const cancelPending = caseCancelPendingIds.includes(currentCase.case_id);
  const cancelEnabled = isTerminableCase(currentCase) && !cancelPending;
  const breakpointMutationPending = caseActionPendingId === currentCase.case_id;
  const rerunDisabled = !primaryRerunAction || actionPending;
  const rerunNeedsChoice = rerunActions.length > 1;
  const detailErrors = uniqueErrorDetails(selectedView?.error || "", viewerError);
  const breakpointNodeId = currentCase.workflow_breakpoint_node_id || "";
  const casePausedAtBreakpoint = Boolean(breakpointNodeId && currentCase.status === "assets_review" && currentCase.stage === breakpointNodeId);
  const needsReviewContinue = currentCase.status === "assets_review" && !casePausedAtBreakpoint && canRunFromAssets;
  const continueEnabled = (casePausedAtBreakpoint || needsReviewContinue) && !actionPending;
  const breakpointSupported = Boolean(selectedView);
  const breakpointActive = Boolean(selectedView && breakpointNodeId === selectedView.node.node_id);
  useEffect(() => {
    setSelectedNodeId("");
    setViewerError("");
    setViewerLoadingNodeId("");
  }, [caseDetail.case.case_id, workflowTemplateId]);

  useEffect(() => {
    setViewerError("");
    setViewerLoadingNodeId("");
  }, [selectedView?.node.node_id]);

  async function openNodeViewer(nodeId: string) {
    setViewerLoadingNodeId(nodeId);
    setViewerError("");
    try {
      await onOpenNodeArtifact(nodeId);
    } catch (err) {
      setViewerError(err instanceof Error ? err.message : String(err));
    } finally {
      setViewerLoadingNodeId((current) => (current === nodeId ? "" : current));
    }
  }

  function rerunSelectedAction(action: WorkflowNodeRerunAction | null) {
    if (!action || actionPending) return;
    void onRerunStage(currentCase, action.stage as WorkbenchRerunStage, action.nodeId || "");
  }

  function toggleBreakpoint() {
    if (!selectedView || !breakpointSupported || breakpointMutationPending) return;
    if (breakpointActive) {
      void onClearWorkflowBreakpoint(currentCase);
      return;
    }
    void onSetWorkflowBreakpoint(currentCase, selectedView.node.node_id);
  }

  function continueRun() {
    if (!continueEnabled) return;
    if (casePausedAtBreakpoint) {
      void onContinueWorkflow(currentCase);
      return;
    }
    onContinueFromReview();
  }

  function cancelRun() {
    if (!cancelEnabled) return;
    void onCancelCases([currentCase]);
  }

  return (
    <section className="dag-run-card">
      <header className="dag-run-head">
        <button type="button" className="task-detail-collapse" aria-label="向右收起 DAG 面板" title="收起 DAG 面板" onClick={onClose}>
          <CollapsePanelRightIcon />
        </button>
        <div className="dag-run-title">
          <span>Workflow run</span>
          <strong>{template?.name || workflowTemplateId || "Default DrawAI DAG"}</strong>
          <p className="dag-run-file-name" title={currentCase.name}>{currentCase.name}</p>
        </div>
        <em>{dagRunCaseIdentifier(currentCase)}</em>
      </header>
      {loadError && <ErrorDetail message={loadError} />}
      <div className="dag-run-body">
        <div className="dag-run-canvas">
          {layout ? (
            <div className="dag-run-stage" style={{ width: layout.width, height: layout.height }}>
              <svg className="dag-run-edges" viewBox={`0 0 ${layout.width} ${layout.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                <defs>
                  {layout.edges.map((edgeLayout, edgeIndex) => {
                    const gradientId = dagRunEdgeGradientId(caseDetail.case.case_id, edgeLayout.edge.edge_id, edgeIndex);
                    const dx = edgeLayout.end.x - edgeLayout.start.x;
                    const dy = edgeLayout.end.y - edgeLayout.start.y;
                    return (
                      <linearGradient
                        key={gradientId}
                        id={gradientId}
                        x1={svgNumber(edgeLayout.start.x)}
                        y1={svgNumber(edgeLayout.start.y)}
                        x2={svgNumber(edgeLayout.end.x)}
                        y2={svgNumber(edgeLayout.end.y)}
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0%" stopColor="#022c22" />
                        <stop offset="18%" stopColor="#065f46" />
                        <stop offset="34%" stopColor="#22c55e" />
                        <stop offset="48%" stopColor="#bbf7d0" />
                        <stop offset="62%" stopColor="#047857" />
                        <stop offset="82%" stopColor="#16a34a" />
                        <stop offset="100%" stopColor="#022c22" />
                        <animateTransform
                          attributeName="gradientTransform"
                          type="translate"
                          from={`${svgNumber(-dx)} ${svgNumber(-dy)}`}
                          to={`${svgNumber(dx)} ${svgNumber(dy)}`}
                          dur="2.4s"
                          repeatCount="indefinite"
                        />
                      </linearGradient>
                    );
                  })}
                </defs>
                {layout.edges.map((edgeLayout, edgeIndex) => {
                  const source = viewByNodeId.get(edgeLayout.edge.source_node_id);
                  const target = viewByNodeId.get(edgeLayout.edge.target_node_id);
                  const sourceState = source?.state || "waiting";
                  const targetState = target?.state || "waiting";
                  const edgeState = dagRunEdgeState(sourceState, targetState);
                  const gradientId = dagRunEdgeGradientId(caseDetail.case.case_id, edgeLayout.edge.edge_id, edgeIndex);
                  return (
                    <path
                      key={edgeLayout.edge.edge_id}
                      className={edgeState}
                      d={edgeLayout.d}
                      style={edgeState === "running" ? { stroke: `url(#${gradientId})` } : undefined}
                    />
                  );
                })}
              </svg>
              {views.map((view) => (
                <button
                  type="button"
                  key={view.node.node_id}
                  className={`dag-run-node ${view.state} node-${view.node.node_type} ${selectedView?.node.node_id === view.node.node_id ? "active" : ""}`}
                  style={{
                    left: view.x,
                    top: view.y,
                    width: view.width,
                    height: view.height
                  }}
                  onClick={() => setSelectedNodeId(view.node.node_id)}
                >
                  <span className="dag-node-icon">
                    <WorkflowNodeIcon nodeType={view.node.node_type} processorId={String(view.node.config.processor_id || "")} />
                  </span>
                  <strong>{view.node.title}</strong>
                  <em>{stateLabel(view.state)}</em>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState label="还没有 Workflow 节点" />
          )}
        </div>
        <div className="dag-run-action-strip" aria-label="DAG 节点操作">
          <button
            type="button"
            className="dag-action-button danger"
            disabled={!cancelEnabled}
            title={cancelEnabled ? "终止当前任务" : cancelPending ? "正在终止" : "当前任务没有运行或排队"}
            onClick={cancelRun}
          >
            {cancelPending ? <ButtonSpinner /> : <StopIcon />}
            <span>{cancelPending ? "终止中" : "终止"}</span>
          </button>
          <button
            type="button"
            className="dag-action-button"
            disabled={!selectedView || viewerLoadingNodeId === selectedView?.node.node_id}
            onClick={() => {
              if (!selectedView) return;
              void openNodeViewer(selectedView.node.node_id);
            }}
          >
            <ViewResultIcon />
            <span>{viewerLoadingNodeId === selectedView?.node.node_id ? "加载中" : "查看结果"}</span>
          </button>
          {rerunNeedsChoice ? (
            <div className="dag-action-dropdown">
              <button type="button" className="dag-action-button" disabled={rerunDisabled}>
                {actionPending ? <ButtonSpinner /> : <RetryIcon />}
                <span>重试</span>
              </button>
              <div className="dag-action-menu" role="menu">
                {rerunActions.map((action) => (
                  <button type="button" key={action.kind} role="menuitem" disabled={rerunDisabled} onClick={() => rerunSelectedAction(action)}>
                    <span>{workflowRerunActionLabel(action)}</span>
                    <em>{workflowRerunActionDescription(action)}</em>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button type="button" className="dag-action-button" disabled={rerunDisabled} onClick={() => rerunSelectedAction(primaryRerunAction)}>
              {actionPending ? <ButtonSpinner /> : <RetryIcon />}
              <span>{primaryRerunAction ? workflowRerunActionLabel(primaryRerunAction) : "重试"}</span>
            </button>
          )}
          <button
            type="button"
            className={`dag-action-button${breakpointActive ? " active" : ""}`}
            disabled={!breakpointSupported || breakpointMutationPending}
            title={breakpointActive ? "取消这个节点的断点" : "运行到这个节点后暂停并等待继续"}
            onClick={toggleBreakpoint}
          >
            <BreakpointIcon />
            <span>{breakpointActive ? "断点已设" : "设置断点"}</span>
          </button>
          <button
            type="button"
            className="dag-action-button primary"
            disabled={!continueEnabled}
            onClick={continueRun}
          >
            <PlayIcon />
            <span>继续</span>
          </button>
        </div>
        <aside className="dag-node-detail">
          {selectedView ? (
            <>
              <div className="dag-node-detail-head">
                <span>{selectedView.node.node_type}</span>
                <strong>{selectedView.node.title}</strong>
                <em className={selectedView.state}>{stateLabel(selectedView.state)}</em>
              </div>
              <dl>
                <div><dt>Stage</dt><dd>{selectedView.stage ? humanize(selectedView.stage) : "Workflow node"}</dd></div>
                <div><dt>Node ID</dt><dd>{selectedView.node.node_id}</dd></div>
                <div><dt>Runtime</dt><dd>{selectedView.meta}</dd></div>
                {workflowNodeExtraInfoRows({
                  node: selectedView.node,
                  nodeRun: selectedView.run,
                  metadata: selectedView.metadata
                }).map((row) => (
                  <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>
                ))}
                <div><dt>Inputs</dt><dd>{selectedView.node.inputs.map((portItem) => portItem.types.join("/")).join(", ") || "-"}</dd></div>
                <div><dt>Outputs</dt><dd>{selectedView.node.outputs.map((portItem) => portItem.types.join("/")).join(", ") || "-"}</dd></div>
              </dl>
              {detailErrors.map((message) => (
                <ErrorDetail key={message} message={message} />
              ))}
            </>
          ) : (
            <EmptyState label="还没有 Workflow 节点" />
          )}
        </aside>
      </div>
    </section>
  );
}

function nodeViewerKindLabel(kind: string): string {
  if (kind === "element_candidates") return "候选框";
  if (kind === "element_plans") return "元素计划";
  if (kind === "element_analysis") return "Agent 分析";
  if (kind === "asset_packages") return "Assets 表格";
  if (kind === "svg") return "SVG";
  if (kind === "image") return "图片";
  if (kind === "pptx") return "PPTX";
  if (kind === "validation_report") return "校验报告";
  return "文件";
}

function nodeArtifactKindLabel(kind: string): string {
  const labels: Record<string, string> = {
    bbox_overlay: "Overlay",
    asset_packages: "Assets",
    svg: "SVG",
    image: "Image",
    json: "JSON",
    jsonl: "JSONL",
    markdown: "Markdown",
    text: "Text",
    pptx: "PPTX",
    validation_report: "Validation",
    script: "Script",
    sqlite: "SQLite",
    agent_log: "Agent log",
    file: "File"
  };
  return labels[kind] || kind || "File";
}

function nodeArtifactRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    primary: "主产物",
    accepted: "Accepted",
    preview: "预览",
    validation: "校验",
    intermediate: "中间",
    output: "输出",
    script: "脚本",
    log: "日志"
  };
  return labels[role] || role || "输出";
}

function nodeViewerPrimaryArtifact(viewer: WorkflowNodeViewer): WorkflowNodeArtifact | null {
  const artifacts = selectableWorkflowNodeArtifacts(viewer.artifacts || []);
  return (
    artifacts.find((artifact) => artifact.artifact_id === viewer.primary_artifact_id) ||
    artifacts.find((artifact) => artifact.exists && artifact.url && artifact.role !== "log" && artifact.kind !== "agent_log") ||
    artifacts.find((artifact) => artifact.kind === "agent_log") ||
    null
  );
}

function nodeArtifactCanInlinePreview(artifact: WorkflowNodeArtifact): boolean {
  return ["svg", "image", "json", "jsonl", "markdown", "text", "validation_report", "script"].includes(artifact.kind);
}

function workflowNodeArtifactNavigationItems(
  template: WorkflowTemplate | null,
  workflowNodes: WorkflowNodeMetadata[],
  viewer: WorkflowNodeViewer
): NodeArtifactNavigationItem[] {
  const items: NodeArtifactNavigationItem[] = [];
  const seen = new Set<string>();

  if (template) {
    buildWorkflowPreviewLayout(template).nodes.forEach(({ node }) => {
      if (seen.has(node.node_id)) return;
      seen.add(node.node_id);
      items.push({
        node_id: node.node_id,
        label: node.title || node.node_id,
        detail: node.node_type
      });
    });
  }

  if (items.length === 0) {
    workflowNodes
      .slice()
      .sort((a, b) => a.node_id.localeCompare(b.node_id))
      .forEach((node) => {
        if (seen.has(node.node_id)) return;
        seen.add(node.node_id);
        items.push({
          node_id: node.node_id,
          label: node.provider_label || node.node_id,
          detail: node.node_type
        });
      });
  }

  if (!seen.has(viewer.node_id)) {
    items.push({
      node_id: viewer.node_id,
      label: viewer.title || viewer.node_id,
      detail: String(viewer.node_run?.node_type || viewer.kind || "node")
    });
  }

  return items;
}

function WorkflowNodeArtifactWorkspace({
  viewer,
  activeCase,
  workflowTemplateId,
  workflowNodes,
  onBackToBoard,
  onSelectNode
}: {
  viewer: WorkflowNodeViewer;
  activeCase: CaseDetail | null;
  workflowTemplateId: string;
  workflowNodes: WorkflowNodeMetadata[];
  onBackToBoard: () => void;
  onSelectNode: (nodeId: string) => void | Promise<void>;
}) {
  const editorRef = useRef<HTMLElement | null>(null);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [nodeNavLoadingId, setNodeNavLoadingId] = useState("");
  const [nodeNavError, setNodeNavError] = useState("");
  const [zoom, setZoom] = useState(0.72);
  const [selectedElementId, setSelectedElementId] = useState(viewer.elements[0]?.element_id || "");
  const [elementFilter, setElementFilter] = useState<V2ElementFilter>(EMPTY_V2_ELEMENT_FILTER);
  const [selectedArtifactId, setSelectedArtifactId] = useState(() => defaultWorkflowNodeArtifactId(viewer));
  const isAssetPackageViewer = viewer.kind === "asset_packages";
  const artifactItems = selectableWorkflowNodeArtifacts(viewer.artifacts || []);
  const primaryArtifact = nodeViewerPrimaryArtifact(viewer);
  const selectedArtifact =
    artifactItems.find((artifact) => artifact.artifact_id === selectedArtifactId) ||
    primaryArtifact ||
    artifactItems[0] ||
    null;
  const selectedArtifactKind = selectedArtifact?.kind || (isAssetPackageViewer ? "asset_packages" : viewer.available ? "bbox_overlay" : "");
  const usesOverlayArtifact = selectedArtifactKind === "bbox_overlay" || selectedArtifactKind === "asset_packages";
  const assetPackageByElementId = useMemo(() => {
    const items = new Map<string, V2AssetPackage>();
    (viewer.asset_packages || []).forEach((assetPackage) => {
      items.set(assetPackage.element_id, assetPackage);
    });
    return items;
  }, [viewer.asset_packages]);
  const statusFallback = isAssetPackageViewer ? "pending" : viewer.kind;
  const template = templates.find((item) => item.template_id === workflowTemplateId) || templates.find((item) => item.template_id === "default_drawai_dag") || null;
  const nodeNavItems = useMemo(
    () => workflowNodeArtifactNavigationItems(template, workflowNodes, viewer),
    [template, workflowNodes, viewer]
  );
  const selectedNodeIndex = nodeNavItems.findIndex((item) => item.node_id === viewer.node_id);
  const previousNode = selectedNodeIndex > 0 ? nodeNavItems[selectedNodeIndex - 1] : null;
  const nextNode = selectedNodeIndex >= 0 && selectedNodeIndex < nodeNavItems.length - 1 ? nodeNavItems[selectedNodeIndex + 1] : null;
  const filteredElements = useMemo(
    () => filterV2Elements(viewer.elements, elementFilter, isAssetPackageViewer ? assetPackageByElementId : null, statusFallback),
    [viewer.elements, elementFilter, isAssetPackageViewer, assetPackageByElementId, statusFallback]
  );
  const viewerRunPackage = useMemo<V2RunPackage | null>(() => {
    if (!isAssetPackageViewer) return null;
    return {
      schema: "drawai.workflow_node_asset_packages.viewer.v1",
      run_id: viewer.case_id,
      root: viewer.workdir,
      source_image: viewer.source_image.relative_path,
      canvas: {},
      created_at: "",
      metadata: {
        node_id: viewer.node_id,
        attempt_id: viewer.attempt_id,
        source_path: viewer.source_path || ""
      },
      elements: viewer.elements,
      asset_packages: viewer.asset_packages || []
    };
  }, [isAssetPackageViewer, viewer]);
  const fileLinks = viewer.files.filter((file) => file.exists && file.url);
  const agentLogs = viewer.agent_logs || {
    files: [],
    trace_events: [],
    session_summary: {},
    session_events: [],
    runtime_log_tail: []
  };
  const agentLogLinks = agentLogs.files.filter((file) => file.exists && file.url);
  const sessionLogItems = agentLogs.session_events
    .map((item) => ({ source: "session", item }))
    .filter(agentLogEntryVisible);
  const summaryLogItem = agentLogSummaryItem(agentLogs.session_summary);
  const fallbackLogItems = [
    ...agentLogs.trace_events.map((item) => ({ source: "trace", item })),
    ...agentLogs.runtime_log_tail.map((item) => ({ source: "runtime", item }))
  ].filter(agentLogEntryVisible);
  const agentLogItems = (
    sessionLogItems.length > 0
      ? sessionLogItems
      : summaryLogItem
        ? [summaryLogItem]
        : fallbackLogItems
  );
  const agentLogCount = agentLogItems.length;

  const changeZoom = useCallback((delta: number) => {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 0.25, 2.5));
  }, []);

  useEffect(() => {
    let canceled = false;
    listWorkflowTemplates()
      .then((response) => {
        if (canceled) return;
        setTemplates(response.templates);
      })
      .catch((err) => {
        if (canceled) return;
        setNodeNavError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      canceled = true;
    };
  }, [workflowTemplateId]);

  useEffect(() => {
    setZoom(0.72);
    setSelectedElementId(viewer.elements[0]?.element_id || "");
    setElementFilter(EMPTY_V2_ELEMENT_FILTER);
    setSelectedArtifactId(defaultWorkflowNodeArtifactId(viewer));
    setNodeNavLoadingId("");
  }, [viewer.case_id, viewer.node_id, viewer.attempt_id, viewer.source_path, viewer.primary_artifact_id]);

  async function selectWorkflowNode(nodeId: string) {
    if (!nodeId || nodeId === viewer.node_id || nodeNavLoadingId) return;
    setNodeNavLoadingId(nodeId);
    setNodeNavError("");
    try {
      await onSelectNode(nodeId);
    } catch (err) {
      setNodeNavError(err instanceof Error ? err.message : String(err));
    } finally {
      setNodeNavLoadingId((current) => (current === nodeId ? "" : current));
    }
  }

  useEffect(() => {
    if (!filteredElements.length) return;
    if (!filteredElements.some((element) => element.element_id === selectedElementId)) {
      setSelectedElementId(filteredElements[0].element_id);
    }
  }, [filteredElements, selectedElementId]);

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;

    function handleWheel(event: globalThis.WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      if (event.target instanceof Element && event.target.closest(".canvas-stage")) {
        changeZoom(event.deltaY < 0 ? 0.03 : -0.03);
      }
    }

    root.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    return () => root.removeEventListener("wheel", handleWheel, { capture: true });
  }, [changeZoom]);

  const topbarTarget = typeof document !== "undefined" ? document.getElementById("drawai-view-controls") : null;
  const topbarPortal = topbarTarget
    ? createPortal(
        <div className="editor-banner-controls node-artifact-banner-controls">
          <button className="home-button" title="返回任务" aria-label="返回任务" onClick={onBackToBoard}>
            <HomeIcon />
          </button>
          <div className="node-artifact-node-nav" aria-label="DAG 节点切换">
            <button
              type="button"
              className="node-artifact-nav-button"
              aria-label="上一个节点"
              title={previousNode ? `上一个：${previousNode.label}` : "已经是第一个节点"}
              disabled={!previousNode || Boolean(nodeNavLoadingId)}
              onClick={() => previousNode && void selectWorkflowNode(previousNode.node_id)}
            >
              ‹
            </button>
            <select
              value={viewer.node_id}
              aria-label="选择 DAG 节点"
              disabled={Boolean(nodeNavLoadingId)}
              onChange={(event) => void selectWorkflowNode(event.target.value)}
            >
              {nodeNavItems.map((item) => (
                <option key={item.node_id} value={item.node_id}>
                  {item.label} · {item.node_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="node-artifact-nav-button"
              aria-label="下一个节点"
              title={nextNode ? `下一个：${nextNode.label}` : "已经是最后一个节点"}
              disabled={!nextNode || Boolean(nodeNavLoadingId)}
              onClick={() => nextNode && void selectWorkflowNode(nextNode.node_id)}
            >
              ›
            </button>
          </div>
          {artifactItems.length > 1 && (
            <div className="node-artifact-output-switch" role="tablist" aria-label="节点产物">
              {artifactItems.map((artifact) => (
                <button
                  key={artifact.artifact_id}
                  type="button"
                  role="tab"
                  aria-selected={selectedArtifact?.artifact_id === artifact.artifact_id}
                  className={selectedArtifact?.artifact_id === artifact.artifact_id ? "active" : ""}
                  title={`${nodeArtifactKindLabel(artifact.kind)} · ${artifact.label}`}
                  onClick={() => setSelectedArtifactId(artifact.artifact_id)}
                >
                  <span>{nodeArtifactKindLabel(artifact.kind)}</span>
                  <strong>{artifact.label}</strong>
                </button>
              ))}
            </div>
          )}
          <div className="editor-toolbar">
            {selectedArtifact?.kind === "agent_log" ? (
              <div className="toolbar-note">{agentLogCount} 条事件 · {agentLogLinks.length} 个日志文件</div>
            ) : usesOverlayArtifact ? (
              <V2ElementFilterControls
                elements={viewer.elements}
                filter={elementFilter}
                onChange={setElementFilter}
                packageByElementId={isAssetPackageViewer ? assetPackageByElementId : null}
                statusFallback={statusFallback}
                showStatus={isAssetPackageViewer}
              />
            ) : nodeNavError ? (
              <div className="toolbar-note is-error">{nodeNavError}</div>
            ) : (
              <div className="toolbar-note">
                {selectedArtifact ? `${nodeArtifactKindLabel(selectedArtifact.kind)} · ${selectedArtifact.label}` : "暂无产物"}
              </div>
            )}
          </div>
          <div className="editor-actions">
            {usesOverlayArtifact && !isAssetPackageViewer && (
              <div className="tool-group">
                <button className="icon-button" title="缩小" onClick={() => changeZoom(-0.1)}>−</button>
                <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                <button className="icon-button" title="放大" onClick={() => changeZoom(0.1)}>+</button>
              </div>
            )}
          </div>
        </div>,
        topbarTarget
      )
    : null;

  return (
    <>
      {topbarPortal}
      <main ref={editorRef} className={`editor-workspace v2-assets-workspace node-artifact-workspace is-${selectedArtifact?.kind || "empty"}`}>
        {selectedArtifact?.kind === "agent_log" ? (
          <NodeAgentLogWorkspace
            agentLogItems={agentLogItems}
            agentLogLinks={agentLogLinks}
            viewer={viewer}
          />
        ) : (
          <>
            <div className="asset-stage v2-assets-stage" data-asset-view="extraction">
              <NodeArtifactOutputWorkspace
                activeCase={activeCase}
                filteredElements={filteredElements}
                selectedArtifact={selectedArtifact}
                selectedElementId={selectedElementId}
                viewer={viewer}
                viewerRunPackage={viewerRunPackage}
                zoom={zoom}
                elementFilter={elementFilter}
                statusFallback={statusFallback}
                onSelectElement={setSelectedElementId}
              />
            </div>
            <div className="node-artifact-file-strip" aria-label="节点产物文件">
              <span>来源：{viewer.source_path || viewer.source_image.relative_path || "-"}</span>
              <span>工作目录：{viewer.workdir || "-"}</span>
              {artifactItems.filter((artifact) => artifact.url).slice(0, 8).map((artifact) => (
                <a key={artifact.artifact_id} href={artifact.url} target="_blank" rel="noreferrer">
                  {artifact.label}
                </a>
              ))}
              {artifactItems.length === 0 && fileLinks.slice(0, 5).map((file) => (
                <a key={file.relative_path} href={file.url} target="_blank" rel="noreferrer">
                  {file.label}
                </a>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}

function NodeArtifactOutputWorkspace({
  activeCase,
  filteredElements,
  selectedArtifact,
  selectedElementId,
  viewer,
  viewerRunPackage,
  zoom,
  elementFilter,
  statusFallback,
  onSelectElement
}: {
  activeCase: CaseDetail | null;
  filteredElements: V2ElementPlan[];
  selectedArtifact: WorkflowNodeArtifact | null;
  selectedElementId: string;
  viewer: WorkflowNodeViewer;
  viewerRunPackage: V2RunPackage | null;
  zoom: number;
  elementFilter: V2ElementFilter;
  statusFallback: string;
  onSelectElement: (elementId: string) => void;
}) {
  const isAssetPackageArtifact = selectedArtifact?.kind === "asset_packages" || viewer.kind === "asset_packages";
  const isOverlayArtifact = selectedArtifact?.kind === "bbox_overlay" || (!selectedArtifact && viewer.available);

  return (
    <div className="node-artifact-browser">
      <section className="node-artifact-preview" aria-label="节点产物预览">
        {isAssetPackageArtifact ? (
          <section className="v2-assets-processing-stage node-artifact-asset-packages">
            <V2AssetPackagePanel
              activeCase={activeCase}
              runPackage={viewerRunPackage}
              elements={filteredElements}
              totalElementCount={viewer.elements.length}
              selectedElementId={selectedElementId}
              selectedAssetPackage={null}
              loadingElementId=""
              packageError=""
              actionPending=""
              readOnly
              onSelectElement={onSelectElement}
              onProcessAsset={() => undefined}
              onSetActiveResult={() => undefined}
            />
          </section>
        ) : isOverlayArtifact && viewer.available && viewer.source_image.url ? (
          <V2AssetCanvas
            activeCase={activeCase}
            runPackage={null}
            elements={viewer.elements}
            selectedElementId={selectedElementId}
            selectedAssetPackage={null}
            figureUrl={viewer.source_image.url}
            zoom={zoom}
            filter={elementFilter}
            statusFallback={statusFallback}
            onSelectElement={onSelectElement}
          />
        ) : selectedArtifact ? (
          <NodeArtifactFilePreview artifact={selectedArtifact} />
        ) : (
          <section className="canvas-layout v2-assets-layout node-artifact-empty">
            <div className="canvas-stage v2-assets-canvas">
              <EmptyState label={viewer.message || "这个节点没有可视化产物"} />
            </div>
          </section>
        )}
      </section>
    </div>
  );
}

function NodeArtifactFilePreview({ artifact }: { artifact: WorkflowNodeArtifact }) {
  if (artifact.kind === "image") {
    return (
      <div className="node-artifact-file-preview is-image">
        <img src={artifact.url} alt={artifact.label} />
      </div>
    );
  }

  if (artifact.kind === "svg") {
    return (
      <div className="node-artifact-file-preview is-svg">
        <iframe title={artifact.label} src={artifact.url} sandbox="allow-same-origin" />
      </div>
    );
  }

  if (nodeArtifactCanInlinePreview(artifact)) {
    return (
      <div className="node-artifact-file-preview is-document">
        <iframe title={artifact.label} src={artifact.url} sandbox="allow-same-origin" />
      </div>
    );
  }

  return (
    <div className="node-artifact-download-panel">
      <strong>{artifact.label}</strong>
      <span>
        {nodeArtifactKindLabel(artifact.kind)} · {nodeArtifactRoleLabel(artifact.role)} · {formatBytes(artifact.size_bytes)}
      </span>
      <a href={artifact.url} target="_blank" rel="noreferrer">
        打开文件
      </a>
    </div>
  );
}

function NodeAgentLogWorkspace({
  agentLogItems,
  agentLogLinks,
  viewer
}: {
  agentLogItems: AgentLogEntry[];
  agentLogLinks: CaseProgressFile[];
  viewer: WorkflowNodeViewer;
}) {
  const displayItems = agentLogItems.map((entry, index) => buildAgentLogDisplayItem(entry, index));
  const stats = agentLogStats(displayItems);

  return (
    <section className="node-agent-log-workspace" aria-label="Agent 执行日志">
      <header className="node-agent-log-workspace-head">
        <div>
          <strong>Agent log</strong>
          <span>{viewer.node_id} · {viewer.attempt_id ? `run ${viewer.attempt_id}` : "not run"} · {stats.total} 条事件</span>
          <div className="node-agent-log-summary-chips" aria-label="Agent 日志摘要">
            <span>{stats.toolCalls} 次工具</span>
            <span>{stats.finalResponses} 条最终响应</span>
            {stats.errors > 0 && <span className="is-error">{stats.errors} 个错误</span>}
          </div>
        </div>
        <div className="node-agent-log-links" aria-label="Agent 日志文件">
          {agentLogLinks.slice(0, 8).map((file) => (
            <a key={file.relative_path} href={file.url} target="_blank" rel="noreferrer">
              {file.label}
            </a>
          ))}
        </div>
      </header>
      <div className="node-agent-log-timeline" aria-label="Agent 日志时间线">
        {displayItems.length > 0 ? (
          displayItems.map((entry, index) => (
            <article key={`${entry.source}-${index}`} className={`node-agent-log-event is-${entry.tone}`}>
              <div className="node-agent-log-dot" aria-hidden="true" />
              <div className="node-agent-log-card">
                <div className="node-agent-log-card-head">
                  <span className="node-agent-log-badge">{entry.sourceLabel}</span>
                  <strong>{entry.title}</strong>
                  <em>{entry.kind}</em>
                </div>
                <p>{entry.detail}</p>
                {entry.meta.length > 0 && (
                  <dl className="node-agent-log-meta">
                    {entry.meta.slice(0, 6).map((metaItem) => (
                      <div key={`${metaItem.label}:${metaItem.value}`}>
                        <dt>{metaItem.label}</dt>
                        <dd>{metaItem.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <details className="node-agent-log-raw">
                  <summary>Raw JSON</summary>
                  <pre>{entry.rawText}</pre>
                </details>
              </div>
            </article>
          ))
        ) : (
          <div className="node-agent-log-empty">日志文件已生成，等待事件写入。</div>
        )}
      </div>
    </section>
  );
}

function V2AssetPackagePanel({
  activeCase,
  runPackage,
  elements,
  totalElementCount,
  selectedElementId,
  selectedAssetPackage,
  loadingElementId,
  packageError,
  actionPending,
  readOnly = false,
  onSelectElement,
  onProcessAsset,
  onSetActiveResult
}: {
  activeCase: CaseDetail | null;
  runPackage: V2RunPackage | null;
  elements: V2ElementPlan[];
  totalElementCount: number;
  selectedElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  loadingElementId: string;
  packageError: string;
  actionPending: string;
  readOnly?: boolean;
  onSelectElement: (elementId: string) => void;
  onProcessAsset: (processor: V2ProcessorType, elementId?: string) => void;
  onSetActiveResult: (resultId: string) => void;
}) {
  const selectedElement = elements.find((element) => element.element_id === selectedElementId) || null;
  const packageByElementId = useMemo(() => {
    const items = new Map<string, V2AssetPackage>();
    (runPackage?.asset_packages || []).forEach((assetPackage) => {
      items.set(assetPackage.element_id, assetPackage);
    });
    if (selectedAssetPackage) {
      items.set(selectedAssetPackage.element_id, selectedAssetPackage);
    }
    return items;
  }, [runPackage, selectedAssetPackage]);
  const selectedPackage = selectedElement ? packageByElementId.get(selectedElement.element_id) || null : null;
  const packageStatus = selectedPackage?.status || "pending";
  const packageStatusClass = v2AssetStatusClass(packageStatus);
  const activeResultId = selectedPackage?.active_result?.result_id || "";
  const activeResultUrl = v2AssetResultUrl(activeCase, selectedPackage?.active_result || null);
  const processedCount = elements.filter((element) => packageByElementId.get(element.element_id)?.status === "ok").length;
  const pendingCount = elements.filter((element) => {
    const status = packageByElementId.get(element.element_id)?.status || "pending";
    return status === "pending" || status === "running";
  }).length;
  const canProcess = Boolean(selectedElement && !actionPending && !readOnly);
  const activeProcessAction = (elementId: string, processor: V2ProcessorType) => actionPending === `process:${elementId}:${processor}`;
  const activeAction = (prefix: string) => actionPending.startsWith(prefix);

  return (
    <section className="v2-package-panel">
      <header className="v2-package-head">
        <div>
          <span>Assets 处理</span>
          <strong>{elements.length}/{totalElementCount} 个元素 · {processedCount} 已处理 · {pendingCount} 待处理</strong>
        </div>
      </header>

      {packageError && <ErrorDetail message={packageError} />}

      <div className="v2-asset-table-wrap" aria-label="v2 assets 表格">
        {elements.length > 0 ? (
          <table className="v2-asset-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>类型</th>
                <th>处理</th>
                <th>状态</th>
                <th>结果</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {elements.map((element) => {
                const assetPackage = packageByElementId.get(element.element_id) || null;
                const status = assetPackage?.status || "pending";
                const plannedProcessor = v2PlannedProcessor(element);
                const activeResult = assetPackage?.active_result || null;
                const rowPending = plannedProcessor ? activeProcessAction(element.element_id, plannedProcessor) : false;
                const rowSelected = element.element_id === selectedElementId;
                const rowLoading = loadingElementId === element.element_id;
                return (
                  <tr
                    key={element.element_id}
                    className={rowSelected ? "active" : ""}
                    onClick={() => onSelectElement(element.element_id)}
                  >
                    <td>
                      <strong>{element.element_id}</strong>
                      <span>{bboxText(element.bbox)}</span>
                    </td>
                    <td>{humanize(element.element_type)}</td>
                    <td>{humanize(element.processing_intent.processing_type)}</td>
                    <td>
                      <span className={`v2-asset-status-pill ${v2AssetStatusClass(status)}`}>{rowLoading ? "加载中" : humanize(status)}</span>
                    </td>
                    <td>
                      <span>{activeResult ? v2ResultLabel(activeResult) : "未生成"}</span>
                    </td>
                    <td>
                      {readOnly ? (
                        <button type="button" disabled title="节点产物查看为只读模式">
                          只读
                        </button>
                      ) : plannedProcessor ? (
                        <button
                          type="button"
                          className={rowPending ? "running" : ""}
                          disabled={Boolean(actionPending)}
                          onClick={(event) => {
                            event.stopPropagation();
                            onProcessAsset(plannedProcessor, element.element_id);
                          }}
                        >
                          {rowPending && <ButtonSpinner />}
                          处理
                        </button>
                      ) : element.processing_intent.processing_type === "no_process" ? (
                        <button type="button" disabled title="非物化元素，不需要单独处理">
                          不处理
                        </button>
                      ) : element.processing_intent.processing_type === "chart_rebuild_reserved" ? (
                        <button type="button" disabled title="图表 Agent 接口已预留，当前版本不执行">
                          预留
                        </button>
                      ) : (
                        <button type="button" disabled>
                          自绘
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState label={totalElementCount > 0 ? "筛选后没有 v2 元素" : "还没有 v2 元素"} />
        )}
      </div>

      <div className="v2-asset-drawer">
        {selectedElement ? (
          <>
            <div className="v2-asset-summary">
              <div>
                <span>类型</span>
                <strong>{humanize(selectedElement.element_type)}</strong>
              </div>
              <div>
                <span>XYWH</span>
                <strong>{bboxText(selectedElement.bbox)}</strong>
              </div>
              <div>
                <span>处理</span>
                <strong>{humanize(selectedElement.processing_intent.processing_type)}</strong>
              </div>
              <div className={packageStatusClass}>
                <span>状态</span>
                <strong>{humanize(packageStatus)}</strong>
              </div>
            </div>
            <div className={activeResultUrl ? "v2-result-preview" : "v2-result-preview is-empty"}>
              {activeResultUrl ? (
                <a href={activeResultUrl} target="_blank" rel="noreferrer">
                  <img src={activeResultUrl} alt="" />
                </a>
              ) : (
                <span>还没有 active result</span>
              )}
            </div>
            <div className="v2-asset-intent">
              <span>{selectedElement.processing_intent.object_type}</span>
              <code>{compactJson(selectedElement.processing_intent.parameters)}</code>
            </div>

            {!readOnly && (
              <div className="v2-processor-toolbar" aria-label="v2 资产处理器">
                {V2_PROCESSABLE_PROCESSORS.map((processor) => (
                  <button
                    type="button"
                    key={processor}
                    disabled={!canProcess || activeAction("process:")}
                    onClick={() => onProcessAsset(processor, selectedElement.element_id)}
                  >
                    {activeProcessAction(selectedElement.element_id, processor) && <ButtonSpinner />}
                    {v2ProcessorLabel(processor)}
                  </button>
                ))}
                <button type="button" className="asset-status-unsupported" disabled title="图表 Agent 接口已预留，当前版本不执行">
                  Chart Agent
                </button>
              </div>
            )}

            {selectedPackage?.failure && (
              <ErrorDetail message={selectedPackage.failure} className="asset-status-failed" />
            )}

            <div className="v2-result-list">
              <div className="v2-subhead">
                <span>处理结果</span>
                <strong>{activeResultId || "未设置"}</strong>
              </div>
              {(selectedPackage?.all_results || []).map((result) => {
                const resultUrl = v2AssetResultUrl(activeCase, result);
                return (
                  <div className="v2-result-row" key={result.result_id}>
                    <div>
                      <strong>{result.result_id}</strong>
                      <span>{humanize(result.processor_type)} · {humanize(result.kind)}{result.path ? ` · ${result.path}` : ""}</span>
                    </div>
                    <div className="v2-result-actions">
                      {resultUrl && <a href={resultUrl} target="_blank" rel="noreferrer">查看</a>}
                      {result.result_id === activeResultId ? (
                        <em>Active</em>
                      ) : readOnly ? (
                        <em>只读</em>
                      ) : (
                        <button type="button" disabled={Boolean(actionPending)} onClick={() => onSetActiveResult(result.result_id)}>
                          {actionPending === `active:${result.result_id}` && <ButtonSpinner />}
                          设为 Active
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {(!selectedPackage || selectedPackage.all_results.length === 0) && <EmptyState label="还没有处理结果" />}
            </div>

            <div className="v2-processor-history">
              <div className="v2-subhead">
                <span>处理历史</span>
                <strong>{selectedPackage?.processor_runs.length || 0}</strong>
              </div>
              {(selectedPackage?.processor_runs || []).slice().reverse().map((run, index) => (
                <div className="v2-history-row" key={`${run.processor_type}-${run.started_at}-${index}`}>
                  <div>
                    <strong>{humanize(run.processor_type)}</strong>
                    <span>{durationText(run.started_at, run.ended_at)}</span>
                  </div>
                  <em className={run.status === "failed" ? "asset-status-failed" : run.status === "unsupported" ? "asset-status-unsupported" : ""}>
                    {humanize(run.status)}
                  </em>
                </div>
              ))}
              {(!selectedPackage || selectedPackage.processor_runs.length === 0) && <EmptyState label="还没有处理历史" />}
            </div>
          </>
        ) : (
          <EmptyState label="选择一个 v2 元素" />
        )}
      </div>
    </section>
  );
}

function V2AssetsWorkspace({
  activeCase,
  runPackage,
  elements,
  selectedElementId,
  selectedAssetPackage,
  packageError,
  loadingElementId,
  actionPending,
  figureUrl,
  runInProgress,
  onBackToBoard,
  onSelectElement,
  onProcessAsset,
  onSetActiveResult,
  onRun
}: {
  activeCase: CaseDetail | null;
  runPackage: V2RunPackage | null;
  elements: V2ElementPlan[];
  selectedElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  packageError: string;
  loadingElementId: string;
  actionPending: string;
  figureUrl: string;
  runInProgress: boolean;
  onBackToBoard: () => void;
  onSelectElement: (elementId: string) => void;
  onProcessAsset: (processor: V2ProcessorType, elementId?: string) => void;
  onSetActiveResult: (resultId: string) => void;
  onRun: () => void;
}) {
  const editorRef = useRef<HTMLElement | null>(null);
  const [zoom, setZoom] = useState(0.72);
  const [assetView, setAssetView] = useState<AssetEditorView>("extraction");
  const [elementFilter, setElementFilter] = useState<V2ElementFilter>(EMPTY_V2_ELEMENT_FILTER);
  const runPending = runInProgress || actionPending === "compose";
  const canRun = Boolean(runPackage && !runPending && !actionPending && !hasBlockingAssetPackage(runPackage));
  const packageByElementId = useMemo(() => {
    const items = new Map<string, V2AssetPackage>();
    (runPackage?.asset_packages || []).forEach((assetPackage) => {
      items.set(assetPackage.element_id, assetPackage);
    });
    if (selectedAssetPackage) {
      items.set(selectedAssetPackage.element_id, selectedAssetPackage);
    }
    return items;
  }, [runPackage, selectedAssetPackage]);
  const filteredElements = useMemo(
    () => filterV2Elements(elements, elementFilter, packageByElementId, "pending"),
    [elements, elementFilter, packageByElementId]
  );

  const changeZoom = useCallback((delta: number) => {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 0.25, 2.5));
  }, []);

  useEffect(() => {
    if (!filteredElements.length) return;
    if (!filteredElements.some((element) => element.element_id === selectedElementId)) {
      onSelectElement(filteredElements[0].element_id);
    }
  }, [filteredElements, selectedElementId, onSelectElement]);

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;

    function handleWheel(event: globalThis.WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      if (event.target instanceof Element && event.target.closest(".canvas-stage")) {
        changeZoom(event.deltaY < 0 ? 0.03 : -0.03);
      }
    }

    root.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    return () => root.removeEventListener("wheel", handleWheel, { capture: true });
  }, [changeZoom]);

  const topbarTarget = typeof document !== "undefined" ? document.getElementById("drawai-view-controls") : null;
  const topbarPortal = topbarTarget
    ? createPortal(
        <div className="editor-banner-controls assets-banner-controls">
          <button className="home-button" title="返回任务" aria-label="返回任务" onClick={onBackToBoard}>
            <HomeIcon />
          </button>
          <div className="editor-title">
            <div>
              <strong>{activeCase?.case.name || "未选择图片"}</strong>
              <span>{humanize(activeCase?.case.status || "idle")} · {humanize(activeCase?.case.stage || "select a case")} · {filteredElements.length}/{elements.length} 框</span>
            </div>
          </div>
          <div className={`asset-type-switch is-${assetView}`} role="tablist" aria-label="v2 assets 查看模式">
            <span className="asset-type-switch__thumb" aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={assetView === "extraction"}
              className={assetView === "extraction" ? "active" : ""}
              onClick={() => setAssetView("extraction")}
            >
              <span className="asset-type-switch__index">1</span>
              提取
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={assetView === "processing"}
              className={assetView === "processing" ? "active" : ""}
              onClick={() => setAssetView("processing")}
            >
              <span className="asset-type-switch__index">2</span>
              处理
            </button>
          </div>
          <div className="editor-toolbar">
            {assetView === "extraction" ? (
              <>
                <V2ElementFilterControls
                  elements={elements}
                  filter={elementFilter}
                  onChange={setElementFilter}
                  packageByElementId={packageByElementId}
                  statusFallback="pending"
                />
                <div className="tool-group">
                  <button className="icon-button" title="缩小" onClick={() => changeZoom(-0.1)}>−</button>
                  <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                  <button className="icon-button" title="放大" onClick={() => changeZoom(0.1)}>+</button>
                </div>
              </>
            ) : (
              <>
                <V2ElementFilterControls
                  elements={elements}
                  filter={elementFilter}
                  onChange={setElementFilter}
                  packageByElementId={packageByElementId}
                  statusFallback="pending"
                />
                <div className="toolbar-note">查看处理结果并切换 active result</div>
              </>
            )}
          </div>
          <div className="editor-actions">
            <button
              type="button"
              className={runPending ? "primary run-button running" : "primary run-button"}
              disabled={!canRun}
              onClick={onRun}
            >
              {runPending && <ButtonSpinner />}
              {runPending ? "运行中" : "运行"}
            </button>
          </div>
        </div>,
        topbarTarget
      )
    : null;

  return (
    <>
      {topbarPortal}
      <main ref={editorRef} className="editor-workspace v2-assets-workspace">
        <div className="asset-stage v2-assets-stage" key={assetView} data-asset-view={assetView}>
          {assetView === "extraction" ? (
            <V2AssetCanvas
              activeCase={activeCase}
              runPackage={runPackage}
              elements={elements}
              selectedElementId={selectedElementId}
              selectedAssetPackage={selectedAssetPackage}
              figureUrl={figureUrl}
              zoom={zoom}
              filter={elementFilter}
              statusFallback="pending"
              onSelectElement={onSelectElement}
            />
          ) : (
            <section className="v2-assets-processing-stage">
              <V2AssetPackagePanel
                activeCase={activeCase}
                runPackage={runPackage}
                elements={filteredElements}
                totalElementCount={elements.length}
                selectedElementId={selectedElementId}
                selectedAssetPackage={selectedAssetPackage}
                loadingElementId={loadingElementId}
                packageError={packageError}
                actionPending={actionPending}
                onSelectElement={onSelectElement}
                onProcessAsset={onProcessAsset}
                onSetActiveResult={onSetActiveResult}
              />
            </section>
          )}
        </div>
      </main>
    </>
  );
}

function V2ElementFilterControls({
  elements,
  filter,
  onChange,
  packageByElementId,
  statusFallback,
  showStatus = true
}: {
  elements: V2ElementPlan[];
  filter: V2ElementFilter;
  onChange: (filter: V2ElementFilter) => void;
  packageByElementId: Map<string, V2AssetPackage> | null;
  statusFallback: string;
  showStatus?: boolean;
}) {
  const [openDropdown, setOpenDropdown] = useState<V2FilterDropdownId | null>(null);
  const elementTypeOptions = useMemo(
    () => uniqueSorted(elements.map((element) => element.element_type).filter(Boolean)),
    [elements]
  );
  const processingOptions = useMemo(
    () => uniqueSorted(elements.map((element) => element.processing_intent.processing_type).filter(Boolean)),
    [elements]
  );
  const statusOptions = useMemo(
    () => showStatus
      ? uniqueSorted(elements.map((element) => v2ElementFilterStatus(element, packageByElementId, statusFallback)).filter(Boolean))
      : [],
    [elements, packageByElementId, statusFallback, showStatus]
  );
  const active = Boolean(filter.query || filter.elementTypes !== null || filter.processingTypes !== null || filter.statuses !== null);

  useEffect(() => {
    if (!openDropdown) return;
    function closeDropdown() {
      setOpenDropdown(null);
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") closeDropdown();
    }
    window.addEventListener("pointerdown", closeDropdown);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeDropdown);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [openDropdown]);

  function update(patch: Partial<V2ElementFilter>) {
    onChange({ ...filter, ...patch });
  }

  function toggleElementType(value: string) {
    update({ elementTypes: toggleMultiFilterValue(filter.elementTypes, value, elementTypeOptions) });
  }

  function toggleProcessingType(value: string) {
    update({ processingTypes: toggleMultiFilterValue(filter.processingTypes, value, processingOptions) });
  }

  function toggleStatus(value: string) {
    update({ statuses: toggleMultiFilterValue(filter.statuses, value, statusOptions) });
  }

  return (
    <div
      className="element-filter-bar"
      aria-label="筛选框"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <input
        type="search"
        value={filter.query}
        onChange={(event) => update({ query: event.target.value })}
        placeholder="筛选框"
      />
      <MultiFilterDropdown
        id="elementTypes"
        label="类型"
        options={elementTypeOptions}
        selected={filter.elementTypes}
        open={openDropdown === "elementTypes"}
        onOpenChange={(open) => setOpenDropdown(open ? "elementTypes" : null)}
        onToggle={toggleElementType}
      />
      <MultiFilterDropdown
        id="processingTypes"
        label="处理"
        options={processingOptions}
        selected={filter.processingTypes}
        open={openDropdown === "processingTypes"}
        onOpenChange={(open) => setOpenDropdown(open ? "processingTypes" : null)}
        onToggle={toggleProcessingType}
      />
      {showStatus && (
        <MultiFilterDropdown
          id="statuses"
          label="状态"
          options={statusOptions}
          selected={filter.statuses}
          open={openDropdown === "statuses"}
          onOpenChange={(open) => setOpenDropdown(open ? "statuses" : null)}
          onToggle={toggleStatus}
        />
      )}
      {active && (
        <button type="button" className="element-filter-clear" onClick={() => onChange(EMPTY_V2_ELEMENT_FILTER)}>
          清除
        </button>
      )}
    </div>
  );
}

function MultiFilterDropdown({
  id,
  label,
  options,
  selected,
  open,
  onOpenChange,
  onToggle
}: {
  id: V2FilterDropdownId;
  label: string;
  options: string[];
  selected: string[] | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggle: (value: string) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number; minWidth: number } | null>(null);

  function updateMenuPosition() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = Math.max(168, rect.width);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setMenuPosition({
      left,
      top: rect.bottom + 6,
      minWidth: menuWidth
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, options.length]);

  if (options.length === 0) return null;
  const menu = open && menuPosition && typeof document !== "undefined"
    ? createPortal(
        <div
          className="element-filter-menu"
          data-filter-id={id}
          role="menu"
          aria-label={label}
          style={{ left: `${menuPosition.left}px`, top: `${menuPosition.top}px`, minWidth: `${menuPosition.minWidth}px` }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {options.map((value) => {
            const checked = multiFilterValueSelected(selected, value);
            return (
              <label
                key={value}
                className={checked ? "active" : ""}
                role="menuitemcheckbox"
                aria-checked={checked}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => {
                    event.stopPropagation();
                    onToggle(value);
                  }}
                />
                {humanize(value)}
              </label>
            );
          })}
        </div>,
        document.body
      )
    : null;
  return (
    <div className={open ? "element-filter-select open" : "element-filter-select"} data-filter-id={id}>
      <button
        ref={triggerRef}
        type="button"
        className="element-filter-trigger"
        aria-label={`${label}筛选`}
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const nextOpen = !open;
          if (nextOpen) updateMenuPosition();
          onOpenChange(nextOpen);
        }}
      >
        <span>{label}</span>
        <strong>{multiFilterSummary(selected, options)}</strong>
      </button>
      {menu}
    </div>
  );
}

function V2AssetCanvas({
  activeCase,
  runPackage,
  elements,
  selectedElementId,
  selectedAssetPackage,
  figureUrl,
  zoom,
  filter = EMPTY_V2_ELEMENT_FILTER,
  statusFallback = "pending",
  onSelectElement
}: {
  activeCase: CaseDetail | null;
  runPackage: V2RunPackage | null;
  elements: V2ElementPlan[];
  selectedElementId: string;
  selectedAssetPackage: V2AssetPackage | null;
  figureUrl: string;
  zoom: number;
  filter?: V2ElementFilter;
  statusFallback?: string;
  onSelectElement: (elementId: string) => void;
}) {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState({ width: 1, height: 1 });
  const [hoveredElementId, setHoveredElementId] = useState("");
  const selectedElement = elements.find((element) => element.element_id === selectedElementId) || null;
  const canvasWidth = naturalSize.width > 1 ? Math.max(320, Math.round(naturalSize.width * zoom)) : undefined;
  const currentElementIds = useMemo(() => new Set(elements.map((element) => element.element_id)), [elements]);
  const sourceElements = (runPackage?.source_elements || []).filter((element) => !currentElementIds.has(element.element_id));
  const packageByElementId = useMemo(() => {
    const items = new Map<string, V2AssetPackage>();
    (runPackage?.asset_packages || []).forEach((assetPackage) => {
      items.set(assetPackage.element_id, assetPackage);
    });
    if (selectedAssetPackage) {
      items.set(selectedAssetPackage.element_id, selectedAssetPackage);
    }
    return items;
  }, [runPackage, selectedAssetPackage]);
  const visibleElements = [
    ...sourceElements.map((element, originalIndex) => ({ element, originalIndex, area: v2BBoxArea(element.bbox), sourceOnly: true })),
    ...elements.map((element, originalIndex) => ({ element, originalIndex: sourceElements.length + originalIndex, area: v2BBoxArea(element.bbox), sourceOnly: false }))
  ]
    .filter(({ element, sourceOnly }) => v2ElementMatchesFilter(element, filter, packageByElementId, sourceOnly ? "source" : statusFallback))
    .sort((left, right) => right.area - left.area || left.originalIndex - right.originalIndex);
  const hoveredElement = visibleElements.find(({ element }) => element.element_id === hoveredElementId)?.element || null;
  const hoveredSourceOnly = visibleElements.find(({ element }) => element.element_id === hoveredElementId)?.sourceOnly || false;
  const selectedStatus = selectedElement ? packageByElementId.get(selectedElement.element_id)?.status || "pending" : "";
  const activeResultId = selectedElement ? packageByElementId.get(selectedElement.element_id)?.active_result?.result_id || "" : "";

  return (
    <section className="canvas-layout v2-assets-layout">
      <div className="canvas-stage v2-assets-canvas">
        {figureUrl ? (
          <div className="image-overlay-wrap v2-image-overlay-wrap" style={canvasWidth ? { width: `${canvasWidth}px` } : undefined}>
            <img
              ref={imageRef}
              src={figureUrl}
              alt=""
              draggable={false}
              onLoad={(event) => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            />
            {visibleElements.map(({ element, sourceOnly }, layerIndex) => {
              const assetPackage = packageByElementId.get(element.element_id);
              return (
                <V2ElementBox
                  key={element.element_id}
                  element={element}
                  naturalSize={naturalSize}
                  selected={!sourceOnly && element.element_id === selectedElementId}
                  status={assetPackage?.status || "pending"}
                  sourceOnly={sourceOnly}
                  zIndex={layerIndex + 1}
                  onSelect={() => {
                    if (!sourceOnly) onSelectElement(element.element_id);
                  }}
                  onHover={() => setHoveredElementId(element.element_id)}
                  onLeave={() => setHoveredElementId((id) => (id === element.element_id ? "" : id))}
                />
              );
            })}
            {hoveredElement && (
              <V2ElementTooltip
                element={hoveredElement}
                naturalSize={naturalSize}
                status={packageByElementId.get(hoveredElement.element_id)?.status || "pending"}
                sourceOnly={hoveredSourceOnly}
              />
            )}
          </div>
        ) : (
          <EmptyState label="原图还没准备好" />
        )}
      </div>
      {selectedElement && (
        <div className="selection-bar v2-selection-bar">
          <strong>{selectedElement.element_id}</strong>
          <span>{humanize(selectedElement.element_type)} · {humanize(selectedElement.processing_intent.processing_type)}</span>
          <em className={selectedStatus === "failed" ? "asset-status-failed" : selectedStatus === "unsupported" ? "asset-status-unsupported" : ""}>
            {humanize(selectedStatus)}
          </em>
          {activeResultId && <code>{activeResultId}</code>}
        </div>
      )}
      {!activeCase && <EmptyState label="请选择一张图" />}
    </section>
  );
}

function V2ElementBox({
  element,
  naturalSize,
  selected,
  status,
  sourceOnly,
  zIndex,
  onSelect,
  onHover,
  onLeave
}: {
  element: V2ElementPlan;
  naturalSize: { width: number; height: number };
  selected: boolean;
  status: V2AssetStatus;
  sourceOnly: boolean;
  zIndex: number;
  onSelect: () => void;
  onHover: () => void;
  onLeave: () => void;
}) {
  const style = { ...v2BBoxStyle(element.bbox, naturalSize), zIndex };
  const statusClass = status === "failed" ? "v2-asset-box-failed" : status === "unsupported" ? "v2-asset-box-unsupported" : "";
  return (
    <div
      className={`asset-box v2-asset-box ${v2ElementProcessingClass(element)} ${statusClass} ${sourceOnly ? "v2-asset-box-source-only" : ""} ${selected ? "selected" : ""}`}
      data-asset-id={element.element_id}
      role={sourceOnly ? undefined : "button"}
      tabIndex={sourceOnly ? undefined : 0}
      style={style}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (sourceOnly) return;
        onSelect();
      }}
      onPointerEnter={onHover}
      onPointerLeave={onLeave}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (sourceOnly) return;
          onSelect();
        }
      }}
    >
      <span className="asset-badge">
        {element.element_id} · {humanize(element.element_type)} · {humanize(element.processing_intent.processing_type)}
      </span>
      <span className="v2-asset-status-chip">{sourceOnly ? "来源" : humanize(status)}</span>
    </div>
  );
}

function V2ElementTooltip({
  element,
  naturalSize,
  status,
  sourceOnly
}: {
  element: V2ElementPlan;
  naturalSize: { width: number; height: number };
  status: V2AssetStatus;
  sourceOnly: boolean;
}) {
  return (
    <div className={`canvas-tooltip ${v2ElementProcessingClass(element)}`} style={v2TooltipStyle(element.bbox, naturalSize)}>
      <strong>{element.element_id}</strong>
      <em>{humanize(element.element_type)} · {humanize(element.processing_intent.object_type)}</em>
      <small>{humanize(element.processing_intent.processing_type)} · {sourceOnly ? "来源展示" : humanize(status)} · {element.confidence}</small>
      <p>{element.change_reason || bboxText(element.bbox)}</p>
    </div>
  );
}

function SvgWorkspace({
  activeCase,
  progress,
  onBackToBoard,
  onError,
  onExportPptx,
  onDownloadPptx,
  pptxExporting,
  canRunFromAssets,
  runInProgress,
  onRunFromAssets,
  readOnly
}: {
  activeCase: CaseDetail | null;
  progress: CaseProgress | null;
  onBackToBoard: () => void;
  onError: (message: string) => void;
  onExportPptx: (caseId: string) => Promise<ArtifactRecord[]>;
  onDownloadPptx: (caseId: string, artifact: ArtifactRecord) => void | Promise<void>;
  pptxExporting: boolean;
  canRunFromAssets: boolean;
  runInProgress: boolean;
  onRunFromAssets: () => void;
  readOnly: boolean;
}) {
  return (
    <main className="svg-workspace">
      {activeCase && (activeCase.case.compatibility_mode === "page" || latestArtifact(activeCase.artifacts, "page_document")) ? (
        <NativePageResult caseDetail={activeCase} onBack={onBackToBoard} onError={onError} />
      ) : activeCase ? (
        <SvgResultStudio
          caseDetail={activeCase}
          progress={progress}
          onBackToBoard={onBackToBoard}
          onError={onError}
          onExportPptx={onExportPptx}
          onDownloadPptx={onDownloadPptx}
          pptxExporting={pptxExporting}
          canRunFromAssets={canRunFromAssets}
          runInProgress={runInProgress}
          onRunFromAssets={onRunFromAssets}
          readOnly={readOnly}
          standalone
        />
      ) : (
        <>
          <section className="svg-canvas-workspace">
          <EmptyState label="请选择已有页面结果的图片" />
          </section>
        </>
      )}
    </main>
  );
}

function NativePageResult({ caseDetail, onBack, onError }: { caseDetail: CaseDetail; onBack: () => void; onError: (message: string) => void }) {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState("");
  const [pptxUrl, setPptxUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const caseId = caseDetail.case.case_id;
  useEffect(() => {
    let active = true;
    setSource(""); setPreview(""); setPptxUrl(""); setStatus("");
    getPageDocument(caseId).then((result) => {
      if (!active) return;
      setSource(JSON.stringify(result.document, null, 2)); setPreview(result.preview_url); setPptxUrl(result.pptx_url);
    }).catch((error) => { if (active) onError(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [caseId, onError]);
  async function save() {
    setBusy(true); setStatus("");
    try {
      const result = await savePageDocument(caseId, JSON.parse(source));
      setSource(JSON.stringify(result.document, null, 2)); setPreview(result.preview_url); setPptxUrl(result.pptx_url);
      setRevision((value) => value + 1); setStatus("Page 已保存并重新导出 PPTX");
    } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <section className="native-page-result">
    <header><button type="button" onClick={onBack}>返回任务</button><strong>{caseDetail.case.name} · Page</strong>
      {pptxUrl && <a href={pptxUrl + `?revision=${revision}`} download>下载 PPTX</a>}
      <button type="button" disabled={!source || busy || caseDetail.case.status !== "completed"} onClick={() => void save()}>{busy ? "保存并导出中…" : "保存并导出 PPTX"}</button>
      <span role="status">{status}</span>
    </header>
    <div className="native-page-result-body"><div className="native-page-preview">
      {preview ? <img src={preview + `?revision=${revision}`} alt="实际 PPTX 页面预览" /> : <EmptyState label={pptxUrl ? "PPTX 已可下载；页面预览需要安装 LibreOffice 与 Poppler" : "页面尚未导出，等待工作流完成"} />}
    </div><label>Page 文档（位置、尺寸与字号均为 pt）
      <textarea aria-label="Page 文档" spellCheck={false} value={source} onChange={(event) => setSource(event.target.value)} />
    </label></div>
  </section>;
}

function SvgResultStudio({
  caseDetail,
  progress,
  onBackToBoard,
  onError,
  onExportPptx,
  onDownloadPptx,
  pptxExporting,
  canRunFromAssets,
  runInProgress,
  onRunFromAssets,
  readOnly,
  standalone = false
}: {
  caseDetail: CaseDetail;
  progress: CaseProgress | null;
  onBackToBoard: () => void;
  onError: (message: string) => void;
  onExportPptx: (caseId: string) => Promise<ArtifactRecord[]>;
  onDownloadPptx: (caseId: string, artifact: ArtifactRecord) => void | Promise<void>;
  pptxExporting: boolean;
  canRunFromAssets: boolean;
  runInProgress: boolean;
  onRunFromAssets: () => void;
  readOnly: boolean;
  standalone?: boolean;
}) {
  const caseId = caseDetail.case.case_id;
  const semanticArtifact = latestArtifact(caseDetail.artifacts, "semantic_svg");
  const semanticFile = latestProgressFile(progress, "semantic_svg");
  const figureArtifact = latestArtifact(caseDetail.artifacts, "figure");
  const pptxArtifact = latestArtifact(caseDetail.artifacts, "pptx");
  const svgUrl = semanticArtifact?.url || semanticFile?.url || "";
  const originalImageUrl = figureArtifact?.url || "";
  const [sourceText, setSourceText] = useState("");
  const [draftText, setDraftText] = useState("");
  const [selectedPath, setSelectedPath] = useState("");
  const [zoom, setZoom] = useState(1);
  const [showOriginalCompare, setShowOriginalCompare] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [selectionOverlay, setSelectionOverlay] = useState<SvgSelectionOverlay | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<SvgDragState | null>(null);
  const previousCaseId = useRef(caseId);

  useEffect(() => {
    const caseChanged = previousCaseId.current !== caseId;
    previousCaseId.current = caseId;
    setSourceText("");
    setDraftText("");
    setSelectedPath("");
    setShowOriginalCompare(false);
    if (caseChanged) setStatus("");
    setUndoStack([]);
    if (!svgUrl) return;
    let alive = true;
    getSvgSource(caseId)
      .then((response) => {
        if (!alive) return;
        setSourceText(response.svg);
        setDraftText(response.svg);
      })
      .catch((err) => {
        if (alive) onError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [caseId, svgUrl, onError]);

  const model = useMemo(() => buildSvgPreviewModel(draftText, caseId, selectedPath), [draftText, caseId, selectedPath]);
  const dirty = Boolean(sourceText) && draftText !== sourceText;
  const selectedElement = model.elements.find((element) => element.path === selectedPath) || null;
  const syncSelectionOverlay = useCallback(() => {
    setSelectionOverlay(svgSelectionOverlay(surfaceRef.current, selectedPath));
  }, [selectedPath]);

  useLayoutEffect(() => {
    if (showOriginalCompare) {
      setSelectionOverlay(null);
      return;
    }
    syncSelectionOverlay();
  }, [model.svg, selectedPath, showOriginalCompare, zoom, syncSelectionOverlay]);

  useEffect(() => {
    if (!originalImageUrl) setShowOriginalCompare(false);
  }, [originalImageUrl]);

  useEffect(() => {
    const shell = surfaceRef.current;
    if (!shell) return;
    shell.addEventListener("scroll", syncSelectionOverlay, { passive: true });
    window.addEventListener("resize", syncSelectionOverlay);
    return () => {
      shell.removeEventListener("scroll", syncSelectionOverlay);
      window.removeEventListener("resize", syncSelectionOverlay);
    };
  }, [syncSelectionOverlay]);

  function recordSvgUndo() {
    if (!draftText) return;
    setUndoStack((items) => (items[items.length - 1] === draftText ? items : [...items.slice(-39), draftText]));
  }

  function undoSvgEdit() {
    setUndoStack((items) => {
      const previous = items[items.length - 1];
      if (!previous) return items;
      setDraftText(previous);
      return items.slice(0, -1);
    });
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return;
      if (readOnly) return;
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoSvgEdit();
        return;
      }
      if ((event.key === "Backspace" || event.key === "Delete") && selectedPath) {
        event.preventDefault();
        deleteSvgElement(selectedPath);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [draftText, readOnly, selectedPath]);

  function changeCanvasZoom(delta: number) {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 0.3, 4));
  }

  function onCanvasWheel(event: WheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    changeCanvasZoom(event.deltaY > 0 ? -0.08 : 0.08);
  }

  function beginOriginalCompare(event: PointerEvent<HTMLButtonElement>) {
    if (!originalImageUrl) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setShowOriginalCompare(true);
  }

  function endOriginalCompare(event: PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setShowOriginalCompare(false);
  }

  function beginSvgDrag(event: PointerEvent<HTMLDivElement>) {
    if (readOnly || !draftText || model.error || showOriginalCompare) return;
    if (event.target instanceof Element && event.target.closest(".svg-resize-handle, .svg-inline-text-editor")) return;
    const target = event.target instanceof Element ? event.target.closest("[data-drawai-path]") : null;
    if (!target) {
      setSelectedPath("");
      return;
    }
    const path = target.getAttribute("data-drawai-path") || "";
    if (!path) return;
    event.preventDefault();
    setSelectedPath(path);
    recordSvgUndo();
    const svgElement = surfaceRef.current?.querySelector("svg");
    const rect = svgElement?.getBoundingClientRect();
    if (!rect) return;
    const viewBox = parseSvgViewBox(svgElement?.getAttribute("viewBox") || "") || fallbackSvgViewport(svgElement, rect);
    dragRef.current = {
      kind: "move",
      path,
      baseText: draftText,
      startClientX: event.clientX,
      startClientY: event.clientY,
      scaleX: viewBox.width / Math.max(1, rect.width),
      scaleY: viewBox.height / Math.max(1, rect.height)
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function beginSvgResize(event: PointerEvent<HTMLButtonElement>) {
    if (readOnly || !selectedPath || !draftText || model.error) return;
    event.preventDefault();
    event.stopPropagation();
    recordSvgUndo();
    const center = selectedSvgElementCenter(surfaceRef.current, selectedPath);
    const startDistance = selectionOverlay
      ? Math.hypot(event.clientX - selectionOverlay.centerClientX, event.clientY - selectionOverlay.centerClientY)
      : 1;
    dragRef.current = {
      kind: "resize",
      path: selectedPath,
      baseText: draftText,
      center,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startDistance: Math.max(1, startDistance)
    };
  }

  function moveSvgDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "move") {
      const dx = (event.clientX - drag.startClientX) * drag.scaleX;
      const dy = (event.clientY - drag.startClientY) * drag.scaleY;
      setDraftText(translateSvgElement(drag.baseText, drag.path, dx, dy));
      return;
    }
    const centerClient = selectionOverlay
      ? { x: selectionOverlay.centerClientX, y: selectionOverlay.centerClientY }
      : { x: drag.startClientX, y: drag.startClientY };
    const distance = Math.hypot(event.clientX - centerClient.x, event.clientY - centerClient.y);
    const factor = clamp(distance / drag.startDistance, 0.08, 12);
    setDraftText(scaleSvgElement(drag.baseText, drag.path, factor, drag.center));
  }

  function endSvgDrag(event: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function updateSelectedText(value: string) {
    if (readOnly || !selectedPath || !draftText || model.error) return;
    setDraftText(updateSvgElementText(draftText, selectedPath, value));
  }

  function deleteSvgElement(path = selectedPath) {
    if (readOnly || !path || !draftText || model.error) return;
    recordSvgUndo();
    setDraftText(removeSvgElement(draftText, path));
    setSelectedPath("");
    setSelectionOverlay(null);
  }

  function onSvgContextMenu(event: MouseEvent<HTMLDivElement>) {
    if (readOnly) return;
    const target = event.target instanceof Element ? event.target.closest("[data-drawai-path]") : null;
    if (!target) return;
    const path = target.getAttribute("data-drawai-path") || "";
    if (!path) return;
    event.preventDefault();
    setSelectedPath(path);
    deleteSvgElement(path);
  }

  async function savePng() {
    if (!draftText || model.error) return;
    setSaving(true);
    setStatus("正在准备 PNG...");
    try {
      const renderedSvg = surfaceRef.current?.querySelector(".svg-artboard svg") as SVGSVGElement | null;
      await exportSvgPng(model.svg, `${caseDetail.case.name.replace(/[^a-z0-9._-]+/gi, "_") || "drawai"}.png`, caseId, renderedSvg);
      setStatus("PNG 已导出。");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
      setStatus("");
    } finally {
      setSaving(false);
    }
  }

  async function exportPptx() {
    if (pptxArtifact || pptxExporting || !svgUrl) return;
    setStatus("正在导出 PPTX...");
    try {
      await onExportPptx(caseId);
      setStatus("PPTX 已导出。");
    } catch {
      setStatus("");
    }
  }

  async function downloadExistingPptx() {
    if (!pptxArtifact) return;
    setStatus("正在准备 PPTX...");
    try {
      await onDownloadPptx(caseId, pptxArtifact);
      setStatus("");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
      setStatus("");
    }
  }

  const topbarTarget = typeof document !== "undefined" ? document.getElementById("drawai-view-controls") : null;
  const topbarPortal = topbarTarget
    ? createPortal(
        <div className="editor-banner-controls svg-banner-controls">
          <button className="home-button" title="返回任务" aria-label="返回任务" onClick={onBackToBoard}>
            <HomeIcon />
          </button>
          <div className="editor-title">
            <strong>{caseDetail.case.name}</strong>
            <span>{readOnly ? "历史只读结果" : dirty ? "有未保存的本地修改" : `${humanize(caseDetail.case.status)} · ${humanize(caseDetail.case.phase)} / ${humanize(caseDetail.case.stage)}`}</span>
          </div>
          {svgUrl ? (
            <div className="editor-toolbar" aria-label="SVG 画布工具">
              <div className="tool-group">
                <button className="icon-button" title="缩小" disabled={zoom <= 0.3} onClick={() => changeCanvasZoom(-0.1)}>-</button>
                <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                <button className="icon-button" title="放大" disabled={zoom >= 4} onClick={() => changeCanvasZoom(0.1)}>+</button>
                {!readOnly && (
                  <button className="icon-button" title="撤销 Command+Z" disabled={undoStack.length === 0} onClick={undoSvgEdit} aria-label="撤销">
                    <UndoToolIcon />
                  </button>
                )}
                <button
                  className="compare-preview-button"
                  title={originalImageUrl ? "按住显示原图，松开恢复 SVG" : "原图还没准备好"}
                  disabled={!originalImageUrl}
                  aria-pressed={showOriginalCompare}
                  onPointerDown={beginOriginalCompare}
                  onPointerUp={endOriginalCompare}
                  onPointerCancel={endOriginalCompare}
                  onKeyDown={(event) => {
                    if (!originalImageUrl || (event.key !== " " && event.key !== "Enter")) return;
                    event.preventDefault();
                    setShowOriginalCompare(true);
                  }}
                  onKeyUp={(event) => {
                    if (event.key !== " " && event.key !== "Enter") return;
                    event.preventDefault();
                    setShowOriginalCompare(false);
                  }}
                  onBlur={() => setShowOriginalCompare(false)}
                >
                  {showOriginalCompare ? "原图" : "对比"}
                </button>
              </div>
            </div>
          ) : (
            <div className="toolbar-note">SVG 结果还没准备好</div>
          )}
          {readOnly ? (
            <div className="toolbar-note">历史结果只读，可在任务卡下载已有文件</div>
          ) : (
          <div className="editor-actions">
            <button className={runInProgress ? "running" : ""} disabled={!canRunFromAssets} onClick={onRunFromAssets}>
              {runInProgress && <ButtonSpinner />}
              {runInProgress ? "运行中" : "运行"}
            </button>
            <div className="export-menu">
              <button className="primary export-menu-button" disabled={!draftText || Boolean(model.error) || saving}>
                {saving ? "导出中" : "导出"}
              </button>
              <div className="export-menu-options" role="menu" aria-label="导出格式">
                <button type="button" disabled={!draftText || Boolean(model.error) || saving} onClick={savePng} role="menuitem">
                  PNG
                </button>
                {pptxArtifact ? (
                  <button type="button" onClick={() => void downloadExistingPptx()} role="menuitem">PPTX</button>
                ) : (
                  <button type="button" disabled={pptxExporting || !svgUrl} onClick={() => void exportPptx()} role="menuitem">
                    {pptxExporting ? "导出中" : "PPTX"}
                  </button>
                )}
                <span className="disabled psd-disabled" role="menuitem" aria-disabled="true" title="后续支持中">PSD</span>
              </div>
            </div>
          </div>
          )}
        </div>,
        topbarTarget
      )
    : null;

  if (!svgUrl) {
    return (
      <>
        {topbarPortal}
        <section className={standalone ? "svg-studio svg-studio-standalone" : "svg-studio"}>
          <EmptyState label="SVG 结果还没准备好" />
        </section>
      </>
    );
  }

  return (
    <>
      {topbarPortal}
      <section className={standalone ? "svg-studio svg-studio-standalone" : "svg-studio"}>
        {model.error ? (
          <p className="svg-studio-error">{model.error}</p>
        ) : (
          <div className="svg-studio-body">
          <div
            className="svg-canvas-shell"
            ref={surfaceRef}
            onPointerDown={beginSvgDrag}
            onPointerMove={moveSvgDrag}
            onPointerUp={endSvgDrag}
            onPointerCancel={endSvgDrag}
            onWheel={onCanvasWheel}
            onContextMenu={onSvgContextMenu}
          >
            <div className="svg-artboard" style={{ width: `${zoom * 100}%` }}>
              {showOriginalCompare && originalImageUrl ? (
                <img className="svg-compare-image" src={originalImageUrl} alt="用户上传的原始图" draggable={false} />
              ) : (
                <div dangerouslySetInnerHTML={{ __html: model.svg }} />
              )}
              {!readOnly && !showOriginalCompare && selectedElement && selectionOverlay && (
                <>
                  <div className="svg-selection-box" style={svgOverlayStyle(selectionOverlay)}>
                    {["nw", "ne", "sw", "se"].map((handle) => (
                      <button key={handle} className={`svg-resize-handle ${handle}`} aria-label={`调整大小 ${handle}`} onPointerDown={beginSvgResize} />
                    ))}
                  </div>
                  {selectedElement.textEditable && (
                    <input
                      className="svg-inline-text-editor"
                      style={svgTextEditorStyle(selectionOverlay)}
                      value={selectedElement.text}
                      spellCheck={false}
                      onPointerDown={(event) => event.stopPropagation()}
                      onFocus={recordSvgUndo}
                      onChange={(event) => updateSelectedText(event.target.value)}
                    />
                  )}
                </>
              )}
            </div>
          </div>
          </div>
        )}
        {status && <p className="svg-studio-status">{status}</p>}
      </section>
    </>
  );
}

function PipelineProgressPanel({ caseDetail, progress }: { caseDetail: CaseDetail; progress: CaseProgress | null }) {
  const currentCase = currentCaseRecord(caseDetail.case, progress?.case);
  const stageRuns = mergedStageRuns(progress?.stage_runs, caseDetail.stage_runs);
  const files = progress?.files || [];
  return (
    <section className="pipeline-card">
      <div className="pipeline-timeline">
        {PIPELINE_GROUPS.map((group, index) => (
          <div className="pipeline-group" key={group.title}>
            <div className="pipeline-group-title">
              <span className="pipeline-step">第 {index + 1} 步</span>
              <strong>{group.title}</strong>
              <span>{group.subtitle}</span>
            </div>
            {group.nodes.map((node) => {
              const status = { ...node, ...workflowStageSpecState(node, currentCase, stageRuns, files, caseDetail.artifacts) };
              return <PipelineNodeRow key={node.stage} node={status} />;
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function PipelineNodeRow({
  node
}: {
  node: PipelineNodeView;
}) {
  return (
    <div className={`pipeline-node ${node.state}`}>
      <span className="pipeline-signal" aria-hidden="true" />
      <div>
        <strong>{node.title}</strong>
        <span>{node.meta}</span>
        {node.error && <ErrorDetail message={node.error} />}
      </div>
      <em>{stateLabel(node.state)}</em>
      {node.description && <div className="pipeline-node-tip" role="tooltip">{node.description}</div>}
    </div>
  );
}

function buildDagNodeViews(
  template: WorkflowTemplate | null,
  layout: WorkflowPreviewLayout | null,
  caseDetail: CaseDetail,
  stageRuns: StageRunRecord[],
  nodeRuns: WorkflowNodeRunRecord[],
  nodeMetadataById: Map<string, WorkflowNodeMetadata>,
  files: CaseProgress["files"]
): DagNodeView[] {
  if (!template || !layout) return [];
  const layoutByNodeId = new Map(layout.nodes.map((nodeLayout) => [nodeLayout.node.node_id, nodeLayout]));
  return template.nodes.map((node) => {
    const nodeLayout = layoutByNodeId.get(node.node_id);
    const runtime = workflowNodeRuntimeState(node, caseDetail.case, stageRuns, nodeRuns, files, caseDetail.artifacts);
    const run = latestWorkflowNodeRunForNode(nodeRuns, node.node_id);
    return {
      node,
      ...runtime,
      run,
      metadata: nodeMetadataById.get(node.node_id) || null,
      x: nodeLayout?.x || 0,
      y: nodeLayout?.y || 0,
      width: nodeLayout?.width || 138,
      height: nodeLayout?.height || 62
    };
  });
}

function TaskSelectionWorkspace({
  batches,
  activeBatch,
  activeCase,
  assetsReady,
  canvasReady,
  runInProgress,
  canRunFromAssets,
  runCompatibility,
  caseActionPendingId,
  caseCancelPendingIds,
  pptxExportPendingCaseId,
  batchPptxDownloadPendingId,
  batchRunPendingId,
  onOpenSubmit,
  onOpenCaseAssets,
  onOpenSvgEditor,
  onRenameBatch,
  onDeleteBatch,
  onRunBatch,
  onSelectBatch,
  onFocusCase,
  onSelectCase,
  onRunFromAssets,
  onRetryCase,
  onRerunAnalysis,
  onRerunCases,
  onContinueWorkflow,
  onCancelCases,
  onExportPptx,
  onDownloadPptx,
  onDownloadBatchPptx
}: {
  batches: BatchRecord[];
  activeBatch: BatchDetail | null;
  activeCase: CaseDetail | null;
  assetsReady: boolean;
  canvasReady: boolean;
  runInProgress: boolean;
  canRunFromAssets: boolean;
  runCompatibility: RunCompatibilityMode;
  caseActionPendingId: string;
  caseCancelPendingIds: string[];
  pptxExportPendingCaseId: string;
  batchPptxDownloadPendingId: string;
  batchRunPendingId: string;
  onOpenSubmit: () => void;
  onOpenCaseAssets: (caseId: string) => void;
  onOpenSvgEditor: () => void;
  onRenameBatch: (batch: BatchRecord) => void;
  onDeleteBatch: (batch: BatchRecord) => void;
  onRunBatch: (batchId: string) => void;
  onSelectBatch: (batchId: string) => void;
  onFocusCase: (caseId: string) => void | Promise<void>;
  onSelectCase: (caseId: string) => void;
  onRunFromAssets: () => void;
  onRetryCase: (item: CaseRecord) => void;
  onRerunAnalysis: (item: CaseRecord) => void;
  onRerunCases: (items: CaseRecord[]) => void | Promise<void>;
  onContinueWorkflow: (item: Pick<CaseRecord, "case_id" | "batch_id">) => void;
  onCancelCases: (items: CaseRecord[]) => void | Promise<void>;
  onExportPptx: (caseId: string) => Promise<ArtifactRecord[]>;
  onDownloadPptx: (caseId: string, artifact: ArtifactRecord) => void | Promise<void>;
  onDownloadBatchPptx: (batchId: string) => void | Promise<void>;
}) {
  const cases = activeBatch?.cases || [];
  const [contextMenu, setContextMenu] = useState<TaskContextMenuState | null>(null);
  const [batchContextMenu, setBatchContextMenu] = useState<BatchContextMenuState | null>(null);
  const [caseArtifacts, setCaseArtifacts] = useState<Record<string, ArtifactRecord[]>>({});
  const [artifactLoading, setArtifactLoading] = useState<Record<string, boolean>>({});
  const [caseSelectionMode, setCaseSelectionMode] = useState(false);
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
  const contextCase = contextMenu ? cases.find((item) => item.case_id === contextMenu.caseId) || null : null;
  const contextSelected = Boolean(contextCase && activeCase?.case.case_id === contextCase.case_id);
  const contextCompatibility = contextSelected ? runCompatibility : contextCase?.compatibility_mode || "none";
  const contextReadOnly = contextCompatibility === "legacy_readonly";
  const contextAssetsReady = Boolean(
    contextCase &&
      !contextReadOnly &&
      (contextCompatibility === "v2"
        ? contextCase.editor_ready
        : contextSelected
          ? assetsReady
          : contextCase.editor_ready)
  );
  const contextCanvasReady = contextSelected && canvasReady;
  const contextRunReady = contextSelected && canRunFromAssets && !contextReadOnly;
  const batchContextBusy = Boolean(batchContextMenu && (batchContextMenu.running || batchRunPendingId === batchContextMenu.batchId));
  const batchDownloadReady = Boolean(activeBatch && cases.length > 0 && cases.every((item) => item.status === "completed"));
  const batchDownloadPending = Boolean(activeBatch && batchPptxDownloadPendingId === activeBatch.batch.batch_id);
  const selectedCaseIdSet = useMemo(() => new Set(selectedCaseIds), [selectedCaseIds]);
  const selectedCases = useMemo(() => cases.filter((item) => selectedCaseIdSet.has(item.case_id)), [cases, selectedCaseIdSet]);
  const pausedBreakpointCases = useMemo(() => cases.filter((item) => isCasePausedAtWorkflowBreakpoint(item)), [cases]);
  const continueTarget =
    pausedBreakpointCases.find((item) => item.case_id === activeCase?.case.case_id) ||
    pausedBreakpointCases[0] ||
    null;
  const continuePending = Boolean(continueTarget && caseActionPendingId === continueTarget.case_id);
  const batchActionBusy = Boolean(
    caseActionPendingId ||
      (activeBatch && (batchRunPendingId === activeBatch.batch.batch_id || activeBatch.batch.status === "running"))
  );
  const rerunTargets = caseSelectionMode ? selectedCases : cases;
  const rerunDisabled = !activeBatch || rerunTargets.length === 0 || batchActionBusy;
  const continueDisabled = !continueTarget || batchActionBusy;
  const cancelTargetPool = caseSelectionMode ? selectedCases : cases;
  const cancelTargets = cancelTargetPool.filter(isTerminableCase);
  const cancelPending = cancelTargets.some((item) => caseCancelPendingIds.includes(item.case_id));
  const cancelDisabled = !activeBatch || cancelTargets.length === 0 || cancelPending;
  const selectionCount = selectedCaseIds.length;
  const statusSummary = activeBatch ? batchStatusSummary(activeBatch.batch, cases) : "";
  const cancelActionLabel = caseSelectionMode
    ? cancelTargets.length > 0
      ? `终止选中的 ${cancelTargets.length} 张`
      : "选中的图片没有运行或排队"
    : cancelTargets.length > 0
      ? `终止当前任务中运行或排队的 ${cancelTargets.length} 张`
      : "当前任务没有运行或排队的图片";
  const continueActionLabel = continueTarget ? `继续 ${continueTarget.name}` : "没有等待断点的卡片";
  const rerunActionLabel = caseSelectionMode
    ? selectionCount > 0
      ? `重新生成选中的 ${selectionCount} 张`
      : "先选择要重新生成的卡片"
    : "重新生成全部卡片";
  const downloadActionLabel = batchDownloadReady ? "下载合并 PPTX" : "全部完成后可下载合并 PPTX";
  const selectionToggleLabel = caseSelectionMode ? "退出多选" : "选择要重新生成的卡片";
  const cancelTooltipLabel = caseSelectionMode && cancelTargets.length > 0 ? `终止 ${cancelTargets.length} 个任务` : "终止任务";
  const rerunTooltipLabel = caseSelectionMode && selectionCount > 0 ? `重新生成 ${selectionCount} 个任务` : "重新生成";
  const selectionTooltipLabel = caseSelectionMode ? "退出多选" : "多选任务";

  useEffect(() => {
    setCaseSelectionMode(false);
    setSelectedCaseIds([]);
  }, [activeBatch?.batch.batch_id]);

  useEffect(() => {
    const caseIds = new Set(cases.map((item) => item.case_id));
    setSelectedCaseIds((current) => {
      const next = current.filter((caseId) => caseIds.has(caseId));
      return next.length === current.length ? current : next;
    });
  }, [cases]);

  useEffect(() => {
    if (!contextMenu && !batchContextMenu) return;
    function closeContextMenu() {
      setContextMenu(null);
      setBatchContextMenu(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeContextMenu();
    }
    window.addEventListener("click", closeContextMenu);
    window.addEventListener("resize", closeContextMenu);
    window.addEventListener("scroll", closeContextMenu, true);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("click", closeContextMenu);
      window.removeEventListener("resize", closeContextMenu);
      window.removeEventListener("scroll", closeContextMenu, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [contextMenu, batchContextMenu]);

  async function openTaskContextMenu(event: MouseEvent<HTMLElement>, item: CaseRecord) {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 218;
    const menuHeight = 184;
    setBatchContextMenu(null);
    setContextMenu({
      caseId: item.case_id,
      caseName: item.name,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))
    });
    if (activeCase?.case.case_id !== item.case_id) {
      await onFocusCase(item.case_id);
    }
  }

  async function ensureCaseArtifacts(caseId: string) {
    if (caseArtifacts[caseId] || artifactLoading[caseId]) return;
    setArtifactLoading((current) => ({ ...current, [caseId]: true }));
    try {
      const response = await getCaseArtifacts(caseId);
      setCaseArtifacts((current) => ({ ...current, [caseId]: response.artifacts }));
    } catch {
      setCaseArtifacts((current) => ({ ...current, [caseId]: [] }));
    } finally {
      setArtifactLoading((current) => ({ ...current, [caseId]: false }));
    }
  }

  async function exportTaskPptx(item: CaseRecord) {
    if (pptxExportPendingCaseId) return;
    try {
      const nextArtifacts = await onExportPptx(item.case_id);
      if (nextArtifacts.length > 0) {
        setCaseArtifacts((current) => ({ ...current, [item.case_id]: nextArtifacts }));
      }
    } catch {
      // The parent surfaces the error banner; keep the menu interaction quiet.
    }
  }

  async function openBatchContextMenu(event: MouseEvent<HTMLElement>, batch: BatchRecord) {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 218;
    const menuHeight = 174;
    setContextMenu(null);
    setBatchContextMenu({
      batchId: batch.batch_id,
      batchName: batch.name,
      caseCount: caseCountTotal(batch.case_counts || {}),
      running: batch.status === "running",
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))
    });
  }

  async function runContextAction(action: "assets" | "canvas" | "run" | "analysis") {
    if (!contextCase) return;
    if (action === "assets") {
      setContextMenu(null);
      onOpenCaseAssets(contextCase.case_id);
      return;
    }
    if (activeCase?.case.case_id !== contextCase.case_id) {
      await onFocusCase(contextCase.case_id);
    }
    setContextMenu(null);
    if (action === "canvas") {
      onOpenSvgEditor();
      return;
    }
    if (action === "analysis") {
      onRerunAnalysis(contextCase);
      return;
    }
    onRunFromAssets();
  }

  function runBatchContextAction(action: "rename" | "delete" | "run") {
    if (!batchContextMenu) return;
    const batch = batches.find((item) => item.batch_id === batchContextMenu.batchId);
    if (!batch) return;
    setBatchContextMenu(null);
    if (action === "rename") {
      onRenameBatch(batch);
      return;
    }
    if (action === "delete") {
      onDeleteBatch(batch);
      return;
    }
    onRunBatch(batch.batch_id);
  }

  function toggleCaseSelection(caseId: string) {
    setSelectedCaseIds((current) => (current.includes(caseId) ? current.filter((item) => item !== caseId) : [...current, caseId]));
  }

  function toggleSelectionMode() {
    setCaseSelectionMode((current) => {
      if (current) {
        setSelectedCaseIds([]);
        return false;
      }
      return true;
    });
  }

  async function regenerateRerunTargets() {
    if (rerunDisabled) return;
    await onRerunCases(rerunTargets);
    if (caseSelectionMode) {
      setSelectedCaseIds([]);
      setCaseSelectionMode(false);
    }
  }

  function continueBreakpointTarget() {
    if (continueDisabled || !continueTarget) return;
    onContinueWorkflow(continueTarget);
  }

  async function cancelSelectedTargets() {
    if (cancelDisabled) return;
    await onCancelCases(cancelTargets);
    if (caseSelectionMode) {
      setSelectedCaseIds((current) => current.filter((caseId) => !cancelTargets.some((item) => item.case_id === caseId)));
    }
  }

  return (
    <main className="task-selection-workspace">
      <section className="batch-rail">
        <div className="board-panel-head">
          <div>
            <span>任务</span>
            <strong>{batches.length} 个任务</strong>
          </div>
          <button
            type="button"
            className="batch-create-button"
            title="提交任务"
            aria-label="提交任务"
            onClick={onOpenSubmit}
          >
            <PlusIcon />
          </button>
        </div>
        <div className="batch-list-modern">
          {batches.map((batch) => {
            return (
              <article
                key={batch.batch_id}
                className={`batch-row batch-status-${batch.status} ${activeBatch?.batch.batch_id === batch.batch_id ? "active" : ""} ${batch.status === "failed" ? "failed" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelectBatch(batch.batch_id)}
                onContextMenu={(event) => {
                  void openBatchContextMenu(event, batch);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectBatch(batch.batch_id);
                  }
                }}
              >
                <div className="batch-row-main">
                  <div className="batch-row-title">
                    <time className="batch-created-at" dateTime={batch.created_at}>{submittedTimeText(batch.created_at)}</time>
                    <strong>{batch.name}</strong>
                  </div>
                  <span className={`status-light status-${batch.status}`} title={humanize(batch.status)} aria-label={humanize(batch.status)} />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="case-lane">
        {activeBatch && (
          <div className={`task-batch-status-shell${caseSelectionMode ? " selecting" : ""}`}>
            <div className={`task-batch-status-bar batch-status-${activeBatch.batch.status}`}>
              <div className="task-batch-file">
                <span className="task-batch-status-dot" aria-hidden="true" />
                <div>
                  <strong title={activeBatch.batch.batch_id}>TaskID {activeBatch.batch.batch_id}</strong>
                </div>
              </div>
              <div className="task-batch-overview">
                <em>{statusSummary}</em>
              </div>
              <div className="task-batch-actions" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className="task-batch-action danger"
                  disabled={cancelDisabled}
                  aria-label={cancelActionLabel}
                  data-tooltip={cancelTooltipLabel}
                  onClick={() => {
                    void cancelSelectedTargets();
                  }}
                >
                  {cancelPending ? <ButtonSpinner /> : <StopIcon />}
                </button>
                <button
                  type="button"
                  className="task-batch-action"
                  disabled={continueDisabled}
                  aria-label={continueActionLabel}
                  data-tooltip="继续任务"
                  onClick={continueBreakpointTarget}
                >
                  {continuePending ? <ButtonSpinner /> : <PlayIcon />}
                </button>
                <button
                  type="button"
                  className="task-batch-action primary"
                  disabled={rerunDisabled}
                  aria-label={rerunActionLabel}
                  data-tooltip={rerunTooltipLabel}
                  onClick={() => {
                    void regenerateRerunTargets();
                  }}
                >
                  {caseActionPendingId ? <ButtonSpinner /> : <RetryIcon />}
                </button>
                <button
                  type="button"
                  className="task-batch-action dark"
                  disabled={!batchDownloadReady || batchDownloadPending}
                  aria-label={downloadActionLabel}
                  data-tooltip="下载 PPTX"
                  onClick={() => {
                    void onDownloadBatchPptx(activeBatch.batch.batch_id);
                  }}
                >
                  {batchDownloadPending ? <ButtonSpinner /> : <DownloadIcon />}
                </button>
                <button
                  type="button"
                  className={`task-batch-action select-toggle${caseSelectionMode ? " active" : ""}`}
                  aria-label={selectionToggleLabel}
                  data-tooltip={selectionTooltipLabel}
                  aria-pressed={caseSelectionMode}
                  onClick={toggleSelectionMode}
                >
                  {caseSelectionMode ? <ClosePanelIcon /> : <SelectCardsIcon />}
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="task-list">
          {cases.map((item) => {
            const selected = activeCase?.case.case_id === item.case_id;
            const multiSelected = selectedCaseIdSet.has(item.case_id);
            const rowPreviewUrl = item.preview_url || "";
            const editorReady = Boolean(item.editor_ready);
            const actionsEnabled = selected;
            const artifacts = selected && activeCase ? activeCase.artifacts : caseArtifacts[item.case_id] || [];
            const svgArtifact = latestArtifact(artifacts, "semantic_svg");
            const pageArtifact = latestArtifact(artifacts, "page_document");
            const itemPage = item.compatibility_mode === "page" || Boolean(pageArtifact);
            const pptxArtifact = latestArtifact(artifacts, "pptx");
            const artifactsLoading = Boolean(artifactLoading[item.case_id]);
            const pptxExporting = pptxExportPendingCaseId === item.case_id;
            const pptxExportBlocked = Boolean(pptxExportPendingCaseId);
            const itemCompatibility = selected ? runCompatibility : item.compatibility_mode || "none";
            const itemReadOnly = itemCompatibility === "legacy_readonly";
            const itemV2 = itemCompatibility === "v2";
            const pptxExportable = !itemReadOnly && Boolean(svgArtifact || item.status === "completed");
            const failed = item.status === "failed";
            const needsAssetReview = item.status === "assets_review" && item.stage !== "approved_asset_plan";
            const retryStage = retryStageForCase(item);
            const taskActionRunning = caseActionPendingId === item.case_id || pptxExporting || (selected && runInProgress);
            const taskActionEnabled = failed ? !taskActionRunning && !itemReadOnly : actionsEnabled && canRunFromAssets && !itemReadOnly;
            const taskActionLabel = taskActionRunning ? "运行中" : failed ? `重试（从 ${humanize(retryStage)} 开始）` : "运行";
            const taskAssetsEnabled = itemV2 ? editorReady && !itemReadOnly : actionsEnabled && assetsReady && !itemReadOnly;
            return (
              <article
                key={item.case_id}
                data-case-card-id={item.case_id}
                className={`task-row ${selected ? "active" : ""} ${multiSelected ? "multi-selected" : ""} ${caseSelectionMode ? "selecting" : ""} ${item.status === "failed" ? "failed" : ""} ${editorReady ? "editor-ready" : "not-editor-ready"}`}
                role="button"
                tabIndex={0}
                aria-pressed={caseSelectionMode ? multiSelected : selected}
                onClick={() => {
                  if (caseSelectionMode) {
                    toggleCaseSelection(item.case_id);
                    return;
                  }
                  onSelectCase(item.case_id);
                }}
                onContextMenu={(event) => {
                  void openTaskContextMenu(event, item);
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    if (caseSelectionMode) {
                      toggleCaseSelection(item.case_id);
                      return;
                    }
                    onSelectCase(item.case_id);
                  }
                }}
              >
                {caseSelectionMode && (
                  <span className={`task-select-mark${multiSelected ? " checked" : ""}`} aria-hidden="true">
                    <SelectionCheckIcon />
                  </span>
                )}
                <div className="task-thumb">
                  {rowPreviewUrl ? <img src={rowPreviewUrl} alt="" /> : <span>{caseInitials(item.name)}</span>}
                  {needsAssetReview && <span className="task-review-dot" title="等待素材确认" aria-label="等待素材确认" />}
                  <div className="task-thumb-shade" aria-hidden="true" />
                  <div
                    className="task-thumb-actions"
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <button
                      className={needsAssetReview ? "task-thumb-action needs-review" : "task-thumb-action"}
                      disabled={!taskAssetsEnabled}
                      onClick={() => {
                        if (itemPage) onOpenSvgEditor(); else onOpenCaseAssets(item.case_id);
                      }}
                    >
                      <span className="task-thumb-action__zh">{itemPage ? "Page" : itemV2 ? "Assets" : "素材"}</span>
                      <span className="task-thumb-action__en">{itemPage ? "数据" : itemV2 ? "查看" : "编辑"}</span>
                    </button>
                    <button className="task-thumb-action" disabled={!actionsEnabled || !canvasReady} onClick={onOpenSvgEditor}>
                      <span className="task-thumb-action__zh">结果</span>
                      <span className="task-thumb-action__en">画布</span>
                    </button>
                  </div>
                </div>
                <div className="task-bottom">
                  <div className="task-title-row">
                    <strong title={item.name}>{item.name}</strong>
                    <span className={`status-pill status-${item.status}`}>{humanize(item.status)}</span>
                  </div>
                  <div className="task-card-meta-row">
                    <div className="task-info">
                      <div className="task-current-stage">
                        <span>当前阶段</span>
                        <em title={caseCurrentStageLabel(item)}>{caseCurrentStageLabel(item)}</em>
                      </div>
                      {item.error_message && <em className="task-error-text">{shortenError(item.error_message)}</em>}
                    </div>
                    <div
                      className="task-card-actions"
                      onMouseEnter={() => void ensureCaseArtifacts(item.case_id)}
                      onFocus={() => void ensureCaseArtifacts(item.case_id)}
                      onClick={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      <div className="task-download-menu">
                        <button className="task-download-button" title="下载" aria-label="下载">
                          <DownloadIcon />
                        </button>
                        <div className="task-download-options" role="menu" aria-label="下载格式">
                          {itemPage ? (pageArtifact ? <a href={pageArtifact.url} download role="menuitem">Page JSON</a> : <span className="disabled" role="menuitem" aria-disabled="true">{artifactsLoading ? "加载中" : "Page JSON"}</span>) : svgArtifact ? (
                            <a href={svgArtifact.url} download role="menuitem">SVG</a>
                          ) : (
                            <span className="disabled" role="menuitem" aria-disabled="true">{artifactsLoading ? "加载中" : "SVG"}</span>
                          )}
                          {pptxArtifact ? (
                            <button type="button" onClick={() => void onDownloadPptx(item.case_id, pptxArtifact)} role="menuitem">PPTX</button>
                          ) : pptxExportable ? (
                            <button type="button" disabled={pptxExportBlocked} onClick={() => void exportTaskPptx(item)} role="menuitem">
                              {pptxExporting ? "导出中" : "PPTX"}
                            </button>
                          ) : (
                            <span className="disabled" role="menuitem" aria-disabled="true">{artifactsLoading ? "加载中" : "PPTX"}</span>
                          )}
                          <span className="disabled psd-disabled" role="menuitem" aria-disabled="true" title="后续支持中">PSD</span>
                        </div>
                      </div>
                      <button
                        className={`task-run-button ${failed ? "retry" : ""} ${taskActionRunning ? "running" : ""}`}
                        title={taskActionLabel}
                        aria-label={taskActionLabel}
                        disabled={!taskActionEnabled}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (failed) {
                            onRetryCase(item);
                            return;
                          }
                          onRunFromAssets();
                        }}
                      >
                        {taskActionRunning ? <ButtonSpinner /> : failed ? <RetryIcon /> : <PlayIcon />}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          {!activeBatch && <EmptyState label="选择一个任务" />}
          {activeBatch && cases.length === 0 && <EmptyState label="这个任务里还没有图片" />}
        </div>
      </section>
      {batchContextMenu && (
        <div
          className="task-context-menu batch-context-menu"
          data-testid="task-batch-context-menu"
          style={{ left: batchContextMenu.x, top: batchContextMenu.y }}
          role="menu"
          aria-label={`${batchContextMenu.batchName} 任务操作`}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="task-context-menu-head">
            <span>任务</span>
            <strong>{batchContextMenu.batchName}</strong>
          </div>
          <button
            type="button"
            role="menuitem"
            data-testid="task-batch-rename"
            onClick={() => runBatchContextAction("rename")}
          >
            <span>重命名</span>
            <em>修改名称</em>
          </button>
          <button
            type="button"
            role="menuitem"
            className="danger"
            data-testid="task-batch-delete"
            disabled={batchContextBusy}
            onClick={() => runBatchContextAction("delete")}
          >
            <span>删除</span>
            <em>{batchContextBusy ? "运行中" : "移除任务"}</em>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="task-batch-run-all"
            disabled={batchContextBusy || batchContextMenu.caseCount === 0}
            onClick={() => runBatchContextAction("run")}
          >
            {batchRunPendingId === batchContextMenu.batchId ? <ButtonSpinner /> : <PlayIcon />}
            <span>{batchContextBusy ? "运行中" : "一键运行"}</span>
            <em>{batchContextMenu.caseCount} 张图</em>
          </button>
        </div>
      )}
      {contextMenu && (
        <div
          className="task-context-menu"
          data-testid="task-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          aria-label={`${contextMenu.caseName} 图片操作`}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="task-context-menu-head">
            <span>图片</span>
            <strong>{contextMenu.caseName}</strong>
          </div>
          <button
            type="button"
            role="menuitem"
            data-testid="task-context-assets"
            disabled={!contextAssetsReady}
            onClick={() => {
              void runContextAction("assets");
            }}
          >
            <span>{contextCompatibility === "v2" ? "Assets" : "素材"}</span>
            <em>{contextReadOnly ? "历史只读" : contextCompatibility === "v2" ? "打开画布" : contextSelected ? "编辑素材" : "正在选择"}</em>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="task-context-canvas"
            disabled={!contextCanvasReady}
            onClick={() => {
              void runContextAction("canvas");
            }}
          >
            <span>结果</span>
            <em>{contextSelected ? "打开画布" : "正在选择"}</em>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="task-context-run"
            disabled={!contextRunReady}
            onClick={() => {
              void runContextAction("run");
            }}
          >
            <PlayIcon />
            <span>{runInProgress && contextSelected ? "运行中" : "运行"}</span>
            <em>{contextReadOnly ? "历史只读" : contextSelected ? "从素材继续" : "正在选择"}</em>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="task-context-rerun-analysis"
            disabled={!contextSelected || runInProgress}
            onClick={() => {
              void runContextAction("analysis");
            }}
          >
            <span>重跑分析</span>
            <em>SAM + OCR</em>
          </button>
        </div>
      )}
    </main>
  );
}

function EditorWorkspace({
  activeCase,
  assetPlan,
  selectedAssetId,
  figureUrl,
  canUndo,
  onBackToBoard,
  onSelectAsset,
  onChangeAssetPlan,
  onBeginAssetEdit,
  onUndo,
  onNext,
  onProcessAssets,
  onDelete,
  onRerunAnalysis,
  runInProgress
}: {
  activeCase: CaseDetail | null;
  assetPlan: AssetPlan | null;
  selectedAssetId: string;
  figureUrl: string;
  canUndo: boolean;
  onBackToBoard: () => void;
  onSelectAsset: (id: string) => void;
  onChangeAssetPlan: (plan: AssetPlan, options?: AssetPlanChangeOptions) => void;
  onBeginAssetEdit: () => void;
  onUndo: () => void;
  onNext: () => void;
  onProcessAssets: (assetIds: string[], plan: AssetPlan) => Promise<AssetPlan>;
  onDelete: () => void;
  onRerunAnalysis: () => void;
  runInProgress: boolean;
}) {
  const editorRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<CanvasMode>("select");
  const [zoom, setZoom] = useState(0.72);
  const [assetView, setAssetView] = useState<AssetEditorView>("extraction");

  const changeZoom = useCallback((delta: number) => {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 0.25, 2.5));
  }, []);

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;

    function handleWheel(event: globalThis.WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      if (event.target instanceof Element && event.target.closest(".canvas-stage")) {
        changeZoom(event.deltaY < 0 ? 0.03 : -0.03);
      }
    }

    root.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    return () => root.removeEventListener("wheel", handleWheel, { capture: true });
  }, [changeZoom]);

  const topbarTarget = typeof document !== "undefined" ? document.getElementById("drawai-view-controls") : null;
  const topbarPortal = topbarTarget
    ? createPortal(
        <div className="editor-banner-controls assets-banner-controls">
          <button className="home-button" title="返回任务" aria-label="返回任务" onClick={onBackToBoard}>
            <HomeIcon />
          </button>
          <div className="editor-title">
            <div>
              <strong>{activeCase?.case.name || "未选择图片"}</strong>
              <span>{humanize(activeCase?.case.status || "idle")} · {humanize(activeCase?.case.stage || "select a case")}</span>
            </div>
          </div>
          <div className={`asset-type-switch is-${assetView}`} role="tablist" aria-label="素材编辑模式">
            <span className="asset-type-switch__thumb" aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={assetView === "extraction"}
              className={assetView === "extraction" ? "active" : ""}
              onClick={() => setAssetView("extraction")}
            >
              <span className="asset-type-switch__index">1</span>
              提取
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={assetView === "processing"}
              className={assetView === "processing" ? "active" : ""}
              onClick={() => setAssetView("processing")}
            >
              <span className="asset-type-switch__index">2</span>
              处理
            </button>
          </div>
          <div className="editor-toolbar">
            {assetView === "extraction" ? (
              <>
                <div className="tool-group">
                  <button className={mode === "select" ? "active icon-button" : "icon-button"} title="选择" disabled={!assetPlan} onClick={() => setMode("select")} aria-label="选择">
                    <SelectToolIcon />
                  </button>
                  <button className={mode === "add" ? "active icon-button" : "icon-button"} title="新增矩形框" disabled={!assetPlan} onClick={() => setMode("add")} aria-label="新增矩形框">
                    <AddBoxToolIcon />
                  </button>
                  <button className={mode === "polygon" ? "active icon-button" : "icon-button"} title="多边形框选" disabled={!assetPlan} onClick={() => setMode("polygon")} aria-label="多边形框选">
                    <PolygonToolIcon />
                  </button>
                  <button
                    className="icon-button"
                    title="重跑结构提取（SAM）+ OCR"
                    disabled={!activeCase || runInProgress}
                    onClick={onRerunAnalysis}
                    aria-label="重跑结构提取（SAM）+ OCR"
                  >
                    <MaskToolIcon />
                  </button>
                  <button
                    className="icon-button"
                    title="重跑 OCR 解析（走完整分析链）"
                    disabled={!activeCase || runInProgress}
                    onClick={onRerunAnalysis}
                    aria-label="重跑 OCR 解析"
                  >
                    <TextToolIcon />
                  </button>
                  <button className="icon-button" title="撤销 Command+Z" disabled={!canUndo} onClick={onUndo} aria-label="撤销">
                    <UndoToolIcon />
                  </button>
                </div>
                <div className="tool-group">
                  <button className="icon-button" title="缩小" onClick={() => changeZoom(-0.1)}>−</button>
                  <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                  <button className="icon-button" title="放大" onClick={() => changeZoom(0.1)}>+</button>
                </div>
              </>
            ) : (
              <div className="toolbar-note">按每个素材的处理模式执行</div>
            )}
          </div>
          <div className="editor-actions">
            <button
              className={runInProgress ? "primary run-button running" : "primary run-button"}
              disabled={!assetPlan || runInProgress}
              onClick={onNext}
            >
              {runInProgress && <ButtonSpinner />}
              {runInProgress ? "运行中" : "运行"}
            </button>
          </div>
        </div>,
        topbarTarget
      )
    : null;

  return (
    <>
      {topbarPortal}
      <main ref={editorRef} className="editor-workspace">
        <div className="asset-stage" key={assetView} data-asset-view={assetView}>
        {assetView === "extraction" ? (
          <CanvasEditor
            assetPlan={assetPlan}
            selectedAssetId={selectedAssetId}
            figureUrl={figureUrl}
            mode={mode}
            zoom={zoom}
            onSelect={onSelectAsset}
            onChange={onChangeAssetPlan}
            onBeginEdit={onBeginAssetEdit}
            onDelete={onDelete}
          />
        ) : (
          <AssetProcessingPanel
            assetPlan={assetPlan}
            selectedAssetId={selectedAssetId}
            figureUrl={figureUrl}
            onSelect={onSelectAsset}
            onChange={onChangeAssetPlan}
            onBeginEdit={onBeginAssetEdit}
            onProcessAssets={onProcessAssets}
            onEditExtraction={(id, nextMode = "select") => {
              onSelectAsset(id);
              setMode(nextMode);
              setAssetView("extraction");
            }}
          />
        )}
        </div>
      </main>
    </>
  );
}

function NewBatchForm({
  settingsRefreshToken,
  onSubmitted,
  onOpenSettings,
  onCreated,
  onError
}: {
  settingsRefreshToken: number;
  onSubmitted: () => void;
  onOpenSettings: () => void;
  onCreated: (detail: BatchDetail) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preparingUpload, setPreparingUpload] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<UploadConfirmation | null>(null);
  const [selectedUploadIds, setSelectedUploadIds] = useState<Set<string>>(() => new Set());
  const [taskTitle, setTaskTitle] = useState("");
  const [workflowTemplates, setWorkflowTemplates] = useState<WorkflowTemplate[]>([]);
  const [selectedWorkflowTemplateId, setSelectedWorkflowTemplateId] = useState("default_drawai_dag");
  const [selectedExecutionMode, setSelectedExecutionMode] = useState<UploadEngineMode>("agent");
  const [agentSettingsDraft, setAgentSettingsDraft] = useState<WorkbenchAgentSettings>(DEFAULT_WORKBENCH_AGENT_SETTINGS);
  const [agentChoices, setAgentChoices] = useState<WorkbenchAgentDiscovery[]>([]);
  const [apiPresets, setApiPresets] = useState<ApiPreset[]>([]);
  const [agentSearch, setAgentSearch] = useState("");
  const [llmSearch, setLlmSearch] = useState("");
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const continueFileInputRef = useRef<HTMLInputElement>(null);
  const uploadFileRows = useMemo(() => pendingUpload?.files.map((item) => ({
    id: uploadFileId(item),
    label: uploadFileLabel(item),
    size: formatBytes(item.file.size)
  })) || [], [pendingUpload]);
  const selectedCount = uploadFileRows.filter((row) => selectedUploadIds.has(row.id)).length;
  const allUploadsSelected = uploadFileRows.length > 0 && selectedCount === uploadFileRows.length;
  const selectedAgent = agentChoices.find((agent) => agent.provider_id === agentSettingsDraft.selected_provider_id) || null;
  const llmPresets = apiPresets.filter(isLlmApiPreset);
  const selectedLlmPreset = llmPresets.find((preset) => preset.id === agentSettingsDraft.llm_api_preset_id) || null;
  const selectedLlmEndpoints = selectedLlmPreset ? llmPresetEndpoints(selectedLlmPreset) : [];
  const selectedLlmEndpoint = selectedLlmEndpoints.find(
    (endpoint) => endpoint.id === agentSettingsDraft.llm_endpoint_id
  ) || selectedLlmEndpoints[0] || null;
  const selectedLlmCompatibleAgents = compatibleAgentsForEndpoint(agentChoices, selectedLlmEndpoint);
  const selectedLlmAgent = selectedLlmCompatibleAgents.find(
    (agent) => agent.provider_id === agentSettingsDraft.selected_provider_id
  ) || selectedLlmCompatibleAgents[0] || null;
  const selectedAgentLlmPresets = compatibleLlmPresetsForAgent(selectedAgent, apiPresets);
  const selectedAgentLlmPreset = selectedAgentLlmPresets.find(
    (preset) => preset.id === agentSettingsDraft.llm_api_preset_id
  ) || null;
  const selectedAgentLlmEndpoints = selectedAgentLlmPreset
    ? compatibleEndpointsForAgent(selectedAgent, selectedAgentLlmPreset)
    : [];
  const selectedAgentLlmEndpoint = selectedAgentLlmEndpoints.find(
    (endpoint) => endpoint.id === agentSettingsDraft.llm_endpoint_id
  ) || selectedAgentLlmEndpoints[0] || null;
  const filteredAgentChoices = filterUploadAgents(agentChoices, agentSearch);
  const filteredLlmPresets = filterUploadLlmPresets(llmPresets, llmSearch);
  const llmThinking = llmThinkingEnabled(agentSettingsDraft.llm_extra_body);

  useEffect(() => {
    let canceled = false;
    Promise.all([listWorkflowTemplates(), getWorkbenchAgentSettings(true), getApiPresets()])
      .then(([workflowResponse, agentResponse, apiResponse]) => {
        if (canceled) return;
        setWorkflowTemplates(workflowResponse.templates);
        setSelectedWorkflowTemplateId((current) =>
          workflowResponse.templates.some((template) => template.template_id === current)
            ? current
            : workflowResponse.templates[0]?.template_id || "default_drawai_dag"
        );
        setAgentSettingsDraft(normalizeWorkbenchAgentDraft(agentResponse.settings));
        setAgentChoices(sortWorkbenchAgentsForDisplay(agentResponse.agents.filter((agent) => agent.available)));
        setApiPresets(apiResponse.presets || []);
      })
      .catch((err) => {
        if (!canceled) onError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      canceled = true;
    };
  }, [settingsRefreshToken, onError]);

  useEffect(() => {
    if (!pendingUpload) {
      setSelectedUploadIds(new Set());
      return;
    }
    const validIds = new Set(pendingUpload.files.map((item) => uploadFileId(item)));
    setSelectedUploadIds((current) => new Set([...current].filter((id) => validIds.has(id))));
  }, [pendingUpload]);

  async function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const dropped = await selectedUploadFilesFromDrop(event);
    await submitFiles(dropped, { append: Boolean(pendingUpload) });
  }

  async function submitFiles(droppedFiles: SelectedUploadFile[], options: { append?: boolean } = {}) {
    const supported = droppedFiles.filter((item) => isSupportedUpload(item.file));
    if (droppedFiles.length === 0 || supported.length === 0) {
      setUploadError("请拖入图片、ZIP 文件，或包含图片的文件夹。");
      return;
    }
    if (submitting || preparingUpload) return;
    try {
      setPreparingUpload(true);
      setUploadError("");
      const uploadFiles = options.append && pendingUpload ? mergeUploadFiles(pendingUpload.files, supported) : supported;
      const confirmation = await buildUploadConfirmation(uploadFiles);
      if (confirmation.images.length === 0) {
        setUploadError("没有解析到支持的图片。请上传 PNG、JPG、WEBP，或包含这些图片的 ZIP。");
        return;
      }
      setPendingUpload(confirmation);
      if (!options.append || !taskTitle.trim()) {
        setTaskTitle(uploadTaskTitleFromConfirmation(confirmation));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreparingUpload(false);
    }
  }

  async function rebuildPendingUpload(files: SelectedUploadFile[]) {
    if (files.length === 0) {
      setPendingUpload(null);
      setTaskTitle("");
      setUploadError("");
      return;
    }
    const confirmation = await buildUploadConfirmation(files);
    if (confirmation.images.length === 0) {
      setPendingUpload(null);
      setTaskTitle("");
      setUploadError("没有剩余支持的图片。");
      return;
    }
    setPendingUpload(confirmation);
  }

  function toggleUploadSelection(id: string) {
    setSelectedUploadIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllUploads() {
    setSelectedUploadIds(allUploadsSelected ? new Set() : new Set(uploadFileRows.map((row) => row.id)));
  }

  function deleteSelectedUploads() {
    if (!pendingUpload || selectedUploadIds.size === 0) return;
    const nextFiles = pendingUpload.files.filter((item) => !selectedUploadIds.has(uploadFileId(item)));
    setSelectedUploadIds(new Set());
    void rebuildPendingUpload(nextFiles);
  }

  function chooseExecutionMode(mode: UploadEngineMode) {
    setSelectedExecutionMode(mode);
    if (mode === "llm") {
      const preset = selectedLlmPreset || llmPresets[0] || null;
      if (preset) chooseLlmPreset(preset);
    }
  }

  function chooseLlmPreset(preset: ApiPreset) {
    const endpoints = llmPresetEndpoints(preset);
    const currentEndpoint = endpoints.find((item) => item.id === agentSettingsDraft.llm_endpoint_id) || null;
    const endpoint = (
      currentEndpoint && compatibleAgentsForEndpoint(agentChoices, currentEndpoint).length > 0
        ? currentEndpoint
        : endpoints.find((item) => compatibleAgentsForEndpoint(agentChoices, item).length > 0)
    ) || currentEndpoint || endpoints[0];
    if (!endpoint) return;
    const agents = compatibleAgentsForEndpoint(agentChoices, endpoint);
    const agent = agents.find((item) => item.provider_id === agentSettingsDraft.selected_provider_id) || agents[0] || null;
    setSelectedExecutionMode("llm");
    setAgentSettingsDraft((current) => ({
      ...agentSettingsWithLlmSelection(current, preset, endpoint),
      selected_provider_id: agent?.provider_id || current.selected_provider_id
    }));
  }

  function chooseLlmEndpoint(endpoint: ApiPresetEndpoint) {
    if (!selectedLlmPreset) return;
    const agents = compatibleAgentsForEndpoint(agentChoices, endpoint);
    const agent = agents.find((item) => item.provider_id === agentSettingsDraft.selected_provider_id) || agents[0] || null;
    setAgentSettingsDraft((current) => ({
      ...agentSettingsWithLlmSelection(current, selectedLlmPreset, endpoint),
      selected_provider_id: agent?.provider_id || current.selected_provider_id
    }));
  }

  function chooseLlmAgent(agent: WorkbenchAgentDiscovery) {
    if (!selectedLlmPreset || !selectedLlmEndpoint) return;
    setAgentSettingsDraft((current) => ({
      ...agentSettingsWithLlmSelection(current, selectedLlmPreset, selectedLlmEndpoint),
      selected_provider_id: agent.provider_id
    }));
  }

  function chooseUploadAgent(agent: WorkbenchAgentDiscovery) {
    setAgentSettingsDraft((current) => {
      const selected = apiPresets.find((preset) => preset.id === current.llm_api_preset_id) || null;
      const preset = selected && compatibleEndpointsForAgent(agent, selected).length > 0
        ? selected
        : compatibleLlmPresetsForAgent(agent, apiPresets)[0] || null;
      const endpoint = preferredCompatibleEndpoint(agent, preset, current.llm_endpoint_id);
      if (!preset || !endpoint) {
        return { ...current, selected_provider_id: agent.provider_id };
      }
      return {
        ...agentSettingsWithLlmSelection(current, preset, endpoint),
        selected_provider_id: agent.provider_id
      };
    });
  }

  async function confirmUpload() {
    if (!pendingUpload || submitting) return;
    const normalizedAgentSettings = normalizeWorkbenchAgentDraft(agentSettingsDraft);
    if (selectedExecutionMode === "llm" && (!selectedLlmPreset || !selectedLlmEndpoint || !selectedLlmAgent)) {
      setUploadError("LLM 模式需要选择 LLM 预设、Endpoint 和兼容 Harness。");
      return;
    }
    if (
      selectedExecutionMode === "agent" &&
      selectedAgent?.api_preset_types.length &&
      (!selectedAgentLlmPreset || !selectedAgentLlmEndpoint)
    ) {
      setUploadError(`${selectedAgent.label} 需要选择兼容的 LLM 预设和 Endpoint。`);
      return;
    }
    try {
      setSubmitting(true);
      setUploadError("");
      const form = new FormData();
      form.set("name", taskTitle.trim() || uploadTaskTitleFromConfirmation(pendingUpload));
      form.set("input_mode", "upload");
      form.set("max_concurrent_cases", "10");
      form.set("auto_run_svg_after_analysis", "true");
      form.set("workflow_template_id", selectedWorkflowTemplateId);
      form.set("execution_mode", "agent");
      form.set("agent_settings", JSON.stringify(normalizedAgentSettings));
      pendingUpload.files.forEach((item) => form.append("files", item.file, item.relativePath));
      const detail = await createUploadBatch(form);
      await onCreated(detail);
      onSubmitted();
    } catch (err) {
      setSubmitting(false);
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="new-batch">
      <div className="new-batch-source">
        {pendingUpload ? (
          <div className="upload-confirmation">
            <section className="upload-task-files" aria-label="上传文件">
              <div className="upload-file-list" role="list" aria-label="已选择文件">
                <div className="upload-file-toolbar">
                  <input
                    ref={continueFileInputRef}
                    type="file"
                    multiple
                    accept=".png,.jpg,.jpeg,.webp,.zip,image/png,image/jpeg,image/webp,application/zip"
                    disabled={preparingUpload || submitting}
                    onChange={(event) => {
                      const files = selectedUploadFilesFromFileList(event.currentTarget.files);
                      event.currentTarget.value = "";
                      void submitFiles(files, { append: true });
                    }}
                  />
                  <button
                    type="button"
                    className={allUploadsSelected ? "upload-file-icon-button active" : "upload-file-icon-button"}
                    disabled={uploadFileRows.length === 0 || submitting}
                    aria-label={allUploadsSelected ? "取消全选" : "全选"}
                    title={allUploadsSelected ? "取消全选" : "全选"}
                    onClick={toggleAllUploads}
                  >
                    <UploadSelectAllIcon />
                  </button>
                  <button
                    type="button"
                    className={selectedCount > 0 ? "upload-file-icon-button active" : "upload-file-icon-button"}
                    disabled={selectedCount === 0 || submitting}
                    aria-label="删除选中文件"
                    title="删除选中文件"
                    onClick={deleteSelectedUploads}
                  >
                    <UploadTrashIcon />
                  </button>
                  <button
                    type="button"
                    className="upload-file-icon-button"
                    disabled={preparingUpload || submitting}
                    aria-label={preparingUpload ? "解析中" : "继续上传"}
                    title={preparingUpload ? "解析中" : "继续上传"}
                    onClick={() => continueFileInputRef.current?.click()}
                  >
                    <UploadMoreIcon />
                  </button>
                </div>
                {uploadFileRows.map((row) => (
                  <label className={selectedUploadIds.has(row.id) ? "upload-file-row selected" : "upload-file-row"} role="listitem" key={row.id}>
                    <input
                      type="checkbox"
                      checked={selectedUploadIds.has(row.id)}
                      disabled={submitting}
                      onChange={() => toggleUploadSelection(row.id)}
                    />
                    <strong>{row.label}</strong>
                    <em>{row.size}</em>
                  </label>
                ))}
              </div>
              {pendingUpload.zipErrors.length > 0 && (
                <div className="upload-zip-warnings">
                  {pendingUpload.zipErrors.map((warning) => <span key={warning}>{warning}</span>)}
                </div>
              )}
            </section>
            <section className="upload-task-settings" aria-label="任务运行设置">
              <div className="upload-settings-fields">
                <label className="settings-field upload-title-field">
                  <span>任务标题</span>
                  <input
                    value={taskTitle}
                    disabled={submitting}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    placeholder={uploadTaskTitleFromConfirmation(pendingUpload)}
                    autoComplete="off"
                  />
                </label>
                <div className="upload-settings-section">
                  <span className="upload-setting-label">工作流</span>
                  <div className="upload-workflow-grid" aria-label="选择工作流">
                    {workflowTemplates.map((template) => {
                      const selected = selectedWorkflowTemplateId === template.template_id;
                      return (
                        <button
                          type="button"
                          key={template.template_id}
                          className={selected ? "upload-workflow-card active" : "upload-workflow-card"}
                          disabled={submitting}
                          aria-pressed={selected}
                          onClick={() => setSelectedWorkflowTemplateId(template.template_id)}
                        >
                          <UploadWorkflowThumbnail template={template} />
                          <span className="upload-workflow-copy">
                            <strong>{template.name}</strong>
                            <em>{workflowTemplateSummary(template)}</em>
                          </span>
                        </button>
                      );
                    })}
                    {workflowTemplates.length === 0 && <div className="upload-option-empty">暂无可选工作流</div>}
                  </div>
                </div>
                <div className="upload-settings-section">
                  <span className="upload-setting-label">引擎</span>
                  <div className="upload-mode-grid" role="tablist" aria-label="选择运行引擎">
                    <button
                      type="button"
                      className={selectedExecutionMode === "agent" ? "upload-mode-card active" : "upload-mode-card"}
                      disabled={submitting}
                      role="tab"
                      aria-selected={selectedExecutionMode === "agent"}
                      onClick={() => chooseExecutionMode("agent")}
                    >
                      <span className="upload-engine-logo settings-provider-logo settings-provider-logo-custom" aria-hidden="true">
                        <SettingsNavIcon icon="agent" />
                      </span>
                      <span className="upload-engine-copy">
                        <strong>Agent 模式</strong>
                        <em>{selectedAgent?.label || "选择 Agent"}</em>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={selectedExecutionMode === "llm" ? "upload-mode-card upload-mode-card-llm active" : "upload-mode-card upload-mode-card-llm"}
                      disabled={submitting}
                      role="tab"
                      aria-selected={selectedExecutionMode === "llm"}
                      onClick={() => chooseExecutionMode("llm")}
                    >
                      <span className="upload-engine-logo settings-provider-logo settings-provider-logo-custom" aria-hidden="true">
                        <SettingsNavIcon icon="llm" />
                      </span>
                      <span className="upload-engine-copy">
                        <strong>LLM 模式</strong>
                        <em>
                          {selectedLlmPreset
                            ? `${selectedLlmEndpoint?.model || selectedLlmPreset.label || selectedLlmPreset.id}${selectedLlmAgent ? ` · ${selectedLlmAgent.label}` : ""}`
                            : "选择 LLM 与 Harness"}
                        </em>
                      </span>
                    </button>
                  </div>
                </div>
                {selectedExecutionMode === "agent" ? (
                  <div className="upload-engine-settings">
                    <input
                      className="upload-choice-search"
                      value={agentSearch}
                      disabled={submitting}
                      onChange={(event) => setAgentSearch(event.target.value)}
                      placeholder="搜索 Agent"
                      aria-label="搜索 Agent"
                    />
                    <div className="upload-provider-grid" aria-label="选择 Agent">
                      {filteredAgentChoices.map((agent) => {
                        const agentIcon = agentProviderIconForId(agent.provider_id);
                        const selected = agent.provider_id === agentSettingsDraft.selected_provider_id;
                        return (
                          <button
                            type="button"
                            key={agent.provider_id}
                            className={selected ? "upload-provider-card active" : "upload-provider-card"}
                            disabled={submitting}
                            aria-pressed={selected}
                            onClick={() => chooseUploadAgent(agent)}
                          >
                            <span
                              className={`upload-engine-logo settings-provider-logo${agentIcon ? "" : " settings-provider-logo-custom"}`}
                              style={agentIcon ? ({ "--provider-color": agentIcon.accent_color } as CSSProperties) : undefined}
                              aria-hidden="true"
                            >
                              {agentIcon ? <img src={agentIcon.icon_url} alt="" /> : <SettingsNavIcon icon="agent" />}
                            </span>
                            <span className="upload-provider-copy">
                              <strong>{agent.label}</strong>
                              <em>{agent.kind.toUpperCase()}</em>
                            </span>
                          </button>
                        );
                      })}
                      {filteredAgentChoices.length === 0 && <div className="upload-option-empty">暂无匹配 Agent</div>}
                    </div>
                    <div className="upload-runtime-options">
                      {selectedAgent?.api_preset_types.length ? (
                        <>
                          <label className="settings-field upload-compact-field">
                            <span>LLM 预设</span>
                            <select
                              value={selectedAgentLlmPreset?.id || ""}
                              disabled={submitting}
                              onChange={(event) => {
                                const preset = selectedAgentLlmPresets.find((item) => item.id === event.target.value) || null;
                                const endpoint = preferredCompatibleEndpoint(selectedAgent, preset, agentSettingsDraft.llm_endpoint_id);
                                if (preset && endpoint) {
                                  setAgentSettingsDraft((current) => agentSettingsWithLlmSelection(current, preset, endpoint));
                                }
                              }}
                            >
                              <option value="">未选择</option>
                              {selectedAgentLlmPresets.map((preset) => (
                                <option key={preset.id} value={preset.id}>{preset.label || preset.id}</option>
                              ))}
                            </select>
                          </label>
                          <label className="settings-field upload-compact-field">
                            <span>Endpoint</span>
                            <select
                              value={selectedAgentLlmEndpoint?.id || ""}
                              disabled={submitting || !selectedAgentLlmPreset}
                              onChange={(event) => {
                                const endpoint = selectedAgentLlmEndpoints.find((item) => item.id === event.target.value);
                                if (selectedAgentLlmPreset && endpoint) {
                                  setAgentSettingsDraft((current) => agentSettingsWithLlmSelection(current, selectedAgentLlmPreset, endpoint));
                                }
                              }}
                            >
                              <option value="">未选择</option>
                              {selectedAgentLlmEndpoints.map((endpoint) => (
                                <option key={endpoint.id} value={endpoint.id}>
                                  {endpoint.label} · {endpoint.model}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      ) : (
                        <label className="settings-field upload-compact-field">
                          <span>模型覆盖</span>
                          <input
                            value={agentSettingsDraft.model}
                            disabled={submitting}
                            onChange={(event) => setAgentSettingsDraft((current) => ({ ...current, model: event.target.value }))}
                            placeholder="留空使用所选 Agent 默认"
                            autoComplete="off"
                          />
                        </label>
                      )}
                      <label className="settings-field upload-compact-field">
                        <span>推理强度</span>
                        <select
                          value={agentSettingsDraft.reasoning_effort}
                          disabled={submitting}
                          onChange={(event) => setAgentSettingsDraft((current) => ({ ...current, reasoning_effort: event.target.value }))}
                        >
                          <option value="">默认</option>
                          <option value="none">none</option>
                          <option value="minimal">minimal</option>
                          <option value="low">low</option>
                          <option value="medium">medium</option>
                          <option value="high">high</option>
                          <option value="xhigh">xhigh</option>
                        </select>
                      </label>
                      {!selectedAgent?.api_preset_types.length && (
                        <label className="settings-toggle-row">
                          <input
                            type="checkbox"
                            checked={agentSettingsDraft.fast}
                            disabled={submitting}
                            onChange={(event) => setAgentSettingsDraft((current) => ({ ...current, fast: event.target.checked }))}
                          />
                          <span>Fast 模式</span>
                        </label>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="upload-engine-settings">
                    <input
                      className="upload-choice-search"
                      value={llmSearch}
                      disabled={submitting}
                      onChange={(event) => setLlmSearch(event.target.value)}
                      placeholder="搜索 LLM 配置"
                      aria-label="搜索 LLM 配置"
                    />
                    <div className="upload-provider-grid" aria-label="选择 LLM 配置">
                      {filteredLlmPresets.map((preset) => {
                        const presetIcon = apiPresetIconForPreset(preset);
                        const selected = selectedLlmPreset?.id === preset.id;
                        return (
                          <button
                            type="button"
                            key={preset.id}
                            className={selected ? "upload-provider-card active" : "upload-provider-card"}
                            disabled={submitting}
                            aria-pressed={selected}
                            onClick={() => chooseLlmPreset(preset)}
                          >
                            <span
                              className={`upload-engine-logo settings-provider-logo${presetIcon ? "" : " settings-provider-logo-custom"}`}
                              style={presetIcon ? ({ "--provider-color": presetIcon.accent_color } as CSSProperties) : undefined}
                              aria-hidden="true"
                            >
                              <PresetIconImage icon={presetIcon} fallback={<SettingsNavIcon icon="llm" />} />
                            </span>
                            <span className="upload-provider-copy">
                              <strong>{preset.label || preset.id}</strong>
                              <em>{llmPresetEndpoints(preset).map((endpoint) => endpoint.model).join(" · ")}</em>
                            </span>
                          </button>
                        );
                      })}
                      {filteredLlmPresets.length === 0 && <div className="upload-option-empty">暂无匹配 LLM 配置</div>}
                    </div>
                    <div className="upload-runtime-options">
                      <label className="settings-field upload-compact-field">
                        <span>Endpoint</span>
                        <select
                          value={selectedLlmEndpoint?.id || ""}
                          disabled={submitting || !selectedLlmPreset}
                          onChange={(event) => {
                            const endpoint = selectedLlmEndpoints.find((item) => item.id === event.target.value);
                            if (endpoint) chooseLlmEndpoint(endpoint);
                          }}
                        >
                          <option value="">未选择</option>
                          {selectedLlmEndpoints.map((endpoint) => (
                            <option key={endpoint.id} value={endpoint.id}>
                              {endpoint.label} · {endpoint.model}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="settings-field upload-compact-field">
                        <span>Harness</span>
                        <select
                          value={selectedLlmAgent?.provider_id || ""}
                          disabled={submitting || !selectedLlmEndpoint || selectedLlmCompatibleAgents.length === 0}
                          onChange={(event) => {
                            const agent = selectedLlmCompatibleAgents.find((item) => item.provider_id === event.target.value);
                            if (agent) chooseLlmAgent(agent);
                          }}
                        >
                          <option value="">
                            {selectedLlmCompatibleAgents.length > 0 ? "未选择" : "无兼容 Harness"}
                          </option>
                          {selectedLlmCompatibleAgents.map((agent) => (
                            <option key={agent.provider_id} value={agent.provider_id}>{agent.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="settings-field upload-compact-field">
                        <span>推理强度</span>
                        <select
                          value={agentSettingsDraft.reasoning_effort}
                          disabled={submitting}
                          onChange={(event) => setAgentSettingsDraft((current) => ({ ...current, reasoning_effort: event.target.value }))}
                        >
                          <option value="">默认</option>
                          <option value="none">none</option>
                          <option value="minimal">minimal</option>
                          <option value="low">low</option>
                          <option value="medium">medium</option>
                          <option value="high">high</option>
                          <option value="xhigh">xhigh</option>
                        </select>
                      </label>
                      {selectedLlmAgent?.provider_id === "drawai_tool_agent" && (
                        <label className="settings-toggle-row">
                          <input
                            type="checkbox"
                            checked={llmThinking}
                            disabled={submitting}
                            onChange={(event) => setAgentSettingsDraft((current) => ({
                              ...current,
                              llm_extra_body: llmExtraBodyWithThinking(current.llm_extra_body, event.target.checked)
                            }))}
                          />
                          <span>Thinking</span>
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>
              {uploadError && <p className="upload-error">{uploadError}</p>}
              <div className="upload-confirmation-actions">
                <button type="button" className="upload-settings-shortcut" disabled={submitting} onClick={onOpenSettings} aria-label="打开设置">
                  <SettingsIcon />
                  <span>设置</span>
                </button>
                <button type="button" className="primary" disabled={submitting} onClick={() => void confirmUpload()}>
                  {submitting && <ButtonSpinner />}
                  {submitting ? "提交中" : "提交"}
                </button>
              </div>
            </section>
          </div>
        ) : (
          <div
            className={`${dragActive ? "upload-dropzone active" : "upload-dropzone"} ${preparingUpload ? "submitting" : ""}`}
            onDragEnter={(event) => {
              event.preventDefault();
              if (preparingUpload) return;
              setDragActive(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              event.preventDefault();
              if (event.currentTarget === event.target) setDragActive(false);
            }}
            onDrop={handleDrop}
          >
            <div className="upload-mark" aria-hidden="true">
              {preparingUpload ? <ButtonSpinner /> : <UploadIcon />}
            </div>
            <strong>{preparingUpload ? "解析中..." : "拖入图片、ZIP 或文件夹"}</strong>
            <span>支持一次选择多张 PNG、JPG、WEBP，也可以拖入 ZIP 或文件夹</span>
            <button
              type="button"
              className="upload-select-button"
              disabled={preparingUpload}
              onClick={() => fileInputRef.current?.click()}
            >
              选择图片
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.zip,image/png,image/jpeg,image/webp,application/zip"
              disabled={preparingUpload}
              onChange={(event) => {
                const files = selectedUploadFilesFromFileList(event.currentTarget.files);
                event.currentTarget.value = "";
                void submitFiles(files);
              }}
            />
            {uploadError && <p className="upload-error">{uploadError}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

function uploadFileId(item: SelectedUploadFile): string {
  return [
    uploadFileLabel(item),
    item.file.name,
    item.file.size,
    item.file.lastModified
  ].join("\0");
}

function uploadFileLabel(item: SelectedUploadFile): string {
  return (item.relativePath || item.file.name).replace(/\\/g, "/").replace(/^\/+/, "") || item.file.name;
}

function mergeUploadFiles(current: SelectedUploadFile[], incoming: SelectedUploadFile[]): SelectedUploadFile[] {
  const merged = [...current];
  const seen = new Set(current.map((item) => uploadFileId(item)));
  for (const item of incoming) {
    const id = uploadFileId(item);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(item);
  }
  return merged;
}

function uploadTaskTitleFromConfirmation(confirmation: UploadConfirmation): string {
  const title = (confirmation.title || confirmation.images[0]?.name || "DrawAI 任务").trim();
  return stripUploadFileExtension(title) || "DrawAI 任务";
}

function stripUploadFileExtension(value: string): string {
  const clean = value.replace(/\\/g, "/").split("/").filter(Boolean).pop() || value;
  return clean.replace(/\.(png|jpe?g|webp|zip)$/i, "");
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size >= 10 || unitIndex === 0 ? Math.round(size) : size.toFixed(1)} ${units[unitIndex]}`;
}

function filterUploadAgents(agents: WorkbenchAgentDiscovery[], query: string): WorkbenchAgentDiscovery[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return agents;
  return agents.filter((agent) =>
    [
      agent.provider_id,
      agent.label,
      agent.kind,
      agent.workflow_provider_id,
      agent.description,
      agent.command.join(" ")
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle)
  );
}

function filterUploadLlmPresets(presets: ApiPreset[], query: string): ApiPreset[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return presets;
  return presets.filter((preset) =>
    [
      preset.id,
      preset.label,
      preset.type,
      ...llmPresetEndpoints(preset).flatMap((endpoint) => [
        endpoint.id,
        endpoint.label,
        endpoint.type,
        endpoint.base_url,
        endpoint.model,
        endpoint.api_key_env
      ])
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle)
  );
}

function workflowTemplateSummary(template: WorkflowTemplate): string {
  const nodeCount = template.nodes.length;
  const edgeCount = template.edges.length;
  return `${nodeCount} 节点 · ${edgeCount} 连接`;
}

function UploadWorkflowThumbnail({ template }: { template: WorkflowTemplate }) {
  const nodes = template.nodes.slice(0, 6);
  return (
    <span className="upload-workflow-thumbnail" aria-hidden="true">
      {nodes.length === 0 ? (
        <span className="upload-workflow-node empty" />
      ) : (
        nodes.map((node, index) => (
          <span
            key={node.node_id}
            className={`upload-workflow-node ${uploadWorkflowNodeClass(node.node_type)}`}
            style={{ "--node-index": index } as CSSProperties}
          />
        ))
      )}
    </span>
  );
}

function uploadWorkflowNodeClass(nodeType: string): string {
  if (nodeType.includes("agent")) return "agent";
  if (nodeType.includes("export") || nodeType.includes("package")) return "output";
  if (nodeType.includes("processor") || nodeType.includes("detect") || nodeType.includes("parse")) return "processor";
  return "default";
}

function llmThinkingEnabled(extraBody: Record<string, unknown>): boolean {
  const reasoning = extraBody.reasoning;
  if (isWorkbenchAgentJsonObject(reasoning)) return reasoning.enabled === true;
  return false;
}

function llmExtraBodyWithThinking(extraBody: Record<string, unknown>, enabled: boolean): Record<string, unknown> {
  const reasoning = isWorkbenchAgentJsonObject(extraBody.reasoning) ? { ...extraBody.reasoning } : {};
  reasoning.enabled = enabled;
  return {
    ...extraBody,
    reasoning
  };
}

function BackendStatusIndicator({ health, healthError }: { health: HealthResponse | null; healthError: string }) {
  const services = Object.entries(health?.runtime_services || {});
  const runtimeRows = runtimeStatusRows(health);
  const allModelsOnline = Boolean(health && services.length > 0 && services.every(([, service]) => service.status === "online"));
  const connected = Boolean(health && health.status === "ok" && allModelsOnline);
  const offlineServices = services.filter(([, service]) => service.status !== "online");
  const onlineCount = services.filter(([, service]) => service.status === "online").length;
  const serviceTotal = services.length;
  const onlinePercent = serviceTotal > 0 ? Math.round((onlineCount / serviceTotal) * 100) : 0;
  const summary = backendStatusSummary(health, healthError, offlineServices);
  return (
    <div
      className={connected ? "backend-status connected" : "backend-status disconnected"}
      tabIndex={0}
      aria-label={summary}
    >
      <span className="backend-lamp" aria-hidden="true" />
      <div className="backend-status-popover" role="status">
        <div className="backend-popover-head">
          <div>
            <span>运行状态</span>
            <strong>{connected ? "后端已连接" : "后端异常"}</strong>
            <p>{summary}</p>
          </div>
          <div className={connected ? "backend-score online" : "backend-score offline"}>
            <strong>{serviceTotal > 0 ? `${onlineCount}/${serviceTotal}` : "0"}</strong>
            <span>在线</span>
          </div>
        </div>
        <div className="backend-health-bar" aria-hidden="true">
          <span style={{ width: `${onlinePercent}%` }} />
        </div>
        {runtimeRows.length > 0 ? (
          <div className="backend-runtime-map">
            <div className={health?.status === "ok" ? "backend-api-node online" : "backend-api-node offline"}>
              <span>API</span>
              <strong>{health?.status === "ok" ? "正常" : "离线"}</strong>
            </div>
            <div className="backend-service-links" aria-hidden="true">
              {runtimeRows.map((row) => (
                <span key={row.key} className={row.online ? "online" : "offline"} />
              ))}
            </div>
            <div className="backend-service-grid">
              {runtimeRows.map((row) => (
                <article key={row.key} className={row.online ? "backend-service-card online" : "backend-service-card offline"}>
                  <div className="backend-service-card-head">
                    <span aria-hidden="true" />
                    <strong>{row.label}</strong>
                    <em>{row.statusLabel}</em>
                  </div>
                  <p title={row.detail}>
                    {row.detail}
                  </p>
                  <div className="backend-service-activity" aria-label={`${row.label} 当前状态`}>
                    <span>
                      <strong>{row.activity.queued}</strong>
                      <small>排队</small>
                    </span>
                    <span>
                      <strong>{row.activity.running}</strong>
                      <small>Running</small>
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="backend-empty-state">
            <span aria-hidden="true" />
            <small>{healthError || "暂无运行服务状态。"}</small>
          </div>
        )}
      </div>
    </div>
  );
}

function backendStatusSummary(
  health: HealthResponse | null,
  healthError: string,
  offlineServices: Array<[string, { status: string; error?: string }]>
): string {
  if (!health) return healthError ? `后端 API 无法连接：${healthError}` : "后端 API 无法连接。";
  if (offlineServices.length === 0 && health.status === "ok") return "后端和模型服务都在线。";
  if (offlineServices.length === 0) return "后端已响应，但模型状态不完整。";
  return `离线模型：${offlineServices.map(([key]) => runtimeServiceLabel(key)).join("、")}。`;
}

function runtimeStatusRows(health: HealthResponse | null): RuntimeStatusRow[] {
  if (!health) return [];
  const services = health.runtime_services || {};
  const activity = health.runtime_activity || {};
  const preferredKeys = ["sam3", "ocr", "rmbg", "codex"];
  const keys = [...preferredKeys, ...Object.keys(services)].filter(uniqueRuntimeKey);
  return keys
    .filter((key) => services[key] || activity[key])
    .map((key) => runtimeStatusRow(key, services[key], activity[key]));
}

function uniqueRuntimeKey(key: string, index: number, keys: string[]): boolean {
  return keys.indexOf(key) === index;
}

function runtimeStatusRow(
  key: string,
  service: RuntimeServiceStatus | undefined,
  activity: RuntimeActivityStatus | undefined
): RuntimeStatusRow {
  const normalizedActivity = activity || { limit: 0, queued: 0, running: 0 };
  const online = service ? service.status === "online" : true;
  return {
    key,
    label: runtimeServiceLabel(key),
    online,
    statusLabel: runtimeStatusLabel(service, normalizedActivity),
    detail: runtimeStatusDetail(key, service, normalizedActivity),
    activity: normalizedActivity
  };
}

function runtimeStatusLabel(service: RuntimeServiceStatus | undefined, activity: RuntimeActivityStatus): string {
  if (activity.running > 0) return "运行中";
  if (activity.queued > 0) return "排队中";
  if (service && service.status !== "online") return "离线";
  return service ? "在线" : "待命";
}

function runtimeStatusDetail(
  key: string,
  service: RuntimeServiceStatus | undefined,
  activity: RuntimeActivityStatus
): string {
  const capacity = activity.limit > 0 ? `并发 ${activity.limit}` : "并发未配置";
  if (!service) return `${runtimeServiceLabel(key)} 本地执行队列 · ${capacity}`;
  if (service.status !== "online") return service.error || "离线";
  return `${service.base_url || "本地服务"} · ${capacity}`;
}

function runtimeServiceLabel(key: string): string {
  if (key === "sam3") return "SAM3";
  if (key === "ocr") return "OCR";
  if (key === "rmbg") return "RMBG";
  if (key === "codex") return "Codex";
  return key.toUpperCase();
}

function AssetProcessingPanel({
  assetPlan,
  selectedAssetId,
  figureUrl,
  onSelect,
  onChange,
  onBeginEdit,
  onProcessAssets,
  onEditExtraction
}: {
  assetPlan: AssetPlan | null;
  selectedAssetId: string;
  figureUrl: string;
  onSelect: (id: string) => void;
  onChange: (plan: AssetPlan, options?: AssetPlanChangeOptions) => void;
  onBeginEdit: () => void;
  onProcessAssets: (assetIds: string[], plan: AssetPlan) => Promise<AssetPlan>;
  onEditExtraction: (id: string, mode?: CanvasMode) => void;
}) {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [naturalSize, setNaturalSize] = useState({ width: 1, height: 1 });
  const [processingIds, setProcessingIds] = useState<string[]>([]);
  const [processingError, setProcessingError] = useState("");
  const [zoomElement, setZoomElement] = useState<AssetElement | null>(null);
  const rows = useMemo(
    () => (assetPlan?.elements || []).filter((element) => isEditorSourceStrategy(element.source_strategy)),
    [assetPlan]
  );
  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const activeIds = checkedIds.filter((id) => rows.some((row) => row.box_id === id));
  const allChecked = rows.length > 0 && rows.every((row) => checkedSet.has(row.box_id));

  useEffect(() => {
    setCheckedIds((ids) => ids.filter((id) => rows.some((row) => row.box_id === id)));
  }, [rows]);

  function toggleRow(id: string) {
    setCheckedIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  }

  function toggleAll() {
    setCheckedIds(allChecked ? [] : rows.map((row) => row.box_id));
  }

  function setProcessingMode(id: string, strategy: EditorSourceStrategy) {
    if (!assetPlan) return;
    onBeginEdit();
    onChange({
      ...assetPlan,
      elements: assetPlan.elements.map((element) => (
        element.box_id === id
          ? {
              ...element,
              source_strategy: strategy,
              current_pipeline_method: strategy,
              recommended_asset_source: strategyLabels[strategy],
              processed_asset_relative_path: undefined,
              processed_asset_source_strategy: undefined,
              processed_asset_updated_at: undefined,
              processed_asset_width: undefined,
              processed_asset_height: undefined,
              processing_status: "pending",
              processing_error: "",
              rmbg_elapsed_ms: undefined,
              rmbg_artifacts: undefined,
              reason: updateAssetReason(
                clearWorkbenchProcessingReasons(element.reason, { clearApplied: true, clearMode: true }),
                `${WORKBENCH_PROCESSING_MODE_REASON} ${strategyLabels[strategy]}.`
              )
            }
          : element
      ))
    });
  }

  async function processAssets(ids: string[]) {
    if (!assetPlan || ids.length === 0) return;
    setProcessingError("");
    onBeginEdit();
    setProcessingIds(ids);
    try {
      const nextPlan = await onProcessAssets(ids, assetPlan);
      onChange(nextPlan, { track: false });
    } catch (err) {
      setProcessingError(err instanceof Error ? err.message : String(err));
    } finally {
      setProcessingIds([]);
    }
  }

  if (!assetPlan) return <EmptyState label="素材还没准备好" />;

  return (
    <section className="asset-processing-workspace">
      {figureUrl && (
        <img
          className="asset-processing-probe"
          src={figureUrl}
          alt=""
          onLoad={(event) => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        />
      )}
      <div className="asset-processing-head">
        <div>
          <span>素材处理</span>
          <strong>裁剪 / 去背景</strong>
        </div>
        <div className="asset-processing-actions" aria-label="批量处理素材">
          <button disabled={activeIds.length === 0 || processingIds.length > 0} onClick={() => processAssets(activeIds)}>
            {processingIds.length > 0 ? "处理中" : "批量处理"}
          </button>
        </div>
      </div>
      {processingError && <div className="asset-processing-error">{processingError}</div>}
      <div className="asset-processing-table-wrap">
        <table className="asset-processing-table">
          <thead>
            <tr>
              <th>
                <input type="checkbox" checked={allChecked} disabled={rows.length === 0} onChange={toggleAll} aria-label="全选素材" />
              </th>
              <th>素材</th>
              <th>类型</th>
              <th>处理模式</th>
              <th>处理结果</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((element) => {
              const selected = element.box_id === selectedAssetId;
              const checked = checkedSet.has(element.box_id);
              const processing = processingIds.includes(element.box_id);
              const processedUrl = assetProcessedUrl(element, assetPlan.case_id);
              const geometryPreviewUrl = assetGeometryPreviewUrl(element, assetPlan.case_id);
              const sourcePreviewUrl = geometryPreviewUrl || "";
              const hasProcessedPreview = Boolean(processedUrl);
              const alphaPreview = isAlphaGeometry(element);
              return (
                <tr key={element.box_id} className={selected ? "selected" : ""} onClick={() => onSelect(element.box_id)}>
                  <td>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRow(element.box_id)}
                      onClick={(event) => event.stopPropagation()}
                      aria-label={`选择 ${element.box_id}`}
                    />
                  </td>
                  <td>
                    <div className="asset-processing-asset">
                      <button
                        type="button"
                        className={`asset-crop-preview ${sourcePreviewUrl ? "has-geometry-preview checker" : ""}`}
                        style={sourcePreviewUrl ? undefined : assetCropPreviewStyle(element, figureUrl, naturalSize)}
                        title="点击放大"
                        aria-label={`放大 ${element.box_id}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setZoomElement(element);
                        }}
                      >
                        {sourcePreviewUrl && <img src={sourcePreviewUrl} alt="" />}
                      </button>
                      <div>
                        <strong>{element.box_id}</strong>
                        <span>{bboxText(element.bbox)}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="asset-type-cell">
                      <strong>{element.type || "未知"}</strong>
                      <span>{element.visual_role || element.confidence}</span>
                    </div>
                  </td>
                  <td>
                    <div className="processing-mode-group" data-active={element.source_strategy}>
                      <span className="processing-mode-thumb" aria-hidden="true" />
                      {ASSET_PROCESSING_MODES.map((item) => (
                        <button
                          key={item.mode}
                          className={element.source_strategy === item.mode ? "active" : ""}
                          disabled={item.disabled}
                          title={item.disabled ? "生成暂不可用" : ""}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!item.disabled && item.mode !== "gen") setProcessingMode(element.box_id, item.mode);
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div className={`asset-result-cell ${hasProcessedPreview && (element.source_strategy === "crop_nobg" || alphaPreview) ? "checker" : ""}`}>
                      <div
                        className={hasProcessedPreview ? "asset-result-preview has-image" : "asset-result-preview"}
                        style={hasProcessedPreview ? undefined : assetCropPreviewStyle(element, figureUrl, naturalSize)}
                      >
                        {hasProcessedPreview && <img src={processedUrl} alt="" />}
                      </div>
                      <span>{assetProcessingResultText(element)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="asset-row-actions">
                      <button disabled={processingIds.length > 0} onClick={(event) => {
                        event.stopPropagation();
                        processAssets([element.box_id]);
                      }}>
                        {processing ? "处理中" : "处理"}
                      </button>
                      <button disabled={processingIds.length > 0} onClick={(event) => {
                        event.stopPropagation();
                        onEditExtraction(element.box_id);
                      }}>
                        重新框选
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState label="暂无需要处理的裁剪素材" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {zoomElement && figureUrl && (
        <AssetZoomOverlay
          element={zoomElement}
          caseId={assetPlan.case_id}
          figureUrl={figureUrl}
          naturalSize={naturalSize}
          onClose={() => setZoomElement(null)}
        />
      )}
    </section>
  );
}

function AssetZoomOverlay({
  element,
  caseId,
  figureUrl,
  naturalSize,
  onClose
}: {
  element: AssetElement;
  caseId: string;
  figureUrl: string;
  naturalSize: { width: number; height: number };
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const previewUrl = assetGeometryPreviewUrl(element, caseId);
  const cropStyle = assetCropPreviewStyle(element, figureUrl, naturalSize);
  const [x1, y1, x2, y2] = normalizeBBox(element.bbox);
  const ratio = clamp(Math.max(1, x2 - x1) / Math.max(1, y2 - y1), 0.25, 4);

  const changeScale = useCallback((delta: number) => {
    setScale((value) => clamp(Number((value + delta).toFixed(2)), 0.5, 6));
  }, []);

  useEffect(() => {
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return createPortal(
    <div
      className="asset-zoom-backdrop"
      onClick={onClose}
      onWheel={(event) => changeScale(event.deltaY < 0 ? 0.2 : -0.2)}
    >
      <div className="asset-zoom-stage" onClick={(event) => event.stopPropagation()}>
        <div className={`asset-zoom-frame ${previewUrl ? "checker" : ""}`} style={{ aspectRatio: String(ratio), transform: `scale(${scale})` }}>
          {previewUrl ? <img className="asset-zoom-image direct-image" src={previewUrl} alt="" /> : <div className="asset-zoom-image" style={cropStyle} />}
        </div>
      </div>
      <div className="asset-zoom-toolbar" onClick={(event) => event.stopPropagation()}>
        <span className="asset-zoom-name">{element.box_id}</span>
        <button type="button" onClick={() => changeScale(-0.2)} aria-label="缩小">−</button>
        <span className="asset-zoom-readout">{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => changeScale(0.2)} aria-label="放大">+</button>
        <button type="button" className="asset-zoom-close" onClick={onClose}>关闭</button>
      </div>
    </div>,
    document.body
  );
}

function CanvasEditor({
  assetPlan,
  selectedAssetId,
  figureUrl,
  mode,
  zoom,
  onSelect,
  onChange,
  onBeginEdit,
  onDelete
}: {
  assetPlan: AssetPlan | null;
  selectedAssetId: string;
  figureUrl: string;
  mode: CanvasMode;
  zoom: number;
  onSelect: (id: string) => void;
  onChange: (plan: AssetPlan, options?: AssetPlanChangeOptions) => void;
  onBeginEdit: () => void;
  onDelete: () => void;
}) {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState({ width: 1, height: 1 });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoveredAssetId, setHoveredAssetId] = useState("");
  const [guidanceVisible, setGuidanceVisible] = useState(true);
  const [polygonPoints, setPolygonPoints] = useState<Array<[number, number]>>([]);
  const [polygonCursor, setPolygonCursor] = useState<{ x: number; y: number } | null>(null);

  const selectedCandidate = assetPlan?.elements.find((item) => item.box_id === selectedAssetId) || null;
  const selected = selectedCandidate && isEditorSourceStrategy(selectedCandidate.source_strategy) ? selectedCandidate : null;

  function pointFromEvent(event: PointerEvent): { x: number; y: number } {
    const rect = imageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * naturalSize.width, 0, naturalSize.width),
      y: clamp(((event.clientY - rect.top) / rect.height) * naturalSize.height, 0, naturalSize.height)
    };
  }

  function updateElement(id: string, patch: Partial<AssetElement>, options: AssetPlanChangeOptions = {}) {
    if (!assetPlan) return;
    onChange({
      ...assetPlan,
      elements: assetPlan.elements.map((item) => (item.box_id === id ? { ...item, ...patch } : item))
    }, options);
  }

  function cancelPolygon() {
    setPolygonPoints([]);
    setPolygonCursor(null);
  }

  function closePolygon(points: Array<[number, number]>) {
    if (!assetPlan || points.length < 3) return;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const bbox = normalizeBBox([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    if (bbox[2] - bbox[0] <= 2 || bbox[3] - bbox[1] <= 2) {
      cancelPolygon();
      return;
    }
    const id = nextNewId(assetPlan.elements);
    onChange({
      ...assetPlan,
      elements: [
        ...assetPlan.elements,
        {
          box_id: id,
          source_candidate_ids: [],
          refinement_action: "added",
          bbox,
          geometry: {
            kind: "polygon",
            points: points.map((point) => [point[0], point[1]]),
            bbox,
            coordinate_system: "figure_image_pixels"
          },
          source_strategy: "crop",
          visual_role: "多边形区域",
          type: "未知",
          confidence: "medium",
          reason: "在 DrawAI 工作台中新增的多边形区域。",
          evidence: []
        }
      ]
    });
    onSelect(id);
    cancelPolygon();
  }

  useEffect(() => {
    if (mode !== "polygon") {
      cancelPolygon();
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== "polygon") return;
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Enter") {
        event.preventDefault();
        closePolygon(polygonPoints);
      } else if (event.key === "Escape") {
        cancelPolygon();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  function onCanvasPointerDown(event: PointerEvent) {
    if (!assetPlan) return;
    if (mode === "polygon") {
      const point = pointFromEvent(event);
      if (polygonPoints.length >= 3) {
        const [fx, fy] = polygonPoints[0];
        const closeThreshold = Math.max(6, Math.min(naturalSize.width, naturalSize.height) * 0.02);
        if (Math.hypot(point.x - fx, point.y - fy) <= closeThreshold) {
          closePolygon(polygonPoints);
          return;
        }
      }
      setPolygonPoints((points) => [...points, [point.x, point.y]]);
      setPolygonCursor(point);
      return;
    }
    if (mode === "select") {
      onSelect("");
      return;
    }
    const point = pointFromEvent(event);
    setDrag({ kind: "add", startX: point.x, startY: point.y, currentX: point.x, currentY: point.y });
  }

  function onPointerMove(event: PointerEvent) {
    if (mode === "polygon") {
      if (polygonPoints.length > 0) setPolygonCursor(pointFromEvent(event));
      return;
    }
    if (!drag || !assetPlan) return;
    const point = pointFromEvent(event);
    if (drag.kind === "move") {
      const dx = point.x - drag.startX;
      const dy = point.y - drag.startY;
      const [x1, y1, x2, y2] = drag.bbox;
      const bbox = normalizeBBox([x1 + dx, y1 + dy, x2 + dx, y2 + dy]);
      updateElement(drag.id, { bbox, geometry: transformGeometryForBBox(drag.geometry, drag.bbox, bbox) }, { track: false });
    } else if (drag.kind === "resize") {
      const bbox = resizeBBox(drag.bbox, drag.handle, point.x - drag.startX, point.y - drag.startY);
      updateElement(drag.id, { bbox, geometry: transformGeometryForBBox(drag.geometry, drag.bbox, bbox) }, { track: false });
    } else {
      setDrag({ ...drag, currentX: point.x, currentY: point.y });
    }
  }

  function onPointerUp() {
    if (drag?.kind === "add" && assetPlan) {
      const bbox = normalizeBBox([drag.startX, drag.startY, drag.currentX, drag.currentY]);
      if (bbox[2] - bbox[0] > 2 && bbox[3] - bbox[1] > 2) {
        const id = nextNewId(assetPlan.elements);
        onChange({
          ...assetPlan,
          elements: [
            ...assetPlan.elements,
            {
              box_id: id,
              source_candidate_ids: [],
              refinement_action: "added",
              bbox,
              source_strategy: "crop",
              visual_role: "新增素材",
              type: "未知",
              confidence: "medium",
              reason: "在 DrawAI 工作台中新增。",
              evidence: []
            }
          ]
        });
        onSelect(id);
      }
    }
    setDrag(null);
  }

  if (!assetPlan) return <EmptyState label="素材还没准备好" />;
  const canvasWidth = naturalSize.width > 1 ? Math.max(320, Math.round(naturalSize.width * zoom)) : undefined;
  const visibleElements = assetPlan.elements
    .filter((element) => isEditorSourceStrategy(element.source_strategy))
    .map((element, originalIndex) => ({ element, originalIndex, area: bboxArea(element.bbox) }))
    .sort((left, right) => right.area - left.area || left.originalIndex - right.originalIndex);
  const hoveredAsset = visibleElements.find(({ element }) => element.box_id === hoveredAssetId)?.element || null;
  return (
    <section className="canvas-layout">
      <div
        className={`canvas-stage ${mode === "add" ? "adding" : ""} ${mode === "polygon" ? "polygon" : ""}`}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        onPointerDown={onCanvasPointerDown}
      >
        {figureUrl ? (
          <div className="image-overlay-wrap" style={canvasWidth ? { width: `${canvasWidth}px` } : undefined}>
            <img
              ref={imageRef}
              src={figureUrl}
              onLoad={(event) => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            />
            {visibleElements.map(({ element }, layerIndex) => (
              <AssetBox
                key={element.box_id}
                caseId={assetPlan.case_id}
                element={element}
                naturalSize={naturalSize}
                selected={element.box_id === selected?.box_id}
                zIndex={layerIndex + 1}
                onSelect={() => onSelect(element.box_id)}
                onHover={() => setHoveredAssetId(element.box_id)}
                onLeave={() => setHoveredAssetId((id) => (id === element.box_id ? "" : id))}
                onMoveStart={(event) => {
                  event.stopPropagation();
                  const point = pointFromEvent(event);
                  onSelect(element.box_id);
                  onBeginEdit();
                  setDrag({ kind: "move", id: element.box_id, startX: point.x, startY: point.y, bbox: [...element.bbox], geometry: cloneAssetGeometry(element.geometry) });
                }}
                onResizeStart={(event, handle) => {
                  event.stopPropagation();
                  const point = pointFromEvent(event);
                  onSelect(element.box_id);
                  onBeginEdit();
                  setDrag({ kind: "resize", id: element.box_id, handle, startX: point.x, startY: point.y, bbox: [...element.bbox], geometry: cloneAssetGeometry(element.geometry) });
                }}
                onDelete={() => {
                  onSelect(element.box_id);
                  onBeginEdit();
                  onChange({ ...assetPlan, elements: assetPlan.elements.filter((item) => item.box_id !== element.box_id) }, { track: false });
                }}
              />
            ))}
            {hoveredAsset && <AssetTooltip element={hoveredAsset} naturalSize={naturalSize} />}
            {drag?.kind === "add" && <DraftBox bbox={normalizeBBox([drag.startX, drag.startY, drag.currentX, drag.currentY])} naturalSize={naturalSize} />}
            <svg
              className="polygon-overlay"
              viewBox={`0 0 ${naturalSize.width} ${naturalSize.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {visibleElements.map(({ element }) => {
                const points = element.geometry?.kind === "polygon" ? element.geometry.points : null;
                if (!points || points.length < 3) return null;
                return <polygon key={element.box_id} className="polygon-region" points={points.map((p) => p.join(",")).join(" ")} />;
              })}
              {mode === "polygon" && polygonPoints.length > 0 && (
                <polyline
                  className="polygon-draft"
                  points={[...polygonPoints, ...(polygonCursor ? [[polygonCursor.x, polygonCursor.y]] : [])]
                    .map((p) => p.join(","))
                    .join(" ")}
                />
              )}
            </svg>
            {mode === "polygon" &&
              polygonPoints.map((point, index) => (
                <span
                  key={index}
                  className={`polygon-vertex ${index === 0 ? "first" : ""}`}
                  style={{ left: `${(point[0] / naturalSize.width) * 100}%`, top: `${(point[1] / naturalSize.height) * 100}%` }}
                />
              ))}
            {mode === "polygon" && (
              <div className="polygon-hint">
                {polygonPoints.length === 0
                  ? "点击放置多边形顶点"
                  : polygonPoints.length < 3
                  ? "继续放置顶点（至少 3 个）"
                  : "点击起点或按 Enter 闭合 · Esc 取消"}
              </div>
            )}
          </div>
        ) : (
          <EmptyState label="原图还没准备好" />
        )}
      </div>
      {selected && (
        <div className="selection-bar">
          <strong>{selected.box_id}</strong>
          <span>{selected.visual_role || selected.type}</span>
          <div className="selection-strategies">
            {EDITOR_SOURCE_STRATEGIES.map((strategy) => (
              <button key={strategy} className={selected.source_strategy === strategy ? "active" : ""} onClick={() => updateElement(selected.box_id, { source_strategy: strategy })}>
                {strategyLabels[strategy]}
              </button>
            ))}
          </div>
          <button className="danger subtle" onClick={onDelete}>删除</button>
        </div>
      )}
      {guidanceVisible && (
        <aside className="asset-guidance-panel">
          <button className="asset-guidance-close" type="button" aria-label="关闭提示" onClick={() => setGuidanceVisible(false)}>
            ×
          </button>
          <span>当前阶段</span>
          <strong>框选需要像素级保留的元素</strong>
          <p>请只标记需要从原图精确抠图并贴回的区域，例如照片、截图、复杂图标、纹理、热力图或很难用 SVG 忠实重画的局部。</p>
          <p>文本、箭头、表格线、坐标轴和简单几何图形通常留给后续 SVG 阶段重建。</p>
          <div className="asset-guidance-options">
            <em className="strategy-crop">保留背景</em>
            <small>裁剪区域和局部背景一起保留。</small>
            <em className="strategy-nobg">去背景</em>
            <small>只保留前景主体，背景由 SVG 重新铺回。</small>
          </div>
        </aside>
      )}
    </section>
  );
}

function AssetBox({
  caseId,
  element,
  naturalSize,
  selected,
  zIndex,
  onSelect,
  onHover,
  onLeave,
  onMoveStart,
  onResizeStart,
  onDelete
}: {
  caseId: string;
  element: AssetElement;
  naturalSize: { width: number; height: number };
  selected: boolean;
  zIndex: number;
  onSelect: () => void;
  onHover: () => void;
  onLeave: () => void;
  onMoveStart: (event: PointerEvent) => void;
  onResizeStart: (event: PointerEvent, handle: string) => void;
  onDelete: () => void;
}) {
  const style = { ...bboxStyle(element.bbox, naturalSize), zIndex };
  const geometryLabelText = geometryLabel(element);
  const geometryPreviewUrl = assetGeometryPreviewUrl(element, caseId);
  return (
    <div
      className={`asset-box ${strategyClass[element.source_strategy]} ${geometryClass(element)} ${selected ? "selected" : ""}`}
      data-asset-id={element.box_id}
      style={style}
      onPointerDown={onMoveStart}
      onPointerEnter={onHover}
      onPointerLeave={onLeave}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onClick={onSelect}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDelete();
      }}
    >
      {geometryPreviewUrl && <img className="asset-mask-preview" src={geometryPreviewUrl} alt="" draggable={false} />}
      <span className="asset-badge">
        {element.box_id} · {strategyLabels[element.source_strategy]}
        {geometryLabelText ? ` · ${geometryLabelText}` : ""}
      </span>
      {selected &&
        ["nw", "ne", "sw", "se"].map((handle) => (
          <button key={handle} className={`resize-handle ${handle}`} onPointerDown={(event) => onResizeStart(event, handle)} aria-label={`resize ${handle}`} />
        ))}
    </div>
  );
}

function AssetTooltip({ element, naturalSize }: { element: AssetElement; naturalSize: { width: number; height: number } }) {
  const label = geometryLabel(element);
  return (
    <div className={`canvas-tooltip ${strategyClass[element.source_strategy]}`} style={tooltipStyle(element.bbox, naturalSize)}>
      <strong>{element.box_id}</strong>
      <em>{element.visual_role || element.type}</em>
      <small>{strategyLabels[element.source_strategy]} · {element.confidence}{label ? ` · ${label}` : ""}</small>
      <p>{element.reason || "暂无说明"}</p>
    </div>
  );
}

function DraftBox({ bbox, naturalSize }: { bbox: [number, number, number, number]; naturalSize: { width: number; height: number } }) {
  return <div className="draft-box" style={{ ...bboxStyle(bbox, naturalSize), zIndex: 1_000_000 }} />;
}

function BoardModeIcon({ mode }: { mode: BoardMode }) {
  if (mode === "generate") {
    return (
      <svg className="board-mode-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5.5 15.2 8.7 12l2.3 2.1 3.2-4.1 4.3 5.2" />
        <path d="M6.2 5.3h11.6c.9 0 1.6.7 1.6 1.6v10.2c0 .9-.7 1.6-1.6 1.6H6.2c-.9 0-1.6-.7-1.6-1.6V6.9c0-.9.7-1.6 1.6-1.6Z" />
        <circle cx="8.5" cy="8.5" r="1.3" />
      </svg>
    );
  }
  if (mode === "workflow") {
    return (
      <svg className="board-mode-svg" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4.5" y="5" width="5" height="5" rx="1.2" />
        <rect x="14.5" y="5" width="5" height="5" rx="1.2" />
        <rect x="9.5" y="14" width="5" height="5" rx="1.2" />
        <path d="M9.5 7.5h5M12 10v4" />
      </svg>
    );
  }
  return (
    <svg className="board-mode-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7.2h8.8" />
      <path d="M5 12h14" />
      <path d="M5 16.8h8.8" />
      <path d="m16.1 6.7 2.9 2.9-2.9 2.9" />
    </svg>
  );
}

function SettingsNavIcon({ icon }: { icon: WorkbenchSettingsCategory }) {
  if (icon === "overview") {
    return (
      <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 12.5a7.5 7.5 0 0 1 15 0" />
        <path d="M6.7 17.4h10.6" />
        <path d="m12 12.5 3.5-4" />
        <path d="M7.5 12.5h1.2M15.3 12.5h1.2M12 8.3V7.1" />
      </svg>
    );
  }
  if (icon === "api") {
    return (
      <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9.3 4.8c-1.7 0-3 1.3-3 3 0 .3 0 .6.1.9a3.5 3.5 0 0 0-.2 6.5 3 3 0 0 0 5.8.8V6.2a2.7 2.7 0 0 0-2.7-1.4Z" />
        <path d="M14.7 4.8c1.7 0 3 1.3 3 3 0 .3 0 .6-.1.9a3.5 3.5 0 0 1 .2 6.5 3 3 0 0 1-5.8.8V6.2a2.7 2.7 0 0 1 2.7-1.4Z" />
        <path d="M8.2 9.1h3.8M12 12.4H7.5M12 15.7H9" />
        <path d="M15.8 9.1H12M12 12.4h4.5M12 15.7h3" />
      </svg>
    );
  }
  if (icon === "agent") {
    return (
      <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="7" r="3.2" />
        <circle cx="7.2" cy="16.5" r="3.2" />
        <circle cx="16.8" cy="16.5" r="3.2" />
        <path d="M10.6 9.8 8.6 13.7M13.4 9.8l2 3.9M10.4 16.5h3.2" />
      </svg>
    );
  }
  if (icon === "llm") {
    return (
      <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m4.5 18 4.2-12 4.2 12M6 14h5.4" />
        <path d="M14.7 7.2h4.8M17.1 5v14M14.5 18h5" />
      </svg>
    );
  }
  if (icon === "imagegen") {
    return (
      <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4.5" y="5" width="15" height="12.5" rx="2" />
        <circle cx="9" cy="9.1" r="1.45" />
        <path d="m6.6 15 3.6-3.4 2.8 2.5 2-1.8 2.4 2.7" />
        <path d="M16.6 4.2v2.9M15.1 5.7H18" />
      </svg>
    );
  }
  return (
    <svg className="settings-nav-svg" viewBox="0 0 24 24" aria-hidden="true">
      <ellipse cx="12" cy="6.5" rx="7" ry="3.2" />
      <path d="M5 6.5v5c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2v-5" />
      <path d="M5 11.5v5c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2v-5" />
    </svg>
  );
}

function SelectToolIcon() {
  return (
    <svg className="tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M6.2 3.8L15.4 10l-4.1 1.2 2.2 4-2.1 1.1-2.2-4-3 3.3V3.8z" />
    </svg>
  );
}

function AddBoxToolIcon() {
  return (
    <svg className="tool-icon box-tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 7V4h3" />
      <path d="M13 4h3v3" />
      <path d="M16 13v3h-3" />
      <path d="M7 16H4v-3" />
      <path d="M8 4h4" />
      <path d="M16 8v4" />
      <path d="M12 16H8" />
      <path d="M4 12V8" />
      <path className="box-tool-plus" d="M10 7.2v5.6M7.2 10h5.6" />
    </svg>
  );
}

function UndoToolIcon() {
  return (
    <svg className="tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8 5L4.8 8.2 8 11.4" />
      <path d="M5.2 8.2h6.1c2.5 0 4.5 1.8 4.5 4.2 0 1.6-.8 2.9-2.1 3.6" />
    </svg>
  );
}

function PolygonToolIcon() {
  return (
    <svg className="tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 3.2 16.6 8.1 14 15.8H6L3.4 8.1Z" />
      <circle cx="10" cy="3.2" r="1.5" />
      <circle cx="16.6" cy="8.1" r="1.5" />
      <circle cx="3.4" cy="8.1" r="1.5" />
    </svg>
  );
}

function MaskToolIcon() {
  return (
    <svg className="tool-icon mask-tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M6 5.4c1.4-1.6 4-1.9 6-0.8 2.4 1.3 3.6 3.4 2.7 6.1-0.7 2.2-2 4-4.8 4.2-3 0.2-5.3-1.1-6-3.6-0.5-1.9 0.5-3.5 0.4-5.1 0-0.3 0.6-0.5 1.7-0.8Z" />
    </svg>
  );
}

function TextToolIcon() {
  return (
    <svg className="tool-icon text-tool-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 5.2h10" />
      <path d="M10 5.2v9.6" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg className="tool-icon settings-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 7.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z" />
      <path d="m10.6 2.6.7 1.7c.4.1.8.3 1.2.5l1.7-.7 1.3 1.3-.8 1.7c.2.4.4.8.5 1.2l1.7.7v2l-1.7.7c-.1.4-.3.8-.5 1.2l.8 1.7-1.3 1.3-1.7-.7c-.4.2-.8.4-1.2.5l-.7 1.7H9.4l-.7-1.7c-.4-.1-.8-.3-1.2-.5l-1.7.7-1.3-1.3.8-1.7c-.2-.4-.4-.8-.5-1.2L3.1 11V9l1.7-.7c.1-.4.3-.8.5-1.2l-.8-1.7 1.3-1.3 1.7.7c.4-.2.8-.4 1.2-.5l.7-1.7h1.2Z" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg className="tool-icon home-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3.7 9.1 10 3.7l6.3 5.4" />
      <path d="M5.2 8.4v7.1h3.3v-4.2h3v4.2h3.3V8.4" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg className="plus-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4.6v10.8M4.6 10h10.8" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg className="refresh-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M15.6 8.1a5.8 5.8 0 0 0-10.2-2.4L3.8 7.3" />
      <path d="M3.8 3.8v3.5h3.5" />
      <path d="M4.4 11.9a5.8 5.8 0 0 0 10.2 2.4l1.6-1.6" />
      <path d="M16.2 16.2v-3.5h-3.5" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg className="back-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M12.5 5 7.5 10l5 5" />
      <path d="M8.2 10h8" />
    </svg>
  );
}

function ClosePanelIcon() {
  return (
    <svg className="panel-close-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="m5.4 5.4 9.2 9.2M14.6 5.4l-9.2 9.2" />
    </svg>
  );
}

function CollapsePanelRightIcon() {
  return (
    <svg className="panel-collapse-right-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4.2 4.2h11.6v11.6H4.2Z" />
      <path d="M12.5 4.2v11.6" />
      <path d="m7.4 7.1 2.9 2.9-2.9 2.9" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg className="play-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M7 4.8v10.4L15 10 7 4.8Z" />
    </svg>
  );
}

function RetryIcon() {
  return (
    <svg className="retry-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M15.7 8.2a5.6 5.6 0 1 0 1.1 3.3" />
      <path d="M15.8 4.7v3.5h-3.5" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg className="stop-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M6.4 4.5h7.2l1.9 1.9v7.2l-1.9 1.9H6.4l-1.9-1.9V6.4Z" />
      <path d="M8.1 8.1h3.8v3.8H8.1Z" />
    </svg>
  );
}

function ViewResultIcon() {
  return (
    <svg className="view-result-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2.6 10s2.6-4.7 7.4-4.7 7.4 4.7 7.4 4.7-2.6 4.7-7.4 4.7S2.6 10 2.6 10Z" />
      <path d="M8.1 10a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 0 0-3.8 0Z" />
    </svg>
  );
}

function BreakpointIcon() {
  return (
    <svg className="breakpoint-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5.2 4.6h5.4l4.2 5.4-4.2 5.4H5.2Z" />
      <path d="M8.1 7.8h2.6v4.4H8.1Z" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg className="download-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 3.8v7.3" />
      <path d="M6.8 8.3 10 11.5l3.2-3.2" />
      <path d="M4.6 15.8h10.8" />
    </svg>
  );
}

function SelectCardsIcon() {
  return (
    <svg className="select-cards-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5.1 6.2h8.7a1.3 1.3 0 0 1 1.3 1.3v7.1a1.3 1.3 0 0 1-1.3 1.3H5.1a1.3 1.3 0 0 1-1.3-1.3V7.5a1.3 1.3 0 0 1 1.3-1.3Z" />
      <path d="M6.4 3.9h8.1a1.7 1.7 0 0 1 1.7 1.7v6.5" />
      <path d="m6.8 11.1 1.8 1.8 3.8-4" />
    </svg>
  );
}

function SelectionCheckIcon() {
  return (
    <svg className="selection-check-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="m5.3 10.2 3 3.1 6.4-6.7" />
    </svg>
  );
}

function UploadSelectAllIcon() {
  return (
    <svg className="upload-file-toolbar-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5.2 4.2h9.6a1 1 0 0 1 1 1v9.6a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1V5.2a1 1 0 0 1 1-1Z" />
      <path d="m6.9 10.1 2.2 2.2 4.3-4.6" />
    </svg>
  );
}

function UploadTrashIcon() {
  return (
    <svg className="upload-file-toolbar-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5.2 6.3h9.6" />
      <path d="M8.3 6.3V4.8h3.4v1.5" />
      <path d="M6.6 8.1 7.2 15h5.6l.6-6.9" />
      <path d="M9 9.4v3.9M11 9.4v3.9" />
    </svg>
  );
}

function UploadMoreIcon() {
  return (
    <svg className="upload-file-toolbar-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 14.8V5.2" />
      <path d="M6.6 8.4 10 5l3.4 3.4" />
      <path d="M4.8 15.3h10.4" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg className="upload-icon" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M8.4 18.7H7.1a4.3 4.3 0 0 1-.6-8.6 7 7 0 0 1 13.1-1.7 5.1 5.1 0 0 1 1.2 10.1h-1.4" />
      <path d="M14 20.7V10.9" />
      <path d="M10.5 14.2 14 10.7l3.5 3.5" />
    </svg>
  );
}

function ButtonSpinner() {
  return <span className="button-spinner" aria-hidden="true" />;
}

function ProgressView({ progress, caseDetail }: { progress: CaseProgress | null; caseDetail: CaseDetail | null }) {
  if (!caseDetail) return <EmptyState label="请选择一张图" />;
  const currentCase = currentCaseRecord(caseDetail.case, progress?.case);
  const currentDetail = { ...caseDetail, case: currentCase };
  const stageRuns = mergedStageRuns(progress?.stage_runs, caseDetail.stage_runs);
  const running = latestStageRun(stageRuns, (stage) => stage.status === "running");
  const semanticFile = latestProgressFile(progress, "semantic_svg");
  const hasSvgOk = stageRuns.some((stage) => stageMatchesNode(stage.stage_name, "compose_svg") && stage.status === "ok");
  return (
    <div className="progress-view">
      <section className="progress-hero">
        <div>
          <span>当前图片</span>
          <strong>{currentCase.name}</strong>
          <em>{humanize(currentCase.status)} · {humanize(currentCase.phase)} / {humanize(currentCase.stage)}</em>
        </div>
        <div>
          <span>运行目录</span>
          <code>{currentCase.run_root}</code>
        </div>
      </section>

      {currentCase.compatibility_mode !== "page" && hasSvgOk && !semanticFile?.exists && (
        <section className="progress-warning">
          <strong>SVG 阶段之前成功过，但当前最终 SVG 文件暂不可用。</strong>
          <span>可能是后续 SVG 尝试仍在运行，或输出目录已被重建。只有 `svg/semantic.svg` 再次生成后，SVG 画布才能显示结果。</span>
        </section>
      )}

      {currentCase.compatibility_mode !== "page" && !latestArtifact(caseDetail.artifacts, "page_document") && <SvgStatusPanel caseDetail={currentDetail} stageRuns={stageRuns} />}
      <PptxExportStatusPanel exportProgress={progress?.pptx_export} />

      <section className="progress-grid">
        <div className="progress-panel">
          <h2>阶段运行记录</h2>
          {stageRuns.slice().reverse().map((stage) => (
            <StageRunRow key={stage.stage_run_id} stage={stage} highlighted={stage.stage_run_id === running?.stage_run_id} />
          ))}
        </div>
      </section>
    </div>
  );
}

function SvgStatusPanel({
  caseDetail,
  stageRuns
}: {
  caseDetail: CaseDetail;
  stageRuns: StageRunRecord[];
}) {
  const runningSvg = latestStageRun(stageRuns, (stage) => stageMatchesNode(stage.stage_name, "compose_svg") && stage.status === "running");
  const latestSvg = latestStageRun(stageRuns, (stage) => stageMatchesNode(stage.stage_name, "compose_svg"));
  const latestFailedSvg = latestStageRun(stageRuns, (stage) => stageMatchesNode(stage.stage_name, "compose_svg") && stage.status === "failed");
  const status = runningSvg ? "running" : latestSvg?.status === "failed" ? "failed" : latestSvg?.status || caseDetail.case.status;
  const title = runningSvg
    ? "SVG 运行中"
    : latestSvg
      ? `SVG ${humanize(latestSvg.status)}`
      : "SVG 尚未开始";
  const subtitle = runningSvg
    ? durationText(runningSvg.started_at, "")
    : latestSvg
      ? durationText(latestSvg.started_at, latestSvg.ended_at)
      : "等待中";
  const failure = runningSvg ? "" : latestSvg?.status === "failed" ? latestSvg.error_message : latestFailedSvg?.error_message;

  return (
    <section className={`svg-status-card ${status}`}>
      <div className="svg-status-main">
        <span>SVG 状态</span>
        <strong>{title}</strong>
        <em>{subtitle}</em>
      </div>
      {failure && (
        <div className="svg-status-detail">
          <span>失败原因</span>
          <ErrorDetail message={failure} className="stage-failure" />
        </div>
      )}
    </section>
  );
}


function PptxExportStatusPanel({ exportProgress }: { exportProgress: CaseProgress["pptx_export"] | undefined }) {
  if (!exportProgress || exportProgress.status === "missing") return null;
  const mode = pptxExportModeLabel(exportProgress.effective_export_mode || exportProgress.export_mode);
  const surface = pptxEditableSurfaceLabel(exportProgress.editable_surface);
  const status = exportProgress.status === "ok" ? "done" : exportProgress.status || "waiting";
  return (
    <section className={`svg-status-card ${status}`}>
      <div className="svg-status-main">
        <span>PPTX 导出</span>
        <strong>{mode}</strong>
        <em>{exportProgress.export_backend || "export backend"}</em>
      </div>
      <div className="svg-status-detail">
        <span>编辑面</span>
        <p>{surface || exportProgress.editable_surface || "未知"}</p>
      </div>
    </section>
  );
}


function pptxExportModeLabel(mode: string): string {
  if (mode === "native_shapes") return "原生形状";
  return mode || "未知";
}


function pptxEditableSurfaceLabel(surface: string): string {
  if (surface === "native_shapes") return "拆分元素";
  return surface;
}


function StageRunRow({ stage, highlighted }: { stage: StageRunRecord; highlighted: boolean }) {
  return (
    <div className={`stage-run-row ${stage.status} ${highlighted ? "highlighted" : ""}`}>
      <div>
        <b>{humanize(stage.stage_name)}</b>
        <span>{humanize(stage.status)}</span>
      </div>
      <em>{durationText(stage.started_at, stage.ended_at)}</em>
      {stage.error_message && <ErrorDetail message={stage.error_message} />}
    </div>
  );
}

type PipelineNodeView = {
  stage: string;
  title: string;
  detail: string;
  description: string;
  state: PipelineNodeState;
  meta: string;
  error: string;
};

function stateLabel(state: PipelineNodeState): string {
  const labels: Record<PipelineNodeState, string> = {
    waiting: "等待中",
    running: "运行中",
    done: "完成",
    failed: "失败",
    blocked: "阻塞",
    review: "待确认",
    stale: "需更新",
    breakpoint: "断点"
  };
  return labels[state];
}

function workflowRerunActionLabel(action: WorkflowNodeRerunAction): string {
  if (action.kind === "failed_node") return "从失败节点重试";
  return "重新重试";
}

function workflowRerunActionDescription(action: WorkflowNodeRerunAction): string {
  if (action.kind === "failed_node") return `保留上游成功结果，从 ${action.nodeId || "失败节点"} 继续`;
  return `从 ${humanize(action.stage)} 重新运行`;
}

function initialBoardMode(): BoardMode {
  if (typeof window === "undefined") return "process";
  const value = new URLSearchParams(window.location.search).get("mode");
  if (value === "generate" || value === "process" || value === "workflow") return value;
  return "process";
}

function EmptyState({ label }: { label: string }) {
  return <div className="empty-state">{label}</div>;
}

function ErrorDetail({ message, className = "" }: { message: string; className?: string }) {
  return <p className={`detail-error error-detail ${className}`.trim()}>{errorDetailText(message)}</p>;
}

function assetPackageFromRunPackage(runPackage: V2RunPackage | null, elementId: string): V2AssetPackage | null {
  return (runPackage?.asset_packages || []).find((assetPackage) => assetPackage.element_id === elementId) || null;
}

function hasBlockingAssetPackage(runPackage: V2RunPackage): boolean {
  return (runPackage.asset_packages || []).some((assetPackage) => assetPackage.status === "failed" || assetPackage.status === "unsupported");
}

function v2PlannedProcessor(element: V2ElementPlan): V2ProcessorType | null {
  const processor = element.processing_intent.processing_type as V2ProcessorType;
  return V2_PROCESSABLE_PROCESSORS.includes(processor) ? processor : null;
}

function v2ProcessorLabel(processor: V2ProcessorType): string {
  const labels: Record<V2ProcessorType, string> = {
    crop: "Crop",
    crop_nobg: "No BG",
    image_generate: "Generate",
    image_edit: "Edit",
    chart_rebuild_reserved: "Chart Agent"
  };
  return labels[processor];
}

function v2AssetStatusClass(status: string): string {
  if (status === "failed") return "asset-status-failed";
  if (status === "unsupported") return "asset-status-unsupported";
  if (status === "ok") return "asset-status-ok";
  if (status === "running") return "asset-status-running";
  return "";
}

function v2AssetResultUrl(activeCase: CaseDetail | null, result: V2AssetResult | null): string {
  if (!result?.path) return "";
  if (/^https?:\/\//i.test(result.path)) return result.path;
  if (!activeCase) return "";
  return caseFileUrl(activeCase.case.case_id, result.path, result.created_at || result.result_id);
}

function v2ResultLabel(result: V2AssetResult): string {
  if (result.path) {
    const parts = result.path.split("/");
    return parts[parts.length - 1] || result.result_id;
  }
  return result.result_id;
}

function v2ElementProcessingClass(element: V2ElementPlan): string {
  const processing = element.processing_intent.processing_type;
  if (processing === "crop_nobg") return "strategy-nobg";
  if (processing === "crop") return "strategy-crop";
  return "strategy-svg";
}

function caseHasLegacyArtifacts(detail: CaseDetail): boolean {
  if (detail.case.compatibility_mode === "page" || latestArtifact(detail.artifacts, "page_document")) return false;
  if (detail.case.compatibility_mode === "legacy_readonly") return true;
  const legacyLabels = new Set(["asset_draft", "approved_asset_plan", "asset_manifest", "semantic_svg", "rendered_png", "pptx"]);
  return detail.artifacts.some((artifact) => legacyLabels.has(artifact.label));
}

function compactJson(value: Record<string, unknown>): string {
  const keys = Object.keys(value || {});
  if (keys.length === 0) return "{}";
  return JSON.stringify(value);
}

function shortenError(value: string): string {
  return value.length > 180 ? `${value.slice(0, 180)}...` : value;
}

function caseCurrentStageLabel(item: Pick<CaseRecord, "status" | "phase" | "stage">): string {
  if (item.status === "completed" && item.stage === "completed") return humanize("output");
  return humanize(item.stage || item.phase || item.status || "idle");
}

function humanize(value: string): string {
  const labels: Record<string, string> = {
    idle: "空闲",
    "select a case": "请选择图片",
    queued: "排队中",
    running: "运行中",
    waiting: "等待中",
    waiting_review: "待确认",
    assets_review: "素材确认",
    completed: "已完成",
    failed: "失败",
    canceled: "已取消",
    stale: "需更新",
    review: "待确认",
    done: "完成",
    ok: "完成",
    analysis: "分析",
    reconstruction: "重建",
    prepare: "图像预处理",
    parse_elements: "元素解析",
    fuse_elements: "候选融合",
    refine_elements: "Agent 校验",
    plan_assets: "资产计划",
    process_assets: "资产处理",
    compose: "SVG 组合",
    compose_svg: "SVG 组合",
    package_run: "运行包封装",
    input: "Input",
    sam_parse: "SAM Parse",
    ocr_parse: "OCR Parse",
    page_fuse: "Page Fuse",
    page_refine: "Page Refine",
    page_compose: "Page Compose",
    compose_page: "组合原生页面",
    pptx_export: "导出 PPTX",
    page_spec_fuse: "PageSpec Fuse",
    page_spec_refine: "PageSpec Refine",
    asset_prepare: "Asset Prepare",
    svg_compose: "SVG Compose",
    svg_to_ppt: "SVG to PPT",
    output: "Output",
    detect_structure: "提取结构（SAM）",
    detect_text: "OCR解析",
    assemble_boxir: "素材合并",
    asset_plan: "素材规划",
    asset_materialize: "素材处理",
    asset_analyze: "素材调整",
    asset_draft: "素材草稿",
    asset_processing: "素材处理",
    materialize: "素材处理",
    approved_asset_plan: "素材确认",
    svg: "SVG生成",
    svg_edit: "SVG 编辑",
    export: "导出",
    crop: "裁剪",
    crop_nobg: "去背景",
    no_process: "不处理",
    svg_self_draw: "SVG 自绘",
    image_generate: "生成图",
    image_edit: "编辑图",
    chart_rebuild_reserved: "图表 Agent",
    picture: "图片",
    icon: "图标",
    chart: "图表",
    diagram: "图解",
    table: "表格",
    text: "文本",
    frame: "框架",
    pending: "待处理",
    source: "来源",
    unsupported: "暂不支持",
    analysis_running: "分析中",
    svg_running: "SVG生成中",
    page_running: "页面构建中",
    element_candidates: "候选框",
    element_plans: "元素计划",
    element_analysis: "Agent 分析",
    asset_packages: "Assets 表格"
  };
  return labels[value] || value.replace(/_/g, " ");
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort((left, right) => left.localeCompare(right));
}

function toggleMultiFilterValue(selected: string[] | null, value: string, options: string[]): string[] | null {
  const optionSet = new Set(options);
  const current = selected === null ? options : selected.filter((item) => optionSet.has(item));
  const next = new Set(current);
  if (next.has(value)) {
    next.delete(value);
  } else {
    next.add(value);
  }
  if (next.size === options.length) return null;
  return options.filter((item) => next.has(item));
}

function multiFilterValueSelected(selected: string[] | null, value: string): boolean {
  return selected === null || selected.includes(value);
}

function multiFilterSummary(selected: string[] | null, options: string[]): string {
  if (selected === null) return "全部";
  const optionSet = new Set(options);
  const count = selected.filter((value) => optionSet.has(value)).length;
  if (count === options.length) return "全部";
  return `${count}/${options.length}`;
}

function filterV2Elements(
  elements: V2ElementPlan[],
  filter: V2ElementFilter,
  packageByElementId: Map<string, V2AssetPackage> | null,
  statusFallback: string
): V2ElementPlan[] {
  return elements.filter((element) => v2ElementMatchesFilter(element, filter, packageByElementId, statusFallback));
}

function v2ElementMatchesFilter(
  element: V2ElementPlan,
  filter: V2ElementFilter,
  packageByElementId: Map<string, V2AssetPackage> | null,
  statusFallback: string
): boolean {
  if (!multiFilterValueSelected(filter.elementTypes, element.element_type)) return false;
  if (!multiFilterValueSelected(filter.processingTypes, element.processing_intent.processing_type)) return false;
  const status = v2ElementFilterStatus(element, packageByElementId, statusFallback);
  if (!multiFilterValueSelected(filter.statuses, status)) return false;
  const query = filter.query.trim().toLowerCase();
  if (!query) return true;
  return v2ElementFilterHaystack(element, status).includes(query);
}

function v2ElementFilterStatus(
  element: V2ElementPlan,
  packageByElementId: Map<string, V2AssetPackage> | null,
  statusFallback: string
): string {
  return packageByElementId?.get(element.element_id)?.status || statusFallback;
}

function v2ElementFilterHaystack(element: V2ElementPlan, status: string): string {
  return [
    element.element_id,
    element.element_type,
    element.processing_intent.object_type,
    element.processing_intent.processing_type,
    element.confidence,
    element.review_status,
    element.created_by_stage,
    element.change_reason,
    status,
    bboxText(element.bbox),
    ...element.source_candidate_ids,
    JSON.stringify(element.processing_intent.parameters || {})
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function caseInitials(value: string): string {
  return value
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((item) => item[0]?.toUpperCase())
    .join("") || "D";
}

function caseCountTotal(counts: Record<string, number>): number {
  return Object.values(counts || {}).reduce((total, value) => total + value, 0);
}

function batchStatusSummary(batch: BatchRecord, cases: CaseRecord[]): string {
  const counts = cases.length > 0
    ? cases.reduce<Record<string, number>>((next, item) => {
        next[item.status] = (next[item.status] || 0) + 1;
        return next;
      }, {})
    : batch.case_counts || {};
  const total = cases.length || caseCountTotal(counts);
  const completed = counts.completed || 0;
  return `${completed}/${total} 已完成`;
}

function isCasePausedAtWorkflowBreakpoint(item: Pick<CaseRecord, "status" | "stage" | "workflow_breakpoint_node_id">): boolean {
  return Boolean(item.workflow_breakpoint_node_id && item.status === "assets_review" && item.stage === item.workflow_breakpoint_node_id);
}

function isTerminableCase(item: Pick<CaseRecord, "status">): boolean {
  return item.status === "queued" || item.status === "analysis_running" || (item.status === "svg_running" || item.status === "page_running");
}

function loadImageGenConnectionSettings(): ImageGenConnectionSettings {
  if (typeof window === "undefined") return DEFAULT_IMAGEGEN_CONNECTION;
  const raw = window.localStorage.getItem(IMAGEGEN_SETTINGS_STORAGE_KEY);
  if (!raw) return DEFAULT_IMAGEGEN_CONNECTION;
  try {
    const parsed = JSON.parse(raw) as Partial<ImageGenConnectionSettings>;
    return normalizeImageGenConnection({ ...DEFAULT_IMAGEGEN_CONNECTION, ...parsed });
  } catch {
    return DEFAULT_IMAGEGEN_CONNECTION;
  }
}

function saveImageGenConnectionSettings(connection: ImageGenConnectionSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(IMAGEGEN_SETTINGS_STORAGE_KEY, JSON.stringify(normalizeImageGenConnection(connection)));
}

function submittedTimeText(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "-";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

const EDITABLE_SVG_TAGS = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "image", "use"]);
const TEXT_EDITABLE_SVG_TAGS = new Set(["text", "tspan"]);
const UNSAFE_INLINE_SVG_TAGS = new Set(["script", "foreignObject", "iframe", "object", "embed"]);

function buildSvgPreviewModel(svgText: string, caseId: string, selectedPath: string): SvgPreviewModel {
  if (!svgText.trim()) return { svg: "", elements: [], error: "" };
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const parseError = doc.querySelector("parsererror");
  if (parseError) {
    return { svg: "", elements: [], error: parseError.textContent?.trim() || "SVG 源码不是有效的 XML。" };
  }
  const root = doc.documentElement;
  if (!root || root.localName !== "svg") {
    return { svg: "", elements: [], error: "SVG 源码必须以 <svg> 根节点开始。" };
  }
  sanitizePreviewSvg(root);
  rewritePreviewSvgLinks(root, caseId);
  const elements: SvgEditableElement[] = [];
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (!isEditableSvgElement(element)) continue;
    const path = svgElementPath(root, element);
    if (!path) continue;
    element.setAttribute("data-drawai-editable", "true");
    element.setAttribute("data-drawai-path", path);
    if (path === selectedPath) element.setAttribute("data-drawai-selected", "true");
    elements.push({
      path,
      tag: element.localName,
      label: svgElementLabel(element),
      detail: svgElementDetail(element),
      text: svgElementTextValue(element),
      textEditable: TEXT_EDITABLE_SVG_TAGS.has(element.localName)
    });
  }
  return { svg: new XMLSerializer().serializeToString(root), elements, error: "" };
}

function sanitizePreviewSvg(root: Element) {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (UNSAFE_INLINE_SVG_TAGS.has(element.localName)) {
      element.remove();
      continue;
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();
      if (name.startsWith("on") || ((name === "href" || name.endsWith(":href") || name === "src") && value.startsWith("javascript:"))) {
        element.removeAttribute(attribute.name);
      }
    }
  }
}

function rewritePreviewSvgLinks(root: Element, caseId: string) {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    for (const attributeName of ["href", "xlink:href"]) {
      const value = element.getAttribute(attributeName);
      if (!value || !shouldRewriteSvgHref(value)) continue;
      element.setAttribute(attributeName, `/api/cases/${caseId}/files/${encodeSvgPath(resolveSvgHrefRelativeToSvgDir(value))}`);
    }
  }
}

function shouldRewriteSvgHref(value: string): boolean {
  const trimmed = value.trim();
  return Boolean(trimmed) && !trimmed.startsWith("#") && !trimmed.startsWith("/") && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed);
}

function resolveSvgHrefRelativeToSvgDir(value: string): string {
  const parts: string[] = [];
  for (const segment of `svg/${value}`.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join("/");
}

function encodeSvgPath(value: string): string {
  return value.split("/").map((part) => encodeURIComponent(part)).join("/");
}

function isEditableSvgElement(element: Element): boolean {
  return EDITABLE_SVG_TAGS.has(element.localName);
}

function svgElementPath(root: Element, element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current !== root) {
    const parent: Element | null = current.parentElement;
    if (!parent) return "";
    const siblings = Array.from(parent.children);
    parts.unshift(String(siblings.indexOf(current)));
    current = parent;
  }
  return parts.join(".");
}

function svgElementByPath(root: Element, path: string): Element | null {
  let current: Element = root;
  for (const part of path.split(".")) {
    const index = Number(part);
    if (!Number.isInteger(index) || index < 0) return null;
    const next = current.children.item(index);
    if (!(next instanceof Element)) return null;
    current = next;
  }
  return current;
}

function svgElementLabel(element: Element): string {
  const explicit = element.getAttribute("id") || element.getAttribute("data-pb-role") || element.getAttribute("aria-label");
  if (explicit) return truncateInline(explicit, 34);
  const text = element.textContent?.replace(/\s+/g, " ").trim();
  return truncateInline(text || "可编辑元素", 34);
}

function svgElementDetail(element: Element): string {
  const attrs = ["x", "y", "cx", "cy", "x1", "y1", "x2", "y2", "width", "height", "transform"]
    .map((name) => {
      const value = element.getAttribute(name);
      return value ? `${name}=${truncateInline(value, 28)}` : "";
    })
    .filter(Boolean);
  return attrs.length ? attrs.join(" · ") : svgElementLabel(element);
}

function svgElementTextValue(element: Element): string {
  return TEXT_EDITABLE_SVG_TAGS.has(element.localName) ? element.textContent || "" : "";
}

function selectedSvgElementCenter(surface: HTMLDivElement | null, path: string): { x: number; y: number } | null {
  const svgElement = surface?.querySelector("svg") as SVGSVGElement | null;
  const target = surface?.querySelector(`[data-drawai-path="${cssAttributeValue(path)}"]`) as SVGGraphicsElement | null;
  if (!svgElement || !target) return null;
  const rect = target.getBoundingClientRect();
  const point = svgElement.createSVGPoint();
  point.x = rect.left + rect.width / 2;
  point.y = rect.top + rect.height / 2;
  const matrix = svgElement.getScreenCTM();
  if (!matrix) return null;
  const transformed = point.matrixTransform(matrix.inverse());
  return { x: transformed.x, y: transformed.y };
}

function cssAttributeValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
}

function translateSvgElement(svgText: string, path: string, dx: number, dy: number): string {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  const element = root?.localName === "svg" ? svgElementByPath(root, path) : null;
  if (!element) return svgText;
  applySvgTranslation(element, dx, dy);
  return new XMLSerializer().serializeToString(root);
}

function scaleSvgElement(svgText: string, path: string, factor: number, center: { x: number; y: number } | null): string {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  const element = root?.localName === "svg" ? svgElementByPath(root, path) : null;
  if (!element) return svgText;
  applySvgScale(element, factor, center);
  return new XMLSerializer().serializeToString(root);
}

function updateSvgElementText(svgText: string, path: string, value: string): string {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  const element = root?.localName === "svg" ? svgElementByPath(root, path) : null;
  if (!element || !TEXT_EDITABLE_SVG_TAGS.has(element.localName)) return svgText;
  element.textContent = value;
  return new XMLSerializer().serializeToString(root);
}

function removeSvgElement(svgText: string, path: string): string {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  const element = root?.localName === "svg" ? svgElementByPath(root, path) : null;
  if (!element || element === root) return svgText;
  element.remove();
  return new XMLSerializer().serializeToString(root);
}

function svgSelectionOverlay(surface: HTMLDivElement | null, path: string): SvgSelectionOverlay | null {
  if (!surface || !path) return null;
  const artboard = surface.querySelector(".svg-artboard") as HTMLElement | null;
  const target = surface.querySelector(`[data-drawai-path="${cssAttributeValue(path)}"]`) as SVGGraphicsElement | null;
  if (!artboard || !target) return null;
  const artboardRect = artboard.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  if (!Number.isFinite(targetRect.width) || !Number.isFinite(targetRect.height) || targetRect.width <= 0 || targetRect.height <= 0) return null;
  return {
    left: targetRect.left - artboardRect.left,
    top: targetRect.top - artboardRect.top,
    width: targetRect.width,
    height: targetRect.height,
    centerClientX: targetRect.left + targetRect.width / 2,
    centerClientY: targetRect.top + targetRect.height / 2
  };
}

function svgOverlayStyle(overlay: SvgSelectionOverlay) {
  return {
    left: `${overlay.left}px`,
    top: `${overlay.top}px`,
    width: `${overlay.width}px`,
    height: `${overlay.height}px`
  };
}

function svgTextEditorStyle(overlay: SvgSelectionOverlay) {
  const top = overlay.top > 44 ? overlay.top - 42 : overlay.top + overlay.height + 10;
  return {
    left: `${overlay.left}px`,
    top: `${top}px`,
    minWidth: `${Math.max(180, overlay.width)}px`
  };
}

function applySvgTranslation(element: Element, dx: number, dy: number) {
  const tag = element.localName;
  if (tag === "line") {
    const moved = ["x1", "x2"].map((attr) => translateSvgNumberAttr(element, attr, dx)).some(Boolean);
    const movedY = ["y1", "y2"].map((attr) => translateSvgNumberAttr(element, attr, dy)).some(Boolean);
    if (moved || movedY) return;
  }
  if (tag === "polyline" || tag === "polygon") {
    if (translateSvgPoints(element, dx, dy)) return;
  }
  const movedX = translateSvgNumberAttr(element, "x", dx) || translateSvgNumberAttr(element, "cx", dx);
  const movedY = translateSvgNumberAttr(element, "y", dy) || translateSvgNumberAttr(element, "cy", dy);
  if (movedX || movedY) return;
  const existing = element.getAttribute("transform") || "";
  element.setAttribute("transform", `translate(${formatSvgNumber(dx)} ${formatSvgNumber(dy)})${existing ? ` ${existing}` : ""}`);
}

function applySvgScale(element: Element, factor: number, center: { x: number; y: number } | null) {
  const safeFactor = clamp(factor, 0.1, 10);
  const existing = element.getAttribute("transform") || "";
  if (center) {
    const transform = `translate(${formatSvgNumber(center.x)} ${formatSvgNumber(center.y)}) scale(${formatSvgNumber(safeFactor)}) translate(${formatSvgNumber(-center.x)} ${formatSvgNumber(-center.y)})`;
    element.setAttribute("transform", existing ? `${transform} ${existing}` : transform);
    return;
  }
  element.setAttribute("transform", existing ? `scale(${formatSvgNumber(safeFactor)}) ${existing}` : `scale(${formatSvgNumber(safeFactor)})`);
}

function translateSvgNumberAttr(element: Element, attr: string, delta: number): boolean {
  const raw = element.getAttribute(attr);
  if (raw === null) return false;
  const numeric = Number.parseFloat(raw);
  if (!Number.isFinite(numeric)) return false;
  element.setAttribute(attr, formatSvgNumber(numeric + delta));
  return true;
}

function translateSvgPoints(element: Element, dx: number, dy: number): boolean {
  const raw = element.getAttribute("points");
  if (!raw) return false;
  const next = raw
    .trim()
    .split(/\s+/)
    .map((point) => {
      const [xRaw, yRaw] = point.split(",");
      const x = Number.parseFloat(xRaw);
      const y = Number.parseFloat(yRaw);
      return Number.isFinite(x) && Number.isFinite(y) ? `${formatSvgNumber(x + dx)},${formatSvgNumber(y + dy)}` : point;
    })
    .join(" ");
  element.setAttribute("points", next);
  return next !== raw;
}

function parseSvgViewBox(value: string): { x: number; y: number; width: number; height: number } | null {
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
}

function fallbackSvgViewport(svgElement: Element | null | undefined, rect: DOMRect): { x: number; y: number; width: number; height: number } {
  const width = Number.parseFloat(svgElement?.getAttribute("width") || "") || rect.width;
  const height = Number.parseFloat(svgElement?.getAttribute("height") || "") || rect.height;
  return { x: 0, y: 0, width, height };
}

async function exportSvgPng(svgText: string, filename: string, caseId: string, renderedSvg: SVGSVGElement | null = null) {
  const root = exportSvgRoot(svgText, renderedSvg);
  if (!root || root.localName !== "svg") throw new Error("SVG 源码无效，无法导出 PNG。");
  prepareSvgForPngExport(root, renderedSvg);
  absolutizeSvgLinks(root);
  await inlineSvgRasterImages(root, caseId);
  const size = svgRootSize(root);
  root.setAttribute("width", String(size.width));
  root.setAttribute("height", String(size.height));
  paintSvgExportBackground(root, size);
  const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml;charset=utf-8" }));
  let image: HTMLImageElement;
  try {
    image = await loadImage(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(size.width));
  canvas.height = Math.max(1, Math.ceil(size.height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器画布不可用。");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = filename;
  link.click();
}

function exportSvgRoot(svgText: string, renderedSvg: SVGSVGElement | null): Element {
  if (renderedSvg) {
    return renderedSvg.cloneNode(true) as Element;
  }
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  return doc.documentElement;
}

function prepareSvgForPngExport(root: Element, renderedSvg: SVGSVGElement | null) {
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  if (root.querySelector("[xlink\\:href]")) {
    root.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  }
  if (renderedSvg) {
    const computed = window.getComputedStyle(renderedSvg);
    if (computed.fontFamily && !root.getAttribute("font-family")) root.setAttribute("font-family", computed.fontFamily);
    if (computed.color && !root.getAttribute("color")) root.setAttribute("color", computed.color);
    inlineRenderedSvgTextStyles(root, renderedSvg);
  }
  stripEditorSvgAttributes(root);
}

function stripEditorSvgAttributes(root: Element) {
  for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name.startsWith("data-drawai-")) element.removeAttribute(attribute.name);
    }
  }
}

function inlineRenderedSvgTextStyles(root: Element, renderedSvg: SVGSVGElement) {
  const clonedElements = Array.from(root.querySelectorAll("*"));
  const renderedElements = Array.from(renderedSvg.querySelectorAll("*"));
  for (const [index, cloned] of clonedElements.entries()) {
    const rendered = renderedElements[index];
    if (!(rendered instanceof Element) || !isSvgTextLikeElement(cloned)) continue;
    const computed = window.getComputedStyle(rendered);
    applyComputedSvgTextStyle(cloned, computed);
  }
}

function isSvgTextLikeElement(element: Element): boolean {
  const localName = element.localName.toLowerCase();
  return localName === "text" || localName === "tspan" || localName === "textpath";
}

function applyComputedSvgTextStyle(element: Element, computed: CSSStyleDeclaration) {
  const properties = [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "font-stretch",
    "font-variant",
    "letter-spacing",
    "word-spacing",
    "text-anchor",
    "dominant-baseline",
    "baseline-shift",
    "alignment-baseline",
    "direction",
    "unicode-bidi",
    "white-space",
    "fill",
    "fill-opacity",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "opacity",
    "paint-order"
  ];
  for (const property of properties) {
    const value = computed.getPropertyValue(property).trim();
    if (!shouldInlineComputedSvgStyle(property, value)) continue;
    element.setAttribute(property, value);
  }
}

function shouldInlineComputedSvgStyle(property: string, value: string): boolean {
  if (!value) return false;
  if (value === "normal" && property !== "font-style" && property !== "font-weight") return false;
  if (value === "none" && property !== "stroke") return false;
  if (value === "auto") return false;
  return true;
}

async function inlineSvgRasterImages(root: Element, caseId: string) {
  const cache = new Map<string, Promise<string>>();
  const rewrites: Promise<void>[] = [];
  const imageElements = Array.from(root.querySelectorAll("*")).filter((element) => {
    const localName = element.localName.toLowerCase();
    return localName === "image" || localName === "feimage";
  });
  for (const element of imageElements) {
    for (const attributeName of ["href", "xlink:href"]) {
      const value = element.getAttribute(attributeName);
      if (!value || !shouldInlineSvgImageHref(value)) continue;
      const url = resolveSvgImageHrefForExport(value, caseId);
      const key = url.href;
      let dataUrl = cache.get(key);
      if (!dataUrl) {
        dataUrl = fetchImageAsDataUrl(url);
        cache.set(key, dataUrl);
      }
      rewrites.push(dataUrl.then((resolved) => element.setAttribute(attributeName, resolved)));
    }
  }
  await Promise.all(rewrites);
}

function shouldInlineSvgImageHref(value: string): boolean {
  const trimmed = value.trim();
  return Boolean(trimmed) && !trimmed.startsWith("#") && !trimmed.toLowerCase().startsWith("data:");
}

function resolveSvgImageHrefForExport(value: string, caseId: string): URL {
  if (shouldRewriteSvgHref(value)) {
    return new URL(`/api/cases/${caseId}/files/${encodeSvgPath(resolveSvgHrefRelativeToSvgDir(value))}`, window.location.origin);
  }
  return new URL(value, window.location.href);
}

async function fetchImageAsDataUrl(url: URL): Promise<string> {
  const response = await fetch(url.href);
  if (!response.ok) {
    throw new Error(`PNG 导出时无法加载 SVG 图片素材：${url.pathname} (${response.status})`);
  }
  return blobToDataUrl(await response.blob());
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("PNG 导出时无法编码 SVG 图片素材。"));
      }
    };
    reader.onerror = () => reject(new Error("PNG 导出时无法读取 SVG 图片素材。"));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("PNG 导出前无法渲染 SVG。"));
    image.src = src;
  });
}

function absolutizeSvgLinks(root: Element) {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    for (const attributeName of ["href", "xlink:href"]) {
      const value = element.getAttribute(attributeName);
      if (value?.startsWith("/")) {
        element.setAttribute(attributeName, `${window.location.origin}${value}`);
      }
    }
  }
}

function paintSvgExportBackground(root: Element, size: { width: number; height: number }) {
  const doc = root.ownerDocument;
  const background = doc.createElementNS("http://www.w3.org/2000/svg", "rect");
  const viewBox = parseSvgViewBox(root.getAttribute("viewBox") || "");
  background.setAttribute("x", String(viewBox?.x || 0));
  background.setAttribute("y", String(viewBox?.y || 0));
  background.setAttribute("width", String(viewBox?.width || size.width));
  background.setAttribute("height", String(viewBox?.height || size.height));
  background.setAttribute("fill", "#ffffff");
  background.setAttribute("data-drawai-export-background", "true");
  let before = root.firstChild;
  while (before instanceof Element && ["title", "desc", "defs"].includes(before.localName)) {
    before = before.nextSibling;
  }
  root.insertBefore(background, before);
}

function svgRootSize(root: Element): { width: number; height: number } {
  const viewBox = parseSvgViewBox(root.getAttribute("viewBox") || "");
  const width = svgLengthNumber(root.getAttribute("width")) || viewBox?.width || 1200;
  const height = svgLengthNumber(root.getAttribute("height")) || viewBox?.height || 800;
  return { width, height };
}

function svgLengthNumber(value: string | null): number {
  const trimmed = value?.trim();
  if (!trimmed) return 0;
  const match = trimmed.match(/^([+-]?(?:\d+\.?\d*|\.\d+))(px|in|cm|mm|pt|pc)?$/i);
  if (!match) return 0;
  const numeric = Number.parseFloat(match[1]);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  const unit = (match[2] || "px").toLowerCase();
  const unitScale: Record<string, number> = {
    px: 1,
    in: 96,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    pt: 96 / 72,
    pc: 16
  };
  return numeric * unitScale[unit];
}

function formatSvgNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

function truncateInline(value: string, limit: number): string {
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

function latestArtifact(artifacts: ArtifactRecord[], label: string): ArtifactRecord | undefined {
  return artifacts.slice().reverse().find((artifact) => artifact.label === label);
}

function downloadArtifact(artifact: ArtifactRecord) {
  const link = document.createElement("a");
  link.href = artifact.url;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function safeDownloadStem(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^[._]+|[._]+$/g, "") || "drawai_batch";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function exportStageRunCount(detail: CaseDetail): number {
  return detail.stage_runs.filter((stage) => stage.stage_name === "export").length;
}

function hasNewFailedExportRun(detail: CaseDetail, previousExportRunCount: number): boolean {
  const exportRuns = detail.stage_runs.filter((stage) => stage.stage_name === "export");
  return exportRuns.length > previousExportRunCount && exportRuns[exportRuns.length - 1]?.status === "failed";
}

function caseHasEditableResult(detail: CaseDetail | null): boolean {
  return Boolean(detail && (latestArtifact(detail.artifacts, "semantic_svg") || latestArtifact(detail.artifacts, "page_document")));
}

function caseCanOpenCanvas(detail: CaseDetail | null, progress: CaseProgress | null): boolean {
  return Boolean(detail && detail.case.status === "completed" && caseHasEditableResult(detail) && !isCaseActivelyRunning(detail, progress));
}

function isCaseActivelyRunning(detail: CaseDetail | null, progress: CaseProgress | null): boolean {
  const status = progress?.case.status || detail?.case.status || "";
  return status === "queued" || status === "analysis_running" || (status === "svg_running" || status === "page_running") || mergedStageRuns(progress?.stage_runs, detail?.stage_runs).some((stage) => stage.status === "running");
}

function retryStageForCase(item: Pick<CaseRecord, "phase" | "stage" | "stale_from_stage">): WorkbenchRerunStage {
  const stage = (item.stale_from_stage || item.stage || item.phase || "").toLowerCase();
  const canonical = canonicalPipelineStage(stage);
  if (canonical) return canonical;
  return "analysis";
}

function workflowStageRerunStage(stage: string): WorkbenchRerunStage | "" {
  const canonical = canonicalPipelineStage(stage.toLowerCase());
  if (!canonical) return "";
  if (canonical === "package_run") return "package_run";
  return canonical;
}

function latestProgressFile(progress: CaseProgress | null, label: string) {
  return progress?.files.find((file) => file.label === label && file.exists);
}

function isEditorSourceStrategy(strategy: SourceStrategy): strategy is EditorSourceStrategy {
  return (EDITOR_SOURCE_STRATEGIES as readonly SourceStrategy[]).includes(strategy);
}

function durationText(startedAt: string, endedAt: string): string {
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start)) return "-";
  const end = endedAt ? Date.parse(endedAt) : Date.now();
  if (!Number.isFinite(end)) return "-";
  const seconds = Math.max(0, Math.round((end - start) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return `${minutes}m ${rest}s`;
  const hours = Math.floor(minutes / 60);
  const minuteRest = minutes % 60;
  return `${hours}h ${minuteRest}m`;
}

function cloneAssetPlan(plan: AssetPlan): AssetPlan {
  return {
    ...plan,
    elements: plan.elements.map((element) => ({
      ...element,
      bbox: [...element.bbox],
      geometry: cloneAssetGeometry(element.geometry),
      source_candidate_ids: [...element.source_candidate_ids],
      evidence: [...element.evidence]
    })),
    categories: plan.categories ? { ...plan.categories } : undefined
  };
}

function cloneAssetGeometry(geometry: AssetGeometry | undefined): AssetGeometry | undefined {
  if (!geometry) return undefined;
  if (geometry.kind === "polygon") {
    return {
      ...geometry,
      bbox: geometry.bbox ? [...geometry.bbox] : undefined,
      points: geometry.points.map((point) => [point[0], point[1]])
    };
  }
  if (geometry.kind === "mask") {
    return { ...geometry, bbox: [...geometry.bbox] };
  }
  return { ...geometry, bbox: [...geometry.bbox] };
}

function transformGeometryForBBox(
  geometry: AssetGeometry | undefined,
  fromBBox: [number, number, number, number],
  toBBox: [number, number, number, number]
): AssetGeometry | undefined {
  if (!geometry) return undefined;
  if (geometry.kind === "polygon") {
    const fromWidth = Math.max(1e-6, fromBBox[2] - fromBBox[0]);
    const fromHeight = Math.max(1e-6, fromBBox[3] - fromBBox[1]);
    const toWidth = toBBox[2] - toBBox[0];
    const toHeight = toBBox[3] - toBBox[1];
    return {
      ...geometry,
      bbox: [...toBBox],
      points: geometry.points.map((point) => [
        toBBox[0] + ((point[0] - fromBBox[0]) / fromWidth) * toWidth,
        toBBox[1] + ((point[1] - fromBBox[1]) / fromHeight) * toHeight
      ])
    };
  }
  if (geometry.kind === "mask") {
    return { ...geometry, bbox: [...toBBox] };
  }
  return { ...geometry, bbox: [...toBBox] };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function bboxStyle(bbox: [number, number, number, number], size: { width: number; height: number }) {
  const [x1, y1, x2, y2] = bbox;
  return {
    left: `${(x1 / size.width) * 100}%`,
    top: `${(y1 / size.height) * 100}%`,
    width: `${((x2 - x1) / size.width) * 100}%`,
    height: `${((y2 - y1) / size.height) * 100}%`
  };
}

function v2BBoxStyle(bbox: [number, number, number, number], size: { width: number; height: number }) {
  const [left, top, width, height] = bbox;
  return {
    left: `${(left / size.width) * 100}%`,
    top: `${(top / size.height) * 100}%`,
    width: `${(width / size.width) * 100}%`,
    height: `${(height / size.height) * 100}%`
  };
}

function bboxArea(bbox: [number, number, number, number]) {
  return Math.max(0, bbox[2] - bbox[0]) * Math.max(0, bbox[3] - bbox[1]);
}

function v2BBoxArea(bbox: [number, number, number, number]) {
  return Math.max(0, bbox[2]) * Math.max(0, bbox[3]);
}

function bboxText(bbox: [number, number, number, number]): string {
  return bbox.map((value) => Math.round(value)).join(", ");
}

function assetCropPreviewStyle(element: AssetElement, figureUrl: string, size: { width: number; height: number }) {
  if (!figureUrl || size.width <= 1 || size.height <= 1) return {};
  const [x1, y1, x2, y2] = normalizeBBox(element.bbox);
  const width = Math.max(1, x2 - x1);
  const height = Math.max(1, y2 - y1);
  const positionX = size.width === width ? 0 : (x1 / Math.max(1, size.width - width)) * 100;
  const positionY = size.height === height ? 0 : (y1 / Math.max(1, size.height - height)) * 100;
  return {
    backgroundImage: `url("${figureUrl}")`,
    backgroundSize: `${(size.width / width) * 100}% ${(size.height / height) * 100}%`,
    backgroundPosition: `${positionX}% ${positionY}%`
  };
}

function updateAssetReason(current: string, addition: string): string {
  const trimmed = current.trim();
  if (!trimmed) return addition;
  if (trimmed.includes(addition)) return trimmed;
  return `${trimmed} ${addition}`;
}

function clearWorkbenchProcessingReasons(
  current: string,
  options: { clearApplied?: boolean; clearMode?: boolean } = {}
): string {
  let next = current;
  if (options.clearApplied) {
    next = next.replace(/(?:Workbench processing applied as|工作台处理结果为) (保留背景|去背景)\./g, "");
  }
  if (options.clearMode) {
    next = next.replace(/(?:Workbench processing mode set to|工作台处理模式设为) (保留背景|去背景)\./g, "");
  }
  return next.replace(/\s+/g, " ").trim();
}

function assetProcessingResultText(element: AssetElement): string {
  const label = isEditorSourceStrategy(element.source_strategy) ? strategyLabels[element.source_strategy] : "未处理";
  const geometry = geometryLabel(element);
  const matchesCurrentMode = element.processed_asset_source_strategy === element.source_strategy;
  const processed = element.processing_status === "processed" && matchesCurrentMode && Boolean(element.processed_asset_relative_path);
  const legacyProcessed = element.reason.includes(WORKBENCH_PROCESSING_APPLIED_REASON);
  if (processed || legacyProcessed) {
    const elapsed = element.source_strategy === "crop_nobg" && typeof element.rmbg_elapsed_ms === "number"
      ? ` · ${Math.round(element.rmbg_elapsed_ms)}ms`
      : "";
    return `已处理 · ${label}${geometry ? ` · ${geometry}` : ""}${elapsed}`;
  }
  return `待处理 · ${label}${geometry ? ` · ${geometry}` : ""}`;
}

function assetProcessedUrl(element: AssetElement, caseId: string): string {
  if (!caseId || !element.processed_asset_relative_path || element.processed_asset_source_strategy !== element.source_strategy) return "";
  return caseFileUrl(caseId, element.processed_asset_relative_path, element.processed_asset_updated_at);
}

function assetGeometryPreviewUrl(element: AssetElement, caseId: string): string {
  const relativePath = element.geometry_preview_relative_path || element.mask_preview || "";
  if (!caseId || !relativePath) return "";
  return caseFileUrl(caseId, relativePath);
}

function caseFileUrl(caseId: string, relativePath: string, cacheKey = ""): string {
  if (!caseId || !relativePath) return "";
  const encoded = relativePath.split("/").map(encodeURIComponent).join("/");
  const suffix = cacheKey ? `?t=${encodeURIComponent(cacheKey)}` : "";
  return `/api/cases/${caseId}/files/${encoded}${suffix}`;
}

function geometryKind(element: AssetElement): string {
  return String(element.geometry?.kind || element.geometry_kind || "").toLowerCase();
}

function geometryLabel(element: AssetElement): string {
  const kind = geometryKind(element);
  if (kind === "mask") return "MASK";
  if (kind === "polygon") return "POLY";
  return "";
}

function geometryClass(element: AssetElement): string {
  const kind = geometryKind(element);
  if (kind === "mask") return "geometry-mask";
  if (kind === "polygon") return "geometry-polygon";
  return "";
}

function isAlphaGeometry(element: AssetElement): boolean {
  return ["mask", "polygon"].includes(geometryKind(element));
}

function tooltipStyle(bbox: [number, number, number, number], size: { width: number; height: number }) {
  const [x1, y1, x2, y2] = bbox;
  const horizontal =
    x1 / size.width > 0.65
      ? { right: `${((size.width - x2) / size.width) * 100}%` }
      : { left: `${(x1 / size.width) * 100}%` };
  const vertical =
    y2 / size.height > 0.72
      ? { bottom: `${((size.height - y1) / size.height) * 100}%`, transform: "translateY(-8px)" }
      : { top: `${(y2 / size.height) * 100}%`, transform: "translateY(8px)" };
  return { ...horizontal, ...vertical };
}

function v2TooltipStyle(bbox: [number, number, number, number], size: { width: number; height: number }) {
  const [left, top, width, height] = bbox;
  const right = left + width;
  const bottom = top + height;
  const horizontal =
    left / size.width > 0.65
      ? { right: `${((size.width - right) / size.width) * 100}%` }
      : { left: `${(left / size.width) * 100}%` };
  const vertical =
    bottom / size.height > 0.72
      ? { bottom: `${((size.height - top) / size.height) * 100}%`, transform: "translateY(-8px)" }
      : { top: `${(bottom / size.height) * 100}%`, transform: "translateY(8px)" };
  return { ...horizontal, ...vertical };
}

function normalizeBBox(value: number[]): [number, number, number, number] {
  const left = Math.min(value[0], value[2]);
  const right = Math.max(value[0], value[2]);
  const top = Math.min(value[1], value[3]);
  const bottom = Math.max(value[1], value[3]);
  return [left, top, right, bottom];
}

function resizeBBox(bbox: [number, number, number, number], handle: string, dx: number, dy: number): [number, number, number, number] {
  const next = [...bbox] as [number, number, number, number];
  if (handle.includes("n")) next[1] += dy;
  if (handle.includes("s")) next[3] += dy;
  if (handle.includes("w")) next[0] += dx;
  if (handle.includes("e")) next[2] += dx;
  return normalizeBBox(next);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function nextNewId(elements: AssetElement[]) {
  let index = 1;
  const existing = new Set(elements.map((item) => item.box_id));
  while (existing.has(`N${String(index).padStart(3, "0")}`)) index += 1;
  return `N${String(index).padStart(3, "0")}`;
}
