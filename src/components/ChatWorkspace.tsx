import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  AppWindow,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Bot,
  Brain,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Columns2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileDown,
  Folder,
  Gauge,
  Globe,
  Image as ImageIcon,
  Key,
  LayoutGrid,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  Moon,
  PanelLeft,
  PanelRight,
  Paperclip,
  PenLine,
  PlaySquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Type,
  Video,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  AdaptiveSiteSuggestion,
  AssistantPersona,
  CatalogModelEntry,
  ChatCreationMode,
  ChatThread,
  DailyModelTokenUsage,
  KnowledgeDocSummary,
  LastRequestDebugInfo,
  LuxoModelCategory,
  LuxoModelConfig,
  LuxoModelId,
  LuxoProject,
  LuxoUser,
  ModelTokenLimitOverride,
  ProviderConnectionStatusMap,
  SynthesisMode,
  VisualAspectRatio,
} from '../types/luxo';
import {
  calculateGuestRemainingMessages,
  enhanceUserPrompt,
  getVoiceOption,
  GUEST_MESSAGE_LIMIT,
  LUXO_MODELS,
  LUXO_VOICES,
  sanitizeLuxoBrand,
} from '../utils/luxoLogic';
import {
  DEFAULT_PROVIDER_STATUS,
  DEFAULT_WORKING_MODEL_ID,
  formatTokenCount,
  getEffectiveModelTokenLimits,
  getModelDailyUsage,
  isModelExecutableWithProviders,
  PROVIDER_META,
} from '../utils/tokenLimitsEngine';
import {
  DEFAULT_SYSTEM_INSTRUCTION,
  getModelById,
} from '../config/models';
import { MarkdownContent, ModelBrandAvatar, TheoLogo } from './LuxoLogo';
import {
  ModelSelectorDropdown,
  ModelTestOutcome,
} from './ModelSelectorDropdown';

interface ChatWorkspaceProps {
  currentChat: ChatThread | null;
  activeModelId: LuxoModelId;
  activeProject: LuxoProject | null;
  onClearActiveProject: () => void;
  onSelectModel: (modelId: LuxoModelId) => void;
  onSendMessage: (
    text: string,
    attachment?: File,
    options?: {
      webSearch?: boolean;
      deepReasoning?: boolean;
      synthesisMode?: SynthesisMode;
      forceMediaMode?: 'image' | 'video';
      imageAspectRatio?: VisualAspectRatio;
      imageStyle?: string;
      referenceImageDataUrl?: string;
    }
  ) => void;
  onCompareMessage?: (
    text: string,
    modelA: LuxoModelId,
    modelB: LuxoModelId,
    attachment?: File,
    options?: {
      webSearch?: boolean;
      deepReasoning?: boolean;
      synthesisMode?: SynthesisMode;
    }
  ) => void;
  onSelectComparisonWinner?: (
    messageId: string,
    winnerModelId: LuxoModelId
  ) => void;
  onToggleLikeMessage: (messageId: string) => void;
  onToggleDislikeMessage?: (messageId: string) => void;
  onModelFeedback?: (
    messageId: string,
    modelId: LuxoModelId,
    rating: 'thumbs_up' | 'thumbs_down',
    snippet?: string
  ) => void;
  onRegenerate: () => void;
  onOpenSidebar: () => void;
  onOpenNewChat: () => void;
  onOpenUpgradeModal: () => void;
  onOpenVoiceModal: () => void;
  onOpenVoiceCommands?: () => void;
  onOpenDashboard?: () => void;
  onOpenImagesView: () => void;
  onOpenEvolutionView?: () => void;
  onOpenHubView?: () => void;
  onOpenContentStudioView?: () => void;
  onOpenSocialView?: () => void;
  unreadNotificationCount?: number;
  onOpenNotifications?: () => void;
  evolutionGeneration?: number;
  adaptiveSuggestions?: AdaptiveSiteSuggestion[];
  onOpenAuthModal: () => void;
  onSaveToLibrary: (title: string, content: string) => void;
  onOpenCommandPalette?: () => void;
  isDarkTheme?: boolean;
  onToggleTheme?: () => void;
  onSynthesizeComparison?: (
    question: string,
    modelA: LuxoModelId,
    contentA: string,
    modelB: LuxoModelId,
    contentB: string
  ) => void;
  externalCompareRequest?: number;
  collabParticipantsCount?: number;
  collabRoomId?: string;
  isCollabConnected?: boolean;
  onOpenCollabPanel?: () => void;
  onTypingActivity?: (isTyping: boolean) => void;
  cloudSyncVisible?: boolean;
  onOpenExtendedCatalog?: () => void;
  onOpenProviderSettings?: () => void;
  onOpenFullSettings?: () => void;
  onOpenConnectors?: () => void;
  onOpenProjects?: () => void;
  onOpenSettingsSheet?: (tab?: 'general' | 'notifications' | 'connectors') => void;
  showExtendedCatalog?: boolean;
  isCatalogUnlocked?: boolean;
  providerStatus?: ProviderConnectionStatusMap;
  providerEnvMap?: {
    GEMINI_API_KEY?: boolean;
    OPENROUTER_API_KEY?: boolean;
    UNOROUTER_API_KEY?: boolean;
  };
  providersLoaded?: boolean;
  tokenOverrides?: Partial<Record<string, ModelTokenLimitOverride>>;
  dailyTokenUsage?: Record<string, DailyModelTokenUsage>;
  onUpdateModelTokenOverride?: (
    modelId: LuxoModelId,
    override: ModelTokenLimitOverride
  ) => void;
  onResetModelTokenOverride?: (modelId: LuxoModelId) => void;
  catalogModels?: CatalogModelEntry[];
  zeroCostEnabled?: boolean;
  favoriteModelIds?: string[];
  recentModelIds?: string[];
  onStopGenerating?: () => void;
  onEditAndRerunMessage?: (messageId: string, newContent: string) => void;
  knowledgeDocs?: KnowledgeDocSummary[];
  attachedKnowledgeDocIds?: string[];
  onToggleKnowledgeDoc?: (docId: string) => void;
  onToggleRightPanel?: () => void;
  isRightPanelOpen?: boolean;
  activeAssistant?: AssistantPersona | null;
  lastDebugInfo?: LastRequestDebugInfo | null;
  onUpdateUser?: (partial: Partial<LuxoUser>) => void;
  onTestModel?: (modelId: string) => Promise<ModelTestOutcome>;
  onValidateModels?: () => Promise<{
    providers?: Record<string, { ok: boolean; reason?: string; upstreamCount?: number }>;
    report?: Array<{
      id: string;
      provider: string;
      existsUpstream: boolean;
      keyConfigured: boolean;
      note?: string;
    }>;
  } | null>;
  user: LuxoUser;
  isStreaming: boolean;
}

