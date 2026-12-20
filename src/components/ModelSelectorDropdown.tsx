import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Check,
  ChevronDown,
  Loader2,
  Lock,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {
  CatalogModelEntry,
  DailyModelTokenUsage,
  LuxoModelCategory,
  LuxoModelConfig,
  LuxoModelId,
  LuxoUser,
  ModelTokenLimitOverride,
  ProviderConnectionStatusMap,
} from '../types/luxo';
import { LUXO_MODELS } from '../utils/luxoLogic';
import {
  DEFAULT_PROVIDER_STATUS,
  DEFAULT_WORKING_MODEL_ID,
  formatTokenCount,
  getEffectiveModelTokenLimits,
  PROVIDER_META,
} from '../utils/tokenLimitsEngine';
import { ALL_MODELS_CONFIG, isModelFreeTier } from '../config/models';
import { ModelBrandAvatar } from './LuxoLogo';
import { t } from '../i18n';

export interface ModelTestOutcome {
  ok: boolean;
  latencyMs?: number;
  statusCode?: number;
  error?: string;
}

interface ModelSelectorDropdownProps {
  activeModelId: LuxoModelId;
  onSelectModel: (modelId: LuxoModelId) => void;
  user: LuxoUser;
  providerStatus?: ProviderConnectionStatusMap;
  providerEnvMap?: {
    GEMINI_API_KEY?: boolean;
    OPENROUTER_API_KEY?: boolean;
    UNOROUTER_API_KEY?: boolean;
  };
  tokenOverrides?: Partial<Record<string, ModelTokenLimitOverride>>;
  dailyTokenUsage?: Record<string, DailyModelTokenUsage>;
  catalogModels?: CatalogModelEntry[];
  zeroCostEnabled?: boolean;
  favoriteModelIds?: string[];
  recentModelIds?: string[];
  onToggleFavoriteModel?: (modelId: string) => void;
  onOpenUpgradeModal?: () => void;
  onOpenExtendedCatalog?: () => void;
  onOpenProviderSettings?: () => void;
  onTestModel?: (modelId: string) => Promise<ModelTestOutcome>;
  onValidateModels?: () => Promise<{
    providers?: Record<string, { ok: boolean; reason?: string; warning?: string; count?: number; upstreamCount?: number }>;
    models?: Array<{
      id: string;
      label?: string;
      modelId?: string;
      provider: string;
      status: 'valid' | 'invalid' | 'unverified';
      error?: string;
    }>;
    warnings?: string[];
    report?: Array<{
      id: string;
      provider: string;
      existsUpstream: boolean;
      keyConfigured: boolean;
      note?: string;
    }>;
  } | null>;
  showExtendedCatalog?: boolean;
  isCatalogUnlocked?: boolean;
  compact?: boolean;
  borderless?: boolean;
  openUpward?: boolean;
  labelPrefix?: string;
  testIdPrefix?: string;
}

type CategoryFilterValue = 'Tümü' | 'Google Gemini' | 'OpenRouter' | 'UnoRouter' | LuxoModelCategory | string;

// Modelin altında görünen sağlayıcı (nereden geldiği) logosu
const PROVIDER_LOGO_PATHS: Record<string, string> = {
  openrouter: '/logos/providers/openrouter.png',
  kilo: '/logos/providers/kilo.png',
  tokenrouter: '/logos/providers/tokenrouter.png',
  openllm: '/logos/providers/openllm.png',
  google: '/logos/providers/google.png',
  gemini: '/logos/providers/google.png',
};

function providerLogoPath(provider?: string): string {
  return PROVIDER_LOGO_PATHS[String(provider || '').toLowerCase()] || '';
}

function isChatCapableCatalogEntry(entry: CatalogModelEntry): boolean {
  const caps = Array.isArray(entry.capabilities) ? entry.capabilities : [];
  if (caps.length === 0) return true;
  return !caps.every((c) => c === 'Embedding' || c === 'Audio');
}