function fallbackCopy(text: string) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    // ignore
  }
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  currentChat,
  activeModelId,
  activeProject,
  onClearActiveProject,
  onSelectModel,
  onSendMessage,
  onCompareMessage,
  onSelectComparisonWinner,
  onToggleLikeMessage,
  onToggleDislikeMessage,
  onModelFeedback,
  onRegenerate,
  onOpenSidebar,
  onOpenNewChat,
  onOpenUpgradeModal,
  onOpenVoiceModal,
  onOpenVoiceCommands,
  onOpenImagesView,
  onOpenEvolutionView,
  onOpenAuthModal,
  onSaveToLibrary,
  onOpenCommandPalette,
  isDarkTheme = false,
  onToggleTheme,
  onSynthesizeComparison,
  externalCompareRequest = 0,
  onTypingActivity,
  cloudSyncVisible = false,
  onOpenExtendedCatalog,
  onOpenProviderSettings,
  onOpenFullSettings,
  onOpenConnectors,
  onOpenProjects,
  onOpenSettingsSheet,
  showExtendedCatalog = false,
  isCatalogUnlocked = false,
  providerStatus = DEFAULT_PROVIDER_STATUS,
  providerEnvMap,
  providersLoaded = true,
  tokenOverrides,
  dailyTokenUsage,
  onUpdateModelTokenOverride,
  onResetModelTokenOverride,
  catalogModels,
  zeroCostEnabled = false,
  favoriteModelIds = [],
  recentModelIds = [],
  onStopGenerating,
  onEditAndRerunMessage,
  knowledgeDocs = [],
  attachedKnowledgeDocIds = [],
  onToggleKnowledgeDoc,
  onToggleRightPanel,
  isRightPanelOpen = false,
  activeAssistant = null,
  lastDebugInfo = null,
  onUpdateUser,
  onTestModel,
  onValidateModels,
  user,
  isStreaming,
}) => {
  const [inputText, setInputText] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [isTokenPopoverOpen, setIsTokenPopoverOpen] = useState(false);
  const [isSettingsPopoverOpen, setIsSettingsPopoverOpen] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [expandedErrors, setExpandedErrors] = useState<Record<string, boolean>>({});
  const [systemDraft, setSystemDraft] = useState<string>(
    user.customInstructions || DEFAULT_SYSTEM_INSTRUCTION
  );
  const [tempDraft, setTempDraft] = useState<number>(
    typeof user.temperature === 'number' ? user.temperature : 0.7
  );
  const [maxTokensDraft, setMaxTokensDraft] = useState<number>(
    typeof user.maxTokens === 'number' ? user.maxTokens : 4096
  );
  const [compareMode, setCompareMode] = useState(false);
  const [compareModelA, setCompareModelA] = useState<LuxoModelId>(
    DEFAULT_WORKING_MODEL_ID
  );
  const [compareModelB, setCompareModelB] = useState<LuxoModelId>(
    DEFAULT_WORKING_MODEL_ID
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [deepReasoningEnabled, setDeepReasoningEnabled] = useState(false);
  const [synthesisMode] = useState<SynthesisMode>('standart');
  const [creationMode, setCreationMode] = useState<ChatCreationMode>('auto');
  const [workspaceMode, setWorkspaceMode] = useState<'ajan' | 'sohbet'>('sohbet');
  const [isModeDropdownOpen, setIsModeDropdownOpen] = useState(false);
  const [isModalityMenuOpen, setIsModalityMenuOpen] = useState(false);
  const [selectedModality, setSelectedModality] = useState<
    'auto' | 'video' | 'image' | 'web' | 'code' | 'text'
  >('auto');
  const [showMorePrompts, setShowMorePrompts] = useState(false);
  const [chatImageRatio, setChatImageRatio] =
    useState<VisualAspectRatio>('16:9');
  const [chatImageStyle, setChatImageStyle] = useState<string>('Fotogerçekçi');
  const [isEnhancingPrompt, setIsEnhancingPrompt] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<
    Record<string, boolean>
  >({});
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);
  const tokenPopoverRef = useRef<HTMLDivElement | null>(null);
  const settingsPopoverRef = useRef<HTMLDivElement | null>(null);
  const modeDropdownRef = useRef<HTMLDivElement | null>(null);
  const modalityMenuRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolveModelConfig = (id?: string): LuxoModelConfig => {
    const targetId = id || activeModelId;
    const defined = getModelById(targetId);
    if (defined) {
      const configured =
        defined.provider === 'gemini'
          ? providerEnvMap?.GEMINI_API_KEY ?? Boolean(providerStatus.google)
          : defined.provider === 'openrouter'
            ? providerEnvMap?.OPENROUTER_API_KEY ?? Boolean(providerStatus.openrouter)
            : providerEnvMap?.UNOROUTER_API_KEY ?? Boolean(providerStatus.unorouter);
      return {
        id: defined.id as LuxoModelId,
        name: defined.label,
        badge: defined.badge || (defined.freeTier ? 'Free' : 'API'),
        category: defined.category as LuxoModelCategory,
        provider: defined.provider as LuxoModelConfig['provider'],
        sdkBackend: defined.modelId,
        tagline: defined.description || `${defined.provider} · ${defined.modelId}`,
        description: defined.description || '',
        speed: defined.isReasoning ? 'Muhakeme' : 'Hızlı',
        isLocked: !configured,
        accentColor:
          defined.provider === 'gemini'
            ? '#10b981'
            : defined.provider === 'openrouter'
              ? '#6366f1'
              : '#f59e0b',
        thinkingLevel: defined.isReasoning ? 'HIGH' : 'MEDIUM',
        tier: defined.freeTier ? 'free' : 'plus',
        contextWindow: `${Math.round((defined.contextLength || 128000) / 1000)}K`,
        allowGuest: true,
        capabilities: ['Text'],
        maxInputTokens: defined.contextLength || 128000,
        maxOutputTokens: defined.defaultMaxTokens || 4096,
        defaultDailyTokenLimit: 400000,
        systemInstruction: '',
      };
    }
    if (LUXO_MODELS[targetId as LuxoModelId]) {
      return LUXO_MODELS[targetId as LuxoModelId];
    }
    const cat = catalogModels?.find((c) => c.id === targetId);
    if (cat) {
      return {
        id: cat.id as LuxoModelId,
        name: cat.name || cat.id,
        badge:
          cat.pricingStatus === 'FREE' || cat.pricingStatus === 'FREE_TIER'
            ? 'Free'
            : 'Catalog',
        category: 'Perplexity & Küresel AI',
        provider: cat.providerId as LuxoModelConfig['provider'],
        sdkBackend: cat.adapter || 'openai-compatible',
        tagline: cat.description || cat.providerLabel || cat.providerId,
        description: cat.description || '',
        speed: 'Hızlı',
        isLocked: !cat.executable,
        accentColor: cat.accentColor || '#7c3aed',
        thinkingLevel: 'MEDIUM',
        tier: cat.tier || 'free',
        contextWindow: `${Math.round((cat.contextLength || 128000) / 1000)}K`,
        logoUrl: cat.logoPath,
        allowGuest: true,
        capabilities: cat.capabilities || ['chat'],
        maxInputTokens: cat.contextLength || 128000,
        maxOutputTokens: cat.maxOutputTokens || 8192,
        defaultDailyTokenLimit: 400000,
        systemInstruction: '',
      };
    }
    return LUXO_MODELS[DEFAULT_WORKING_MODEL_ID];
  };

  const currentModel: LuxoModelConfig = useMemo(
    () => resolveModelConfig(activeModelId),
    [activeModelId, catalogModels, providerEnvMap, providerStatus]
  );

  const isReasoningCurrentModel = Boolean(getModelById(currentModel.id)?.isReasoning);

  const currentLimits = getEffectiveModelTokenLimits(
    currentModel.id,
    tokenOverrides
  );
  const currentDailyUsage = getModelDailyUsage(dailyTokenUsage, currentModel.id);
  const currentCatalogEntry = catalogModels?.find(
    (c) => c.id === currentModel.id
  );
  const currentAvailability = useMemo(() => {
    if (currentCatalogEntry) {
      if (zeroCostEnabled && !currentCatalogEntry.zeroCostAllowed) {
        return {
          unlocked: false,
          provider: currentModel.provider,
          reason: 'zero_cost_blocked',
          reasonLabelTr: currentCatalogEntry.zeroCostReason || 'Zero-Cost Politikası',
        };
      }
      if (!currentCatalogEntry.executable) {
        return {
          unlocked: false,
          provider: currentModel.provider,
          reason: 'provider_unconfigured',
          reasonLabelTr: 'API Anahtarı Gerekli',
        };
      }
      return {
        unlocked: true,
        provider: currentModel.provider,
        reason: 'ok',
        reasonLabelTr: 'API Hazır',
      };
    }
    return isModelExecutableWithProviders(
      currentModel.id,
      providerStatus,
      user,
      currentModel.allowGuest !== false
    );
  }, [currentCatalogEntry, currentModel, providerStatus, user, zeroCostEnabled]);

  const dailyQuotaPercent = Math.min(
    100,
    Math.round(
      (currentDailyUsage.totalTokens /
        Math.max(1, currentLimits.dailyTokenLimit)) *
        100
    )
  );

  const messages = currentChat?.messages || [];
  const guestRemaining = calculateGuestRemainingMessages(user);
  const isGuestLimitReached = user.isGuest && guestRemaining <= 0;

  const verifiedChatModels = useMemo(() => {
    const raw = (catalogModels || []).filter((m) => {
      if (!m.executable || m.enabled === false) return false;
      if (zeroCostEnabled && !m.zeroCostAllowed) return false;
      const caps = m.capabilities || [];
      if (
        caps.length > 0 &&
        caps.every((c) => c === 'Embedding' || c === 'Audio')
      ) {
        return false;
      }
      return true;
    });
    if (raw.length > 0) return raw;
    const fallback = LUXO_MODELS[DEFAULT_WORKING_MODEL_ID];
    return [
      {
        id: DEFAULT_WORKING_MODEL_ID,
        name: fallback?.name || 'Gemini 3.1 Flash-Lite',
        providerId: 'google',
        providerLabel: 'Google Gemini',
        adapter: 'google',
        category: 'Google Gemini',
        tier: 'free' as const,
        pricingStatus: 'FREE_TIER' as const,
        zeroCostAllowed: true,
        zeroCostReason: 'Ücretsiz katman',
        executable: true,
        enabled: true,
        contextLength: fallback?.maxInputTokens || 1000000,
        maxOutputTokens: fallback?.maxOutputTokens || 8192,
        capabilities: fallback?.capabilities || ['chat'],
        description: fallback?.description || '',
        logoPath: fallback?.logoUrl || '/logos/gemini.svg',
        accentColor: fallback?.accentColor || '#10b981',
      },
    ];
  }, [catalogModels, zeroCostEnabled]);

  useEffect(() => {
    if (verifiedChatModels.length === 0) return;
    if (!verifiedChatModels.some((m) => m.id === compareModelA)) {
      setCompareModelA(verifiedChatModels[0].id as LuxoModelId);
    }
    if (!verifiedChatModels.some((m) => m.id === compareModelB)) {
      setCompareModelB(
        (verifiedChatModels[1]?.id || verifiedChatModels[0].id) as LuxoModelId
      );
    }
  }, [verifiedChatModels, compareModelA, compareModelB]);

  const anyComparisonInThread = messages.some(
    (m) => Array.isArray(m.comparisonResponses) && m.comparisonResponses.length >= 2
  );
  const activeToolCount =
    (creationMode !== 'auto' ? 1 : 0) +
    (compareMode ? 1 : 0) +
    (deepReasoningEnabled ? 1 : 0) +
    (webSearchEnabled ? 1 : 0) +
    (synthesisMode !== 'standart' ? 1 : 0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    if (externalCompareRequest > 0) {
      setCompareMode(true);
    }
  }, [externalCompareRequest]);

  useEffect(() => {
    if (isSettingsPopoverOpen) {
      setSystemDraft(
        user.customInstructions || DEFAULT_SYSTEM_INSTRUCTION
      );
      setTempDraft(
        typeof user.temperature === 'number' ? user.temperature : 0.7
      );
      setMaxTokensDraft(
        typeof user.maxTokens === 'number' ? user.maxTokens : 4096
      );
    }
  }, [isSettingsPopoverOpen, user.customInstructions, user.temperature, user.maxTokens]);

  useEffect(() => {
    if (
      !isToolsMenuOpen &&
      !isTokenPopoverOpen &&
      !isSettingsPopoverOpen &&
      !isModeDropdownOpen &&
      !isModalityMenuOpen
    ) {
      return;
    }
    const handlePointerDown = (ev: MouseEvent) => {
      if (
        isToolsMenuOpen &&
        toolsPopoverRef.current &&
        !toolsPopoverRef.current.contains(ev.target as Node)
      ) {
        setIsToolsMenuOpen(false);
      }
      if (
        isTokenPopoverOpen &&
        tokenPopoverRef.current &&
        !tokenPopoverRef.current.contains(ev.target as Node)
      ) {
        setIsTokenPopoverOpen(false);
      }
      if (
        isSettingsPopoverOpen &&
        settingsPopoverRef.current &&
        !settingsPopoverRef.current.contains(ev.target as Node)
      ) {
        setIsSettingsPopoverOpen(false);
      }
      if (
        isModeDropdownOpen &&
        modeDropdownRef.current &&
        !modeDropdownRef.current.contains(ev.target as Node)
      ) {
        setIsModeDropdownOpen(false);
      }
      if (
        isModalityMenuOpen &&
        modalityMenuRef.current &&
        !modalityMenuRef.current.contains(ev.target as Node)
      ) {
        setIsModalityMenuOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsToolsMenuOpen(false);
        setIsTokenPopoverOpen(false);
        setIsSettingsPopoverOpen(false);
        setIsModeDropdownOpen(false);
        setIsModalityMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    isToolsMenuOpen,
    isTokenPopoverOpen,
    isSettingsPopoverOpen,
    isModeDropdownOpen,
    isModalityMenuOpen,
  ]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  };

  const handleEnhanceInputPrompt = async () => {
    if (!inputText.trim() || isEnhancingPrompt) return;
    setIsEnhancingPrompt(true);
    try {
      const res = await fetch('/api/enhance-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: inputText.trim(),
          mode: 'chat',
          synthesisMode,
        }),
      });
      if (!res.ok) throw new Error('enhance failed');
      const data = await res.json();
      if (data.enhancedPrompt) {
        setInputText(sanitizeLuxoBrand(data.enhancedPrompt));
        showToast('İstem Theo AI standardında güçlendirildi.');
      } else {
        setInputText(enhanceUserPrompt(inputText, synthesisMode));
        showToast('İstem yapılandırıldı ve güçlendirildi.');
      }
    } catch {
      setInputText(enhanceUserPrompt(inputText, synthesisMode));
      showToast('İstem yapılandırıldı ve güçlendirildi.');
    } finally {
      setIsEnhancingPrompt(false);
    }
  };

  const handlePickSurpriseChatScene = () => {
    const scenes =
      creationMode === 'video'
        ? [
            'Altın saat ışığında İstanbul Boğazı üzerinde süzülen sinematik drone çekimi ve parlayan dalgalar',
            'Yağmurlu neon Tokyo bulvarında ilerleyen kırmızı spor araba, 35mm sinematik takip çekimi',
            'Kuzey ışıkları altında karlı dağ gölü üzerinde süzülen yörünge kamera hareketi',
            'Mars yüzeyinde yürüyen kırmızı uzay giysili astronot ve ufukta parlayan Dünya',
          ]
        : [
            'Mars yüzeyinde yürüyen kırmızı astronot ve yıldızlı gökyüzünde mavi Dünya, 8K DSLR fotoğraf',
            'Güneşli ahşap pencere kenarında şapka takan sevimli turuncu tekir kedi, 85mm portre lensi',
            'Gece yağmurlu siberpunk sokakta parlayan neon yansımalar arasında kırmızı spor araba',
            'Gün doğumunda Kapadokya peri bacaları üzerinde yükselen rengarenk sıcak hava balonları',
          ];
    const picked = scenes[Math.floor(Math.random() * scenes.length)];
    setInputText(picked);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuestLimitReached) {
      onOpenAuthModal();
      return;
    }
    if ((!inputText.trim() && !attachedFile) || isStreaming) return;
    if (compareMode && onCompareMessage && creationMode === 'auto') {
      onCompareMessage(
        inputText,
        compareModelA,
        compareModelB,
        attachedFile || undefined,
        {
          webSearch: webSearchEnabled,
          deepReasoning: deepReasoningEnabled,
          synthesisMode,
        }
      );
    } else {
      onSendMessage(inputText, attachedFile || undefined, {
        webSearch: webSearchEnabled,
        deepReasoning: deepReasoningEnabled,
        synthesisMode,
        ...(creationMode !== 'auto'
          ? {
              forceMediaMode: creationMode,
              imageAspectRatio: chatImageRatio,
              imageStyle: chatImageStyle,
            }
          : {}),
      });
    }
    setInputText('');
    setAttachedFile(null);
    if (creationMode !== 'auto') {
      setCreationMode('auto');
    }
    onTypingActivity?.(false);
  };

  const handleCopyMessage = (content: string, id: string) => {
    const safe = sanitizeLuxoBrand(content);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(safe).catch(() => fallbackCopy(safe));
      } else {
        fallbackCopy(safe);
      }
    } catch {
      fallbackCopy(safe);
    }
    setCopiedId(id);
    showToast('Metin panoya kopyalandı.');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSpeakMessage = (content: string, id: string) => {
    if (!('speechSynthesis' in window)) {
      showToast('Sesli okuma bu tarayıcıda desteklenmiyor.');
      return;
    }
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      showToast('Sesli okuma durduruldu.');
      return;
    }
    window.speechSynthesis.cancel();
    const voiceOpt = getVoiceOption(user.voiceName);
    const cleaned = sanitizeLuxoBrand(content)
      .replace(/```[\s\S]*?```/g, ' kod bloğu. ')
      .replace(/[*#`_[\]()>|]/g, '')
      .slice(0, 480);
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'tr-TR';
    utterance.pitch = voiceOpt.pitch;
    utterance.rate = Math.min(
      1.8,
      Math.max(0.65, voiceOpt.rate * (user.voiceRate || 1.0))
    );
    const trVoices = window.speechSynthesis
      .getVoices()
      .filter((v) => v.lang.toLowerCase().startsWith('tr'));
    if (trVoices.length > 0) {
      const idx =
        LUXO_VOICES.findIndex((v) => v.name === voiceOpt.name) %
        trVoices.length;
      utterance.voice = trVoices[Math.max(0, idx)];
    }
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
    showToast(`${voiceOpt.name} sesiyle okunuyor...`);
  };

  const handleExportChat = (format: 'txt' | 'md' = 'txt') => {
    if (!currentChat || currentChat.messages.length === 0) {
      showToast('Dışa aktarılacak mesaj bulunmuyor.');
      return;
    }
    const cleanTitle = sanitizeLuxoBrand(currentChat.title || 'Sohbet');
    const safeFilename =
      cleanTitle
        .replace(/[^a-zA-Z0-9_\u00C0-\u017F-]/g, '_')
        .slice(0, 30) || 'luxo_sohbet';
    const dateStr = new Date().toLocaleString('tr-TR');

    let content = '';
    let mimeType = 'text/plain;charset=utf-8';
    let ext = 'txt';

    if (format === 'txt') {
      const lines = [
        '==================================================',
        'LUXO AI - SOHBET GEÇMİŞİ / CHAT TRANSCRIPT',
        `Başlık: ${cleanTitle}`,
        `Model: ${currentModel.name}`,
        `Tarih: ${dateStr}`,
        `Toplam Mesaj: ${currentChat.messages.length}`,
        '==================================================\n',
      ];
      currentChat.messages.forEach((m, idx) => {
        const speaker = m.role === 'user' ? 'Kullanıcı' : currentModel.name;
        const time = m.timestamp
          ? new Date(m.timestamp).toLocaleTimeString('tr-TR')
          : '';
        lines.push(`[${idx + 1}] ${speaker}${time ? ` (${time})` : ''}:`);
        lines.push(sanitizeLuxoBrand(m.content));
        lines.push('\n' + '-'.repeat(40) + '\n');
      });
      content = lines.join('\n');
      mimeType = 'text/plain;charset=utf-8';
      ext = 'txt';
    } else {
      content = [
        `# ${cleanTitle}`,
        `**Model**: ${currentModel.name}`,
        `**Tarih**: ${dateStr}`,
        '',
        '---',
        '',
        ...currentChat.messages.map(
          (m) =>
            `### ${
              m.role === 'user' ? 'Kullanıcı' : currentModel.name
            }\n\n${sanitizeLuxoBrand(m.content)}\n`
        ),
      ].join('\n');
      mimeType = 'text/markdown;charset=utf-8';
      ext = 'md';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeFilename}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Sohbet metin dosyası (.${ext}) olarak indirildi.`);
  };

  const handleExportPdf = async () => {
    if (!currentChat || currentChat.messages.length === 0) {
      showToast('PDF olarak dışa aktarılacak mesaj bulunmuyor.');
      return;
    }
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const { exportChatToPdf } = await import('../utils/chatPdfExporter');
      const res = exportChatToPdf(currentChat, currentModel.name);
      showToast(
        `Sohbet formatlı PDF olarak indirildi (${res.pageCount} sayfa).`
      );
    } catch {
      showToast('PDF oluşturulurken bir hata oluştu, lütfen tekrar deneyin.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  useEffect(() => {
    const onExportPdfEvent = () => {
      if (currentChat && currentChat.messages.length > 0) {
        void handleExportPdf();
      }
    };
    window.addEventListener('luxo-export-active-chat-pdf', onExportPdfEvent);
    return () => {
      window.removeEventListener(
        'luxo-export-active-chat-pdf',
        onExportPdfEvent
      );
    };
  });

  const isEmptyState = messages.length === 0;

  return (
    <div className="flex flex-col h-full bg-[#faf9f5] dark:bg-[#1b1a18] text-[#1b1a18] dark:text-[#f3f2ee] select-none relative overflow-hidden">
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#232220] dark:bg-white text-white dark:text-[#1b1a18] text-xs font-medium rounded-xl shadow-lg border border-stone-700/40 dark:border-stone-200"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header: Clean & Minimal in Empty State (Screenshots 195212/195228), Rich Controls in Active Thread */}
      <header
        className={`h-12 flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-5 z-20 shrink-0 min-w-0 ${
          isEmptyState
            ? 'bg-[#faf9f5] dark:bg-[#1b1a18]'
            : 'bg-[#faf9f5]/95 dark:bg-[#1b1a18]/95 backdrop-blur-md border-b border-stone-200/80 dark:border-[#2e2d29]'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            type="button"
            data-testid="header-sidebar-toggle-btn"
            onClick={onOpenSidebar}
            className="w-9 h-9 rounded-lg hover:bg-stone-200/70 dark:hover:bg-[#262522] flex items-center justify-center text-stone-600 dark:text-[#b5b1a8] transition active:scale-95 cursor-pointer shrink-0"
            aria-label="Kenar Çubuğunu Aç veya Daralt"
            title="Kenar Çubuğu"
          >
            <PanelLeft className="w-5 h-5" />
          </button>

          {!isEmptyState && (
            <div className="min-w-0 flex-1 sm:flex-initial">
              <ModelSelectorDropdown
                activeModelId={activeModelId}
                onSelectModel={onSelectModel}
                user={user}
                providerStatus={providerStatus}
                providerEnvMap={providerEnvMap}
                tokenOverrides={tokenOverrides}
                dailyTokenUsage={dailyTokenUsage}
                catalogModels={catalogModels}
                zeroCostEnabled={zeroCostEnabled}
                favoriteModelIds={favoriteModelIds}
                recentModelIds={recentModelIds}
                onOpenUpgradeModal={onOpenUpgradeModal}
                onOpenExtendedCatalog={onOpenExtendedCatalog}
                onOpenProviderSettings={onOpenProviderSettings}
                onTestModel={onTestModel}
                onValidateModels={onValidateModels}
                showExtendedCatalog={showExtendedCatalog}
                isCatalogUnlocked={isCatalogUnlocked}
                compact
                borderless
                testIdPrefix="top-model-selector"
              />
            </div>
          )}

          {!isEmptyState && activeAssistant && (
            <div className="hidden xl:flex items-center gap-1.5 text-xs text-stone-600 dark:text-[#b5b1a8] shrink-0 pl-1">
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium truncate max-w-[130px]">
                {activeAssistant.name}
              </span>
            </div>
          )}

          {!isEmptyState && activeProject && (
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-stone-600 dark:text-[#b5b1a8] shrink-0 pl-1">
              <Folder className="w-3.5 h-3.5 text-emerald-500" />
              <span className="font-medium truncate max-w-[120px]">
                {activeProject.name}
              </span>
              <button
                type="button"
                onClick={onClearActiveProject}
                className="text-stone-400 hover:text-stone-700 dark:hover:text-white cursor-pointer"
                aria-label="Proje bağlamını kaldır"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Sistem Talimatı & Parametreler Popover */}
          <div ref={settingsPopoverRef} className="relative">
            <button
              type="button"
              data-testid="chat-ai-settings-btn"
              onClick={() => setIsSettingsPopoverOpen((prev) => !prev)}
              aria-expanded={isSettingsPopoverOpen}
              aria-haspopup="dialog"
              title="Sistem Talimatı, Sıcaklık ve Maks. Token"
              className={`h-8 flex items-center gap-1 px-2 rounded-lg border text-[11px] font-medium transition cursor-pointer shrink-0 ${
                isSettingsPopoverOpen
                  ? 'bg-[#2e2d29] text-white border-[#44423d]'
                  : 'border-stone-200 dark:border-[#34322e] hover:bg-stone-100 dark:hover:bg-[#262522] text-stone-700 dark:text-[#d8d5cd]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Ayarlar</span>
            </button>

            <AnimatePresence>
              {isSettingsPopoverOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  role="dialog"
                  aria-label="Sistem Talimatı ve Model Parametreleri"
                  data-testid="chat-ai-settings-popover"
                  className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-14 sm:top-full sm:mt-2 z-50 sm:w-[360px] bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#383631] rounded-2xl shadow-xl p-4 space-y-3.5 text-left origin-top-right max-h-[82vh] overflow-y-auto"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#1b1a18] dark:text-[#f3f2ee]">
                      Sistem Talimatı &amp; Parametreler
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSettingsPopoverOpen(false)}
                      aria-label="Ayarları kapat"
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <label
                        htmlFor="ai-system-instruction-input"
                        className="font-medium text-stone-700 dark:text-[#d8d5cd]"
                      >
                        Sistem Talimatı (System Prompt)
                      </label>
                      <button
                        type="button"
                        onClick={() => setSystemDraft(DEFAULT_SYSTEM_INSTRUCTION)}
                        className="text-[10px] text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                      >
                        Varsayılana Dön
                      </button>
                    </div>
                    <textarea
                      id="ai-system-instruction-input"
                      data-testid="ai-system-instruction-input"
                      rows={4}
                      value={systemDraft}
                      onChange={(e) => setSystemDraft(e.target.value)}
                      placeholder="Modelin rolü ve yanıt kuralları..."
                      className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-[#1b1a18] border border-stone-200 dark:border-[#34322e] text-xs text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden resize-y select-text"
                    />
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-stone-100 dark:border-[#34322e]">
                    <div className="flex items-center justify-between text-[11px]">
                      <label
                        htmlFor="ai-temperature-range"
                        className="font-medium text-stone-700 dark:text-[#d8d5cd]"
                      >
                        Sıcaklık (Temperature)
                      </label>
                      <span className="font-mono font-semibold tabular-nums text-[#1b1a18] dark:text-[#f3f2ee]">
                        {tempDraft.toFixed(1)}
                      </span>
                    </div>
                    <input
                      id="ai-temperature-range"
                      data-testid="ai-temperature-slider"
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={tempDraft}
                      onChange={(e) => setTempDraft(Number(e.target.value))}
                      className="w-full accent-[#1b1a18] dark:accent-[#f3f2ee] cursor-pointer"
                    />
                    {isReasoningCurrentModel && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        Not: Akıl yürütme modelleri (R1 / Reasoner) desteklemediğinde sıcaklık parametresi otomatik atlanır.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <label
                        htmlFor="ai-max-tokens-range"
                        className="font-medium text-stone-700 dark:text-[#d8d5cd]"
                      >
                        Maksimum Çıktı (maxTokens)
                      </label>
                      <span className="font-mono font-semibold tabular-nums text-[#1b1a18] dark:text-[#f3f2ee]">
                        {maxTokensDraft.toLocaleString('tr-TR')} tok
                      </span>
                    </div>
                    <input
                      id="ai-max-tokens-range"
                      data-testid="ai-max-tokens-slider"
                      type="range"
                      min={256}
                      max={16384}
                      step={256}
                      value={maxTokensDraft}
                      onChange={(e) => setMaxTokensDraft(Number(e.target.value))}
                      className="w-full accent-[#1b1a18] dark:accent-[#f3f2ee] cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-[#34322e]">
                    {onOpenFullSettings ? (
                      <button
                        type="button"
                        data-testid="chat-open-full-settings-btn"
                        onClick={() => {
                          setIsSettingsPopoverOpen(false);
                          onOpenFullSettings();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-[#2c2b28] hover:bg-stone-200 dark:hover:bg-[#383632] text-[11px] font-semibold text-stone-800 dark:text-stone-100 cursor-pointer"
                      >
                        Tüm Luxo AI Ayarları →
                      </button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsSettingsPopoverOpen(false)}
                        className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#383631] text-xs font-medium text-stone-600 dark:text-[#b5b1a8] cursor-pointer"
                      >
                        Kapat
                      </button>
                      <button
                        type="button"
                        data-testid="ai-settings-save-btn"
                        onClick={() => {
                          onUpdateUser?.({
                            customInstructions: systemDraft,
                            temperature: tempDraft,
                            maxTokens: maxTokensDraft,
                          });
                          setIsSettingsPopoverOpen(false);
                          showToast('Sistem talimatı ve model parametreleri kaydedildi.');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] hover:opacity-90 text-xs font-semibold cursor-pointer"
                      >
                        Uygula
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Key-free Debug Toggle */}
          <button
            type="button"
            data-testid="chat-debug-toggle-btn"
            onClick={() => setIsDebugOpen((prev) => !prev)}
            aria-expanded={isDebugOpen}
            title="Son İstek Tanılama ve Debug Bilgileri"
            className={`h-8 flex items-center gap-1 px-2 rounded-lg border text-[11px] font-medium transition cursor-pointer shrink-0 ${
              isDebugOpen
                ? 'bg-[#2e2d29] text-white border-[#44423d]'
                : 'border-stone-200 dark:border-[#34322e] hover:bg-stone-100 dark:hover:bg-[#262522] text-stone-700 dark:text-[#d8d5cd]'
            }`}
          >
            <Bug className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Debug</span>
          </button>

          {isEmptyState ? (
            workspaceMode === 'ajan' ? (
              <button
                type="button"
                data-testid="empty-header-projects-btn"
                onClick={() =>
                  onOpenProjects
                    ? onOpenProjects()
                    : onOpenSettingsSheet?.('connectors')
                }
                aria-label="Projeler"
                title="Projeler"
                className="w-9 h-9 rounded-lg hover:bg-stone-200/70 dark:hover:bg-[#262522] flex items-center justify-center text-stone-600 dark:text-[#8f8b82] hover:text-stone-900 dark:hover:text-[#f3f2ee] transition cursor-pointer shrink-0"
              >
                <Folder className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="empty-header-newchat-btn"
                onClick={onOpenNewChat}
                aria-label="Yeni Sohbet"
                title="Yeni Sohbet"
                className="w-9 h-9 rounded-lg hover:bg-stone-200/70 dark:hover:bg-[#262522] flex items-center justify-center text-stone-600 dark:text-[#d8d5cd] hover:text-stone-900 dark:hover:text-white transition cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-5 h-5" />
              </button>
            )
          ) : (
            <>
              <div ref={tokenPopoverRef} className="relative hidden md:block">
                <button
                  type="button"
                  data-testid="token-limit-popover-btn"
                  onClick={() => setIsTokenPopoverOpen((prev) => !prev)}
                  aria-expanded={isTokenPopoverOpen}
                  aria-haspopup="dialog"
                  title="Aktif model token sınırı ve günlük kota ayarları"
                  className={`h-8 flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition cursor-pointer whitespace-nowrap tabular-nums ${
                    dailyQuotaPercent >= 90
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-stone-200 dark:border-[#34322e] hover:bg-stone-100 dark:hover:bg-[#262522] text-stone-700 dark:text-[#d8d5cd]'
                  }`}
                >
                  <Gauge className="w-3.5 h-3.5 text-stone-500 dark:text-[#9b978e] shrink-0" />
                  <span className="hidden md:inline font-mono text-[11px]">
                    {formatTokenCount(currentLimits.maxOutputTokens)} çıktı
                  </span>
                  <span className="text-stone-300 dark:text-[#44423d] hidden md:inline">
                    ·
                  </span>
                  <span className="font-mono text-[11px]">
                    {formatTokenCount(currentDailyUsage.totalTokens)}/
                    {formatTokenCount(currentLimits.dailyTokenLimit)}
                  </span>
                </button>

                <AnimatePresence>
                  {isTokenPopoverOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      role="dialog"
                      aria-label="Model Token Limitleri ve Günlük Kota"
                      data-testid="token-limit-popover"
                      className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-14 sm:top-full sm:mt-2 z-50 sm:w-[340px] bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#383631] rounded-2xl shadow-xl p-4 space-y-4 text-left origin-top-right"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                            {currentModel.name} · Token Sınırları
                          </div>
                          <div className="text-[11px] text-stone-500 dark:text-[#9b978e] mt-0.5 tabular-nums">
                            {PROVIDER_META[currentModel.provider]?.shortLabel || currentModel.provider} · Bağlam:{' '}
                            {formatTokenCount(currentLimits.maxInputTokens)} ·{' '}
                            {currentAvailability.reasonLabelTr}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTokenPopoverOpen(false)}
                          aria-label="Token limit penceresini kapat"
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-stone-600 dark:text-[#c7c3ba]">
                            Bugünkü Tüketim
                          </span>
                          <span className="font-mono font-semibold text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums">
                            {currentDailyUsage.totalTokens.toLocaleString('tr-TR')} /{' '}
                            {currentLimits.dailyTokenLimit.toLocaleString('tr-TR')} tok
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-[#2f2e2b] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              dailyQuotaPercent >= 90
                                ? 'bg-amber-500'
                                : 'bg-[#1b1a18] dark:bg-[#f3f2ee]'
                            }`}
                            style={{ width: `${dailyQuotaPercent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-stone-400 tabular-nums">
                          <span>{currentDailyUsage.requestCount} istek</span>
                          <span>
                            ↓ {formatTokenCount(currentDailyUsage.inputTokens)} · ↑{' '}
                            {formatTokenCount(currentDailyUsage.outputTokens)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-[#34322e]">
                        <div className="flex items-center justify-between text-[11px]">
                          <label
                            htmlFor="popover-max-output-range"
                            className="font-medium text-stone-700 dark:text-[#d8d5cd]"
                          >
                            Yanıt Başına Maks. Çıktı
                          </label>
                          <span className="font-mono font-semibold text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums">
                            {currentLimits.maxOutputTokens.toLocaleString('tr-TR')} tok
                          </span>
                        </div>
                        <input
                          id="popover-max-output-range"
                          data-testid="token-max-output-slider"
                          type="range"
                          min={512}
                          max={currentLimits.hardMaxOutputTokens}
                          step={256}
                          value={currentLimits.maxOutputTokens}
                          onChange={(e) =>
                            onUpdateModelTokenOverride?.(currentModel.id, {
                              maxOutputTokens: Number(e.target.value),
                              dailyTokenLimit: currentLimits.dailyTokenLimit,
                            })
                          }
                          className="w-full accent-[#1b1a18] dark:accent-[#f3f2ee] cursor-pointer"
                        />
                        <div className="flex justify-between text-[10px] text-stone-400 font-mono tabular-nums">
                          <span>512</span>
                          <span>{formatTokenCount(currentLimits.hardMaxOutputTokens)}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <label
                            htmlFor="popover-daily-quota-range"
                            className="font-medium text-stone-700 dark:text-[#d8d5cd]"
                          >
                            Günlük Token Kotası
                          </label>
                          <span className="font-mono font-semibold text-[#1b1a18] dark:text-[#f3f2ee] tabular-nums">
                            {formatTokenCount(currentLimits.dailyTokenLimit)} tok
                          </span>
                        </div>
                        <input
                          id="popover-daily-quota-range"
                          data-testid="token-daily-quota-slider"
                          type="range"
                          min={10000}
                          max={2000000}
                          step={10000}
                          value={currentLimits.dailyTokenLimit}
                          onChange={(e) =>
                            onUpdateModelTokenOverride?.(currentModel.id, {
                              maxOutputTokens: currentLimits.maxOutputTokens,
                              dailyTokenLimit: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[#1b1a18] dark:accent-[#f3f2ee] cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-[#34322e]">
                        <button
                          type="button"
                          data-testid="token-limit-reset-btn"
                          onClick={() => {
                            onResetModelTokenOverride?.(currentModel.id);
                            showToast('Model token sınırları varsayılana sıfırlandı.');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Varsayılana Sıfırla</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {onOpenCommandPalette && (
                <button
                  type="button"
                  data-testid="header-search-btn"
                  onClick={onOpenCommandPalette}
                  aria-label="Hızlı Model ve Komut Arama"
                  title="Hızlı Arama (Ctrl+K)"
                  className="hidden lg:flex h-8 items-center justify-center gap-1.5 px-2.5 rounded-lg border border-stone-200 dark:border-[#34322e] hover:bg-stone-100 dark:hover:bg-[#262522] text-stone-600 dark:text-[#d8d5cd] text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline font-mono text-[11px]">⌘K</span>
                </button>
              )}

              <div className="hidden sm:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="export-chat-pdf-btn"
                  disabled={isExportingPdf}
                  onClick={() => void handleExportPdf()}
                  className="h-8 flex items-center gap-1 px-2.5 rounded-lg border border-stone-200 dark:border-[#34322e] hover:bg-stone-100 dark:hover:bg-[#262522] disabled:opacity-60 text-stone-700 dark:text-[#d8d5cd] transition cursor-pointer shrink-0 text-[11px] font-semibold"
                  aria-label="Sohbeti PDF Olarak Dışa Aktar"
                  title="Formatlı PDF Belgesi Olarak İndir"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>{isExportingPdf ? 'Hazır...' : 'PDF'}</span>
                </button>
                <button
                  type="button"
                  data-testid="export-chat-btn"
                  onClick={() => handleExportChat('txt')}
                  className="hidden xl:flex h-8 items-center gap-1 px-2.5 rounded-lg border border-stone-200 dark:border-[#34322e] text-stone-700 dark:text-[#d8d5cd] hover:bg-stone-100 dark:hover:bg-[#262522] transition cursor-pointer shrink-0 text-[11px] font-medium"
                  aria-label="Export Chat"
                  title="Metin dosyası olarak indir (.txt)"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>TXT</span>
                </button>
              </div>

              {onToggleTheme && (
                <button
                  type="button"
                  data-testid="header-theme-toggle-btn"
                  onClick={onToggleTheme}
                  aria-label={isDarkTheme ? 'Açık Temaya Geç' : 'Koyu Temaya Geç'}
                  title={isDarkTheme ? 'Açık Tema' : 'Koyu Tema'}
                  className="hidden sm:flex w-8 h-8 rounded-lg hover:bg-stone-100 dark:hover:bg-[#262522] items-center justify-center text-stone-600 dark:text-[#d8d5cd] transition cursor-pointer shrink-0"
                >
                  {isDarkTheme ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenNewChat}
                className="w-8 h-8 rounded-lg hover:bg-stone-100 dark:hover:bg-[#262522] flex items-center justify-center text-stone-600 dark:text-[#d8d5cd] transition cursor-pointer shrink-0"
                aria-label="Yeni Sohbet"
                title="Yeni Sohbet"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>

              {onToggleRightPanel && (
                <button
                  type="button"
                  data-testid="chat-right-panel-toggle-btn"
                  onClick={onToggleRightPanel}
                  aria-pressed={isRightPanelOpen}
                  aria-label="Bağlam Panelini Aç veya Kapat"
                  title="Sağ Bağlam Paneli"
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                    isRightPanelOpen
                      ? 'bg-[#2e2d29] text-white border border-[#44423d]'
                      : 'text-stone-600 dark:text-[#d8d5cd] hover:bg-stone-100 dark:hover:bg-[#262522]'
                  }`}
                >
                  <PanelRight className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </header>

      <AnimatePresence>
        {isDebugOpen && (
          <motion.section
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            data-testid="chat-debug-panel"
            aria-label="Sunucu İstek ve API Durumu Debug Paneli"
            className="border-b border-stone-200 dark:border-[#2e2d29] bg-stone-100/90 dark:bg-[#161513] px-3 sm:px-5 py-2.5 text-xs overflow-hidden shrink-0 select-text"
          >
            <div className="max-w-[920px] mx-auto space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[#1b1a18] dark:text-[#f3f2ee] flex items-center gap-1.5">
                  <Bug className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Tanılama &amp; Debug (Anahtarsız Görünüm)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className={providerEnvMap?.GEMINI_API_KEY ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    GEMINI_API_KEY={String(Boolean(providerEnvMap?.GEMINI_API_KEY))}
                  </span>
                  <span className={providerEnvMap?.OPENROUTER_API_KEY ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    OPENROUTER_API_KEY={String(Boolean(providerEnvMap?.OPENROUTER_API_KEY))}
                  </span>
                  <span className={providerEnvMap?.UNOROUTER_API_KEY ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    UNOROUTER_API_KEY={String(Boolean(providerEnvMap?.UNOROUTER_API_KEY))}
                  </span>
                </div>
              </div>

              {lastDebugInfo ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-white dark:bg-[#21201d] border border-stone-200 dark:border-[#34322e] font-mono text-[11px]">
                  <div className="truncate" title={lastDebugInfo.requestId}>
                    <span className="text-stone-400">requestId: </span>
                    <span className="text-[#1b1a18] dark:text-[#f3f2ee]">{lastDebugInfo.requestId}</span>
                  </div>
                  <div className="truncate">
                    <span className="text-stone-400">sağlayıcı: </span>
                    <span className="text-[#1b1a18] dark:text-[#f3f2ee]">{lastDebugInfo.provider}</span>
                  </div>
                  <div className="truncate" title={lastDebugInfo.resolvedModel || lastDebugInfo.model}>
                    <span className="text-stone-400">model: </span>
                    <span className="text-[#1b1a18] dark:text-[#f3f2ee]">{lastDebugInfo.resolvedModel || lastDebugInfo.model}</span>
                  </div>
                  <div>
                    <span className="text-stone-400">HTTP: </span>
                    <span className={lastDebugInfo.statusCode >= 400 ? 'text-rose-500 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                      {lastDebugInfo.statusCode}
                    </span>
                    {typeof lastDebugInfo.latencyMs === 'number' && (
                      <span className="text-stone-400"> · {lastDebugInfo.latencyMs}ms</span>
                    )}
                  </div>
                  <div>
                    <span className="text-stone-400">temp: </span>
                    <span>{lastDebugInfo.temperature ?? 0.7}</span>
                    <span className="text-stone-400"> · maxTok: </span>
                    <span>{lastDebugInfo.maxTokens ?? 4096}</span>
                  </div>
                  <div>
                    <span className="text-stone-400">girdi/çıktı: </span>
                    <span>
                      {lastDebugInfo.inputTokens ?? 0} / {lastDebugInfo.outputTokens ?? 0}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-stone-400">finish: </span>
                    <span>{lastDebugInfo.finishReason || '-'}</span>
                  </div>
                  <div className="truncate">
                    <span className="text-stone-400">durum: </span>
                    <span>{lastDebugInfo.error ? 'Hata' : 'Başarılı'}</span>
                  </div>
                  {lastDebugInfo.rawError && (
                    <div className="col-span-2 sm:col-span-4 pt-1 border-t border-stone-100 dark:border-[#34322e] text-rose-600 dark:text-rose-400 break-all">
                      {lastDebugInfo.rawError}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-stone-500 dark:text-[#9e9b94]">
                  Henüz bu oturumda AI isteği gönderilmedi. Bir mesaj gönderdiğinizde son istek meta verileri burada görüntülenecektir.
                </div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 flex flex-col justify-between">
        {isEmptyState ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col justify-end sm:justify-center max-w-[600px] mx-auto w-full pb-2 sm:py-6"
          >
            <div className="my-auto py-8 sm:py-6 text-center">
              <h1 className="font-serif text-[36px] sm:text-[44px] leading-[1.15] font-normal tracking-tight text-[#1b1a18] dark:text-[#c8c5bd]">
                Ne yapmak
                <br />
                istersiniz?
              </h1>
            </div>

            {workspaceMode === 'ajan' ? (
              <div
                data-testid="ajan-prompt-rows"
                className="w-full divide-y divide-stone-200 dark:divide-[#2e2d29] border-t border-b border-transparent mb-4"
              >
                <button
                  type="button"
                  onClick={() =>
                    setInputText(
                      'Depoma yönelik iyileştirme önerilerinde bulunun.'
                    )
                  }
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <svg
                    className="w-5 h-5 shrink-0 text-[#1b1a18] dark:text-white"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 1.27a11 11 0 00-3.48 21.46c.55.09.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.21-1.6-1.21-1.6-.99-.68.07-.67.07-.67 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.38 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .92-.29 3 1.12a10.4 10.4 0 015.46 0c2.08-1.41 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.18-2.55 5.11-4.97 5.38.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0012 1.27z" />
                  </svg>
                  <span>Depoma yönelik iyileştirme önerilerinde bulunun.</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setInputText(
                      'Drive dosyalarımı düzenlememe yardımcı olun.'
                    )
                  }
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <svg
                    className="w-5 h-5 shrink-0"
                    viewBox="0 0 87.3 78"
                    aria-hidden="true"
                  >
                    <path
                      d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z"
                      fill="#0066da"
                    />
                    <path
                      d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z"
                      fill="#00ac47"
                    />
                    <path
                      d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z"
                      fill="#ea4335"
                    />
                    <path
                      d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z"
                      fill="#00832d"
                    />
                    <path
                      d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
                      fill="#2684fc"
                    />
                    <path
                      d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z"
                      fill="#ffba00"
                    />
                  </svg>
                  <span>Drive dosyalarımı düzenlememe yardımcı olun.</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setInputText("Bu haftanın önemli e-postalarını bulun")
                  }
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <svg
                    className="w-5 h-5 shrink-0"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M2 6.5V18a1.5 1.5 0 001.5 1.5H6V9.8L2 6.5z"
                    />
                    <path
                      fill="#34A853"
                      d="M18 19.5h2.5A1.5 1.5 0 0022 18V6.5l-4 3.3v9.7z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M18 9.8l4-3.3A1.5 1.5 0 0020.5 5H19l-7 5.2L18 9.8z"
                    />
                    <path
                      fill="#EA4335"
                      d="M6 9.8l6 4.4 6-4.4V5.2l-6 4.5-6-4.5V9.8z"
                    />
                    <path
                      fill="#C5221F"
                      d="M2 6.5A1.5 1.5 0 013.5 5H5l1 4.8L2 6.5z"
                    />
                  </svg>
                  <span>Bu haftanın önemli e-postalarını bulun</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenConnectors
                      ? onOpenConnectors()
                      : onOpenSettingsSheet?.('connectors')
                  }
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <LayoutGrid className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#d8d5cd]" />
                  <span>Daha fazla uygulama bağlayın</span>
                </button>
              </div>
            ) : (
              <div
                data-testid="sohbet-prompt-rows"
                className="w-full divide-y divide-stone-200 dark:divide-[#2e2d29] mb-4"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModality('code');
                    setCreationMode('auto');
                    setInputText(
                      'Modern ve duyarlı bir web sitesi arayüzü oluştur.'
                    );
                    composerInputRef.current?.focus();
                  }}
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <AppWindow className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#b5b1a8]" />
                  <span>Bir web sitesi oluşturun</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedModality('image');
                    setCreationMode('image');
                    setInputText(
                      'Sinematik ışıklandırmaya sahip yüksek çözünürlüklü bir sahne oluştur.'
                    );
                    composerInputRef.current?.focus();
                  }}
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <ImageIcon className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#b5b1a8]" />
                  <span>Görüntüler oluştur</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedModality('web');
                    setWebSearchEnabled(true);
                    setCreationMode('auto');
                    composerInputRef.current?.focus();
                  }}
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                >
                  <Search className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#b5b1a8]" />
                  <span>Web&apos;de Ara</span>
                </button>

                {showMorePrompts && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModality('video');
                        setCreationMode('video');
                        setInputText(
                          'Altın saat ışığında sinematik drone uçuş sahnesi oluştur.'
                        );
                        composerInputRef.current?.focus();
                      }}
                      className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                    >
                      <PlaySquare className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#b5b1a8]" />
                      <span>Video oluştur</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModality('text');
                        setCreationMode('auto');
                        composerInputRef.current?.focus();
                      }}
                      className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-200/40 dark:hover:bg-[#242320] transition cursor-pointer"
                    >
                      <MessageCircle className="w-5 h-5 shrink-0 text-stone-600 dark:text-[#b5b1a8]" />
                      <span>Sohbet başlat</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowMorePrompts((prev) => !prev)}
                  className="w-full py-3.5 px-1 flex items-center gap-3.5 text-left text-[15px] text-stone-500 dark:text-[#a8a49c] hover:text-[#1b1a18] dark:hover:text-[#f3f2ee] transition cursor-pointer"
                >
                  <ChevronDown
                    className={`w-5 h-5 shrink-0 transition-transform ${
                      showMorePrompts ? 'rotate-180' : ''
                    }`}
                  />
                  <span>
                    {showMorePrompts
                      ? 'Daha azını görüntüle'
                      : 'Daha fazlasını görüntüle'}
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        ) : (
          <div
            className={`${
              anyComparisonInThread || compareMode ? 'max-w-5xl' : 'max-w-[780px]'
            } mx-auto w-full space-y-5 mt-auto pt-3 sm:pt-6 pb-4 transition-all`}
          >
            {messages.map((message, mIndex) => {
              const isAssistant = message.role === 'assistant';
              const msgModel = message.modelId
                ? resolveModelConfig(message.modelId)
                : currentModel;
              const isThinkingOpen = !!expandedThinking[message.id];
              const isErrorExpanded = !!expandedErrors[message.id];
              const isLastMessage = mIndex === messages.length - 1;
              const hasComparison =
                isAssistant &&
                Array.isArray(message.comparisonResponses) &&
                message.comparisonResponses.length >= 2;

              if (hasComparison && message.comparisonResponses) {
                return (
                  <motion.div
                    key={message.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    data-testid="split-comparison-block"
                    className="flex flex-col items-start w-full space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full px-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <Columns2 className="w-4 h-4 shrink-0" />
                        <span>
                          Bölünmüş Ekran Model Karşılaştırması · Eşzamanlı Yanıtlar
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onSynthesizeComparison &&
                          !isStreaming &&
                          message.comparisonResponses.every(
                            (c) => !c.isStreaming && c.content.trim().length > 0
                          ) && (
                            <button
                              type="button"
                              onClick={() => {
                                const prevUserMsg = messages
                                  .slice(0, mIndex)
                                  .reverse()
                                  .find((pm) => pm.role === 'user');
                                const cA = message.comparisonResponses![0];
                                const cB = message.comparisonResponses![1];
                                onSynthesizeComparison(
                                  prevUserMsg?.content || 'Karşılaştırma özeti',
                                  cA.modelId,
                                  cA.content,
                                  cB.modelId,
                                  cB.content
                                );
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] hover:opacity-90 text-[11px] font-bold transition cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>İki Yanıtı Sentezle (Ortak Akıl)</span>
                            </button>
                          )}
                        {message.preferredComparisonModelId && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                            <Trophy className="w-3 h-3" />
                            <span>
                              Tercih Edilen:{' '}
                              {LUXO_MODELS[message.preferredComparisonModelId]
                                ?.name || message.preferredComparisonModelId}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full">
                      {message.comparisonResponses.map((comp, cIdx) => {
                        const compModel =
                          LUXO_MODELS[comp.modelId] || currentModel;
                        const compKey = `${message.id}_${comp.modelId}_${cIdx}`;
                        const isCompThinkingOpen = !!expandedThinking[compKey];
                        const isWinner =
                          message.preferredComparisonModelId === comp.modelId;

                        return (
                          <div
                            key={compKey}
                            data-testid={`comparison-pane-${cIdx}`}
                            className={`flex flex-col justify-between p-4 rounded-2xl border transition-all bg-white dark:bg-[#202123] shadow-xs ${
                              isWinner
                                ? 'border-emerald-500 ring-1 ring-emerald-500/40'
                                : 'border-neutral-200 dark:border-neutral-800'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-neutral-100 dark:border-neutral-800">
                                <div className="flex items-center gap-2 min-w-0">
                                  <ModelBrandAvatar
                                    name={compModel.name}
                                    logoUrl={compModel.logoUrl}
                                    provider={compModel.provider}
                                    modelId={compModel.id}
                                    accentColor={compModel.accentColor}
                                    sizeClass="w-6 h-6 rounded-lg"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                      {compModel.name}
                                    </div>
                                    <div className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                                      {compModel.badge}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {typeof comp.latencyMs === 'number' && (
                                    <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-[10px] font-mono text-neutral-600 dark:text-neutral-300 tabular-nums">
                                      {(comp.latencyMs / 1000).toFixed(1)}sn
                                    </span>
                                  )}
                                  {comp.isStreaming && (
                                    <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] font-bold animate-pulse">
                                      Yazıyor...
                                    </span>
                                  )}
                                </div>
                              </div>

                              {comp.thinkingSteps &&
                                comp.thinkingSteps.length > 0 && (
                                  <div className="mb-3">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedThinking((prev) => ({
                                          ...prev,
                                          [compKey]: !prev[compKey],
                                        }))
                                      }
                                      className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition cursor-pointer"
                                    >
                                      <Brain className="w-3.5 h-3.5 text-purple-500" />
                                      <span>
                                        Akıl Yürütme ({comp.thinkingSteps.length}{' '}
                                        adım)
                                      </span>
                                      {isCompThinkingOpen ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    {isCompThinkingOpen && (
                                      <div className="mt-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-[#18181b] border border-neutral-200/70 dark:border-neutral-800 space-y-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                                        {comp.thinkingSteps.map((st, sIdx) => (
                                          <div
                                            key={sIdx}
                                            className="flex items-start gap-1.5"
                                          >
                                            <span className="font-mono text-[10px] text-neutral-400">
                                              0{sIdx + 1}.
                                            </span>
                                            <span>{sanitizeLuxoBrand(st)}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}

                              <div className="text-sm leading-relaxed break-words">
                                {comp.content ? (
                                  <MarkdownContent content={comp.content} />
                                ) : (
                                  <div className="text-xs text-stone-400 py-4 flex items-center gap-2">
                                    <TheoLogo
                                      className="w-3.5 h-3.5 text-stone-400 animate-spin"
                                      size={14}
                                    />
                                    <span>
                                      {compModel.name} yanıtı oluşturuyor...
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-2.5 border-t border-neutral-100 dark:border-neutral-800">
                              <div className="flex items-center gap-1 text-neutral-400">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyMessage(comp.content, compKey)
                                  }
                                  aria-label={`${compModel.name} yanıtını kopyala`}
                                  className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200 transition cursor-pointer"
                                >
                                  {copiedId === compKey ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSpeakMessage(comp.content, compKey)
                                  }
                                  aria-label={`${compModel.name} yanıtını sesli dinle`}
                                  className={`p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer ${
                                    speakingId === compKey
                                      ? 'text-blue-500'
                                      : 'hover:text-neutral-700 dark:hover:text-neutral-200'
                                  }`}
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  onSelectComparisonWinner?.(
                                    message.id,
                                    comp.modelId
                                  );
                                  onSelectModel(comp.modelId);
                                  showToast(
                                    `${compModel.name} kazanan yanıt olarak seçildi.`
                                  );
                                }}
                                className={`px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                  isWinner
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200'
                                }`}
                              >
                                <Trophy className="w-3 h-3" />
                                <span>
                                  {isWinner ? 'Seçilen Yanıt' : 'Bu Yanıtı Seç'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                );
              }

              return (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  data-testid={`chat-message-${message.role}`}
                  className={`flex flex-col ${
                    isAssistant ? 'items-start' : 'items-end'
                  }`}
                >
                  {!isAssistant && message.authorName && (
                    <div className="flex items-center gap-1.5 mb-1 px-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span className="font-semibold">{message.authorName}</span>
                    </div>
                  )}
                  <div
                    className={`group/msg max-w-[94%] sm:max-w-[86%] p-3.5 sm:p-4 transition-all ${
                      isAssistant
                        ? message.errorDetail
                          ? 'bg-rose-500/8 dark:bg-rose-950/20 border border-rose-500/25 rounded-2xl text-[#1b1a18] dark:text-[#f3f2ee] w-full'
                          : 'bg-transparent text-[#1b1a18] dark:text-[#f3f2ee] w-full'
                        : 'bg-white dark:bg-[#232220] border border-stone-200/80 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] rounded-2xl rounded-br-sm shadow-xs'
                    }`}
                  >
                    {isAssistant && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-stone-500 dark:text-[#9e9b94]">
                        <div className="flex items-center gap-2 min-w-0">
                          <ModelBrandAvatar
                            name={msgModel?.name || currentModel.name}
                            logoUrl={msgModel?.logoUrl || currentModel.logoUrl}
                            provider={msgModel?.provider || currentModel.provider}
                            modelId={msgModel?.id || currentModel.id}
                            accentColor={msgModel?.accentColor || currentModel.accentColor}
                            sizeClass="w-5 h-5 rounded-md"
                          />
                          <span className="font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                            {msgModel?.name || currentModel.name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate text-[11px]">
                            {PROVIDER_META[msgModel?.provider || currentModel.provider]?.shortLabel || msgModel?.category}
                          </span>
                        </div>
                        {message.tokenUsage && (
                          <span
                            data-testid={`msg-token-usage-${message.id}`}
                            className="font-mono text-[10px] text-stone-500 dark:text-[#9e9b94] tabular-nums shrink-0"
                          >
                            ↓ {formatTokenCount(message.tokenUsage.inputTokens)} · ↑{' '}
                            {formatTokenCount(message.tokenUsage.outputTokens)} tok
                          </span>
                        )}
                      </div>
                    )}

                    {isAssistant &&
                      message.thinkingSteps &&
                      message.thinkingSteps.length > 0 && (
                        <div className="mb-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedThinking((prev) => ({
                                ...prev,
                                [message.id]: !prev[message.id],
                              }))
                            }
                            className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-[#9e9b94] hover:text-[#1b1a18] dark:hover:text-[#f3f2ee] transition cursor-pointer"
                          >
                            <Brain className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94]" />
                            <span>
                              Akıl Yürütme Süreci · {message.thinkingSteps.length} adım
                            </span>
                            {isThinkingOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isThinkingOpen && (
                            <div className="mt-2 p-3 rounded-2xl bg-stone-100 dark:bg-[#232220] border border-stone-200/80 dark:border-[#34322e] space-y-1.5 text-xs text-stone-700 dark:text-[#d8d5cd]">
                              {message.thinkingSteps.map((step, sIdx) => (
                                <div key={sIdx} className="flex items-start gap-2">
                                  <span className="font-mono text-[11px] text-stone-400 tabular-nums">
                                    0{sIdx + 1}.
                                  </span>
                                  <span>{sanitizeLuxoBrand(step)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                    <div
                      className={`${
                        user.fontSize === 'sm'
                          ? 'text-[13px]'
                          : user.fontSize === 'lg'
                          ? 'text-base'
                          : 'text-sm'
                      } leading-relaxed break-words font-normal`}
                    >
                      {isAssistant ? (
                        message.content ? (
                          <MarkdownContent content={message.content} />
                        ) : isStreaming && isLastMessage ? (
                          <span className="text-xs text-stone-400 animate-pulse">
                            Yanıt bekleniyor...
                          </span>
                        ) : null
                      ) : editingMsgId === message.id ? (
                        <div className="space-y-2 w-full min-w-[min(100%,210px)] sm:min-w-[360px]">
                          <textarea
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            rows={3}
                            aria-label="Mesajı düzenle"
                            className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-[#1b1a18] border border-stone-300 dark:border-[#4c4943] text-sm text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden resize-y"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(null);
                                setEditingDraft('');
                              }}
                              className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-[#383631] text-xs font-medium text-stone-600 dark:text-[#b5b1a8] cursor-pointer"
                            >
                              İptal
                            </button>
                            <button
                              type="button"
                              data-testid={`msg-edit-save-${message.id}`}
                              disabled={!editingDraft.trim() || isStreaming}
                              onClick={() => {
                                const nextText = editingDraft.trim();
                                setEditingMsgId(null);
                                setEditingDraft('');
                                if (nextText) {
                                  onEditAndRerunMessage?.(message.id, nextText);
                                }
                              }}
                              className="px-3 py-1 rounded-lg bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] hover:opacity-90 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                            >
                              Kaydet ve Yeniden Çalıştır
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="whitespace-pre-wrap">
                            {sanitizeLuxoBrand(message.content)}
                          </div>
                          {onEditAndRerunMessage && !isStreaming && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                data-testid={`msg-edit-btn-${message.id}`}
                                onClick={() => {
                                  setEditingMsgId(message.id);
                                  setEditingDraft(message.content);
                                }}
                                aria-label="Mesajı düzenle ve yeniden çalıştır"
                                title="Düzenle ve Yeniden Çalıştır"
                                className="opacity-70 hover:opacity-100 inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-[#9e9b94] hover:text-[#1b1a18] dark:hover:text-[#f3f2ee] transition cursor-pointer"
                              >
                                <PenLine className="w-3 h-3" />
                                <span>Düzenle</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {isAssistant && message.errorDetail && (
                      <div className="mt-2.5 pt-2 border-t border-rose-500/20">
                        <button
                          type="button"
                          data-testid={`technical-detail-toggle-${message.id}`}
                          onClick={() =>
                            setExpandedErrors((prev) => ({
                              ...prev,
                              [message.id]: !prev[message.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Teknik ayrıntı</span>
                          {isErrorExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isErrorExpanded && (
                          <div
                            data-testid={`technical-detail-box-${message.id}`}
                            className="mt-2 p-2.5 rounded-xl bg-white/80 dark:bg-[#191816] border border-rose-500/25 font-mono text-[11px] text-stone-700 dark:text-stone-300 space-y-1 select-text break-all"
                          >
                            <div>
                              <span className="text-stone-400">httpStatus: </span>
                              <span>{message.errorDetail.httpStatus}</span>
                              <span className="text-stone-400"> · provider: </span>
                              <span>{message.errorDetail.provider}</span>
                            </div>
                            <div>
                              <span className="text-stone-400">model: </span>
                              <span>{message.errorDetail.model}</span>
                              {message.errorDetail.requestId && (
                                <>
                                  <span className="text-stone-400"> · requestId: </span>
                                  <span>{message.errorDetail.requestId}</span>
                                </>
                              )}
                            </div>
                            <div className="text-rose-600 dark:text-rose-400">
                              <span className="text-stone-400">rawError: </span>
                              <span>{message.errorDetail.rawError}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {message.videoUrl && (
                      <div className="mt-3 rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-700 max-w-xl bg-black">
                        <video
                          src={message.videoUrl}
                          poster={message.posterUrl}
                          controls
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="auto"
                          onLoadedData={() =>
                            bottomRef.current?.scrollIntoView({
                              behavior: 'smooth',
                            })
                          }
                          className="w-full aspect-video object-cover"
                        />
                        <div className="px-3.5 py-2 bg-neutral-900 text-neutral-200 flex items-center justify-between text-xs">
                          <span className="font-mono text-[11px] text-emerald-400">
                            NANO BANANA & GOOGLE VEO · HD MP4
                          </span>
                          <a
                            href={message.videoUrl}
                            download="luxo-sinema-video.mp4"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>MP4 İndir</span>
                          </a>
                        </div>
                      </div>
                    )}

                    {message.imageUrl && (
                      <div className="mt-3 rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-700 max-w-xl bg-neutral-950">
                        <img
                          src={message.imageUrl}
                          alt="Görsel İçerik"
                          referrerPolicy="no-referrer"
                          onLoad={() =>
                            bottomRef.current?.scrollIntoView({
                              behavior: 'smooth',
                            })
                          }
                          className="w-full object-cover"
                        />
                        {isAssistant && (
                          <div className="px-3.5 py-2.5 bg-neutral-900 text-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-[11px] text-amber-400">
                              NANO BANANA 2.1 · 4K GÖRSEL
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isStreaming}
                                onClick={() => {
                                  const rawScene =
                                    messages[mIndex - 1]?.role === 'user'
                                      ? messages[mIndex - 1].content
                                      : currentChat?.title || 'Sinematik sahne';
                                  onSendMessage(rawScene, undefined, {
                                    forceMediaMode: 'video',
                                    referenceImageDataUrl: message.imageUrl,
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold transition cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Videoya Dönüştür (Veo 3)</span>
                              </button>
                              <button
                                type="button"
                                disabled={isStreaming}
                                onClick={() => {
                                  const rawScene =
                                    messages[mIndex - 1]?.role === 'user'
                                      ? messages[mIndex - 1].content
                                      : currentChat?.title || 'Sinematik fotoğraf';
                                  onSendMessage(
                                    `${rawScene} (farklı açı ve kompozisyon varyasyonu)`,
                                    undefined,
                                    {
                                      forceMediaMode: 'image',
                                      imageAspectRatio: chatImageRatio,
                                      imageStyle: chatImageStyle,
                                    }
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white font-semibold transition cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                <span>Varyasyon Üret</span>
                              </button>
                              <a
                                href={message.imageUrl}
                                download={
                                  message.imageUrl.startsWith('data:image/svg')
                                    ? 'luxo-nano-banana.svg'
                                    : message.imageUrl.startsWith('data:image/jpeg') ||
                                      message.imageUrl.endsWith('.jpg')
                                    ? 'luxo-nano-banana.jpg'
                                    : 'luxo-nano-banana.png'
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Görseli İndir</span>
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {isAssistant &&
                      message.citations &&
                      message.citations.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-stone-200/70 dark:border-[#34322e]">
                          <div className="text-[11px] font-semibold text-stone-500 dark:text-[#9e9b94] mb-2">
                            Doğrulanmış Kaynaklar
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {message.citations.map((cit, cIdx) => {
                              const isLocalRag =
                                cit.domain === 'knowledge-base' ||
                                cit.url.startsWith('#');
                              if (isLocalRag) {
                                return (
                                  <div
                                    key={cIdx}
                                    className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#232220] border border-stone-200/70 dark:border-[#34322e] flex items-start justify-between gap-2 text-left"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                                        {sanitizeLuxoBrand(cit.title)}
                                      </div>
                                      <div className="text-[11px] text-stone-500 dark:text-[#9e9b94] truncate">
                                        Bilgi Tabanı (RAG)
                                      </div>
                                    </div>
                                    <Database className="w-3.5 h-3.5 text-stone-500 dark:text-[#9e9b94] shrink-0 mt-0.5" />
                                  </div>
                                );
                              }
                              return (
                                <a
                                  key={cIdx}
                                  href={cit.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#232220] border border-stone-200/70 dark:border-[#34322e] hover:border-stone-400 dark:hover:border-[#4c4943] transition flex items-start justify-between gap-2 text-left"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                                      {sanitizeLuxoBrand(cit.title)}
                                    </div>
                                    <div className="text-[11px] text-stone-400 truncate">
                                      {cit.domain}
                                    </div>
                                  </div>
                                  <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {isAssistant && (
                      <div className="flex items-center gap-1.5 mt-3 pt-2 text-neutral-400">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyMessage(message.content, message.id)
                          }
                          className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200 transition cursor-pointer"
                          aria-label="Kopyala"
                          title="Kopyala"
                        >
                          {copiedId === message.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSpeakMessage(message.content, message.id)
                          }
                          className={`p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer ${
                            speakingId === message.id
                              ? 'text-blue-500 bg-blue-50 dark:bg-blue-950/30'
                              : 'hover:text-neutral-700 dark:hover:text-neutral-200'
                          }`}
                          aria-label="Sesli Dinle"
                          title="Sesli Dinle"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`msg-thumbs-up-${message.id}`}
                          onClick={() => {
                            onToggleLikeMessage(message.id);
                            const modelToFeedback =
                              message.modelId ||
                              currentChat?.modelId ||
                              activeModelId;
                            if (!message.liked) {
                              onModelFeedback?.(
                                message.id,
                                modelToFeedback,
                                'thumbs_up',
                                message.content.slice(0, 140)
                              );
                              showToast(
                                'Model İyileştirme Motoru: Başparmak yukarı sinyali kaydedildi (+İsabet/Öncelik)!'
                              );
                            }
                          }}
                          className={`p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer ${
                            message.liked
                              ? 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                              : 'hover:text-neutral-700 dark:hover:text-neutral-200'
                          }`}
                          aria-label="Faydalı Buldum (Başparmak Yukarı)"
                          title="Faydalı Buldum (Modeli Güçlendir)"
                        >
                          <ThumbsUp
                            className={`w-3.5 h-3.5 ${
                              message.liked ? 'fill-current' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          data-testid={`msg-thumbs-down-${message.id}`}
                          onClick={() => {
                            onToggleDislikeMessage?.(message.id);
                            const modelToFeedback =
                              message.modelId ||
                              currentChat?.modelId ||
                              activeModelId;
                            if (!message.disliked) {
                              onModelFeedback?.(
                                message.id,
                                modelToFeedback,
                                'thumbs_down',
                                message.content.slice(0, 140)
                              );
                              showToast(
                                'Model İyileştirme Motoru: Başparmak aşağı incelendi (Otonom Onarım Kuralları Devrede)!'
                              );
                            }
                          }}
                          className={`p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer ${
                            message.disliked
                              ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/30'
                              : 'hover:text-neutral-700 dark:hover:text-neutral-200'
                          }`}
                          aria-label="Faydalı Değil (Başparmak Aşağı)"
                          title="Faydalı Değil (Otonom Onarımı Başlat)"
                        >
                          <ThumbsDown
                            className={`w-3.5 h-3.5 ${
                              message.disliked ? 'fill-current' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={onRegenerate}
                          className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200 transition cursor-pointer"
                          aria-label="Yeniden Yanıtla"
                          title="Yeniden Yanıtla"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSaveToLibrary(
                              currentChat?.title || 'Kaydedilen Yanıt',
                              sanitizeLuxoBrand(message.content)
                            );
                            setSavedId(message.id);
                            showToast('Yanıt Kitaplığa kaydedildi.');
                            setTimeout(() => setSavedId(null), 2000);
                          }}
                          className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-[#2c2b28] hover:text-stone-700 dark:hover:text-[#f3f2ee] transition cursor-pointer"
                          aria-label="Kitaplığa Kaydet"
                          title="Kitaplığa Kaydet"
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${
                              savedId === message.id
                                ? 'text-[#3cc746] fill-current'
                                : ''
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {isAssistant &&
                      isLastMessage &&
                      !isStreaming &&
                      message.followUpSuggestions &&
                      message.followUpSuggestions.length > 0 && (
                        <div className="mt-3 pt-2 flex flex-wrap gap-1.5">
                          {message.followUpSuggestions.map((sug, sIdx) => (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() =>
                                onSendMessage(sug, undefined, {
                                  webSearch: webSearchEnabled,
                                  deepReasoning: deepReasoningEnabled,
                                  synthesisMode,
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-[#202123] dark:hover:bg-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 border border-neutral-200/70 dark:border-neutral-800 transition cursor-pointer text-left flex items-center gap-1.5"
                            >
                              <span>{sug}</span>
                              <ArrowRight className="w-3 h-3 text-neutral-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                </motion.div>
              );
            })}

            {isStreaming && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-[#9e9b94] py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ModelBrandAvatar
                    name={currentModel.name}
                    logoUrl={currentModel.logoUrl}
                    provider={currentModel.provider}
                    modelId={currentModel.id}
                    accentColor={currentModel.accentColor}
                    sizeClass="w-5 h-5 rounded-md"
                  />
                  <span className="font-semibold text-[#1b1a18] dark:text-[#f3f2ee] truncate">
                    {currentModel.name}
                  </span>
                  <span className="shrink-0">yanıt oluşturuyor...</span>
                </div>
                {onStopGenerating && (
                  <button
                    type="button"
                    data-testid="stop-generating-inline-btn"
                    onClick={onStopGenerating}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-semibold hover:bg-rose-500/20 transition cursor-pointer shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Durdur</span>
                  </button>
                )}
              </motion.div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      <div className="px-4 sm:px-6 pb-4 pt-1 bg-[#faf9f5] dark:bg-[#1b1a18] shrink-0">
        <div
          className={`${
            isEmptyState ? 'max-w-[600px]' : 'max-w-[760px]'
          } mx-auto w-full transition-all`}
        >
          {knowledgeDocs.length > 0 && attachedKnowledgeDocIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2 text-[11px]">
              <span className="text-stone-500 dark:text-[#9b978e] inline-flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-500" />
                <span>RAG Bağlamı:</span>
              </span>
              {attachedKnowledgeDocIds.map((docId) => {
                const doc = knowledgeDocs.find((d) => d.id === docId);
                if (!doc) return null;
                return (
                  <button
                    key={docId}
                    type="button"
                    onClick={() => onToggleKnowledgeDoc?.(docId)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-stone-200/70 dark:bg-[#262522] border border-stone-300 dark:border-[#383631] text-stone-800 dark:text-[#e5e3dc] font-medium cursor-pointer"
                    title="Bağlamdan çıkar"
                  >
                    <span className="truncate max-w-[140px]">{doc.title}</span>
                    <X className="w-3 h-3 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}

          {attachedFile && (
            <div className="flex items-center gap-2 p-2 mb-2 bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#34322e] rounded-xl text-xs">
              <Paperclip className="w-3.5 h-3.5 text-stone-500" />
              <span className="truncate flex-1 font-medium">
                {attachedFile.name}
              </span>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="p-1 hover:text-rose-500 transition cursor-pointer"
                aria-label="Dosyayı Kaldır"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isGuestLimitReached ? (
            <div className="bg-amber-500/10 dark:bg-amber-950/35 border border-amber-500/30 rounded-2xl p-4 shadow-xs text-center">
              <div className="flex items-center justify-center gap-2 mb-1.5 text-amber-800 dark:text-amber-200 font-bold text-sm">
                <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0" />
                <span>{GUEST_MESSAGE_LIMIT} Mesajlık Misafir Limiti Doldu</span>
              </div>
              <p className="text-xs text-stone-600 dark:text-[#b5b1a8] mb-3 max-w-md mx-auto">
                Sohbete sınırsız devam etmek, gelişmiş Theo AI modellerini açmak ve bulut senkronizasyonu için giriş yapın:
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 max-w-sm mx-auto">
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="w-full sm:flex-1 py-2.5 px-4 bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] rounded-xl text-xs font-semibold shadow-xs transition active:scale-95 cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>Google ile Giriş Yap</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenUpgradeModal}
                  className="w-full sm:flex-1 py-2.5 px-4 bg-white dark:bg-[#232220] border border-stone-300 dark:border-[#383631] hover:bg-stone-50 dark:hover:bg-[#2c2b28] text-[#1b1a18] dark:text-[#f3f2ee] rounded-xl text-xs font-semibold shadow-xs transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Key className="w-3.5 h-3.5 text-amber-500" />
                  <span>Şifre ile Yükselt</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {compareMode && (
                <div className="p-2.5 rounded-2xl bg-white dark:bg-[#21201d] border border-stone-200 dark:border-[#34322e] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1b1a18] dark:text-[#f3f2ee]">
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>Yan Yana Model Karşılaştırma</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompareMode(false)}
                      className="text-[11px] text-stone-500 hover:text-stone-900 dark:text-[#9b978e] dark:hover:text-white cursor-pointer"
                    >
                      Kapat
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={compareModelA}
                      onChange={(e) =>
                        setCompareModelA(e.target.value as LuxoModelId)
                      }
                      aria-label="Sol Karşılaştırma Modeli"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-[#faf9f5] dark:bg-[#282723] border border-stone-200 dark:border-[#383631] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden cursor-pointer"
                    >
                      {verifiedChatModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          Sol: {m.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        const prevA = compareModelA;
                        setCompareModelA(compareModelB);
                        setCompareModelB(prevA);
                      }}
                      aria-label="Modelleri Yer Değiştir"
                      className="px-2.5 py-1.5 rounded-xl bg-[#faf9f5] dark:bg-[#282723] border border-stone-200 dark:border-[#383631] text-stone-600 dark:text-[#d8d5cd] flex items-center justify-center cursor-pointer transition shrink-0"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>

                    <select
                      value={compareModelB}
                      onChange={(e) =>
                        setCompareModelB(e.target.value as LuxoModelId)
                      }
                      aria-label="Sağ Karşılaştırma Modeli"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-[#faf9f5] dark:bg-[#282723] border border-stone-200 dark:border-[#383631] text-xs font-medium text-[#1b1a18] dark:text-[#f3f2ee] focus:outline-hidden cursor-pointer"
                    >
                      {verifiedChatModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          Sağ: {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {creationMode !== 'auto' && (
                <div className="p-2.5 rounded-2xl bg-amber-500/10 dark:bg-[#262420] border border-amber-500/30 dark:border-[#3c3933] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-[#f3f2ee]">
                    {creationMode === 'image' ? (
                      <ImageIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <Video className="w-4 h-4 text-indigo-400 shrink-0" />
                    )}
                    <span>
                      {creationMode === 'image'
                        ? 'Görsel Üretimi Modu'
                        : 'Video Üretimi Modu'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {creationMode === 'image' && (
                      <select
                        value={chatImageRatio}
                        onChange={(e) =>
                          setChatImageRatio(e.target.value as VisualAspectRatio)
                        }
                        aria-label="Görsel En-Boy Oranı"
                        className="px-2 py-1 rounded-lg bg-white dark:bg-[#1b1a18] border border-stone-200 dark:border-[#383631] text-[11px] font-medium text-[#1b1a18] dark:text-[#f3f2ee] cursor-pointer"
                      >
                        <option value="16:9">16:9 Yatay</option>
                        <option value="1:1">1:1 Kare</option>
                        <option value="9:16">9:16 Dikey</option>
                        <option value="4:3">4:3 Klasik</option>
                      </select>
                    )}
                    <select
                      value={chatImageStyle}
                      onChange={(e) => setChatImageStyle(e.target.value)}
                      aria-label="Görsel ve Video Stili"
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#1b1a18] border border-stone-200 dark:border-[#383631] text-[11px] font-medium text-[#1b1a18] dark:text-[#f3f2ee] cursor-pointer"
                    >
                      <option value="Fotogerçekçi">Fotogerçekçi</option>
                      <option value="Sinematik">Sinematik 35mm</option>
                      <option value="Siberpunk">Siberpunk Neon</option>
                      <option value="3B İllüstrasyon">3B Stüdyo</option>
                    </select>
                    <button
                      type="button"
                      onClick={handlePickSurpriseChatScene}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#1b1a18] border border-stone-200 dark:border-[#383631] text-[11px] font-medium text-stone-700 dark:text-[#d8d5cd] flex items-center gap-1 cursor-pointer transition"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Örnek</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreationMode('auto');
                        setSelectedModality('auto');
                      }}
                      aria-label="Üretim Modunu Kapat"
                      className="p-1 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Warm Stone Composer Box matching Screenshots 195212, 195228, 195239 */}
              <div
                ref={toolsPopoverRef}
                className="relative rounded-2xl bg-white dark:bg-[#21201d] border border-stone-200 dark:border-[#34322e] shadow-xs focus-within:border-stone-400 dark:focus-within:border-[#4b4842] transition"
              >
                {/* Floating Modality Popover matching Screenshot 195239 */}
                <AnimatePresence>
                  {isModalityMenuOpen && (
                    <motion.div
                      ref={modalityMenuRef}
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.985 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      role="dialog"
                      aria-label="Modality Seçimi"
                      data-testid="modality-popover-menu"
                      className="absolute bottom-full left-0 right-0 sm:right-auto sm:w-[340px] mb-2 rounded-2xl bg-white dark:bg-[#252421] border border-stone-200 dark:border-[#383631] shadow-2xl z-40 divide-y divide-stone-100 dark:divide-[#32302c] max-h-[min(65vh,calc(100dvh-8rem))] overflow-y-auto origin-bottom-left"
                    >
                      {[
                        {
                          id: 'video' as const,
                          title: 'Video',
                          desc: 'Video oluşturma ve düzenleme',
                          icon: <PlaySquare className="w-4.5 h-4.5" />,
                        },
                        {
                          id: 'image' as const,
                          title: 'Resim',
                          desc: 'Görüntüler oluşturun ve düzenleyin.',
                          icon: <ImageIcon className="w-4.5 h-4.5" />,
                        },
                        {
                          id: 'web' as const,
                          title: 'Web Araması',
                          desc: "Web'de ara",
                          icon: <Globe className="w-4.5 h-4.5" />,
                        },
                        {
                          id: 'code' as const,
                          title: 'Kod',
                          desc: 'Web siteleri ve uygulamalar oluşturun',
                          icon: <Code2 className="w-4.5 h-4.5" />,
                        },
                        {
                          id: 'text' as const,
                          title: 'Metin',
                          desc: 'Modellerle metinden metne sohbet',
                          icon: <Type className="w-4.5 h-4.5" />,
                        },
                        {
                          id: 'auto' as const,
                          title: 'Otomatik',
                          desc: 'Sizi doğru ulaşım yöntemine otomatik olarak yönlendirir.',
                          icon: <Zap className="w-4.5 h-4.5" />,
                        },
                      ].map((item) => {
                        const isActiveModality =
                          (item.id === 'video' && creationMode === 'video') ||
                          (item.id === 'image' && creationMode === 'image') ||
                          (item.id === 'web' &&
                            creationMode === 'auto' &&
                            webSearchEnabled) ||
                          (item.id === selectedModality &&
                            creationMode === 'auto' &&
                            !(item.id === 'auto' && webSearchEnabled));
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-testid={`modality-option-${item.id}`}
                            onClick={() => {
                              setSelectedModality(item.id);
                              if (item.id === 'video') {
                                setCreationMode('video');
                                setWebSearchEnabled(false);
                              } else if (item.id === 'image') {
                                setCreationMode('image');
                                setWebSearchEnabled(false);
                              } else if (item.id === 'web') {
                                setCreationMode('auto');
                                setWebSearchEnabled(true);
                              } else if (item.id === 'auto') {
                                setCreationMode('auto');
                                setWebSearchEnabled(false);
                              } else {
                                setCreationMode('auto');
                                setWebSearchEnabled(false);
                              }
                              setIsModalityMenuOpen(false);
                              composerInputRef.current?.focus();
                            }}
                            className="w-full px-4 py-3 flex items-center gap-3.5 text-left hover:bg-stone-100 dark:hover:bg-[#2f2e2a] transition cursor-pointer"
                          >
                            <span className="text-stone-600 dark:text-[#d8d5cd] shrink-0">
                              {item.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-[14px] font-medium text-[#1b1a18] dark:text-[#f3f2ee] leading-snug">
                                {item.title}
                              </div>
                              <div className="text-[12px] text-stone-500 dark:text-[#a8a49c] leading-snug">
                                {item.desc}
                              </div>
                            </div>
                            {isActiveModality && (
                              <Check className="w-4 h-4 text-[#1b1a18] dark:text-[#f3f2ee] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Advanced Tools & Modes Popover */}
                <AnimatePresence>
                  {isToolsMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.985 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      role="dialog"
                      aria-label="Araçlar, Üretim ve Akıl Yürütme Modları"
                      data-testid="unified-tools-popover"
                      className="absolute bottom-full left-0 right-0 sm:right-auto sm:w-[400px] mb-2.5 p-3.5 rounded-2xl bg-white dark:bg-[#252421] border border-stone-200 dark:border-[#383631] shadow-2xl z-40 space-y-3 max-h-[min(68vh,calc(100dvh-8rem))] overflow-y-auto origin-bottom-left"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-[#34322e]">
                        <div>
                          <div className="text-xs font-bold text-[#1b1a18] dark:text-[#f3f2ee]">
                            Araçlar &amp; Bağlantılar
                          </div>
                          <div className="text-[11px] text-stone-500 dark:text-[#a8a49c]">
                            Dosya, karşılaştırma, derin düşünme ve uygulama bağlantıları
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsToolsMenuOpen(false)}
                          aria-label="Araçlar menüsünü kapat"
                          className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-[#32302c] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsToolsMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-medium border bg-[#faf9f5] dark:bg-[#1e1d1b] border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2d2c28] transition flex items-center gap-2 cursor-pointer"
                        >
                          <Paperclip className="w-3.5 h-3.5 shrink-0" />
                          <span>Dosya Ekle</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCompareMode(!compareMode);
                            setCreationMode('auto');
                            setIsToolsMenuOpen(false);
                          }}
                          aria-pressed={compareMode}
                          className={`px-3 py-2 rounded-xl text-xs font-medium border transition flex items-center gap-2 cursor-pointer ${
                            compareMode
                              ? 'bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] border-transparent'
                              : 'bg-[#faf9f5] dark:bg-[#1e1d1b] border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2d2c28]'
                          }`}
                        >
                          <Columns2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Yan Yana Kıyasla</span>
                        </button>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={deepReasoningEnabled}
                          onClick={() =>
                            setDeepReasoningEnabled(!deepReasoningEnabled)
                          }
                          className={`px-3 py-2 rounded-xl text-xs font-medium border transition flex items-center justify-between gap-2 cursor-pointer ${
                            deepReasoningEnabled
                              ? 'bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] border-transparent'
                              : 'bg-[#faf9f5] dark:bg-[#1e1d1b] border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2d2c28]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <Brain className="w-3.5 h-3.5 shrink-0" />
                            <span>Derin Düşünme</span>
                          </span>
                          {deepReasoningEnabled && (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsToolsMenuOpen(false);
                            if (onOpenConnectors) {
                              onOpenConnectors();
                            } else {
                              onOpenSettingsSheet?.('connectors');
                            }
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-medium border bg-[#faf9f5] dark:bg-[#1e1d1b] border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#2d2c28] transition flex items-center gap-2 cursor-pointer"
                        >
                          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                          <span>Uygulama Bağla</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stone-100 dark:border-[#34322e]">
                        <button
                          type="button"
                          onClick={() => {
                            handleEnhanceInputPrompt();
                            setIsToolsMenuOpen(false);
                          }}
                          disabled={!inputText.trim() || isEnhancingPrompt}
                          className="flex-1 px-3 py-2 rounded-xl text-xs font-medium bg-[#faf9f5] dark:bg-[#1e1d1b] hover:bg-stone-100 dark:hover:bg-[#2d2c28] disabled:opacity-45 border border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>İstemi Güçlendir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsToolsMenuOpen(false);
                            onOpenVoiceModal();
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-medium bg-[#faf9f5] dark:bg-[#1e1d1b] hover:bg-stone-100 dark:hover:bg-[#2d2c28] border border-stone-200 dark:border-[#34322e] text-[#1b1a18] dark:text-[#f3f2ee] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Mic className="w-3.5 h-3.5 shrink-0" />
                          <span>Ses</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form onSubmit={handleSubmit} className="flex flex-col">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={(e) => {
                      if (e.target.files?.[0]) setAttachedFile(e.target.files[0]);
                    }}
                    className="hidden"
                  />

                  <textarea
                    ref={composerInputRef}
                    rows={1}
                    value={inputText}
                    onChange={(e) => {
                      setInputText(e.target.value);
                      onTypingActivity?.(true);
                      if (typingTimerRef.current) {
                        clearTimeout(typingTimerRef.current);
                      }
                      typingTimerRef.current = setTimeout(() => {
                        onTypingActivity?.(false);
                      }, 1200);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (inputText.trim() || attachedFile) {
                          handleSubmit(e as unknown as React.FormEvent);
                        }
                      }
                    }}
                    placeholder={
                      creationMode === 'image'
                        ? 'Üretilecek görseli tarif edin...'
                        : creationMode === 'video'
                        ? 'Üretilecek video sahnesini tarif edin...'
                        : compareMode
                        ? `${LUXO_MODELS[compareModelA]?.name || compareModelA} vs ${LUXO_MODELS[compareModelB]?.name || compareModelB}...`
                        : 'Ask anything...'
                    }
                    disabled={isStreaming}
                    className="w-full min-h-[48px] max-h-40 resize-none bg-transparent text-[15px] text-[#1b1a18] dark:text-[#f3f2ee] placeholder:text-stone-400 dark:placeholder:text-[#7a766e] focus:outline-hidden px-4 pt-3.5 pb-2.5"
                  />

                  <div className="px-2 sm:px-3 py-2 border-t border-stone-100 dark:border-[#2c2b27] flex items-center justify-between gap-1 sm:gap-2">
                    <div className="flex items-center gap-0.5 sm:gap-1.5 min-w-0 shrink">
                      <button
                        type="button"
                        data-testid="open-composer-tools-btn"
                        onClick={() => {
                          setIsToolsMenuOpen((prev) => !prev);
                          setIsModalityMenuOpen(false);
                        }}
                        aria-expanded={isToolsMenuOpen}
                        aria-label={
                          workspaceMode === 'ajan'
                            ? 'Araçlar ve Bağlantılar'
                            : 'Dosya Ekle ve Araçlar'
                        }
                        title={
                          workspaceMode === 'ajan'
                            ? 'Araçlar ve Bağlantılar'
                            : 'Dosya Ekle, Karşılaştırma ve Derin Düşünme'
                        }
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                          isToolsMenuOpen || activeToolCount > 0
                            ? 'bg-stone-200/80 dark:bg-[#34322e] text-[#1b1a18] dark:text-white'
                            : 'text-stone-600 dark:text-[#b5b1a8] hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#2b2a26]'
                        }`}
                      >
                        {workspaceMode === 'ajan' ? (
                          <LayoutGrid className="w-4 h-4" />
                        ) : (
                          <Plus className="w-4.5 h-4.5" />
                        )}
                      </button>

                      {/* Mode Selector: Ajan / Sohbet */}
                      <div ref={modeDropdownRef} className="relative shrink-0">
                        <button
                          type="button"
                          data-testid="workspace-mode-toggle-btn"
                          onClick={() => setIsModeDropdownOpen((prev) => !prev)}
                          className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[12.5px] sm:text-[13px] font-medium text-stone-700 dark:text-[#d8d5cd] hover:bg-stone-100 dark:hover:bg-[#2b2a26] transition cursor-pointer whitespace-nowrap"
                        >
                          <span>
                            {workspaceMode === 'ajan' ? 'Ajan' : 'Sohbet'}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                        </button>

                        {isModeDropdownOpen && (
                          <div className="absolute bottom-full left-0 mb-2 w-40 rounded-xl bg-white dark:bg-[#252421] border border-stone-200 dark:border-[#383631] shadow-xl py-1 z-40">
                            <button
                              type="button"
                              onClick={() => {
                                setWorkspaceMode('ajan');
                                setIsModeDropdownOpen(false);
                              }}
                              className="w-full px-3 py-2 text-left text-[13px] flex items-center justify-between text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#302e2a] cursor-pointer"
                            >
                              <span>Ajan</span>
                              {workspaceMode === 'ajan' && (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setWorkspaceMode('sohbet');
                                setIsModeDropdownOpen(false);
                              }}
                              className="w-full px-3 py-2 text-left text-[13px] flex items-center justify-between text-[#1b1a18] dark:text-[#f3f2ee] hover:bg-stone-100 dark:hover:bg-[#302e2a] cursor-pointer"
                            >
                              <span>Sohbet</span>
                              {workspaceMode === 'sohbet' && (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Modality Popover Trigger */}
                      {workspaceMode === 'sohbet' && (
                        <button
                          type="button"
                          data-testid="open-modality-menu-btn"
                          onClick={() => {
                            setIsModalityMenuOpen((prev) => !prev);
                            setIsToolsMenuOpen(false);
                          }}
                          aria-expanded={isModalityMenuOpen}
                          aria-label="Modality ve Araç Modu"
                          className={`inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[13px] font-medium transition cursor-pointer shrink-0 ${
                            isModalityMenuOpen ||
                            creationMode !== 'auto' ||
                            webSearchEnabled ||
                            selectedModality !== 'auto'
                              ? 'bg-stone-200/80 dark:bg-[#34322e] text-[#1b1a18] dark:text-white'
                              : 'text-stone-600 dark:text-[#b5b1a8] hover:bg-stone-100 dark:hover:bg-[#2b2a26]'
                          }`}
                        >
                          {creationMode === 'video' ? (
                            <PlaySquare className="w-3.5 h-3.5" />
                          ) : creationMode === 'image' ? (
                            <ImageIcon className="w-3.5 h-3.5" />
                          ) : webSearchEnabled ? (
                            <Globe className="w-3.5 h-3.5" />
                          ) : selectedModality === 'code' ? (
                            <Code2 className="w-3.5 h-3.5" />
                          ) : selectedModality === 'text' ? (
                            <Type className="w-3.5 h-3.5" />
                          ) : (
                            <Zap className="w-3.5 h-3.5" />
                          )}
                          <ChevronDown
                            className={`w-3 h-3 transition-transform ${
                              isModalityMenuOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink justify-end">
                      <ModelSelectorDropdown
                        activeModelId={activeModelId}
                        onSelectModel={onSelectModel}
                        user={user}
                        providerStatus={providerStatus}
                        providerEnvMap={providerEnvMap}
                        tokenOverrides={tokenOverrides}
                        dailyTokenUsage={dailyTokenUsage}
                        catalogModels={catalogModels}
                        zeroCostEnabled={zeroCostEnabled}
                        favoriteModelIds={favoriteModelIds}
                        recentModelIds={recentModelIds}
                        onOpenUpgradeModal={onOpenUpgradeModal}
                        onOpenExtendedCatalog={onOpenExtendedCatalog}
                        onOpenProviderSettings={onOpenProviderSettings}
                        onTestModel={onTestModel}
                        onValidateModels={onValidateModels}
                        showExtendedCatalog={showExtendedCatalog}
                        isCatalogUnlocked={isCatalogUnlocked}
                        compact
                        borderless
                        openUpward
                        testIdPrefix="composer-model-selector"
                      />

                      {isStreaming && onStopGenerating ? (
                        <button
                          type="button"
                          data-testid="stop-generating-btn"
                          onClick={onStopGenerating}
                          className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
                          aria-label="Üretimi Durdur"
                        >
                          <Square className="w-3 h-3 fill-current" />
                        </button>
                      ) : (
                        (inputText.trim() || attachedFile) && (
                          <button
                            type="submit"
                            data-testid="chat-send-btn"
                            disabled={isStreaming}
                            className="w-8 h-8 rounded-full bg-[#1b1a18] dark:bg-[#f3f2ee] text-white dark:text-[#1b1a18] hover:opacity-90 flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
                            aria-label="Gönder"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {!isEmptyState && (
            <div className="mt-1.5 min-h-[18px] flex items-center justify-center pointer-events-none select-none">
              <div
                data-testid="cloud-sync-indicator"
                role="status"
                aria-live="polite"
                aria-hidden={!cloudSyncVisible}
                className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-[#9b978e] transition-all duration-300 ${
                  cloudSyncVisible
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-1'
                }`}
              >
                <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Saved to Cloud</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