function catalogEntryToModelConfig(entry: CatalogModelEntry): LuxoModelConfig {
  const providerCategoryMap: Record<string, string> = {
    gemini: 'Google Gemini',
    google: 'Google Gemini',
    openrouter: 'OpenRouter',
    unorouter: 'UnoRouter',
    openai: 'OpenAI & ChatGPT',
    anthropic: 'Anthropic Claude',
    deepseek: 'DeepSeek',
    mistral: 'Mistral & Qwen',
    qwen: 'Mistral & Qwen',
    xai: 'Grok & Meta Llama',
  };
  // Katalog yalnızca bağlı sağlayıcıların çalışan modellerini içerir; bu yüzden
  // çalışan her katalog modeli listede "Ücretsiz" ve seçilebilir olur.
  const isFree = entry.executable !== false;
  const resolvedCategory = (providerCategoryMap[entry.providerId] ||
    entry.category ||
    'OpenRouter') as LuxoModelCategory;
  return {
    id: entry.id as LuxoModelId,
    name: entry.name || entry.id,
    badge: entry.executable !== false ? 'Ücretsiz' : (entry.providerLabel || 'Çalışıyor'),
    category: resolvedCategory,
    provider: entry.providerId as LuxoModelConfig['provider'],
    sdkBackend: entry.adapter || 'openai-compatible',
    tagline:
      entry.pricingNote ||
      entry.description ||
      `${entry.providerLabel || entry.providerId} · ${entry.id}`,
    description: entry.description || '',
    speed: 'Hızlı',
    isLocked: !isFree || !entry.executable,
    accentColor: entry.accentColor || '#22c55e',
    thinkingLevel: 'MEDIUM',
    tier: isFree ? 'free' : 'plus',
    contextWindow: `${Math.round((entry.contextLength || 128000) / 1000)}K`,
    logoUrl: entry.sellerLogoPath || entry.logoPath,
    sellerName: entry.sellerName,
    allowGuest: true,
    capabilities: entry.capabilities?.length ? entry.capabilities : ['Text'],
    maxInputTokens: entry.contextLength || 128000,
    maxOutputTokens: entry.maxOutputTokens || 8192,
    defaultDailyTokenLimit: 400000,
    systemInstruction: '',
  };
}

export const ModelSelectorDropdown: React.FC<ModelSelectorDropdownProps> = ({
  activeModelId,
  onSelectModel,
  user,
  providerStatus = DEFAULT_PROVIDER_STATUS,
  providerEnvMap,
  tokenOverrides,
  catalogModels,
  favoriteModelIds = [],
  recentModelIds = [],
  onToggleFavoriteModel,
  onOpenUpgradeModal,
  onOpenExtendedCatalog,
  onOpenProviderSettings,
  onTestModel,
  onValidateModels,
  showExtendedCatalog = false,
  isCatalogUnlocked = false,
  compact = false,
  borderless = false,
  openUpward = false,
  labelPrefix,
  testIdPrefix = 'top-model-selector',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] =
    useState<CategoryFilterValue>('Tümü');
  const [testResults, setTestResults] = useState<
    Record<string, { testing?: boolean; result?: ModelTestOutcome }>
  >({});
  const [validatingAll, setValidatingAll] = useState(false);
  const [validationBanner, setValidationBanner] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [upstreamStatusMap, setUpstreamStatusMap] = useState<
    Record<string, { existsUpstream: boolean; note?: string }>
  >({});
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const isProviderConfigured = (providerId: string): boolean => {
    const p = providerId.toLowerCase();
    if (p === 'gemini' || p === 'google') {
      return providerEnvMap?.GEMINI_API_KEY ?? Boolean(providerStatus.google);
    }
    if (p === 'openrouter') {
      return providerEnvMap?.OPENROUTER_API_KEY ?? Boolean(providerStatus.openrouter);
    }
    if (p === 'unorouter') {
      return providerEnvMap?.UNOROUTER_API_KEY ?? Boolean(providerStatus.unorouter);
    }
    return Boolean(providerStatus[p]);
  };

  const { allModelIds, modelMap } = useMemo(() => {
    const mergedMap: Record<string, LuxoModelConfig> = {};
    const idList: string[] = [];

    const plusUnlocked = Boolean(user?.isUnlockedDev);

    // 1) Tekil kaynak src/config/models.ts içindeki tüm modelleri her zaman dahil et
    for (const def of ALL_MODELS_CONFIG) {
      const configured = isProviderConfigured(def.provider);
      const isPaid = !def.freeTier;
      const paidLocked = isPaid && !plusUnlocked;
      mergedMap[def.id] = {
        id: def.id as LuxoModelId,
        name: def.label,
        badge: isPaid ? 'Ücretli · Plus' : 'Ücretsiz',
        category: def.category as LuxoModelCategory,
        provider: def.provider as LuxoModelConfig['provider'],
        sdkBackend: def.modelId,
        tagline: def.description || `${def.provider} · ${def.modelId}`,
        description: def.description || '',
        speed: def.isReasoning ? 'Muhakeme' : 'Hızlı',
        isLocked: !configured || paidLocked,
        accentColor:
          def.provider === 'gemini'
            ? '#10b981'
            : def.provider === 'openrouter'
              ? '#6366f1'
              : '#f59e0b',
        thinkingLevel: def.isReasoning ? 'HIGH' : 'MEDIUM',
        tier: isPaid ? 'plus' : 'free',
        contextWindow: `${Math.round((def.contextLength || 128000) / 1000)}K`,
        allowGuest: true,
        capabilities: ['Text'],
        maxInputTokens: def.contextLength || 128000,
        maxOutputTokens: def.defaultMaxTokens || 4096,
        defaultDailyTokenLimit: 400000,
        systemInstruction: '',
      };
      idList.push(def.id);
    }

    // 2) Sunucu kataloğundan gelen ek canlı modeller varsa birleştir
    if (catalogModels && catalogModels.length > 0) {
      for (const c of catalogModels) {
        if (c.enabled === false) continue;
        if (!isChatCapableCatalogEntry(c)) continue;
        if (!mergedMap[c.id]) {
          const converted = catalogEntryToModelConfig(c);
          if (converted.tier !== 'free' && plusUnlocked) {
            converted.isLocked = false;
          }
          mergedMap[c.id] = converted;
          idList.push(c.id);
        }
      }
    }

    return {
      allModelIds: idList as LuxoModelId[],
      modelMap: mergedMap,
    };
  }, [catalogModels, providerEnvMap, providerStatus, user?.isUnlockedDev]);

  const selectableModelIds = useMemo(() => {
    return allModelIds.filter(
      (id) => showExtendedCatalog || modelMap[id]?.tier === 'free'
    );
  }, [allModelIds, modelMap, showExtendedCatalog]);

  const effectiveActiveId =
    selectableModelIds.includes(activeModelId)
      ? activeModelId
      : selectableModelIds[0] || DEFAULT_WORKING_MODEL_ID;

  const currentModel =
    modelMap[effectiveActiveId] ||
    Object.values(modelMap)[0] ||
    LUXO_MODELS[DEFAULT_WORKING_MODEL_ID];

  const visibleCategories = useMemo(() => {
    const presentCats = Array.from(
      new Set<string>(
        allModelIds
          .filter((id) => showExtendedCatalog || modelMap[id]?.tier === 'free')
          .map((id) => modelMap[id]?.category)
          .filter(Boolean)
      )
    );
    return ['Tümü', ...presentCats] as CategoryFilterValue[];
  }, [allModelIds, modelMap, showExtendedCatalog]);

  const quickPickIds = useMemo(() => {
    const plusUnlocked = Boolean(user?.isUnlockedDev);
    const eligible = allModelIds.filter((id) => {
      const m = modelMap[id];
      return m && (m.tier === 'free' || (showExtendedCatalog && plusUnlocked));
    });
    // Hızlı seçim: favoriler → son kullanılanlar → diğer uygun modeller (en fazla 5)
    const ordered: string[] = [];
    for (const id of [
      ...favoriteModelIds,
      ...recentModelIds,
      ...eligible,
    ]) {
      if (ordered.length >= 5) break;
      if (eligible.includes(id as LuxoModelId) && !ordered.includes(id)) {
        ordered.push(id);
      }
    }
    return ordered as LuxoModelId[];
  }, [
    allModelIds,
    modelMap,
    showExtendedCatalog,
    user?.isUnlockedDev,
    favoriteModelIds,
    recentModelIds,
  ]);

  const activeModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const plusUnlocked = Boolean(user?.isUnlockedDev);
    const list: {
      model: LuxoModelConfig;
      statusLabel: string;
      configured: boolean;
      paidLocked: boolean;
    }[] = [];

    for (const id of allModelIds) {
      const m = modelMap[id];
      if (!m) continue;

      const isPaid = m.tier !== 'free';
      // SOHBET PENCERESINDEKI MODELLERDEN KALDIR UCRETLILERI:
      // When showExtendedCatalog is false, strictly omit all paid models from the chat dropdown!
      if (isPaid && !showExtendedCatalog) {
        continue;
      }

      if (categoryFilter !== 'Tümü' && m.category !== categoryFilter) {
        continue;
      }
      if (favoritesOnly && !favoriteModelIds.includes(m.id)) {
        continue;
      }
      const providerLabel = PROVIDER_META[m.provider]?.label || m.provider || '';
      if (q) {
        const matches =
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.sdkBackend.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.tagline.toLowerCase().includes(q) ||
          providerLabel.toLowerCase().includes(q);
        if (!matches) continue;
      }

      const configured = isProviderConfigured(m.provider);
      const paidLocked = isPaid && !plusUnlocked;
      const statusLabel = paidLocked
        ? 'Plus Planı Gerekli'
        : configured
          ? 'Canlı & Hazır'
          : 'Anahtar Eksik';
      list.push({ model: m, statusLabel, configured, paidLocked });
    }

    const favSet = new Set(favoriteModelIds);
    const recentIndex = new Map(recentModelIds.map((id, idx) => [id, idx]));
    list.sort((a, b) => {
      const aAvail = !a.paidLocked && a.configured;
      const bAvail = !b.paidLocked && b.configured;
      if (aAvail !== bAvail) return aAvail ? -1 : 1;
      if (a.paidLocked !== b.paidLocked) return a.paidLocked ? 1 : -1;
      const aFav = favSet.has(a.model.id) ? 0 : 1;
      const bFav = favSet.has(b.model.id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      const aRec = recentIndex.get(a.model.id) ?? 999;
      const bRec = recentIndex.get(b.model.id) ?? 999;
      if (aRec !== bRec) return aRec - bRec;
      return 0;
    });

    return list;
  }, [
    allModelIds,
    categoryFilter,
    favoritesOnly,
    favoriteModelIds,
    modelMap,
    recentModelIds,
    searchQuery,
    providerEnvMap,
    providerStatus,
    showExtendedCatalog,
    user?.isUnlockedDev,
  ]);

  const highlightedEntry =
    activeModels[
      Math.min(highlightedIndex, Math.max(0, activeModels.length - 1))
    ];

  useEffect(() => {
    if (!isOpen) return;
    // Açılışta imleç o an seçili modelin üzerinde başlasın
    const idx = activeModels.findIndex(
      (entry) => entry.model.id === effectiveActiveId
    );
    setHighlightedIndex(idx >= 0 ? idx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
  }, [searchQuery, categoryFilter]);

  useEffect(() => {
    if (!isOpen) return;
    const el = listRef.current?.querySelector(
      '[data-highlighted="true"]'
    ) as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);

    const handlePointerDown = (ev: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(ev.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleChoose = (modelId: LuxoModelId, paidLocked = false) => {
    if (paidLocked) {
      setIsOpen(false);
      onOpenUpgradeModal?.();
      return;
    }
    onSelectModel(modelId);
    setIsOpen(false);
  };

  const handleRunTest = async (e: React.MouseEvent, modelId: string) => {
    e.stopPropagation();
    if (!onTestModel) return;
    setTestResults((prev) => ({
      ...prev,
      [modelId]: { testing: true },
    }));
    try {
      const outcome = await onTestModel(modelId);
      setTestResults((prev) => ({
        ...prev,
        [modelId]: { testing: false, result: outcome },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [modelId]: {
          testing: false,
          result: {
            ok: false,
            error: err instanceof Error ? err.message : 'Test hatası',
          },
        },
      }));
    }
  };

  const handleValidateAll = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onValidateModels || validatingAll) return;
    setValidatingAll(true);
    setValidationBanner(null);
    try {
      const data = await onValidateModels();
      if (data?.models && Array.isArray(data.models)) {
        const nextMap: Record<string, { existsUpstream: boolean; note?: string }> = {};
        let readyCount = 0;
        for (const row of data.models) {
          const ok = row.status === 'valid';
          nextMap[row.id] = {
            existsUpstream: ok,
            note: ok
              ? 'Upstream kataloğunda doğrulandı'
              : row.error || (row.status === 'unverified' ? 'Anahtar eksik — doğrulanamadı' : 'Upstream kataloğunda bulunamadı'),
          };
          if (ok) readyCount += 1;
        }
        setUpstreamStatusMap(nextMap);
        const warningSuffix =
          Array.isArray(data.warnings) && data.warnings.length > 0
            ? ` (${data.warnings[0]})`
            : '';
        setValidationBanner(
          `${readyCount}/${data.models.length} model upstream kataloğunda doğrulandı.${warningSuffix}`
        );
      } else if (data?.report) {
        const nextMap: Record<string, { existsUpstream: boolean; note?: string }> = {};
        let readyCount = 0;
        for (const row of data.report) {
          nextMap[row.id] = {
            existsUpstream: row.existsUpstream,
            note: row.note,
          };
          if (row.existsUpstream) readyCount += 1;
        }
        setUpstreamStatusMap(nextMap);
        setValidationBanner(
          `${readyCount}/${data.report.length} model upstream kataloğunda doğrulandı.`
        );
      } else {
        setValidationBanner('Doğrulama yanıtı alınamadı.');
      }
    } catch {
      setValidationBanner('Doğrulama isteği başarısız oldu.');
    } finally {
      setValidatingAll(false);
    }
  };

  const renderModelRow = (
    model: LuxoModelConfig,
    statusLabel: string,
    configured: boolean,
    paidLocked: boolean,
    index: number
  ) => {
    const isSelected = effectiveActiveId === model.id;
    const isFav = favoriteModelIds.includes(model.id);
    const limits = getEffectiveModelTokenLimits(model.id, tokenOverrides);
    const providerMeta = PROVIDER_META[model.provider];
    const testState = testResults[model.id];
    const upstreamCheck = upstreamStatusMap[model.id];
    const isPaidTier = model.tier !== 'free';
    const isHighlighted =
      highlightedEntry?.model.id === model.id && !isSelected;

    return (
      <div
        key={model.id}
        data-highlighted={isHighlighted ? 'true' : undefined}
        onMouseEnter={() => setHighlightedIndex(index)}
        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition ${
          isSelected
            ? 'bg-stone-100 dark:bg-[#2c2b28] border border-stone-300 dark:border-[#494640]'
            : isHighlighted
              ? paidLocked
                ? 'bg-amber-50/70 dark:bg-[#2c2923] border border-stone-300/70 dark:border-[#494640]/70'
                : 'bg-stone-100 dark:bg-[#2c2b28] border border-stone-300/70 dark:border-[#494640]/70'
              : paidLocked
                ? 'opacity-85 hover:bg-amber-50/70 dark:hover:bg-[#2c2923] border border-transparent'
                : 'hover:bg-stone-100 dark:hover:bg-[#2c2b28] border border-transparent'
        }`}
      >
        <button
          type="button"
          role="option"
          id={`${testIdPrefix}-opt-${model.id}`}
          aria-selected={isSelected}
          data-testid={`${testIdPrefix}-option-${model.id}`}
          onClick={() => handleChoose(model.id, paidLocked)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <ModelBrandAvatar
            name={model.name}
            logoUrl={model.logoUrl}
            provider={model.provider}
            modelId={model.id}
            accentColor={model.accentColor}
            sizeClass="w-7 h-7 rounded-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-stone-900 dark:text-[#f3f2ee] truncate">
                {model.name}
              </span>
              {isPaidTier ? (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-bold shrink-0">
                  {paidLocked && <Lock className="w-2.5 h-2.5" />}
                  <span>{paidLocked ? t('Ücretli') : t('Plus')}</span>
                </span>
              ) : (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold shrink-0">
                  {t('Ücretsiz')}
                </span>
              )}
              {isFav && (
                <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
              )}
              {isSelected && (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
            </div>
            <div className="text-[11px] text-stone-500 dark:text-[#9e9b94] truncate tabular-nums flex items-center gap-1">
              {providerLogoPath(model.provider) && (
                <img
                  src={providerLogoPath(model.provider)}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="w-3 h-3 rounded-sm object-contain shrink-0"
                />
              )}
              <span>{providerMeta?.shortLabel || model.provider || model.category}</span>
              {model.sellerName && model.sellerName !== (providerMeta?.shortLabel || model.provider) && (
                <>
                  <span>·</span>
                  <span>{model.sellerName}</span>
                </>
              )}
              <span>·</span>
              <span
                className={
                  paidLocked
                    ? 'text-amber-600 dark:text-amber-400 font-medium'
                    : configured
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-amber-600 dark:text-amber-400'
                }
              >
                {t(statusLabel)}
              </span>
              <span>·</span>
              <span>{formatTokenCount(limits.maxInputTokens)}</span>
            </div>
            {testState?.result && (
              <div
                className={`text-[10px] mt-0.5 truncate font-mono ${
                  testState.result.ok
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
                title={testState.result.error || ''}
              >
                {testState.result.ok
                  ? `✓ Bağlantı OK (${testState.result.latencyMs ?? 0}ms)`
                  : `✗ HTTP ${testState.result.statusCode || 500}: ${testState.result.error || 'Hata'}`}
              </div>
            )}
            {upstreamCheck && !testState?.result && (
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  upstreamCheck.existsUpstream
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-stone-400'
                }`}
              >
                {upstreamCheck.note || (upstreamCheck.existsUpstream ? t('Upstream doğrulandı') : t('Doğrulanamadı'))}
              </div>
            )}
          </div>
        </button>

        {onToggleFavoriteModel && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-fav-${model.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavoriteModel(model.id);
            }}
            aria-label={
              isFav
                ? `${model.name} modelini favorilerden çıkar`
                : `${model.name} modelini favorilere ekle`
            }
            aria-pressed={isFav}
            title={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            className="shrink-0 w-7 h-7 rounded-lg border border-stone-200 dark:border-[#3c3a35] bg-white dark:bg-[#21201d] hover:bg-stone-50 dark:hover:bg-[#32302c] flex items-center justify-center cursor-pointer"
          >
            <Star
              className={`w-3.5 h-3.5 ${
                isFav
                  ? 'text-amber-400 fill-amber-400'
                  : 'text-stone-400 dark:text-[#8c8982]'
              }`}
            />
          </button>
        )}

        {onTestModel && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-test-${model.id}`}
            disabled={Boolean(testState?.testing)}
            onClick={(e) => void handleRunTest(e, model.id)}
            aria-label={`${model.name} bağlantısını test et`}
            title="Canlı API bağlantısını test et"
            className="shrink-0 px-2 py-1 rounded-lg border border-stone-200 dark:border-[#3c3a35] bg-white dark:bg-[#21201d] hover:bg-stone-50 dark:hover:bg-[#32302c] text-[10px] font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {testState?.testing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Activity className="w-3 h-3 text-emerald-500" />
            )}
            <span className="hidden sm:inline">{t('Bağlantıyı test et')}</span>
            <span className="sm:hidden">Test</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative min-w-0 max-w-full">
      <button
        type="button"
        data-testid={`${testIdPrefix}-btn`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Model Seçici: ${currentModel.name}`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex items-center gap-1 sm:gap-1.5 rounded-lg transition cursor-pointer min-w-0 overflow-hidden ${
          borderless
            ? 'min-h-[34px] border-0 bg-transparent hover:bg-stone-100 dark:hover:bg-[#2a2926] px-1.5 sm:px-2 py-1 text-[12.5px] sm:text-[13px] font-medium text-stone-600 dark:text-[#b0aca4] hover:text-[#1b1a18] dark:hover:text-[#f3f2ee] max-w-[120px] min-[360px]:max-w-[150px] min-[420px]:max-w-[180px] sm:max-w-[260px]'
            : compact
            ? 'min-h-[36px] border border-stone-200 dark:border-[#34322e] hover:border-stone-300 dark:hover:border-[#494640] bg-white dark:bg-[#232220] hover:bg-stone-50 dark:hover:bg-[#2c2b28] px-2.5 py-1 text-xs sm:text-sm max-w-[180px] sm:max-w-[280px] text-[#1b1a18] dark:text-[#f3f2ee] font-medium'
            : 'min-h-[38px] border border-stone-200 dark:border-[#34322e] hover:border-stone-300 dark:hover:border-[#494640] bg-white dark:bg-[#232220] hover:bg-stone-50 dark:hover:bg-[#2c2b28] px-3 py-1.5 text-sm max-w-[240px] sm:max-w-[320px] text-[#1b1a18] dark:text-[#f3f2ee] font-medium'
        }`}
      >
        <ModelBrandAvatar
          name={currentModel.name}
          logoUrl={currentModel.logoUrl}
          provider={currentModel.provider}
          modelId={currentModel.id}
          accentColor={currentModel.accentColor}
          sizeClass="w-4 h-4 rounded-sm"
        />
        <span className="truncate">
          {labelPrefix ? `${labelPrefix} ` : ''}
          {currentModel.name}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="listbox"
            aria-label="Yapay Zeka Modelleri"
            data-testid={`${testIdPrefix}-menu`}
            className={`fixed sm:absolute left-2 right-2 z-[55] sm:w-[460px] bg-white dark:bg-[#232220] border border-stone-200 dark:border-[#34322e] rounded-2xl shadow-2xl flex flex-col max-h-[min(74vh,calc(100dvh-5.5rem))] overflow-hidden ${
              openUpward
                ? 'bottom-16 sm:bottom-full sm:top-auto sm:left-auto sm:right-0 sm:mb-1.5 sm:mt-0 origin-bottom-right'
                : 'top-14 sm:top-full sm:left-0 sm:right-auto sm:mt-1.5 origin-top-left'
            }`}
          >
            <div className="p-3 border-b border-stone-100 dark:border-[#34322e] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-stone-900 dark:text-[#f3f2ee] tabular-nums flex items-center gap-1.5">
                  <span>{t('Modeller')}</span>
                  <span className="text-stone-400 dark:text-[#9e9b94] font-normal">
                    ({searchQuery.trim() || favoritesOnly || categoryFilter !== 'Tümü'
                      ? `${activeModels.length}/${selectableModelIds.length}`
                      : activeModels.length}{' '}
                    model)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {onValidateModels && (
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-validate-all-btn`}
                      disabled={validatingAll}
                      onClick={(e) => void handleValidateAll(e)}
                      className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-[#2c2b28] hover:bg-stone-200 dark:hover:bg-[#383632] text-[11px] font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {validatingAll && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>{t('Doğrula')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Model seçiciyi kapat"
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#2c2b28] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {validationBanner && (
                <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-[#1b1a18] border border-stone-200 dark:border-[#34322e] text-stone-700 dark:text-stone-300">
                  {validationBanner}
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  data-testid={`${testIdPrefix}-search`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIndex((i) =>
                        Math.min(activeModels.length - 1, i + 1)
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIndex((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      setHighlightedIndex(0);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      setHighlightedIndex(Math.max(0, activeModels.length - 1));
                    } else if (e.key === 'Enter') {
                      const pick = highlightedEntry;
                      if (pick) {
                        e.preventDefault();
                        handleChoose(pick.model.id, pick.paidLocked);
                      }
                    }
                  }}
                  aria-activedescendant={
                    highlightedEntry
                      ? `${testIdPrefix}-opt-${highlightedEntry.model.id}`
                      : undefined
                  }
                  placeholder={t('Gemini, OpenRouter, UnoRouter ara...')}
                  aria-label={t('Model listesinde ara')}
                  className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-stone-100 dark:bg-[#1b1a18] border border-stone-200 dark:border-[#34322e] text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-hidden focus:border-stone-400 dark:focus:border-stone-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('Model aramasını temizle')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {favoriteModelIds.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-favorites-filter-btn`}
                    onClick={() => setFavoritesOnly((v) => !v)}
                    aria-pressed={favoritesOnly}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition border ${
                      favoritesOnly
                        ? 'bg-amber-400/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                        : 'bg-stone-100 dark:bg-[#2c2b28] border-transparent text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-[#383632]'
                    }`}
                  >
                    <Star
                      className={`w-3 h-3 ${
                        favoritesOnly
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-stone-400'
                      }`}
                    />
                    <span>{t('Sadece favoriler')}</span>
                    <span className="tabular-nums opacity-70">
                      {favoriteModelIds.length}
                    </span>
                  </button>
                </div>
              )}

              {!searchQuery && !favoritesOnly && categoryFilter === 'Tümü' && quickPickIds.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {quickPickIds.map((fId) => {
                    const fm = modelMap[fId];
                    if (!fm) return null;
                    const active = effectiveActiveId === fId;
                    return (
                      <button
                        key={fId}
                        type="button"
                        onClick={() => handleChoose(fId)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                          active
                            ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                            : 'bg-stone-100 dark:bg-[#2c2b28] text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-[#383632]'
                        }`}
                      >
                        <ModelBrandAvatar
                          name={fm.name}
                          logoUrl={fm.logoUrl}
                          provider={fm.provider}
                          modelId={fm.id}
                          accentColor={fm.accentColor}
                          sizeClass="w-3.5 h-3.5 rounded-sm"
                        />
                        <span>{fm.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {visibleCategories.length > 2 && (
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] text-stone-500 dark:text-[#9e9b94] truncate">
                    Gemini: {isProviderConfigured('gemini') ? t('Hazır') : t('Eksik')} ·
                    OpenRouter: {isProviderConfigured('openrouter') ? t('Hazır') : t('Eksik')} ·
                    UnoRouter: {isProviderConfigured('unorouter') ? t('Hazır') : t('Eksik')}
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(e.target.value as CategoryFilterValue)
                    }
                    aria-label="Sağlayıcı Kategorisi Filtresi"
                    className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-[#2c2b28] text-[11px] font-medium text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-[#34322e] focus:outline-hidden cursor-pointer max-w-[160px] truncate"
                  >
                    {visibleCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'Tümü' ? t('Tümü') : cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-1">
              {activeModels.length > 0 ? (
                <div data-testid={`${testIdPrefix}-active-group`} className="space-y-1">
                  {activeModels.map((entry, idx) =>
                    renderModelRow(
                      entry.model,
                      entry.statusLabel,
                      entry.configured,
                      entry.paidLocked,
                      idx
                    )
                  )}
                </div>
              ) : (
                <p className="text-xs text-stone-500 text-center py-6">
                  {`“${searchQuery}” ile eşleşen model bulunamadı.`}
                </p>
              )}
            </div>

            {(onOpenProviderSettings || onOpenExtendedCatalog) && (
              <div className="p-2 border-t border-stone-100 dark:border-[#34322e] bg-stone-50/80 dark:bg-[#1b1a18] shrink-0 flex flex-col gap-1.5">
                {!showExtendedCatalog && (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-open-extended-settings-btn`}
                    onClick={() => {
                      setIsOpen(false);
                      if (onOpenExtendedCatalog) {
                        onOpenExtendedCatalog();
                      } else if (onOpenProviderSettings) {
                        onOpenProviderSettings();
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Lock className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                      <span className="truncate">
                        Ücretli &amp; Diğer Modelleri Ayarlardan Aç
                      </span>
                    </span>
                    <span className="text-[11px] font-bold shrink-0">Ayarlar →</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-extended-settings-btn`}
                  onClick={() => {
                    setIsOpen(false);
                    if (onOpenProviderSettings) {
                      onOpenProviderSettings();
                    } else {
                      onOpenExtendedCatalog?.();
                    }
                  }}
                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#232220] hover:bg-stone-100 dark:hover:bg-[#2c2b28] border border-stone-200 dark:border-[#34322e] text-[11px] font-medium text-stone-700 dark:text-stone-300 flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <SlidersHorizontal className="w-3 h-3 text-stone-500 shrink-0" />
                    <span className="truncate">
                      API Bağlantı Durumu &amp; Token Ayarları
                    </span>
                  </span>
                  <span className="text-[10px] font-semibold text-stone-500 dark:text-stone-400 shrink-0">
                    Durum →
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

