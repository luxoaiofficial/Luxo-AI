import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import type { GoogleGenAI } from '@google/genai';
import { extractText } from 'unpdf';
import type {
  AdminAuditEntry,
  CatalogModelEntry,
  DiscoveredModelCandidate,
  DiscoveryRunLog,
  ModelPricingTierStatus,
  PlatformProviderConfig,
  ProviderConnectionStatusMap,
} from '../types/luxo.ts';
import { LUXO_MODELS } from '../utils/luxoLogic.ts';
import {
  BUILTIN_PROVIDERS,
  buildUnifiedCatalog,
} from '../utils/providerRegistry.ts';
import {
  DEFAULT_ZERO_COST_POLICY,
  evaluateZeroCostAccess,
  type ZeroCostPolicyState,
} from '../utils/zeroCostPolicy.ts';
import { resolveLogoForEntity as _unusedLogo } from '../utils/logoRegistry.ts';
import {
  isValidSecretEnvVarName,
  normalizeOpenAiBaseUrls,
  validateCustomProviderUrl,
} from '../utils/ssrfGuard.ts';
import {
  diffDiscoveredCandidates,
  normalizeFreeLlmModelsPayload,
  normalizeGoogleGeminiModelsPayload,
  normalizeOpenAiCompatibleModelsPayload,
  normalizeOpenRouterModelsPayload,
  normalizeUnoRouterModelsPayload,
  promoteCandidateToCatalogEntry,
} from '../utils/discoveryEngine.ts';
import {
  chunkTextWithOverlap,
  formatRagContextBlock,
  type KnowledgeChunkRecord,
  type KnowledgeSearchResult,
  normalizeDocumentText,
  searchKnowledgeChunks,
} from '../utils/ragEngine.ts';
import {
  estimateTextTokens,
  getModelTokenSpec,
} from '../utils/tokenLimitsEngine.ts';
import { resolveLogoForEntity } from '../utils/logoRegistry.ts';
import {
  buildDiagnosticSummary,
  extractGeminiPartsTextAndThoughts,
  isOpenRouterQuotaError,
  type DiagnosticProbeItem,
  type DiagnosticSummary,
} from '../utils/diagnosticsLogic.ts';

function readFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (parsed?.projectId) return String(parsed.projectId).trim();
    }
  } catch {}
  return process.env.FIREBASE_PROJECT_ID || 'inbound-descent-512711-i5';
}

const PLATFORM_STATE_FILE = '/tmp/luxo_v2_platform_state.json';
const FIREBASE_PROJECT_ID = readFirebaseProjectId();
export const BOOTSTRAPPED_ADMIN_EMAIL = 'theoaiofficial@gmail.com';

export interface KnowledgeDocStored {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  embeddingMode: 'gemini-embedding-2' | 'lexical-fallback';
  projectId?: string;
  previewText: string;
  createdAt: number;
}

export interface ServerPlatformState {
  zeroCostPolicy: ZeroCostPolicyState;
  dailyZeroCostRequests: { date: string; count: number };
  customProviders: Omit<PlatformProviderConfig, 'connected'>[];
  customModels: CatalogModelEntry[];
  disabledModelIds: string[];
  discoveryQueue: DiscoveredModelCandidate[];
  discoveryLogs: DiscoveryRunLog[];
  autoDiscoveryIntervalHours: number;
  lastDiscoveryAt: number | null;
  knowledgeDocs: KnowledgeDocStored[];
  knowledgeChunks: KnowledgeChunkRecord[];
  auditLogs: AdminAuditEntry[];
  usageStats: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    byProvider: Record<string, { requests: number; tokens: number }>;
  };
}

function createInitialPlatformState(): ServerPlatformState {
  return {
    zeroCostPolicy: { ...DEFAULT_ZERO_COST_POLICY, enabled: false },
    dailyZeroCostRequests: {
      date: new Date().toISOString().slice(0, 10),
      count: 0,
    },
    customProviders: [],
    customModels: [],
    disabledModelIds: [],
    discoveryQueue: [],
    discoveryLogs: [],
    autoDiscoveryIntervalHours: 0,
    lastDiscoveryAt: null,
    knowledgeDocs: [],
    knowledgeChunks: [],
    auditLogs: [],
    usageStats: {
      totalRequests: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      byProvider: {},
    },
  };
}

function loadPlatformState(): ServerPlatformState {
  const base = createInitialPlatformState();
  try {
    if (fs.existsSync(PLATFORM_STATE_FILE)) {
      const raw = JSON.parse(
        fs.readFileSync(PLATFORM_STATE_FILE, 'utf-8')
      ) as Partial<ServerPlatformState>;
      return {
        ...base,
        ...raw,
        zeroCostPolicy: {
          ...DEFAULT_ZERO_COST_POLICY,
          ...(raw.zeroCostPolicy || {}),
        },
        customProviders: Array.isArray(raw.customProviders)
          ? raw.customProviders
          : [],
        customModels: Array.isArray(raw.customModels) ? raw.customModels : [],
        disabledModelIds: Array.isArray(raw.disabledModelIds)
          ? raw.disabledModelIds
          : [],
        discoveryQueue: Array.isArray(raw.discoveryQueue)
          ? raw.discoveryQueue
          : [],
        discoveryLogs: Array.isArray(raw.discoveryLogs)
          ? raw.discoveryLogs
          : [],
        knowledgeDocs: Array.isArray(raw.knowledgeDocs)
          ? raw.knowledgeDocs
          : [],
        knowledgeChunks: Array.isArray(raw.knowledgeChunks)
          ? raw.knowledgeChunks
          : [],
        auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
        usageStats: raw.usageStats || base.usageStats,
      };
    }
  } catch {
    // fallback to clean initial state
  }
  return base;
}

export let platformState: ServerPlatformState = loadPlatformState();

export function persistPlatformState(): void {
  try {
    fs.writeFileSync(PLATFORM_STATE_FILE, JSON.stringify(platformState), 'utf-8');
  } catch {
    // ignore disk persistence error in constrained environments
  }
}

export function hasConfiguredEnvSecret(envName?: string): boolean {
  if (!envName) return false;
  const val = String(process.env[envName] || '').trim();
  return Boolean(
    val &&
      !val.startsWith('MY_') &&
      !val.startsWith('YOUR_') &&
      val !== 'undefined' &&
      val !== 'null'
  );
}

export function getUnoRouterApiKey(): string {
  const candidates = [
    process.env.UnoRounter,
    process.env.UNOROUTER_API_KEY,
    process.env.UNOROUTER_KEY,
  ];
  for (const raw of candidates) {
    const val = String(raw || '').trim();
    if (
      val &&
      !val.startsWith('MY_') &&
      !val.startsWith('YOUR_') &&
      val !== 'undefined' &&
      val !== 'null'
    ) {
      return val;
    }
  }
  return '';
}

export function getUnoRouterBaseUrls() {
  const rawUrl = String(
    process.env.UNOROUTER_BASE_URL || 'https://api.unorouter.ai/v1'
  ).trim();
  return normalizeOpenAiBaseUrls(rawUrl);
}

export function hasUnoRouterConfigured(): boolean {
  return Boolean(getUnoRouterApiKey() && getUnoRouterBaseUrls().valid);
}

export interface LiveVerificationSnapshot {
  lastFullVerifyAt: number;
  google: {
    configured: boolean;
    verified: boolean;
    lastCheckedAt: number;
    verifiedUpstreams: Set<string>;
    probeLatencyMs: Record<string, number>;
    failedUpstreams: Record<string, string>;
    discoveredEntries: CatalogModelEntry[];
    error?: string;
  };
  openrouter: {
    configured: boolean;
    verified: boolean;
    hasPaidCredits: boolean;
    isFreeTier: boolean | null;
    limitRemaining: number | null;
    dailyLimitExhausted: boolean;
    exhaustedUntil: number;
    lastCheckedAt: number;
    verifiedUpstreamIds: Set<string>;
    failedUpstreams: Record<string, string>;
    discoveredEntries: CatalogModelEntry[];
    error?: string;
  };
  unorouter: {
    configured: boolean;
    verified: boolean;
    lastCheckedAt: number;
    error?: string;
  };
  otherProviders: Record<
    string,
    {
      configured: boolean;
      verified: boolean;
      lastCheckedAt: number;
      error?: string;
    }
  >;
}

const LIVE_VERIFICATION_TTL_MS = 10 * 60 * 1000;
let activeFullVerifyPromise: Promise<void> | null = null;

export const liveVerificationState: LiveVerificationSnapshot = {
  lastFullVerifyAt: 0,
  google: {
    configured: false,
    verified: false,
    lastCheckedAt: 0,
    verifiedUpstreams: new Set<string>(),
    probeLatencyMs: {},
    failedUpstreams: {},
    discoveredEntries: [],
  },
  openrouter: {
    configured: false,
    verified: false,
    hasPaidCredits: false,
    isFreeTier: null,
    limitRemaining: null,
    dailyLimitExhausted: false,
    exhaustedUntil: 0,
    lastCheckedAt: 0,
    verifiedUpstreamIds: new Set<string>(),
    failedUpstreams: {},
    discoveredEntries: [],
  },
  unorouter: {
    configured: false,
    verified: false,
    lastCheckedAt: 0,
  },
  otherProviders: {},
};

export function getVerifiedGoogleFallbackUpstreams(): string[] {
  const preferredOrder = [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
  ];
  const verified = liveVerificationState.google.verifiedUpstreams;
  if (verified.size === 0) {
    return ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
  }
  const ordered = preferredOrder.filter((id) => verified.has(id));
  for (const id of verified) {
    if (!ordered.includes(id) && !/tts|transcribe|2\.5|preview/i.test(id)) {
      ordered.push(id);
    }
  }
  return ordered.length > 0 ? ordered : ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
}

export function getLiveVerificationDebugSummary() {
  return {
    lastFullVerifyAt: liveVerificationState.lastFullVerifyAt || null,
    google: {
      configured: liveVerificationState.google.configured,
      verified: liveVerificationState.google.verified,
      lastCheckedAt: liveVerificationState.google.lastCheckedAt || null,
      verifiedUpstreams: Array.from(liveVerificationState.google.verifiedUpstreams),
      probeLatencyMs: liveVerificationState.google.probeLatencyMs,
      failedCount: Object.keys(liveVerificationState.google.failedUpstreams).length,
      failedUpstreams: Object.fromEntries(
        Object.entries(liveVerificationState.google.failedUpstreams).slice(0, 30)
      ),
      error: liveVerificationState.google.error,
    },
    openrouter: {
      configured: liveVerificationState.openrouter.configured,
      verified: liveVerificationState.openrouter.verified,
      hasPaidCredits: liveVerificationState.openrouter.hasPaidCredits,
      isFreeTier: liveVerificationState.openrouter.isFreeTier,
      limitRemaining: liveVerificationState.openrouter.limitRemaining,
      dailyLimitExhausted: liveVerificationState.openrouter.dailyLimitExhausted,
      lastCheckedAt: liveVerificationState.openrouter.lastCheckedAt || null,
      verifiedCount: liveVerificationState.openrouter.verifiedUpstreamIds.size,
      verifiedUpstreams: Array.from(liveVerificationState.openrouter.verifiedUpstreamIds),
      failedCount: Object.keys(liveVerificationState.openrouter.failedUpstreams).length,
      failedUpstreams: Object.fromEntries(
        Object.entries(liveVerificationState.openrouter.failedUpstreams).slice(0, 30)
      ),
      error: liveVerificationState.openrouter.error,
    },
    unorouter: {
      configured: liveVerificationState.unorouter.configured,
      verified: liveVerificationState.unorouter.verified,
      lastCheckedAt: liveVerificationState.unorouter.lastCheckedAt || null,
      error: liveVerificationState.unorouter.error,
    },
    otherProviders: liveVerificationState.otherProviders,
  };
}

export function getExpandedProviderConnectionStatus(): ProviderConnectionStatusMap {
  const unoVerifiedCount = platformState.customModels.filter(
    (m) => m.providerId === 'unorouter' && m.enabled !== false && m.executable === true
  ).length;

  const isOtherVerified = (id: string, envConfigured: boolean): boolean => {
    if (!envConfigured) return false;
    const rec = liveVerificationState.otherProviders[id];
    if (!rec || rec.lastCheckedAt === 0) return envConfigured;
    return rec.verified;
  };

  const googleConfigured = hasConfiguredEnvSecret('GEMINI_API_KEY');
  const openrouterConfigured = hasConfiguredEnvSecret('OPENROUTER_API_KEY');
  const unoConfigured = hasUnoRouterConfigured();

  const map: ProviderConnectionStatusMap = {
    google:
      googleConfigured &&
      (liveVerificationState.google.lastCheckedAt === 0 ||
        liveVerificationState.google.verified),
    openai: isOtherVerified('openai', hasConfiguredEnvSecret('OPENAI_API_KEY')),
    anthropic: isOtherVerified('anthropic', hasConfiguredEnvSecret('ANTHROPIC_API_KEY')),
    deepseek: isOtherVerified('deepseek', hasConfiguredEnvSecret('DEEPSEEK_API_KEY')),
    xai: isOtherVerified(
      'xai',
      hasConfiguredEnvSecret('XAI_API_KEY') || hasConfiguredEnvSecret('GROK_API_KEY')
    ),
    mistral: isOtherVerified('mistral', hasConfiguredEnvSecret('MISTRAL_API_KEY')),
    perplexity: isOtherVerified('perplexity', hasConfiguredEnvSecret('PERPLEXITY_API_KEY')),
    qwen: isOtherVerified(
      'qwen',
      hasConfiguredEnvSecret('DASHSCOPE_API_KEY') || hasConfiguredEnvSecret('QWEN_API_KEY')
    ),
    openrouter:
      openrouterConfigured &&
      liveVerificationState.openrouter.lastCheckedAt > 0 &&
      liveVerificationState.openrouter.verified &&
      (liveVerificationState.openrouter.hasPaidCredits ||
        liveVerificationState.openrouter.verifiedUpstreamIds.size > 0),
    groq: isOtherVerified('groq', hasConfiguredEnvSecret('GROQ_API_KEY')),
    cerebras: isOtherVerified('cerebras', hasConfiguredEnvSecret('CEREBRAS_API_KEY')),
    nvidia: isOtherVerified('nvidia', hasConfiguredEnvSecret('NVIDIA_API_KEY')),
    cloudflare: isOtherVerified(
      'cloudflare',
      hasConfiguredEnvSecret('CLOUDFLARE_API_TOKEN') &&
        hasConfiguredEnvSecret('CLOUDFLARE_ACCOUNT_ID')
    ),
    sambanova: isOtherVerified('sambanova', hasConfiguredEnvSecret('SAMBANOVA_API_KEY')),
    cohere: isOtherVerified('cohere', hasConfiguredEnvSecret('COHERE_API_KEY')),
    huggingface: isOtherVerified('huggingface', hasConfiguredEnvSecret('HUGGINGFACE_API_KEY')),
    freellm: isOtherVerified(
      'freellm',
      hasConfiguredEnvSecret('FREELLM_API_KEY') &&
        hasConfiguredEnvSecret('FREELLM_BASE_URL') &&
        normalizeOpenAiBaseUrls(String(process.env.FREELLM_BASE_URL || '')).valid
    ),
    unorouter:
      unoConfigured &&
      liveVerificationState.unorouter.verified &&
      unoVerifiedCount > 0,
    requesty: isOtherVerified('requesty', hasConfiguredEnvSecret('REQUESTY_API_KEY')),
    kilo: isOtherVerified('kilo', hasConfiguredEnvSecret('KILO_API_KEY')),
    'vercel-gateway': isOtherVerified(
      'vercel-gateway',
      hasConfiguredEnvSecret('VERCEL_AI_GATEWAY_API_KEY')
    ),
    aimlapi: isOtherVerified('aimlapi', hasConfiguredEnvSecret('AIMLAPI_KEY')),
    electronhub: isOtherVerified(
      'electronhub',
      hasConfiguredEnvSecret('ELECTRONHUB_API_KEY')
    ),
    routeway: isOtherVerified('routeway', hasConfiguredEnvSecret('ROUTEWAY_API_KEY')),
    bazaarlink: isOtherVerified(
      'bazaarlink',
      hasConfiguredEnvSecret('BAZAARLINK_API_KEY')
    ),
    'opencode-zen': isOtherVerified(
      'opencode-zen',
      hasConfiguredEnvSecret('OPENCODE_ZEN_API_KEY')
    ),
    chutes: isOtherVerified('chutes', hasConfiguredEnvSecret('CHUTES_API_KEY')),
    tokenrouter: isOtherVerified(
      'tokenrouter',
      hasConfiguredEnvSecret('TOKENROUTER_API_KEY')
    ),
    openllm: isOtherVerified('openllm', hasConfiguredEnvSecret('OPENLLM_API_KEY')),
  };
  for (const cp of platformState.customProviders) {
    if (!cp.enabled) {
      map[cp.id] = false;
    } else {
      map[cp.id] = isOtherVerified(cp.id, hasConfiguredEnvSecret(cp.secretEnvName));
    }
  }
  return map;
}

export function getAllPlatformProviders(): PlatformProviderConfig[] {
  const statusMap = getExpandedProviderConnectionStatus();
  const freeUrls = hasConfiguredEnvSecret('FREELLM_BASE_URL')
    ? normalizeOpenAiBaseUrls(String(process.env.FREELLM_BASE_URL || ''))
    : null;
  const unoUrls = getUnoRouterBaseUrls();
  const combined = [...BUILTIN_PROVIDERS, ...platformState.customProviders].map((p) => {
    if (p.id === 'freellm' && freeUrls?.valid) {
      return {
        ...p,
        baseUrl: freeUrls.v1BaseUrl || p.baseUrl,
        modelsEndpoint: freeUrls.modelsEndpoint,
      };
    }
    if (p.id === 'unorouter' && unoUrls.valid) {
      return {
        ...p,
        baseUrl: unoUrls.v1BaseUrl || p.baseUrl,
        modelsEndpoint: unoUrls.modelsEndpoint,
      };
    }
    return p;
  });
  return combined.map((p) => ({
    ...p,
    connected: Boolean(statusMap[p.id]) && p.enabled,
  }));
}

export function getTodayZeroCostRequestCount(): number {
  const today = new Date().toISOString().slice(0, 10);
  if (platformState.dailyZeroCostRequests.date !== today) {
    platformState.dailyZeroCostRequests = { date: today, count: 0 };
  }
  return platformState.dailyZeroCostRequests.count;
}

export function incrementPlatformUsageStats(params: {
  providerId: string;
  inputTokens: number;
  outputTokens: number;
}): void {
  const today = new Date().toISOString().slice(0, 10);
  if (platformState.dailyZeroCostRequests.date !== today) {
    platformState.dailyZeroCostRequests = { date: today, count: 0 };
  }
  platformState.dailyZeroCostRequests.count += 1;

  const safeIn = Math.max(0, Math.round(params.inputTokens || 0));
  const safeOut = Math.max(0, Math.round(params.outputTokens || 0));
  platformState.usageStats.totalRequests += 1;
  platformState.usageStats.totalInputTokens += safeIn;
  platformState.usageStats.totalOutputTokens += safeOut;

  const cur = platformState.usageStats.byProvider[params.providerId] || {
    requests: 0,
    tokens: 0,
  };
  platformState.usageStats.byProvider[params.providerId] = {
    requests: cur.requests + 1,
    tokens: cur.tokens + safeIn + safeOut,
  };
  persistPlatformState();
}

export function appendAdminAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  detail: string;
}): void {
  platformState.auditLogs.unshift({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: params.action,
    target: params.target,
    detail: params.detail.slice(0, 280),
  });
  platformState.auditLogs = platformState.auditLogs.slice(0, 120);
  persistPlatformState();
}

function isChatCapableEntry(m: CatalogModelEntry): boolean {
  const caps = Array.isArray(m.capabilities) ? m.capabilities : [];
  if (caps.length === 0) return true;
  if (caps.every((c) => c === 'Embedding' || c === 'Audio')) return false;
  return true;
}

export function getServerUnifiedCatalog(): CatalogModelEntry[] {
  const providersStatus = getExpandedProviderConnectionStatus();
  const baseCatalog = buildUnifiedCatalog({
    legacyModels: LUXO_MODELS,
    customProviders: getAllPlatformProviders(),
    customModels: platformState.customModels,
    disabledModelIds: new Set(platformState.disabledModelIds),
    providersStatus,
    zeroCostPolicy: platformState.zeroCostPolicy,
    requestsToday: getTodayZeroCostRequestCount(),
  });

  const disabledSet = new Set(platformState.disabledModelIds);
  const existingKeys = new Set<string>();
  const merged = new Map<string, CatalogModelEntry>();

  for (const rawEntry of baseCatalog) {
    // Strip stale unverified UnoRouter entries completely if UnoRouter failed verification
    if (
      rawEntry.providerId === 'unorouter' &&
      !liveVerificationState.unorouter.verified
    ) {
      continue;
    }
    const safeCaps =
      Array.isArray(rawEntry.capabilities) && rawEntry.capabilities.length > 0
        ? rawEntry.capabilities
        : ['Text'];
    const entry: CatalogModelEntry = { ...rawEntry, capabilities: safeCaps };
    merged.set(entry.id, entry);
    existingKeys.add(`${entry.providerId}::${entry.upstreamModelId}`);
  }

  // Merge live-verified Google discovered models not already present in LUXO_MODELS
  for (const gEntry of liveVerificationState.google.discoveredEntries) {
    if (disabledSet.has(gEntry.id)) continue;
    const dedupKey = `google::${gEntry.upstreamModelId}`;
    if (existingKeys.has(dedupKey) || merged.has(gEntry.id)) continue;
    merged.set(gEntry.id, gEntry);
    existingKeys.add(dedupKey);
  }

  // Merge live-verified OpenRouter models (e.g. :free or verified models)
  for (const orEntry of liveVerificationState.openrouter.discoveredEntries) {
    if (disabledSet.has(orEntry.id)) continue;
    const dedupKey = `openrouter::${orEntry.upstreamModelId}`;
    if (existingKeys.has(dedupKey) || merged.has(orEntry.id)) continue;
    merged.set(orEntry.id, orEntry);
    existingKeys.add(dedupKey);
  }

  const googleChecked = liveVerificationState.google.lastCheckedAt > 0;
  const openRouterChecked = liveVerificationState.openrouter.lastCheckedAt > 0;
  const anyVerifiedLiveProvider =
    liveVerificationState.google.verified ||
    liveVerificationState.openrouter.verified ||
    liveVerificationState.unorouter.verified ||
    Object.values(liveVerificationState.otherProviders).some((p) => p.verified);
  const zcPolicy = platformState.zeroCostPolicy;
  const reqToday = getTodayZeroCostRequestCount();

  const finalCatalog: CatalogModelEntry[] = [];
  for (const entry of merged.values()) {
    const zc = evaluateZeroCostAccess({
      modelId: entry.id,
      pricingStatus: entry.pricingStatus,
      policy: zcPolicy,
      requestsToday: reqToday,
    });
    const isEnabled = entry.enabled !== false && !disabledSet.has(entry.id);
    let executable = false;
    let updatedNote = entry.pricingNote;

    if (isEnabled && zc.allowed) {
      if (entry.id === 'luxo-auto-router') {
        executable = anyVerifiedLiveProvider;
        if (executable) {
          updatedNote = 'Theo Akıllı Yönlendirici · Canlı Doğrulandı';
        }
      } else if (entry.id === 'luxo-luna' || entry.id === 'luxo-flash' || entry.id === 'luxo-sol') {
        executable = false;
        updatedNote = 'Yönlendirici üzerinden gerçek API modellerine bağlanır';
      } else if (entry.providerId === 'google') {
        const gVerified =
          liveVerificationState.google.configured &&
          liveVerificationState.google.verified &&
          (!googleChecked ||
            liveVerificationState.google.verifiedUpstreams.has(entry.upstreamModelId));
        executable = gVerified;
        updatedNote = gVerified
          ? 'Google Gemini · Canlı Doğrulandı'
          : liveVerificationState.google.configured
            ? 'Google API üzerinde erişim/kota doğrulanmadı'
            : 'GEMINI_API_KEY gerekli';
      } else if (entry.providerId === 'openrouter') {
        const isFreeOr =
          entry.upstreamModelId.endsWith(':free') || entry.pricingStatus === 'FREE';
        const dailyExhausted = Boolean(
          liveVerificationState.openrouter.dailyLimitExhausted &&
            Date.now() < liveVerificationState.openrouter.exhaustedUntil
        );
        const verifiedDirect =
          liveVerificationState.openrouter.verifiedUpstreamIds.has(
            entry.upstreamModelId
          ) ||
          Boolean(
            entry.openRouterModelId &&
              liveVerificationState.openrouter.verifiedUpstreamIds.has(
                entry.openRouterModelId
              )
          );
        const orVerified =
          openRouterChecked &&
          liveVerificationState.openrouter.configured &&
          liveVerificationState.openrouter.verified &&
          (isFreeOr
            ? verifiedDirect && !dailyExhausted
            : liveVerificationState.openrouter.hasPaidCredits && verifiedDirect);
        executable = orVerified;
        updatedNote = orVerified
          ? isFreeOr
            ? 'OpenRouter Ücretsiz · Canlı Doğrulandı'
            : 'OpenRouter · Canlı Doğrulandı'
          : dailyExhausted && isFreeOr
            ? 'OpenRouter günlük ücretsiz kota limiti doldu'
            : 'OpenRouter bakiye veya model doğrulaması yok';
      } else if (entry.providerId === 'unorouter') {
        executable =
          hasUnoRouterConfigured() &&
          liveVerificationState.unorouter.verified &&
          entry.executable === true;
        updatedNote = executable
          ? 'UnoRouter · Canlı Doğrulandı'
          : 'UnoRouter bağlantısı doğrulanmadı';
      } else {
        const directConnected = Boolean(providersStatus[entry.providerId]);
        const paidOrVerified =
          liveVerificationState.openrouter.configured &&
          liveVerificationState.openrouter.hasPaidCredits &&
          Boolean(
            entry.openRouterModelId &&
              liveVerificationState.openrouter.verifiedUpstreamIds.has(
                entry.openRouterModelId
              )
          );
        executable = directConnected || paidOrVerified;
        updatedNote = directConnected
          ? `${entry.providerLabel || entry.providerId} · Canlı Doğrulandı`
          : paidOrVerified
            ? 'OpenRouter Kredi · Canlı Doğrulandı'
            : `${entry.providerLabel || entry.providerId} API anahtarı yapılandırılmadı`;
      }
    }

    if (!isChatCapableEntry(entry) && entry.providerId === 'unorouter') {
      executable = false;
    }

    finalCatalog.push({
      ...entry,
      pricingNote: updatedNote,
      executable,
      zeroCostAllowed: zc.allowed,
      zeroCostReason: zc.allowed ? undefined : zc.message,
    });
  }

  return finalCatalog;
}

export function checkModelServerExecutionPolicy(modelId: string): {
  allowed: boolean;
  httpStatus: number;
  errorCode?: string;
  message: string;
  catalogEntry?: CatalogModelEntry;
} {
  const catalog = getServerUnifiedCatalog();
  const entry = catalog.find((m) => m.id === modelId);
  if (!entry) {
    return {
      allowed: false,
      httpStatus: 404,
      errorCode: 'MODEL_NOT_FOUND',
      message: `Model "${modelId}" aktif doğrulanan katalogda bulunamadı.`,
    };
  }
  if (!entry.enabled) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'MODEL_DISABLED',
      message: `Model "${entry.name}" yönetici tarafından devre dışı bırakıldı.`,
      catalogEntry: entry,
    };
  }

  const zc = evaluateZeroCostAccess({
    modelId: entry.id,
    pricingStatus: entry.pricingStatus,
    policy: platformState.zeroCostPolicy,
    requestsToday: getTodayZeroCostRequestCount(),
  });
  if (!zc.allowed) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: zc.reasonCode || 'ZERO_COST_MODE_BLOCKED',
      message: zc.message,
      catalogEntry: entry,
    };
  }

  if (!entry.executable) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'MODEL_NOT_VERIFIED',
      message: `${entry.name} şu an kullanılamıyor: yapılandırılmış ve bakiyesi/kotası doğrulanmış bir API ile eşleşmedi.`,
      catalogEntry: entry,
    };
  }

  return {
    allowed: true,
    httpStatus: 200,
    message: 'Allowed',
    catalogEntry: entry,
  };
}

// ---------- Firebase RS256 ID Token Verification ----------
interface CachedCertStore {
  certs: Record<string, string>;
  expiresAt: number;
}
let cachedGoogleCerts: CachedCertStore | null = null;

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(8000) }
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + Math.max(300, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export interface VerifiedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedFirebaseClaims | null> {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;

    const header = JSON.parse(decodeBase64Url(headerB64).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await fetchGoogleSecureTokenCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = decodeBase64Url(sigB64);
    if (!verifier.verify(pem, sigBuf)) return null;

    const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
      return null;
    }
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: String(payload.email || ''),
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

export async function requireVerifiedAdminRequest(
  req: express.Request,
  res: express.Response
): Promise<VerifiedFirebaseClaims | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      ok: false,
      error: 'Authentication required (Bearer Firebase ID token missing).',
    });
    return null;
  }
  const token = authHeader.slice(7).trim();
  const claims = await verifyFirebaseIdToken(token);
  if (!claims) {
    res.status(401).json({
      ok: false,
      error: 'Invalid or expired authentication token.',
    });
    return null;
  }
  if (!claims.emailVerified || claims.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL) {
    res.status(403).json({
      ok: false,
      error: 'Administrator privileges required.',
    });
    return null;
  }
  return claims;
}

// ---------- Per-IP Sliding Window Rate Limiter ----------
const rateBucketMap = new Map<string, number[]>();

export function checkRateLimit(
  req: express.Request,
  res: express.Response,
  bucketName: string,
  maxPerMinute: number
): boolean {
  const ip =
    String(req.headers['x-forwarded-for'] || req.ip || 'unknown')
      .split(',')[0]
      .trim();
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (rateBucketMap.get(key) || []).filter((t) => t > windowStart);
  if (recent.length >= maxPerMinute) {
    res.status(429).json({
      ok: false,
      errorCode: 'RATE_LIMITED',
      error: 'Too many requests. Please wait a moment before retrying.',
    });
    return false;
  }
  recent.push(now);
  rateBucketMap.set(key, recent);
  return true;
}

// ---------- Real Multi-Provider Chat Adapter with True SSE Streaming + AbortController ----------
export interface ProviderExecutionInput {
  catalogEntry: CatalogModelEntry;
  systemInstruction: string;
  messages: { role: string; content: string }[];
  maxOutputTokens: number;
  temperature?: number;
  abortSignal?: AbortSignal;
  stream?: boolean;
  onDelta?: (textChunk: string) => void;
}

export interface ProviderExecutionOutput {
  text: string;
  resolvedModel: string;
  inputTokens: number;
  outputTokens: number;
  estimated: boolean;
  providerId: string;
}

function resolveUpstreamEndpointAndSecret(entry: CatalogModelEntry): {
  endpoint: string;
  secretKey: string;
  targetUpstreamModel: string;
  adapter: CatalogModelEntry['adapter'];
  extraHeaders: Record<string, string>;
} {
  const providerList = getAllPlatformProviders();
  const providerCfg = providerList.find((p) => p.id === entry.providerId);
  if (!providerCfg) {
    throw new Error(`Unknown provider: ${entry.providerId}`);
  }
  if (!providerCfg.enabled) {
    throw new Error(`Provider "${providerCfg.name}" is disabled.`);
  }

  let secretKey =
    providerCfg.id === 'unorouter'
      ? getUnoRouterApiKey()
      : String(process.env[providerCfg.secretEnvName] || '').trim();
  if (!secretKey && entry.providerId === 'xai') {
    secretKey = String(process.env.GROK_API_KEY || '').trim();
  } else if (!secretKey && entry.providerId === 'qwen') {
    secretKey = String(process.env.QWEN_API_KEY || '').trim();
  }

  // Fallback to OpenRouter when direct third-party key isn't configured and OpenRouter route exists
  const openRouterSecret = String(process.env.OPENROUTER_API_KEY || '').trim();
  if (
    !secretKey &&
    providerCfg.id !== 'google' &&
    providerCfg.id !== 'unorouter' &&
    providerCfg.id !== 'openrouter' &&
    openRouterSecret &&
    entry.openRouterModelId
  ) {
    return {
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      secretKey: openRouterSecret,
      targetUpstreamModel: entry.openRouterModelId,
      adapter: 'openai-compatible',
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
        'X-Title': 'Theo AI',
      },
    };
  }

  if (
    providerCfg.id !== 'unorouter' &&
    !hasConfiguredEnvSecret(providerCfg.secretEnvName) &&
    !secretKey
  ) {
    throw new Error(`Server secret ${providerCfg.secretEnvName} is not configured.`);
  }
  if (!secretKey) {
    throw new Error(`Server secret for ${providerCfg.name} is not configured.`);
  }

  const extraHeaders: Record<string, string> = {};
  let endpoint = '';

  if (providerCfg.id === 'cloudflare') {
    const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    if (!hasConfiguredEnvSecret('CLOUDFLARE_ACCOUNT_ID')) {
      throw new Error('CLOUDFLARE_ACCOUNT_ID is not configured.');
    }
    endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId
    )}/ai/v1/chat/completions`;
  } else if (providerCfg.id === 'freellm') {
    const rawFreeUrl = String(process.env.FREELLM_BASE_URL || '').trim();
    const urls = normalizeOpenAiBaseUrls(rawFreeUrl);
    if (!urls.valid || !urls.chatCompletionsEndpoint) {
      throw new Error(urls.reason || 'FREELLM_BASE_URL is not configured or invalid.');
    }
    endpoint = urls.chatCompletionsEndpoint;
  } else if (providerCfg.id === 'unorouter') {
    const unoUrls = getUnoRouterBaseUrls();
    if (!unoUrls.valid || !unoUrls.chatCompletionsEndpoint) {
      throw new Error(unoUrls.reason || 'UnoRouter endpoint is invalid.');
    }
    endpoint = unoUrls.chatCompletionsEndpoint;
    extraHeaders['HTTP-Referer'] = process.env.APP_URL || 'https://theo.ai';
    extraHeaders['X-Title'] = 'Theo AI';
  } else if (providerCfg.adapter === 'anthropic-compatible') {
    endpoint = `${providerCfg.baseUrl.replace(/\/+$/, '')}/messages`;
  } else if (providerCfg.baseUrl.endsWith('/chat/completions')) {
    endpoint = providerCfg.baseUrl;
  } else {
    endpoint = `${providerCfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }

  if (providerCfg.id === 'openrouter') {
    extraHeaders['HTTP-Referer'] = process.env.APP_URL || 'https://theo.ai';
    extraHeaders['X-Title'] = 'Theo AI';
  }

  return {
    endpoint,
    secretKey,
    targetUpstreamModel: entry.upstreamModelId,
    adapter: providerCfg.adapter,
    extraHeaders,
  };
}

export async function executeMultiProviderChat(
  params: ProviderExecutionInput
): Promise<ProviderExecutionOutput> {
  const {
    catalogEntry,
    systemInstruction,
    messages,
    maxOutputTokens,
    temperature,
    abortSignal,
    stream = true,
    onDelta,
  } = params;

  const { endpoint, secretKey, targetUpstreamModel, adapter, extraHeaders } =
    resolveUpstreamEndpointAndSecret(catalogEntry);

  const promptTotalText =
    systemInstruction + '\n' + messages.map((m) => m.content).join('\n');

  const combinedAbort = abortSignal
    ? AbortSignal.any([abortSignal, AbortSignal.timeout(45000)])
    : AbortSignal.timeout(45000);

  if (adapter === 'anthropic-compatible') {
    const anthropicMsgs = messages
      .filter((m) => m.content.trim().length > 0)
      .map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: m.content,
      }));

    const resp = await fetch(endpoint, {
      method: 'POST',
      signal: combinedAbort,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secretKey,
        'anthropic-version': '2023-06-01',
        ...extraHeaders,
      },
      body: JSON.stringify({
        model: targetUpstreamModel,
        max_tokens: maxOutputTokens,
        system: systemInstruction,
        stream,
        ...(typeof temperature === 'number' ? { temperature } : {}),
        messages:
          anthropicMsgs.length > 0
            ? anthropicMsgs
            : [{ role: 'user', content: 'Hello' }],
      }),
    });

    if (!resp.ok) {
      const errJson = (await resp.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      throw new Error(errJson?.error?.message || `Anthropic HTTP ${resp.status}`);
    }

    if (stream && resp.body) {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let fullText = '';
      let inTokens = 0;
      let outTokens = 0;
      let resolvedModel = targetUpstreamModel;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const ev = JSON.parse(raw) as {
              type?: string;
              message?: { model?: string; usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
              delta?: { type?: string; text?: string };
            };
            if (ev.type === 'message_start' && ev.message) {
              if (ev.message.model) resolvedModel = ev.message.model;
              if (ev.message.usage?.input_tokens) {
                inTokens = ev.message.usage.input_tokens;
              }
            } else if (ev.type === 'content_block_delta' && ev.delta?.text) {
              fullText += ev.delta.text;
              onDelta?.(ev.delta.text);
            } else if (ev.type === 'message_delta' && ev.usage?.output_tokens) {
              outTokens = ev.usage.output_tokens;
            }
          } catch {
            // ignore partial SSE event
          }
        }
      }

      return {
        text: fullText.trim(),
        resolvedModel,
        inputTokens: inTokens || estimateTextTokens(promptTotalText),
        outputTokens: outTokens || estimateTextTokens(fullText),
        estimated: !outTokens,
        providerId: catalogEntry.providerId,
      };
    }

    const payload = (await resp.json().catch(() => ({}))) as {
      content?: { type?: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
      model?: string;
    };
    const text = (payload.content || [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();
    return {
      text,
      resolvedModel: payload.model || targetUpstreamModel,
      inputTokens:
        Number(payload.usage?.input_tokens) || estimateTextTokens(promptTotalText),
      outputTokens:
        Number(payload.usage?.output_tokens) || estimateTextTokens(text),
      estimated: !payload.usage?.output_tokens,
      providerId: catalogEntry.providerId,
    };
  }

  // OpenAI-compatible path (UnoRouter, OpenRouter, Groq, Cerebras, NVIDIA, Cloudflare, SambaNova, Mistral, Cohere, HuggingFace, DeepSeek, OpenAI, xAI, Qwen, Perplexity, Custom)
  const isReasoningOpenAi =
    (catalogEntry.providerId === 'openai' || catalogEntry.providerId === 'unorouter') &&
    (/^(openai\/)?(o1|o3|o4)\b/i.test(targetUpstreamModel) ||
      /^(openai\/)?gpt-5/i.test(targetUpstreamModel));

  const isGemmaUpstream = /\bgemma/i.test(targetUpstreamModel);
  const mappedMessages = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content,
  }));
  const chatMessages =
    isGemmaUpstream && systemInstruction
      ? mappedMessages.map((m, idx) =>
          idx === 0 && m.role === 'user'
            ? {
                role: 'user',
                content: `${systemInstruction}\n\n---\n\n${m.content}`,
              }
            : m
        )
      : [{ role: 'system', content: systemInstruction }, ...mappedMessages];

  const safeMaxTokens =
    catalogEntry.providerId === 'openrouter' && catalogEntry.pricingStatus === 'FREE'
      ? Math.min(maxOutputTokens || 4096, 4096)
      : maxOutputTokens;

  const reqBody: Record<string, unknown> = {
    model: targetUpstreamModel,
    messages: chatMessages,
    stream,
    ...(isReasoningOpenAi
      ? { max_completion_tokens: safeMaxTokens }
      : { max_tokens: safeMaxTokens }),
    ...(!isReasoningOpenAi && typeof temperature === 'number'
      ? { temperature }
      : {}),
    ...(stream && catalogEntry.providerId !== 'perplexity'
      ? { stream_options: { include_usage: true } }
      : {}),
  };

  const resp = await fetch(endpoint, {
    method: 'POST',
    signal: combinedAbort,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secretKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify(reqBody),
  });

  if (!resp.ok) {
    const rawErrText = await resp.text().catch(() => '');
    let errJson: { error?: { message?: string }; message?: string } = {};
    try {
      errJson = JSON.parse(rawErrText || '{}');
    } catch {
      errJson = {};
    }
    const errMsg =
      errJson?.error?.message ||
      errJson?.message ||
      (rawErrText ? rawErrText.slice(0, 180) : `Provider API HTTP ${resp.status}`);
    if (endpoint.includes('openrouter.ai') && isOpenRouterQuotaError(resp.status, errMsg)) {
      liveVerificationState.openrouter.dailyLimitExhausted = true;
      liveVerificationState.openrouter.exhaustedUntil = Date.now() + 15 * 60 * 1000;
      for (const uid of Array.from(liveVerificationState.openrouter.verifiedUpstreamIds)) {
        if (uid.endsWith(':free') || uid === 'openrouter/free') {
          liveVerificationState.openrouter.verifiedUpstreamIds.delete(uid);
          liveVerificationState.openrouter.failedUpstreams[uid] = 'Günlük ücretsiz kota limiti doldu';
        }
      }
      liveVerificationState.openrouter.discoveredEntries =
        liveVerificationState.openrouter.discoveredEntries.filter(
          (e) => !(e.upstreamModelId.endsWith(':free') || e.pricingStatus === 'FREE')
        );
      liveVerificationState.openrouter.verified =
        liveVerificationState.openrouter.hasPaidCredits ||
        liveVerificationState.openrouter.verifiedUpstreamIds.size > 0;
      liveVerificationState.openrouter.error = 'OpenRouter ücretsiz günlük kota limiti dolmuş.';
    }
    throw new Error(errMsg);
  }

  const contentType = resp.headers.get('content-type') || '';
  if (stream && resp.body && contentType.includes('text/event-stream')) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let fullText = '';
    let reasoningFallback = '';
    let inTokens = 0;
    let outTokens = 0;
    let resolvedModel = targetUpstreamModel;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            model?: string;
            choices?: {
              delta?: { content?: string; reasoning?: string; reasoning_content?: string };
            }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          if (parsed.model) resolvedModel = parsed.model;
          const deltaObj = parsed.choices?.[0]?.delta;
          const delta = deltaObj?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            fullText += delta;
            onDelta?.(delta);
          }
          if (parsed.usage?.prompt_tokens) inTokens = parsed.usage.prompt_tokens;
          if (parsed.usage?.completion_tokens) {
            outTokens = parsed.usage.completion_tokens;
          }
        } catch {
          // ignore partial SSE line
        }
      }
    }

    const finalOut = fullText.trim();
    return {
      text: finalOut,
      resolvedModel,
      inputTokens: inTokens || estimateTextTokens(promptTotalText),
      outputTokens: outTokens || estimateTextTokens(finalOut),
      estimated: !outTokens,
      providerId: catalogEntry.providerId,
    };
  }

  const payload = (await resp.json().catch(() => ({}))) as {
    choices?: {
      message?: { content?: string };
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };
  const msgObj = payload.choices?.[0]?.message;
  const text = String(msgObj?.content || '').trim();
  if (text && onDelta) {
    onDelta(text);
  }
  return {
    text,
    resolvedModel: payload.model || targetUpstreamModel,
    inputTokens:
      Number(payload.usage?.prompt_tokens) || estimateTextTokens(promptTotalText),
    outputTokens:
      Number(payload.usage?.completion_tokens) || estimateTextTokens(text),
    estimated: !payload.usage?.completion_tokens,
    providerId: catalogEntry.providerId,
  };
}

// ---------- Automatic AI Discovery Engine Runner ----------
export async function runLiveModelDiscovery(params?: {
  providerIds?: string[];
  actorUid?: string;
  actorEmail?: string;
}): Promise<{
  logs: DiscoveryRunLog[];
  newQueueCount: number;
  totalQueueCount: number;
}> {
  const providers = getAllPlatformProviders().filter((p) => {
    if (!p.enabled || !p.supportsDiscovery) return false;
    if (params?.providerIds && params.providerIds.length > 0) {
      return params.providerIds.includes(p.id);
    }
    return true;
  });

  const existingCatalog = getServerUnifiedCatalog();
  const runLogs: DiscoveryRunLog[] = [];
  let newCandidatesAdded = 0;

  for (const prov of providers) {
    const nowMs = Date.now();
    const secretVal = String(process.env[prov.secretEnvName] || '').trim();
    const hasSecret = hasConfiguredEnvSecret(prov.secretEnvName);

    // OpenRouter public models list works even without key; others require configured env key
    if (!hasSecret && prov.id !== 'openrouter') {
      const skippedLog: DiscoveryRunLog = {
        id: `disc_${prov.id}_${nowMs}`,
        timestamp: nowMs,
        providerId: prov.id,
        scannedCount: 0,
        newCandidatesCount: 0,
        removedCount: 0,
        status: 'skipped',
        message: `${prov.name}: ${prov.secretEnvName} not configured`,
      };
      runLogs.push(skippedLog);
      continue;
    }

    try {
      let candidates: DiscoveredModelCandidate[] = [];
      if (prov.id === 'freellm') {
        const freeRes = await syncFreeLlmModels({ force: true });
        if (!freeRes.ok) {
          throw new Error(freeRes.error || 'FreeLLM /v1/models sync failed');
        }
        runLogs.push({
          id: `disc_freellm_${nowMs}`,
          timestamp: nowMs,
          providerId: 'freellm',
          scannedCount: freeRes.syncedCount,
          newCandidatesCount: freeRes.addedCount,
          removedCount: freeRes.removedCount,
          status: 'ok',
          message: `FreeLLM: ${freeRes.syncedCount} model otomatik olarak yayına alındı.`,
        });
        continue;
      } else if (prov.id === 'google') {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
            secretVal
          )}`,
          { signal: AbortSignal.timeout(10000) }
        );
        if (!resp.ok) throw new Error(`Gemini models HTTP ${resp.status}`);
        const json = await resp.json();
        candidates = normalizeGoogleGeminiModelsPayload(json, nowMs);
      } else if (prov.id === 'openrouter') {
        const resp = await fetch('https://openrouter.ai/api/v1/models', {
          signal: AbortSignal.timeout(12000),
          headers: hasSecret
            ? { Authorization: `Bearer ${secretVal}` }
            : undefined,
        });
        if (!resp.ok) throw new Error(`OpenRouter models HTTP ${resp.status}`);
        const json = await resp.json();
        candidates = normalizeOpenRouterModelsPayload(json, nowMs);
      } else if (prov.modelsEndpoint) {
        const ssrf = validateCustomProviderUrl(prov.modelsEndpoint);
        if (!ssrf.valid) {
          throw new Error(`Blocked discovery endpoint: ${ssrf.reason}`);
        }
        const headers: Record<string, string> = {};
        if (prov.adapter === 'anthropic-compatible') {
          headers['x-api-key'] = secretVal;
          headers['anthropic-version'] = '2023-06-01';
        } else {
          headers['Authorization'] = `Bearer ${secretVal}`;
        }
        const resp = await fetch(ssrf.normalizedUrl!, {
          signal: AbortSignal.timeout(10000),
          headers,
        });
        if (!resp.ok) throw new Error(`${prov.name} models HTTP ${resp.status}`);
        const json = await resp.json();
        const defaultPricing: ModelPricingTierStatus =
          prov.id === 'groq' ||
          prov.id === 'cerebras' ||
          prov.id === 'nvidia' ||
          prov.id === 'sambanova' ||
          prov.id === 'mistral' ||
          prov.id === 'cohere' ||
          prov.id === 'huggingface'
            ? 'FREE_TIER'
            : 'REQUIRES_CREDITS';
        candidates = normalizeOpenAiCompatibleModelsPayload(
          {
            providerId: prov.id,
            providerLabel: prov.name,
            defaultPricingStatus: defaultPricing,
            defaultPricingDetail: `${prov.name} discovered endpoint`,
            logoKey: prov.logoKey,
            payload: json,
          },
          nowMs
        );
      }

      const diff = diffDiscoveredCandidates({
        providerId: prov.id,
        fetchedCandidates: candidates,
        existingCatalog,
        existingQueue: platformState.discoveryQueue,
        nowMs,
      });

      if (diff.newCandidates.length > 0) {
        // Keep bounded discovery queue prioritizing zero-cost models first
        const sortedNew = [...diff.newCandidates].sort(
          (a, b) =>
            Number(b.pricingStatus === 'FREE' || b.pricingStatus === 'FREE_TIER') -
            Number(a.pricingStatus === 'FREE' || a.pricingStatus === 'FREE_TIER')
        );
        platformState.discoveryQueue = [
          ...sortedNew.slice(0, 80),
          ...platformState.discoveryQueue,
        ].slice(0, 250);
        newCandidatesAdded += diff.newCandidates.length;
      }

      if (diff.removedModelIds.length > 0) {
        const disabledSet = new Set(platformState.disabledModelIds);
        diff.removedModelIds.forEach((id) => disabledSet.add(id));
        platformState.disabledModelIds = Array.from(disabledSet);
      }

      runLogs.push(diff.logEntry);
    } catch (err) {
      runLogs.push({
        id: `disc_${prov.id}_${nowMs}`,
        timestamp: nowMs,
        providerId: prov.id,
        scannedCount: 0,
        newCandidatesCount: 0,
        removedCount: 0,
        status: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  platformState.lastDiscoveryAt = Date.now();
  platformState.discoveryLogs = [...runLogs, ...platformState.discoveryLogs].slice(
    0,
    80
  );
  if (params?.actorUid) {
    appendAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail || BOOTSTRAPPED_ADMIN_EMAIL,
      action: 'DISCOVERY_REFRESH',
      target: 'ai_discovery',
      detail: `Scanned ${runLogs.length} providers · ${newCandidatesAdded} new candidates queued`,
    });
  } else {
    persistPlatformState();
  }

  return {
    logs: runLogs,
    newQueueCount: newCandidatesAdded,
    totalQueueCount: platformState.discoveryQueue.filter(
      (q) => q.status === 'pending'
    ).length,
  };
}

// ---------- Automatic FreeLLM /v1/models Auto-Publish Sync & Image Adapter ----------
const FREE_LLM_SYNC_TTL_MS = 5 * 60 * 1000;
const FREE_LLM_FORCE_COOLDOWN_MS = 5000;
let lastFreeLlmSyncAt = 0;
let activeFreeLlmSyncPromise: Promise<{
  ok: boolean;
  configured: boolean;
  syncedCount: number;
  addedCount: number;
  removedCount: number;
  lastSyncAt: number | null;
  error?: string;
}> | null = null;

export function getFreeLlmStatusSnapshot() {
  const hasKey = hasConfiguredEnvSecret('FREELLM_API_KEY');
  const hasUrl = hasConfiguredEnvSecret('FREELLM_BASE_URL');
  const urlCheck = hasUrl
    ? normalizeOpenAiBaseUrls(String(process.env.FREELLM_BASE_URL || ''))
    : { valid: false, reason: 'FREELLM_BASE_URL is not configured.' };
  const activeCount = platformState.customModels.filter(
    (m) => m.providerId === 'freellm' && m.enabled !== false
  ).length;
  return {
    configured: hasKey && hasUrl && urlCheck.valid,
    hasApiKey: hasKey,
    hasBaseUrl: hasUrl,
    urlValid: urlCheck.valid,
    urlError: urlCheck.valid ? undefined : urlCheck.reason,
    syncedCount: activeCount,
    lastSyncAt: lastFreeLlmSyncAt || null,
  };
}

export async function syncFreeLlmModels(params?: {
  force?: boolean;
}): Promise<{
  ok: boolean;
  configured: boolean;
  syncedCount: number;
  addedCount: number;
  removedCount: number;
  lastSyncAt: number | null;
  error?: string;
}> {
  const snapshot = getFreeLlmStatusSnapshot();
  if (!snapshot.configured) {
    return {
      ok: false,
      configured: false,
      syncedCount: 0,
      addedCount: 0,
      removedCount: 0,
      lastSyncAt: lastFreeLlmSyncAt || null,
      error: !snapshot.hasApiKey
        ? 'FREELLM_API_KEY sunucu Secrets alanında yapılandırılmamış.'
        : snapshot.urlError || 'FREELLM_BASE_URL sunucu Secrets alanında yapılandırılmamış.',
    };
  }

  const now = Date.now();
  const ageMs = now - lastFreeLlmSyncAt;
  if (
    !params?.force &&
    lastFreeLlmSyncAt > 0 &&
    ageMs < FREE_LLM_SYNC_TTL_MS &&
    snapshot.syncedCount > 0
  ) {
    return {
      ok: true,
      configured: true,
      syncedCount: snapshot.syncedCount,
      addedCount: 0,
      removedCount: 0,
      lastSyncAt: lastFreeLlmSyncAt,
    };
  }

  if (params?.force && lastFreeLlmSyncAt > 0 && ageMs < FREE_LLM_FORCE_COOLDOWN_MS) {
    return {
      ok: true,
      configured: true,
      syncedCount: snapshot.syncedCount,
      addedCount: 0,
      removedCount: 0,
      lastSyncAt: lastFreeLlmSyncAt,
    };
  }

  if (activeFreeLlmSyncPromise) {
    return activeFreeLlmSyncPromise;
  }

  activeFreeLlmSyncPromise = (async () => {
    try {
      const secretKey = String(process.env.FREELLM_API_KEY || '').trim();
      const urls = normalizeOpenAiBaseUrls(String(process.env.FREELLM_BASE_URL || ''));
      if (!urls.valid || !urls.modelsEndpoint) {
        throw new Error(urls.reason || 'Invalid FREELLM_BASE_URL.');
      }

      const resp = await fetch(urls.modelsEndpoint, {
        method: 'GET',
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(
          `FreeLLM /v1/models HTTP ${resp.status}${
            errText ? `: ${errText.slice(0, 140)}` : ''
          }`
        );
      }

      const json = (await resp.json()) as Parameters<
        typeof normalizeFreeLlmModelsPayload
      >[0];
      const candidates = normalizeFreeLlmModelsPayload(json, Date.now());
      const disabledSet = new Set(platformState.disabledModelIds);

      const previousIds = new Set(
        platformState.customModels
          .filter((m) => m.providerId === 'freellm')
          .map((m) => m.id)
      );

      const nextEntries: CatalogModelEntry[] = candidates.map((cand) => {
        const promoted = promoteCandidateToCatalogEntry(
          cand,
          'FreeLLM API',
          'openai-compatible'
        );
        return {
          ...promoted,
          pricingStatus: 'FREE',
          pricingNote: 'FreeLLM API · Ücretsiz Açık Erişim',
          enabled: !disabledSet.has(promoted.id),
          isDiscovered: true,
          zeroCostAllowed: true,
        };
      });

      const nextIds = new Set(nextEntries.map((e) => e.id));
      const addedCount = nextEntries.filter((e) => !previousIds.has(e.id)).length;
      const removedCount = Array.from(previousIds).filter(
        (id) => !nextIds.has(id)
      ).length;

      const nonFreeLlmModels = platformState.customModels.filter(
        (m) => m.providerId !== 'freellm'
      );
      platformState.customModels = [...nextEntries, ...nonFreeLlmModels];
      lastFreeLlmSyncAt = Date.now();
      platformState.lastDiscoveryAt = lastFreeLlmSyncAt;
      platformState.discoveryLogs = [
        {
          id: `disc_freellm_${lastFreeLlmSyncAt}`,
          timestamp: lastFreeLlmSyncAt,
          providerId: 'freellm',
          scannedCount: nextEntries.length,
          newCandidatesCount: addedCount,
          removedCount,
          status: 'ok' as const,
          message: `FreeLLM /v1/models senkronize edildi · ${nextEntries.length} aktif model (${addedCount} yeni, ${removedCount} kaldırıldı)`,
        },
        ...platformState.discoveryLogs,
      ].slice(0, 80);
      persistPlatformState();

      return {
        ok: true,
        configured: true,
        syncedCount: nextEntries.length,
        addedCount,
        removedCount,
        lastSyncAt: lastFreeLlmSyncAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errNow = Date.now();
      platformState.discoveryLogs = [
        {
          id: `disc_freellm_${errNow}`,
          timestamp: errNow,
          providerId: 'freellm',
          scannedCount: 0,
          newCandidatesCount: 0,
          removedCount: 0,
          status: 'error' as const,
          message: `FreeLLM /v1/models hatası: ${msg}`,
        },
        ...platformState.discoveryLogs,
      ].slice(0, 80);
      return {
        ok: false,
        configured: true,
        syncedCount: getFreeLlmStatusSnapshot().syncedCount,
        addedCount: 0,
        removedCount: 0,
        lastSyncAt: lastFreeLlmSyncAt || null,
        error: msg,
      };
    } finally {
      activeFreeLlmSyncPromise = null;
    }
  })();

  return activeFreeLlmSyncPromise;
}

export async function ensureFreeLlmFreshSync(): Promise<void> {
  const snap = getFreeLlmStatusSnapshot();
  if (!snap.configured) return;
  if (
    lastFreeLlmSyncAt === 0 ||
    Date.now() - lastFreeLlmSyncAt >= FREE_LLM_SYNC_TTL_MS
  ) {
    await syncFreeLlmModels({ force: false });
  }
}

export async function executeFreeLlmImageGeneration(params: {
  modelId: string;
  prompt: string;
  aspectRatio?: string;
}): Promise<{
  imageUrl: string;
  resolvedModel: string;
  caption?: string;
}> {
  const catalog = getServerUnifiedCatalog();
  const entry = catalog.find(
    (m) => m.id === params.modelId && m.providerId === 'freellm'
  );
  if (!entry) {
    throw new Error(`FreeLLM modeli bulunamadı: ${params.modelId}`);
  }
  const secretKey = String(process.env.FREELLM_API_KEY || '').trim();
  const urls = normalizeOpenAiBaseUrls(String(process.env.FREELLM_BASE_URL || ''));
  if (!secretKey || !urls.valid || !urls.imagesGenerationsEndpoint || !urls.chatCompletionsEndpoint) {
    throw new Error('FreeLLM API Secrets sunucuda yapılandırılmamış.');
  }

  const sizeMap: Record<string, string> = {
    '1:1': '1024x1024',
    '16:9': '1792x1024',
    '9:16': '1024x1792',
    '4:3': '1024x1024',
    '3:4': '1024x1024',
  };
  const size = sizeMap[params.aspectRatio || '1:1'] || '1024x1024';

  // 1. Try OpenAI-compatible /v1/images/generations first
  const imgResp = await fetch(urls.imagesGenerationsEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secretKey}`,
    },
    body: JSON.stringify({
      model: entry.upstreamModelId,
      prompt: params.prompt,
      n: 1,
      size,
      response_format: 'b64_json',
    }),
  });

  if (imgResp.ok) {
    const json = (await imgResp.json().catch(() => ({}))) as {
      data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
    };
    const first = json.data?.[0];
    if (first?.b64_json) {
      incrementPlatformUsageStats({
        providerId: 'freellm',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: first.b64_json.startsWith('data:')
          ? first.b64_json
          : `data:image/png;base64,${first.b64_json}`,
        resolvedModel: entry.upstreamModelId,
        caption: first.revised_prompt,
      };
    }
    if (first?.url && /^https:\/\//i.test(first.url)) {
      incrementPlatformUsageStats({
        providerId: 'freellm',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: first.url,
        resolvedModel: entry.upstreamModelId,
        caption: first.revised_prompt,
      };
    }
  }

  // 2. Fallback to multimodal /v1/chat/completions if gateway emits images inside chat response
  const chatResp = await fetch(urls.chatCompletionsEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secretKey}`,
    },
    body: JSON.stringify({
      model: entry.upstreamModelId,
      stream: false,
      messages: [
        {
          role: 'user',
          content: params.prompt,
        },
      ],
    }),
  });

  if (!chatResp.ok) {
    const errJson = (await chatResp.json().catch(() => ({}))) as {
      error?: { message?: string };
      message?: string;
    };
    throw new Error(
      errJson?.error?.message ||
        errJson?.message ||
        `FreeLLM görsel üretimi başarısız oldu (HTTP ${chatResp.status})`
    );
  }

  const chatJson = (await chatResp.json().catch(() => ({}))) as {
    model?: string;
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; image_url?: { url?: string }; text?: string }>;
        images?: Array<{ image_url?: { url?: string }; url?: string }>;
      };
    }>;
  };
  const msgObj = chatJson.choices?.[0]?.message;
  const arrayImage = msgObj?.images?.[0]?.image_url?.url || msgObj?.images?.[0]?.url;
  if (arrayImage && (/^data:image\//i.test(arrayImage) || /^https:\/\//i.test(arrayImage))) {
    incrementPlatformUsageStats({
      providerId: 'freellm',
      inputTokens: estimateTextTokens(params.prompt),
      outputTokens: 256,
    });
    return {
      imageUrl: arrayImage,
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }

  if (Array.isArray(msgObj?.content)) {
    const imgPart = msgObj.content.find((c) => c.type === 'image_url' && c.image_url?.url);
    if (imgPart?.image_url?.url) {
      incrementPlatformUsageStats({
        providerId: 'freellm',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: imgPart.image_url.url,
        resolvedModel: chatJson.model || entry.upstreamModelId,
      };
    }
  }

  const rawText = typeof msgObj?.content === 'string' ? msgObj.content : '';
  const dataUriMatch = rawText.match(/data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/);
  if (dataUriMatch) {
    return {
      imageUrl: dataUriMatch[0],
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }
  const mdImgMatch = rawText.match(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/);
  if (mdImgMatch?.[1]) {
    return {
      imageUrl: mdImgMatch[1],
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }

  throw new Error(
    `${entry.name} görsel verisi döndürmedi. Görsel üretimi destekleyen bir model seçtiğinizden emin olun.`
  );
}

// ---------- Automatic UnoRouter /v1/models Sync, Live Probe Verification & Image Adapter ----------
const UNOROUTER_VERIFY_CACHE_FILE = '/tmp/theo_unorouter_verify_cache.json';
const UNOROUTER_SYNC_TTL_MS = 30 * 60 * 1000;
const UNOROUTER_FORCE_COOLDOWN_MS = 5000;

export interface UnoRouterFailedModelEntry {
  id: string;
  upstreamModelId: string;
  reason: string;
  httpStatus?: number;
}

export interface UnoRouterVerificationSummary {
  ok: boolean;
  configured: boolean;
  verifying: boolean;
  totalDiscovered: number;
  verifiedCount: number;
  failedCount: number;
  lastVerifiedAt: number | null;
  failedModels: UnoRouterFailedModelEntry[];
  error?: string;
}

let unoRouterLastVerifiedAt = 0;
let unoRouterTotalDiscovered = 0;
let unoRouterFailedModels: UnoRouterFailedModelEntry[] = [];
let unoRouterLastError: string | undefined;
let activeUnoRouterSyncPromise: Promise<UnoRouterVerificationSummary> | null = null;

// Hydrate verification metadata cache on startup (zero secrets stored)
try {
  if (fs.existsSync(UNOROUTER_VERIFY_CACHE_FILE)) {
    const rawCache = JSON.parse(
      fs.readFileSync(UNOROUTER_VERIFY_CACHE_FILE, 'utf-8')
    ) as {
      lastVerifiedAt?: number;
      totalDiscovered?: number;
      failedModels?: UnoRouterFailedModelEntry[];
    };
    if (typeof rawCache.lastVerifiedAt === 'number') {
      unoRouterLastVerifiedAt = rawCache.lastVerifiedAt;
    }
    if (typeof rawCache.totalDiscovered === 'number') {
      unoRouterTotalDiscovered = rawCache.totalDiscovered;
    }
    if (Array.isArray(rawCache.failedModels)) {
      unoRouterFailedModels = rawCache.failedModels.slice(0, 300);
    }
  }
} catch {
  // ignore corrupted cache
}

let unoRouterLastAttemptAt = 0;

export function getUnoRouterStatusSnapshot(): UnoRouterVerificationSummary {
  const configured = hasUnoRouterConfigured();
  const activeVerifiedCount = platformState.customModels.filter(
    (m) => m.providerId === 'unorouter' && m.enabled !== false && m.executable === true
  ).length;
  return {
    ok: configured && liveVerificationState.unorouter.verified && activeVerifiedCount > 0,
    configured,
    verifying: Boolean(activeUnoRouterSyncPromise),
    totalDiscovered: unoRouterTotalDiscovered,
    verifiedCount: activeVerifiedCount,
    failedCount: unoRouterFailedModels.length,
    lastVerifiedAt: unoRouterLastVerifiedAt || null,
    failedModels: unoRouterFailedModels.slice(0, 100),
    ...(unoRouterLastError ? { error: unoRouterLastError } : {}),
  };
}

export async function probeSingleUnoRouterModel(params: {
  candidate: DiscoveredModelCandidate & { brandCategory: string };
  apiKey: string;
  chatEndpoint: string;
  imagesEndpoint: string;
  embeddingsEndpoint: string;
}): Promise<{ passed: boolean; reason?: string; httpStatus?: number; latencyMs: number }> {
  const { candidate, apiKey, chatEndpoint, imagesEndpoint, embeddingsEndpoint } = params;
  const startedAt = Date.now();
  const rawId = candidate.upstreamModelId;
  const lower = rawId.toLowerCase();
  const caps = candidate.capabilities;

  const isPureEmbedding = caps.includes('Embedding') && !caps.includes('Text');
  const isPureAudio = caps.includes('Audio') && !caps.includes('Text');
  const isPureImage = caps.includes('Image') && !caps.includes('Text');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
    'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
    'X-Title': 'Theo AI',
  };

  if (isPureEmbedding) {
    try {
      const resp = await fetch(embeddingsEndpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: authHeaders,
        body: JSON.stringify({ model: rawId, input: 'hello' }),
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        return {
          passed: false,
          httpStatus: resp.status,
          reason: `Embeddings HTTP ${resp.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`,
          latencyMs: Date.now() - startedAt,
        };
      }
      const json = (await resp.json().catch(() => ({}))) as { data?: unknown[]; error?: { message?: string } };
      if (json.error || !Array.isArray(json.data) || json.data.length === 0) {
        return {
          passed: false,
          httpStatus: resp.status,
          reason: json.error?.message || 'Embedding yanıtı boş döndü.',
          latencyMs: Date.now() - startedAt,
        };
      }
      return { passed: true, httpStatus: resp.status, latencyMs: Date.now() - startedAt };
    } catch (err) {
      return {
        passed: false,
        reason: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  if (isPureAudio) {
    return {
      passed: false,
      reason: 'Salt ses/transkripsiyon uç noktası sohbet doğrulamasının dışında bırakıldı.',
      latencyMs: Date.now() - startedAt,
    };
  }

  if (isPureImage) {
    try {
      const imgResp = await fetch(imagesEndpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: authHeaders,
        body: JSON.stringify({
          model: rawId,
          prompt: 'minimalist geometric circle on clean neutral background',
          n: 1,
          size: '1024x1024',
        }),
      });
      if (imgResp.ok) {
        const imgJson = (await imgResp.json().catch(() => ({}))) as {
          data?: Array<{ url?: string; b64_json?: string }>;
          error?: { message?: string };
        };
        if (!imgJson.error && Array.isArray(imgJson.data) && imgJson.data.length > 0) {
          return { passed: true, httpStatus: imgResp.status, latencyMs: Date.now() - startedAt };
        }
      }
    } catch {
      // fallback to chat completions probe below
    }
  }

  const runChatProbe = async (useCompletionTokens: boolean) => {
    const body: Record<string, unknown> = {
      model: rawId,
      messages: [{ role: 'user', content: 'Reply with OK' }],
      stream: false,
      ...(useCompletionTokens
        ? { max_completion_tokens: 16 }
        : { max_tokens: 16, temperature: 0 }),
    };

    const resp = await fetch(chatEndpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: authHeaders,
      body: JSON.stringify(body),
    });

    const json = (await resp.json().catch(() => ({}))) as {
      choices?: Array<{
        message?: { content?: unknown; reasoning_content?: unknown };
        text?: string;
        finish_reason?: string;
      }>;
      error?: { message?: string } | string;
    };
    return { resp, json };
  };

  try {
    const preferCompletionTokens =
      /^(openai\/)?(o1|o3|o4)\b/i.test(lower) || /^(openai\/)?gpt-5/i.test(lower);
    let { resp, json } = await runChatProbe(preferCompletionTokens);

    // Retry once on transient HTTP 429
    if (resp.status === 429) {
      await new Promise((r) => setTimeout(r, 1200));
      ({ resp, json } = await runChatProbe(preferCompletionTokens));
    }

    // Retry once with max_completion_tokens if HTTP 400 rejects max_tokens/temperature
    if (!resp.ok && resp.status === 400 && !preferCompletionTokens) {
      const errStr = JSON.stringify(json || {});
      if (/max_completion_tokens|temperature|unsupported_parameter/i.test(errStr)) {
        ({ resp, json } = await runChatProbe(true));
      }
    }

    if (!resp.ok) {
      const errMsg =
        typeof json?.error === 'string'
          ? json.error
          : json?.error?.message || `HTTP ${resp.status}`;
      return {
        passed: false,
        httpStatus: resp.status,
        reason: errMsg.slice(0, 160),
        latencyMs: Date.now() - startedAt,
      };
    }

    if (json?.error) {
      const errMsg =
        typeof json.error === 'string'
          ? json.error
          : json.error.message || 'Upstream JSON error';
      return {
        passed: false,
        httpStatus: resp.status,
        reason: errMsg.slice(0, 160),
        latencyMs: Date.now() - startedAt,
      };
    }

    const firstChoice = Array.isArray(json?.choices) ? json.choices[0] : undefined;
    const hasPayload = Boolean(
      firstChoice &&
        (firstChoice.message?.content !== undefined ||
          firstChoice.message?.reasoning_content !== undefined ||
          firstChoice.text !== undefined ||
          firstChoice.finish_reason)
    );
    if (!hasPayload) {
      return {
        passed: false,
        httpStatus: resp.status,
        reason: 'Model yanıt choices dizisi döndürmedi.',
        latencyMs: Date.now() - startedAt,
      };
    }

    return { passed: true, httpStatus: resp.status, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return {
      passed: false,
      reason: err instanceof Error ? err.message.slice(0, 160) : String(err),
      latencyMs: Date.now() - startedAt,
    };
  }
}

export async function syncAndVerifyUnoRouterModels(params?: {
  force?: boolean;
  probeAll?: boolean;
}): Promise<UnoRouterVerificationSummary> {
  const apiKey = getUnoRouterApiKey();
  const urls = getUnoRouterBaseUrls();
  if (!apiKey || !urls.valid || !urls.modelsEndpoint || !urls.chatCompletionsEndpoint || !urls.imagesGenerationsEndpoint || !urls.embeddingsEndpoint) {
    return {
      ok: false,
      configured: false,
      verifying: false,
      totalDiscovered: 0,
      verifiedCount: 0,
      failedCount: 0,
      lastVerifiedAt: unoRouterLastVerifiedAt || null,
      failedModels: [],
      error: 'UnoRouter API anahtarı sunucu Secrets alanında tanımlı değil.',
    };
  }

  const now = Date.now();
  const ageMs = now - unoRouterLastVerifiedAt;
  const activeUnoModels = platformState.customModels.filter(
    (m) => m.providerId === 'unorouter' && m.enabled !== false
  );

  if (
    !params?.force &&
    unoRouterLastVerifiedAt > 0 &&
    ageMs < UNOROUTER_SYNC_TTL_MS &&
    activeUnoModels.length > 0
  ) {
    return getUnoRouterStatusSnapshot();
  }

  if (params?.force && unoRouterLastVerifiedAt > 0 && ageMs < UNOROUTER_FORCE_COOLDOWN_MS && activeUnoModels.length > 0) {
    return getUnoRouterStatusSnapshot();
  }

  if (activeUnoRouterSyncPromise) {
    return activeUnoRouterSyncPromise;
  }

  activeUnoRouterSyncPromise = (async () => {
    try {
      const resp = await fetch(urls.modelsEndpoint!, {
        method: 'GET',
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
          'X-Title': 'Theo AI',
        },
      });
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(
          `UnoRouter /v1/models HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ''}`
        );
      }

      const json = (await resp.json()) as Parameters<typeof normalizeUnoRouterModelsPayload>[0];
      const candidates = normalizeUnoRouterModelsPayload(json, Date.now());
      unoRouterTotalDiscovered = candidates.length;

      const probeAll = params?.probeAll !== false;
      const verifiedEntries: CatalogModelEntry[] = [];
      const failedList: UnoRouterFailedModelEntry[] = [];
      const disabledSet = new Set(platformState.disabledModelIds);

      if (probeAll && candidates.length > 0) {
        const concurrency = 8;
        let cursor = 0;

        const worker = async () => {
          while (cursor < candidates.length) {
            const idx = cursor++;
            const cand = candidates[idx];
            const probe = await probeSingleUnoRouterModel({
              candidate: cand,
              apiKey,
              chatEndpoint: urls.chatCompletionsEndpoint!,
              imagesEndpoint: urls.imagesGenerationsEndpoint!,
              embeddingsEndpoint: urls.embeddingsEndpoint!,
            });

            const promoted = promoteCandidateToCatalogEntry(
              cand,
              cand.brandCategory,
              'openai-compatible'
            );

            if (probe.passed) {
              verifiedEntries.push({
                ...promoted,
                providerId: 'unorouter',
                providerLabel: cand.brandCategory,
                category: cand.brandCategory,
                pricingStatus: 'FREE',
                pricingNote: `UnoRouter Canlı Doğrulandı (${probe.latencyMs} ms)`,
                enabled: !disabledSet.has(promoted.id),
                isDiscovered: true,
                zeroCostAllowed: true,
                executable: true,
              });
            } else {
              failedList.push({
                id: cand.id,
                upstreamModelId: cand.upstreamModelId,
                reason: probe.reason || 'Doğrulama başarısız',
                ...(probe.httpStatus ? { httpStatus: probe.httpStatus } : {}),
              });
              // Keep in catalog so user sees the model exists in their UnoRouter API, marked with exact verification status
              verifiedEntries.push({
                ...promoted,
                providerId: 'unorouter',
                providerLabel: cand.brandCategory,
                category: cand.brandCategory,
                pricingStatus: 'FREE',
                pricingNote: probe.reason ? probe.reason.slice(0, 100) : 'Doğrulama bekleniyor',
                enabled: !disabledSet.has(promoted.id),
                isDiscovered: true,
                zeroCostAllowed: true,
                executable: false,
              });
            }
          }
        };

        await Promise.all(
          Array.from({ length: Math.min(concurrency, candidates.length) }, () => worker())
        );
      } else {
        for (const cand of candidates) {
          const promoted = promoteCandidateToCatalogEntry(
            cand,
            cand.brandCategory,
            'openai-compatible'
          );
          verifiedEntries.push({
            ...promoted,
            providerId: 'unorouter',
            providerLabel: cand.brandCategory,
            category: cand.brandCategory,
            pricingStatus: 'FREE',
            pricingNote: 'UnoRouter · Aktif Model',
            enabled: !disabledSet.has(promoted.id),
            isDiscovered: true,
            zeroCostAllowed: true,
            executable: true,
          });
        }
      }

      // Preserve candidate discovery order deterministically
      const orderIdx = new Map(candidates.map((c, idx) => [c.id, idx]));
      verifiedEntries.sort(
        (a, b) => (orderIdx.get(a.id) ?? 9999) - (orderIdx.get(b.id) ?? 9999)
      );

      const verifiedActiveCount = verifiedEntries.filter((m) => m.executable).length;
      const otherCustom = platformState.customModels.filter(
        (m) => m.providerId !== 'unorouter'
      );
      platformState.customModels = [...verifiedEntries, ...otherCustom];
      unoRouterLastVerifiedAt = Date.now();
      unoRouterLastAttemptAt = unoRouterLastVerifiedAt;
      unoRouterFailedModels = failedList;
      unoRouterLastError = undefined;
      liveVerificationState.unorouter = {
        configured: true,
        verified: verifiedActiveCount > 0,
        lastCheckedAt: unoRouterLastVerifiedAt,
        ...(verifiedActiveCount === 0
          ? { error: 'UnoRouter üzerinde doğrulanabilir aktif model bulunamadı.' }
          : {}),
      };
      platformState.lastDiscoveryAt = unoRouterLastVerifiedAt;
      platformState.discoveryLogs = [
        {
          id: `disc_unorouter_${unoRouterLastVerifiedAt}`,
          timestamp: unoRouterLastVerifiedAt,
          providerId: 'unorouter',
          scannedCount: candidates.length,
          newCandidatesCount: verifiedActiveCount,
          removedCount: failedList.length,
          status: verifiedActiveCount > 0 ? ('ok' as const) : ('error' as const),
          message: `UnoRouter canlı model testi tamamlandı: ${verifiedActiveCount} aktif doğrulandı, ${failedList.length} başarısız/yetkisiz.`,
        },
        ...platformState.discoveryLogs,
      ].slice(0, 80);
      persistPlatformState();

      try {
        fs.writeFileSync(
          UNOROUTER_VERIFY_CACHE_FILE,
          JSON.stringify({
            lastVerifiedAt: unoRouterLastVerifiedAt,
            totalDiscovered: unoRouterTotalDiscovered,
            failedModels: failedList.slice(0, 300),
          }),
          'utf-8'
        );
      } catch {
        // ignore cache write failure
      }

      return getUnoRouterStatusSnapshot();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      unoRouterLastError = msg;
      unoRouterLastAttemptAt = Date.now();
      // Remove stale UnoRouter models so invalid/401 credentials never expose fake models
      platformState.customModels = platformState.customModels.filter(
        (m) => m.providerId !== 'unorouter'
      );
      liveVerificationState.unorouter = {
        configured: true,
        verified: false,
        lastCheckedAt: unoRouterLastAttemptAt,
        error: msg,
      };
      persistPlatformState();
      return {
        ok: false,
        configured: true,
        verifying: false,
        totalDiscovered: 0,
        verifiedCount: 0,
        failedCount: 0,
        lastVerifiedAt: unoRouterLastVerifiedAt || null,
        failedModels: [],
        error: msg,
      };
    } finally {
      activeUnoRouterSyncPromise = null;
    }
  })();

  return activeUnoRouterSyncPromise;
}

export async function ensureUnoRouterFreshSync(): Promise<void> {
  if (!hasUnoRouterConfigured()) {
    liveVerificationState.unorouter = {
      configured: false,
      verified: false,
      lastCheckedAt: Date.now(),
    };
    return;
  }
  const activeVerifiedCount = platformState.customModels.filter(
    (m) => m.providerId === 'unorouter' && m.enabled !== false && m.executable === true
  ).length;
  const recentAttempt =
    unoRouterLastAttemptAt > 0 && Date.now() - unoRouterLastAttemptAt < 180_000;
  if (recentAttempt) return;
  if (
    activeVerifiedCount === 0 ||
    unoRouterLastVerifiedAt === 0 ||
    Date.now() - unoRouterLastVerifiedAt >= UNOROUTER_SYNC_TTL_MS
  ) {
    await syncAndVerifyUnoRouterModels({ force: false, probeAll: true });
  }
}

// ---------- Live Verification Engine Across All Configured Providers ----------
function formatFriendlyGoogleName(rawId: string, apiDisplayName?: string): string {
  if (apiDisplayName && !/^models\//i.test(apiDisplayName)) {
    return apiDisplayName.replace(/^models\//i, '').trim();
  }
  return rawId
    .split('-')
    .map((p) =>
      /^\d+(\.\d+)?$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)
    )
    .join(' ');
}

export async function verifyGoogleGeminiLive(): Promise<void> {
  const configured = hasConfiguredEnvSecret('GEMINI_API_KEY');
  const now = Date.now();
  if (!configured) {
    liveVerificationState.google = {
      configured: false,
      verified: false,
      lastCheckedAt: now,
      verifiedUpstreams: new Set(),
      probeLatencyMs: {},
      failedUpstreams: {},
      discoveredEntries: [],
      error: 'GEMINI_API_KEY sunucu Secrets alanında tanımlı değil.',
    };
    return;
  }

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  try {
    const modelsResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (!modelsResp.ok) {
      const txt = await modelsResp.text().catch(() => '');
      throw new Error(`Gemini /v1beta/models HTTP ${modelsResp.status}: ${txt.slice(0, 140)}`);
    }
    const payload = (await modelsResp.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
    };
    const listedMap = new Map<
      string,
      { displayName?: string; inputTokenLimit?: number; outputTokenLimit?: number }
    >();
    const chatCandidates: string[] = [];
    for (const m of Array.isArray(payload.models) ? payload.models : []) {
      const rawId = String(m.name || '').replace(/^models\//, '').trim();
      if (!rawId) continue;
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) continue;
      if (
        /(?:-tts$|lyria-|-image|nano-banana|antigravity-|deep-research|computer-use|transcribe|robotics)/i.test(
          rawId
        )
      ) {
        continue;
      }
      listedMap.set(rawId, {
        displayName: m.displayName,
        inputTokenLimit: m.inputTokenLimit,
        outputTokenLimit: m.outputTokenLimit,
      });
      chatCandidates.push(rawId);
    }

    for (const m of Object.values(LUXO_MODELS)) {
      if (
        (m.provider === 'google' || m.provider === 'luxo') &&
        m.sdkBackend &&
        !/(?:-tts$|lyria-|-image|nano-banana|antigravity-|deep-research|omni|transcribe)/i.test(
          m.sdkBackend
        ) &&
        !chatCandidates.includes(m.sdkBackend)
      ) {
        chatCandidates.push(m.sdkBackend);
      }
    }

    const verifiedUpstreams = new Set<string>();
    const probeLatencyMs: Record<string, number> = {};
    const failedUpstreams: Record<string, string> = {};

    const probeGeminiModel = async (upstreamId: string) => {
      const runOnce = () =>
        fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            upstreamId
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(18000),
            body: JSON.stringify({
              contents: [{ parts: [{ text: 'Sadece TAMAM yaz.' }] }],
              generationConfig: { maxOutputTokens: 512 },
            }),
          }
        );

      try {
        await new Promise((r) => setTimeout(r, 80));
        const startedAt = Date.now();
        let resp = await runOnce();
        if (resp.status === 503 || resp.status === 429) {
          await new Promise((r) => setTimeout(r, 900));
          resp = await runOnce();
        }
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          const json = (await resp.json().catch(() => ({}))) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string; thought?: boolean }> };
            }>;
          };
          const firstCand = Array.isArray(json.candidates) ? json.candidates[0] : undefined;
          const extracted = extractGeminiPartsTextAndThoughts(firstCand?.content?.parts);
          if (!extracted.text || extracted.text.trim().length === 0) {
            failedUpstreams[upstreamId] = 'Boş yanıt döndü (yalnızca iç düşünce veya boş parça)';
            return;
          }
          if (latencyMs > 17500) {
            failedUpstreams[upstreamId] = `Çok yavaş yanıt (${latencyMs} ms > 17.5s)`;
            return;
          }
          verifiedUpstreams.add(upstreamId);
          probeLatencyMs[upstreamId] = latencyMs;
          return;
        } else {
          if (/^gemini-4-/i.test(upstreamId) && (resp.status === 400 || resp.status === 404)) {
            const interStart = Date.now();
            const interResp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(
                apiKey
              )}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: AbortSignal.timeout(16000),
                body: JSON.stringify({
                  model: upstreamId,
                  input: 'Sadece TAMAM yaz.',
                  store: false,
                  stream: false,
                }),
              }
            ).catch(() => null);
            if (interResp?.ok) {
              verifiedUpstreams.add(upstreamId);
              probeLatencyMs[upstreamId] = Date.now() - interStart;
              return;
            }
          }
          const errSnippet = await resp.text().catch(() => '');
          failedUpstreams[upstreamId] = `HTTP ${resp.status}${
            errSnippet ? `: ${errSnippet.slice(0, 70)}` : ''
          }`;
        }
      } catch (err) {
        failedUpstreams[upstreamId] =
          err instanceof Error ? err.message.slice(0, 80) : String(err);
      }
    };

    const concurrency = 3;
    let cursor = 0;
    const worker = async () => {
      while (cursor < chatCandidates.length) {
        const idx = cursor++;
        await probeGeminiModel(chatCandidates[idx]);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(concurrency, chatCandidates.length) }, () => worker())
    );

    const discoveredEntries: CatalogModelEntry[] = [];
    for (const upstreamId of verifiedUpstreams) {
      const meta = listedMap.get(upstreamId);
      const cleanName = formatFriendlyGoogleName(upstreamId, meta?.displayName);
      discoveredEntries.push({
        id: `google:${upstreamId}`,
        name: cleanName,
        providerId: 'google',
        providerLabel: 'Google Gemini',
        upstreamModelId: upstreamId,
        adapter: 'gemini',
        pricingStatus: 'FREE_TIER',
        pricingNote: 'Google Gemini · Canlı Doğrulandı',
        contextLength: Number(meta?.inputTokenLimit) || 1000000,
        maxOutputTokens: Number(meta?.outputTokenLimit) || 8192,
        capabilities: ['Text', 'Streaming', 'Code', 'Vision'],
        description: `${cleanName} · Doğrulanmış canlı Google Gemini modeli.`,
        logoPath: '/logos/gemini.svg',
        accentColor: '#3b82f6',
        enabled: true,
        isDiscovered: true,
        category: 'Google Gemini',
        tier: 'free',
        executable: true,
        zeroCostAllowed: true,
        addedAt: now,
      });
    }

    liveVerificationState.google = {
      configured: true,
      verified: verifiedUpstreams.size > 0,
      lastCheckedAt: Date.now(),
      verifiedUpstreams,
      probeLatencyMs,
      failedUpstreams,
      discoveredEntries,
      ...(verifiedUpstreams.size === 0
        ? { error: 'Hiçbir Google Gemini sohbet modeli canlı testten geçemedi.' }
        : {}),
    };
  } catch (err) {
    liveVerificationState.google = {
      configured: true,
      verified: false,
      lastCheckedAt: Date.now(),
      verifiedUpstreams: new Set(),
      probeLatencyMs: {},
      failedUpstreams: {},
      discoveredEntries: [],
      error: err instanceof Error ? err.message.slice(0, 160) : String(err),
    };
  }
}

export async function verifyOpenRouterLive(): Promise<void> {
  const configured = hasConfiguredEnvSecret('OPENROUTER_API_KEY');
  const now = Date.now();
  if (!configured) {
    liveVerificationState.openrouter = {
      configured: false,
      verified: false,
      hasPaidCredits: false,
      isFreeTier: null,
      limitRemaining: null,
      dailyLimitExhausted: false,
      exhaustedUntil: 0,
      lastCheckedAt: now,
      verifiedUpstreamIds: new Set(),
      failedUpstreams: {},
      discoveredEntries: [],
      error: 'OPENROUTER_API_KEY sunucu Secrets alanında tanımlı değil.',
    };
    return;
  }

  const apiKey = String(process.env.OPENROUTER_API_KEY || '').trim();
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
    'X-Title': 'Theo AI',
  };

  try {
    const [keyResp, creditsResp] = await Promise.all([
      fetch('https://openrouter.ai/api/v1/auth/key', {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      fetch('https://openrouter.ai/api/v1/credits', {
        headers,
        signal: AbortSignal.timeout(8000),
      }).catch(() => null),
    ]);
    if (!keyResp.ok) {
      const txt = await keyResp.text().catch(() => '');
      throw new Error(`OpenRouter /auth/key HTTP ${keyResp.status}: ${txt.slice(0, 140)}`);
    }
    const keyJson = (await keyResp.json().catch(() => ({}))) as {
      data?: {
        is_free_tier?: boolean;
        limit?: number | null;
        limit_remaining?: number | null;
      };
    };
    const isFreeTier =
      typeof keyJson.data?.is_free_tier === 'boolean'
        ? keyJson.data.is_free_tier
        : null;
    const limitRemaining =
      typeof keyJson.data?.limit_remaining === 'number'
        ? keyJson.data.limit_remaining
        : null;

    let creditBalance = 0;
    if (creditsResp?.ok) {
      const crJson = (await creditsResp.json().catch(() => ({}))) as {
        data?: { total_credits?: number; total_usage?: number };
      };
      const tot = Number(crJson?.data?.total_credits || 0);
      const used = Number(crJson?.data?.total_usage || 0);
      creditBalance = Math.max(0, tot - used);
    }

    const modelsResp = await fetch('https://openrouter.ai/api/v1/models', {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!modelsResp.ok) {
      throw new Error(`OpenRouter /models HTTP ${modelsResp.status}`);
    }
    const modelsJson = (await modelsResp.json()) as Parameters<
      typeof normalizeOpenRouterModelsPayload
    >[0];
    const allOrModels = normalizeOpenRouterModelsPayload(modelsJson, now);

    let hasPaidCredits = false;
    if (creditBalance > 0.01 || isFreeTier === false) {
      try {
        const creditProbe = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            model: 'openai/gpt-4o-mini',
            messages: [{ role: 'user', content: 'OK' }],
            max_tokens: 4,
            stream: false,
          }),
        });
        if (creditProbe.ok) {
          hasPaidCredits = true;
        }
      } catch {
        hasPaidCredits = false;
      }
    }

    const freeDailyExhaustedUpfront =
      Boolean(isFreeTier === true && limitRemaining !== null && limitRemaining <= 0);

    const freeCandidates = freeDailyExhaustedUpfront
      ? []
      : allOrModels
          .filter(
            (c) =>
              (c.upstreamModelId.endsWith(':free') || c.pricingStatus === 'FREE') &&
              !/lyria-|tts|audio|image|whisper|embedding/i.test(c.upstreamModelId)
          )
          .sort((a, b) => {
            const score = (id: string) => {
              const l = id.toLowerCase();
              if (/deepseek|llama-3\.3|llama-4|qwen|mistral|gpt-oss|gemma-3|gemma-4/i.test(l)) return 0;
              return 1;
            };
            return score(a.upstreamModelId) - score(b.upstreamModelId);
          })
          .slice(0, 5);

    const paidRefSet = new Set<string>();
    if (hasPaidCredits) {
      for (const id of Object.keys(LUXO_MODELS) as Array<keyof typeof LUXO_MODELS>) {
        const spec = getModelTokenSpec(id);
        if (spec.openRouterModelId && !spec.openRouterModelId.endsWith(':free')) {
          paidRefSet.add(spec.openRouterModelId);
        }
      }
    }

    const targetsToProbe = [
      ...freeCandidates,
      ...Array.from(paidRefSet)
        .slice(0, 12)
        .map((upstreamId) => ({
          id: `openrouter:${upstreamId.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
          upstreamModelId: upstreamId,
          providerId: 'openrouter',
          providerLabel: 'OpenRouter',
          displayName: upstreamId,
          contextLength: 128000,
          maxOutputTokens: 8192,
          capabilities: ['Text', 'Streaming'],
          pricingStatus: 'PAID' as ModelPricingTierStatus,
          pricingDetail: 'OpenRouter Paid Credit Verified',
          logoKey: 'openrouter',
          discoveredAt: now,
          status: 'approved' as const,
        })),
    ];

    const verifiedUpstreamIds = new Set<string>();
    const failedUpstreams: Record<string, string> = {};
    const discoveredEntries: CatalogModelEntry[] = [];
    let quotaHitDuringProbe = freeDailyExhaustedUpfront;

    for (const cand of targetsToProbe) {
      const isFreeCand =
        cand.pricingStatus === 'FREE' || cand.upstreamModelId.endsWith(':free');
      if (isFreeCand && quotaHitDuringProbe) {
        failedUpstreams[cand.upstreamModelId] = 'Günlük ücretsiz kota limiti doldu';
        continue;
      }

      try {
        await new Promise((res) => setTimeout(res, 150));
        const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({
            model: cand.upstreamModelId,
            messages: [{ role: 'user', content: 'Sadece OK yaz.' }],
            max_tokens: 24,
            stream: false,
          }),
        });
        const rawErr = r.ok ? '' : await r.text().catch(() => '');
        let j: { choices?: unknown[]; error?: { message?: string } } = {};
        if (r.ok) {
          j = (await r.json().catch(() => ({}))) as typeof j;
        } else {
          try {
            j = JSON.parse(rawErr || '{}');
          } catch {
            j = {};
          }
        }

        const errMsg = j.error?.message || rawErr || `HTTP ${r.status}`;
        if (isFreeCand && isOpenRouterQuotaError(r.status, errMsg)) {
          quotaHitDuringProbe = true;
          failedUpstreams[cand.upstreamModelId] = errMsg.slice(0, 100);
          continue;
        }

        if (r.ok && Array.isArray(j.choices) && j.choices.length > 0 && !j.error) {
          verifiedUpstreamIds.add(cand.upstreamModelId);
          if (isFreeCand) {
            const promoted = promoteCandidateToCatalogEntry(
              cand,
              'OpenRouter (Ücretsiz)',
              'openai-compatible'
            );
            discoveredEntries.push({
              ...promoted,
              pricingStatus: 'FREE',
              pricingNote: 'OpenRouter Ücretsiz · Canlı Doğrulandı',
              category: 'OpenRouter Ücretsiz',
              executable: true,
              zeroCostAllowed: true,
            });
          }
        } else {
          failedUpstreams[cand.upstreamModelId] = errMsg.slice(0, 90);
        }
      } catch (err) {
        failedUpstreams[cand.upstreamModelId] =
          err instanceof Error ? err.message.slice(0, 80) : String(err);
      }
    }

    if (quotaHitDuringProbe) {
      for (const uid of Array.from(verifiedUpstreamIds)) {
        if (uid.endsWith(':free') || uid === 'openrouter/free') {
          verifiedUpstreamIds.delete(uid);
        }
      }
      discoveredEntries.splice(
        0,
        discoveredEntries.length,
        ...discoveredEntries.filter(
          (e) => !(e.upstreamModelId.endsWith(':free') || e.pricingStatus === 'FREE')
        )
      );
    }

    liveVerificationState.openrouter = {
      configured: true,
      verified: verifiedUpstreamIds.size > 0 || hasPaidCredits,
      hasPaidCredits,
      isFreeTier,
      limitRemaining,
      dailyLimitExhausted: quotaHitDuringProbe,
      exhaustedUntil: quotaHitDuringProbe ? Date.now() + 15 * 60 * 1000 : 0,
      lastCheckedAt: Date.now(),
      verifiedUpstreamIds,
      failedUpstreams,
      discoveredEntries,
      ...(quotaHitDuringProbe && !hasPaidCredits
        ? {
            error:
              'OpenRouter ücretsiz günlük kota limiti (free-models-per-day) dolmuş. Bakiye eklenene veya kota yenilenene kadar yalnızca Google Gemini modelleri aktif tutuluyor.',
          }
        : !hasPaidCredits && verifiedUpstreamIds.size === 0
          ? { error: 'OpenRouter anahtarında aktif bakiye veya çalışan ücretsiz model bulunamadı.' }
          : !hasPaidCredits
            ? { error: 'OpenRouter bakiyesi yok — yalnızca doğrulanan :free modeller aktif.' }
            : {}),
    };
  } catch (err) {
    liveVerificationState.openrouter = {
      configured: true,
      verified: false,
      hasPaidCredits: false,
      isFreeTier: null,
      limitRemaining: null,
      dailyLimitExhausted: false,
      exhaustedUntil: 0,
      lastCheckedAt: Date.now(),
      verifiedUpstreamIds: new Set(),
      failedUpstreams: {},
      discoveredEntries: [],
      error: err instanceof Error ? err.message.slice(0, 160) : String(err),
    };
  }
}

export async function verifyOtherConfiguredProviders(): Promise<void> {
  const providers = [...BUILTIN_PROVIDERS, ...platformState.customProviders];
  for (const prov of providers) {
    if (
      prov.id === 'google' ||
      prov.id === 'openrouter' ||
      prov.id === 'unorouter'
    ) {
      continue;
    }
    const secretVal =
      prov.id === 'xai'
        ? String(process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim()
        : prov.id === 'qwen'
          ? String(process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || '').trim()
          : String(process.env[prov.secretEnvName] || '').trim();
    const isConfigured = Boolean(
      secretVal &&
        !secretVal.startsWith('MY_') &&
        !secretVal.startsWith('YOUR_') &&
        secretVal !== 'undefined' &&
        secretVal !== 'null'
    );
    if (!isConfigured || !prov.enabled) {
      delete liveVerificationState.otherProviders[prov.id];
      continue;
    }
    if (prov.id === 'freellm') {
      const freeRes = await syncFreeLlmModels({ force: false });
      liveVerificationState.otherProviders.freellm = {
        configured: freeRes.configured,
        verified: freeRes.ok && freeRes.syncedCount > 0,
        lastCheckedAt: Date.now(),
        ...(freeRes.error ? { error: freeRes.error } : {}),
      };
      continue;
    }
    if (!prov.modelsEndpoint) {
      liveVerificationState.otherProviders[prov.id] = {
        configured: true,
        verified: true,
        lastCheckedAt: Date.now(),
      };
      continue;
    }
    try {
      const hdrs: Record<string, string> = {};
      if (prov.adapter === 'anthropic-compatible') {
        hdrs['x-api-key'] = secretVal;
        hdrs['anthropic-version'] = '2023-06-01';
      } else {
        hdrs['Authorization'] = `Bearer ${secretVal}`;
      }
      const resp = await fetch(prov.modelsEndpoint, {
        headers: hdrs,
        signal: AbortSignal.timeout(7000),
      });
      liveVerificationState.otherProviders[prov.id] = {
        configured: true,
        verified: resp.ok,
        lastCheckedAt: Date.now(),
        ...(!resp.ok ? { error: `${prov.name} HTTP ${resp.status}` } : {}),
      };
    } catch (err) {
      liveVerificationState.otherProviders[prov.id] = {
        configured: true,
        verified: false,
        lastCheckedAt: Date.now(),
        error: err instanceof Error ? err.message.slice(0, 120) : String(err),
      };
    }
  }
}

// ---------- Router Otomatik Model Senkronu (OpenRouter + Kilo + Vercel AI Gateway) ----------
// Modeller /v1/models listesinden çekilir ve kataloga otomatik eklenir.
// Ücretli modeller de eklenir; zero-cost politikası (createInitialPlatformState'te
// enabled:false) hangi modellerin çalıştırılacağını belirler — varsayılan olarak
// ücretsiz modeller çalışır, ücretli modeller "kredi gerekli" olarak görünür.

const ROUTER_SYNC_TTL_MS = 10 * 60 * 1000;
const ROUTER_SYNC_PROVIDERS = new Set(['openrouter', 'kilo', 'vercel-gateway']);
const routerSyncState: Record<
  string,
  { lastSyncAt: number; promise: Promise<unknown> | null }
> = {};

interface RouterSyncResult {
  ok: boolean;
  configured: boolean;
  syncedCount: number;
  addedCount: number;
  removedCount: number;
  lastSyncAt: number | null;
  error?: string;
}

type RouterModelRaw = {
  id?: string;
  name?: string;
  context_length?: number;
  context_window?: number;
  max_tokens?: number;
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number;
    max_tokens?: number;
  };
  pricing?: {
    prompt?: string | number;
    completion?: string | number;
    input?: string | number;
    output?: string | number;
    request?: string | number;
  };
  architecture?: { modality?: string; input_modalities?: string[] };
};

function classifyRouterModelPricing(
  providerName: string,
  modelId: string,
  model: RouterModelRaw
): { status: ModelPricingTierStatus; detail: string } {
  const pricing = model.pricing || {};
  if (modelId.endsWith(':free') || modelId.includes('-free')) {
    return { status: 'FREE', detail: `${providerName} ücretsiz (free) rota` };
  }
  const freeRouter =
    modelId === 'kilo-auto/free' ||
    modelId === 'kilo-auto/efficient' ||
    modelId.toLowerCase().includes('auto/free');
  if (freeRouter) {
    return { status: 'FREE', detail: `${providerName} ücretsiz otomatik yönlendirici` };
  }
  const prompt = Number(pricing.prompt ?? pricing.input);
  const completion = Number(pricing.completion ?? pricing.output);
  const hasPricing =
    (pricing.prompt !== undefined || pricing.input !== undefined) &&
    (pricing.completion !== undefined || pricing.output !== undefined);
  if (hasPricing && prompt === 0 && completion === 0) {
    return { status: 'FREE', detail: 'Sıfır ücretli ($0) model' };
  }
  if (hasPricing && prompt > 0) {
    return { status: 'PAID', detail: `${providerName} ücretli model (kredi gerekli)` };
  }
  if (providerName === 'Kilo Gateway' || providerName === 'Vercel AI Gateway') {
    return { status: 'FREE_TIER', detail: `${providerName} ücretsiz katman/kredi ile kullanılabilir` };
  }
  return { status: 'UNKNOWN', detail: `${providerName} modeli` };
}

function normalizeRouterModelsPayload(
  providerId: string,
  providerName: string,
  logoKey: string,
  payload: { data?: RouterModelRaw[] },
  nowMs: number
): DiscoveredModelCandidate[] {
  const list = Array.isArray(payload?.data) ? payload.data : [];
  const results: DiscoveredModelCandidate[] = [];
  for (const m of list) {
    const rawId = String(m.id || '').trim();
    if (!rawId) continue;
    if (/whisper|tts|embedding|rerank|flux|dall-e|imagetext|image-|video|audio/i.test(rawId)) {
      continue;
    }
    const modality = String(m.architecture?.modality || '').toLowerCase();
    const inputMods = Array.isArray(m.architecture?.input_modalities)
      ? m.architecture.input_modalities
      : [];
    const caps = ['Text', 'Streaming'];
    if (modality.includes('image') || inputMods.includes('image')) caps.push('Vision');
    if (/coder|code|devstral|glm-5|qwen3-30b|deepseek-coder/i.test(rawId)) caps.push('Code');
    if (/r1|reasoning|thinking|o3|o4|qwq|reasoner/i.test(rawId)) caps.push('Reasoning');
    const pricing = classifyRouterModelPricing(providerName, rawId, m);
    const logo = resolveLogoForEntity({ provider: providerId, modelId: rawId, logoKey });
    results.push({
      id: `${providerId}:${rawId.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
      upstreamModelId: rawId,
      providerId,
      providerLabel: providerName,
      displayName: `${providerName} · ${String(m.name || rawId)}`,
      contextLength:
        Number(m.context_length ?? m.context_window ?? m.top_provider?.context_length) ||
        128000,
      maxOutputTokens:
        Number(m.top_provider?.max_completion_tokens ?? m.top_provider?.max_tokens ?? m.max_tokens) ||
        8192,
      capabilities: caps,
      pricingStatus: pricing.status,
      pricingDetail: pricing.detail,
      logoKey: logo.key,
      discoveredAt: nowMs,
      status: 'approved',
    });
  }
  return results;
}

async function syncRouterProviderModels(providerId: string): Promise<RouterSyncResult> {
  const providerCfg = getAllPlatformProviders().find((p) => p.id === providerId);
  if (!providerCfg) {
    return {
      ok: false,
      configured: false,
      syncedCount: 0,
      addedCount: 0,
      removedCount: 0,
      lastSyncAt: null,
      error: `Sağlayıcı bulunamadı: ${providerId}`,
    };
  }
  const secretKey = String(process.env[providerCfg.secretEnvName] || '').trim();
  const hasSecret = hasConfiguredEnvSecret(providerCfg.secretEnvName);
  const configured = hasSecret;
  const st = (routerSyncState[providerId] ??= { lastSyncAt: 0, promise: null });
  const now = Date.now();
  if (st.lastSyncAt > 0 && now - st.lastSyncAt < ROUTER_SYNC_TTL_MS) {
    return {
      ok: true,
      configured,
      syncedCount: platformState.customModels.filter(
        (m) => m.providerId === providerId && m.enabled !== false
      ).length,
      addedCount: 0,
      removedCount: 0,
      lastSyncAt: st.lastSyncAt,
    };
  }
  if (st.promise) return st.promise as Promise<RouterSyncResult>;

  st.promise = (async (): Promise<RouterSyncResult> => {
    try {
      const ssrf = validateCustomProviderUrl(String(providerCfg.modelsEndpoint || ''));
      if (!ssrf.valid || !ssrf.normalizedUrl) {
        throw new Error(`Geçersiz modelsEndpoint: ${providerCfg.modelsEndpoint}`);
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (hasSecret) headers.Authorization = `Bearer ${secretKey}`;
      const resp = await fetch(ssrf.normalizedUrl, {
        signal: AbortSignal.timeout(15000),
        headers,
      });
      if (!resp.ok) {
        throw new Error(`${providerCfg.name} /v1/models HTTP ${resp.status}`);
      }
      const json = (await resp.json()) as { data?: RouterModelRaw[] };
      const nowMs = Date.now();
      const candidates = normalizeRouterModelsPayload(
        providerCfg.id,
        providerCfg.name,
        providerCfg.logoKey,
        json,
        nowMs
      );
      const disabledSet = new Set(platformState.disabledModelIds);
      const previousIds = new Set(
        platformState.customModels
          .filter((m) => m.providerId === providerId)
          .map((m) => m.id)
      );
      const nextEntries: CatalogModelEntry[] = candidates.map((cand) => {
        const promoted = promoteCandidateToCatalogEntry(
          cand,
          providerCfg.name,
          'openai-compatible'
        );
        return {
          ...promoted,
          enabled: !disabledSet.has(promoted.id),
          isDiscovered: true,
        };
      });
      const nextIds = new Set(nextEntries.map((e) => e.id));
      const addedCount = nextEntries.filter((e) => !previousIds.has(e.id)).length;
      const removedCount = Array.from(previousIds).filter((id) => !nextIds.has(id)).length;
      const others = platformState.customModels.filter(
        (m) => m.providerId !== providerId
      );
      platformState.customModels = [...nextEntries, ...others];
      st.lastSyncAt = Date.now();
      persistPlatformState();
      return {
        ok: true,
        configured,
        syncedCount: nextEntries.length,
        addedCount,
        removedCount,
        lastSyncAt: st.lastSyncAt,
      };
    } catch (err) {
      return {
        ok: false,
        configured,
        syncedCount: platformState.customModels.filter(
          (m) => m.providerId === providerId && m.enabled !== false
        ).length,
        addedCount: 0,
        removedCount: 0,
        lastSyncAt: st.lastSyncAt || null,
        error: err instanceof Error ? err.message.slice(0, 200) : String(err),
      };
    } finally {
      st.promise = null;
    }
  })();
  return st.promise as Promise<RouterSyncResult>;
}

export async function syncConfiguredRouterModels(): Promise<Record<string, RouterSyncResult>> {
  const ids = Array.from(ROUTER_SYNC_PROVIDERS);
  const settled = await Promise.all(ids.map((id) => syncRouterProviderModels(id)));
  return Object.fromEntries(ids.map((id, i) => [id, settled[i]]));
}

export async function verifyAllConfiguredProviders(params?: {
  force?: boolean;
}): Promise<void> {
  const ageMs = Date.now() - liveVerificationState.lastFullVerifyAt;
  if (
    !params?.force &&
    liveVerificationState.lastFullVerifyAt > 0 &&
    ageMs < LIVE_VERIFICATION_TTL_MS
  ) {
    return;
  }
  if (activeFullVerifyPromise) {
    return activeFullVerifyPromise;
  }
  activeFullVerifyPromise = (async () => {
    try {
      await Promise.all([
        verifyGoogleGeminiLive(),
        verifyOpenRouterLive(),
        hasUnoRouterConfigured()
          ? syncAndVerifyUnoRouterModels({ force: Boolean(params?.force), probeAll: true })
          : Promise.resolve(),
        verifyOtherConfiguredProviders(),
        syncConfiguredRouterModels().catch(() => undefined),
      ]);
      liveVerificationState.lastFullVerifyAt = Date.now();
    } finally {
      activeFullVerifyPromise = null;
    }
  })();
  return activeFullVerifyPromise;
}

export async function ensureProvidersVerifiedFresh(): Promise<void> {
  if (
    liveVerificationState.lastFullVerifyAt === 0 ||
    Date.now() - liveVerificationState.lastFullVerifyAt >= LIVE_VERIFICATION_TTL_MS
  ) {
    await verifyAllConfiguredProviders({ force: false });
  }
}

export async function executeUnoRouterImageGeneration(params: {
  modelId: string;
  prompt: string;
  aspectRatio?: string;
}): Promise<{
  imageUrl: string;
  resolvedModel: string;
  caption?: string;
}> {
  const catalog = getServerUnifiedCatalog();
  const entry = catalog.find(
    (m) => m.id === params.modelId && m.providerId === 'unorouter'
  );
  if (!entry) {
    throw new Error(`UnoRouter modeli bulunamadı: ${params.modelId}`);
  }
  const apiKey = getUnoRouterApiKey();
  const urls = getUnoRouterBaseUrls();
  if (!apiKey || !urls.valid || !urls.imagesGenerationsEndpoint || !urls.chatCompletionsEndpoint) {
    throw new Error('UnoRouter API sunucuda yapılandırılmamış.');
  }

  const sizeMap: Record<string, string> = {
    '1:1': '1024x1024',
    '16:9': '1792x1024',
    '9:16': '1024x1792',
    '4:3': '1024x1024',
    '3:4': '1024x1024',
  };
  const size = sizeMap[params.aspectRatio || '1:1'] || '1024x1024';

  const imgResp = await fetch(urls.imagesGenerationsEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
      'X-Title': 'Theo AI',
    },
    body: JSON.stringify({
      model: entry.upstreamModelId,
      prompt: params.prompt,
      n: 1,
      size,
      response_format: 'b64_json',
    }),
  });

  if (imgResp.ok) {
    const json = (await imgResp.json().catch(() => ({}))) as {
      data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
    };
    const first = json.data?.[0];
    if (first?.b64_json) {
      incrementPlatformUsageStats({
        providerId: 'unorouter',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: first.b64_json.startsWith('data:')
          ? first.b64_json
          : `data:image/png;base64,${first.b64_json}`,
        resolvedModel: entry.upstreamModelId,
        caption: first.revised_prompt,
      };
    }
    if (first?.url && /^https:\/\//i.test(first.url)) {
      incrementPlatformUsageStats({
        providerId: 'unorouter',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: first.url,
        resolvedModel: entry.upstreamModelId,
        caption: first.revised_prompt,
      };
    }
  }

  const chatResp = await fetch(urls.chatCompletionsEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': process.env.APP_URL || 'https://theo.ai',
      'X-Title': 'Theo AI',
    },
    body: JSON.stringify({
      model: entry.upstreamModelId,
      stream: false,
      messages: [
        {
          role: 'user',
          content: params.prompt,
        },
      ],
    }),
  });

  if (!chatResp.ok) {
    const errJson = (await chatResp.json().catch(() => ({}))) as {
      error?: { message?: string };
      message?: string;
    };
    throw new Error(
      errJson?.error?.message ||
        errJson?.message ||
        `UnoRouter görsel üretimi başarısız oldu (HTTP ${chatResp.status})`
    );
  }

  const chatJson = (await chatResp.json().catch(() => ({}))) as {
    model?: string;
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; image_url?: { url?: string }; text?: string }>;
        images?: Array<{ image_url?: { url?: string }; url?: string }>;
      };
    }>;
  };
  const msgObj = chatJson.choices?.[0]?.message;
  const arrayImage = msgObj?.images?.[0]?.image_url?.url || msgObj?.images?.[0]?.url;
  if (arrayImage && (/^data:image\//i.test(arrayImage) || /^https:\/\//i.test(arrayImage))) {
    incrementPlatformUsageStats({
      providerId: 'unorouter',
      inputTokens: estimateTextTokens(params.prompt),
      outputTokens: 256,
    });
    return {
      imageUrl: arrayImage,
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }

  if (Array.isArray(msgObj?.content)) {
    const imgPart = msgObj.content.find((c) => c.type === 'image_url' && c.image_url?.url);
    if (imgPart?.image_url?.url) {
      incrementPlatformUsageStats({
        providerId: 'unorouter',
        inputTokens: estimateTextTokens(params.prompt),
        outputTokens: 256,
      });
      return {
        imageUrl: imgPart.image_url.url,
        resolvedModel: chatJson.model || entry.upstreamModelId,
      };
    }
  }

  const rawText = typeof msgObj?.content === 'string' ? msgObj.content : '';
  const dataUriMatch = rawText.match(/data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/);
  if (dataUriMatch) {
    return {
      imageUrl: dataUriMatch[0],
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }
  const mdImgMatch = rawText.match(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/);
  if (mdImgMatch?.[1]) {
    return {
      imageUrl: mdImgMatch[1],
      resolvedModel: chatJson.model || entry.upstreamModelId,
    };
  }

  throw new Error(
    `${entry.name} görsel verisi döndürmedi. Görsel üretimi destekleyen bir UnoRouter modeli seçtiğinizden emin olun.`
  );
}

// ---------- Knowledge Base Ingestion & Vector Embeddings ----------
export async function embedTextsWithGemini(
  texts: string[],
  ai: GoogleGenAI | null
): Promise<{ vectors: (number[] | undefined)[]; mode: 'gemini-embedding-2' | 'lexical-fallback' }> {
  if (!ai || texts.length === 0) {
    return { vectors: texts.map(() => undefined), mode: 'lexical-fallback' };
  }
  const embeddingModels = ['gemini-embedding-001', 'text-embedding-004'];
  for (const modelName of embeddingModels) {
    try {
      const vectors: (number[] | undefined)[] = [];
      for (const chunk of texts.slice(0, 24)) {
        const resp = await ai.models.embedContent({
          model: modelName,
          contents: chunk,
        });
        const vals = resp.embeddings?.[0]?.values;
        vectors.push(Array.isArray(vals) && vals.length > 0 ? vals : undefined);
      }
      if (vectors.some((v) => Array.isArray(v) && v.length > 0)) {
        return { vectors, mode: 'gemini-embedding-2' };
      }
    } catch {
      // try next embedding model or lexical fallback
    }
  }
  return { vectors: texts.map(() => undefined), mode: 'lexical-fallback' };
}

export async function ingestKnowledgeDocument(params: {
  title: string;
  fileName: string;
  mimeType: string;
  contentBase64?: string;
  rawText?: string;
  projectId?: string;
  ai: GoogleGenAI | null;
}): Promise<KnowledgeDocStored> {
  let extractedText = '';
  const lowerName = params.fileName.toLowerCase();
  const isPdf =
    params.mimeType === 'application/pdf' || lowerName.endsWith('.pdf');

  let byteSize = 0;
  if (params.contentBase64) {
    const buf = Buffer.from(params.contentBase64, 'base64');
    byteSize = buf.length;
    if (byteSize > 8 * 1024 * 1024) {
      throw new Error('File exceeds 8 MB Knowledge Base limit.');
    }
    if (isPdf) {
      const parsed = await extractText(new Uint8Array(buf), { mergePages: true });
      extractedText = normalizeDocumentText(
        Array.isArray(parsed.text) ? parsed.text.join('\n\n') : String(parsed.text || '')
      );
    } else {
      extractedText = normalizeDocumentText(buf.toString('utf-8'));
    }
  } else if (params.rawText) {
    byteSize = Buffer.byteLength(params.rawText, 'utf-8');
    extractedText = normalizeDocumentText(params.rawText);
  }

  if (!extractedText || extractedText.length < 10) {
    throw new Error('No readable text could be extracted from the uploaded file.');
  }

  const chunkStrings = chunkTextWithOverlap(extractedText, {
    maxChars: 900,
    overlapChars: 160,
  }).slice(0, 40);

  const { vectors, mode } = await embedTextsWithGemini(chunkStrings, params.ai);
  const docId = `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanTitle = params.title.trim().slice(0, 120) || params.fileName;

  const newChunks: KnowledgeChunkRecord[] = chunkStrings.map((text, idx) => ({
    id: `${docId}_c${idx}`,
    docId,
    docTitle: cleanTitle,
    chunkIndex: idx,
    text,
    embedding: vectors[idx],
    tokenEstimate: estimateTextTokens(text),
  }));

  const docSummary: KnowledgeDocStored = {
    id: docId,
    title: cleanTitle,
    fileName: params.fileName.slice(0, 140),
    mimeType: params.mimeType || 'text/plain',
    sizeBytes: byteSize,
    chunkCount: newChunks.length,
    embeddingMode: mode,
    ...(params.projectId ? { projectId: params.projectId } : {}),
    previewText: extractedText.slice(0, 320),
    createdAt: Date.now(),
  };

  platformState.knowledgeDocs.unshift(docSummary);
  platformState.knowledgeDocs = platformState.knowledgeDocs.slice(0, 50);
  platformState.knowledgeChunks = [
    ...newChunks,
    ...platformState.knowledgeChunks,
  ].slice(0, 800);
  persistPlatformState();

  return docSummary;
}

export async function queryKnowledgeBaseRag(params: {
  queryText: string;
  docIds?: string[];
  topK?: number;
  ai: GoogleGenAI | null;
}): Promise<{
  results: KnowledgeSearchResult[];
  ragContextBlock: string;
}> {
  let queryEmbedding: number[] | undefined;
  const hasVectorChunks = platformState.knowledgeChunks.some(
    (c) => Array.isArray(c.embedding) && c.embedding.length > 0
  );
  if (hasVectorChunks && params.ai) {
    const { vectors } = await embedTextsWithGemini([params.queryText], params.ai);
    queryEmbedding = vectors[0];
  }
  const results = searchKnowledgeChunks({
    queryText: params.queryText,
    queryEmbedding,
    chunks: platformState.knowledgeChunks,
    docIdsFilter: params.docIds,
    topK: params.topK ?? 4,
  });
  return {
    results,
    ragContextBlock: formatRagContextBlock(results),
  };
}

// ---------- Admin CRUD Helpers ----------
export function upsertCustomProvider(params: {
  id?: string;
  name: string;
  adapter: 'openai-compatible' | 'anthropic-compatible';
  baseUrl: string;
  secretEnvName: string;
  modelsEndpoint?: string;
  logoKey?: string;
  accentColor?: string;
  enabled?: boolean;
  notes?: string;
}): Omit<PlatformProviderConfig, 'connected'> {
  const urlValidation = validateCustomProviderUrl(params.baseUrl);
  if (!urlValidation.valid || !urlValidation.normalizedUrl) {
    throw new Error(urlValidation.reason || 'Invalid provider base URL.');
  }
  if (!isValidSecretEnvVarName(params.secretEnvName)) {
    throw new Error(
      'Secret reference must be a valid environment variable name (e.g., TOGETHER_API_KEY). Raw API keys are forbidden.'
    );
  }
  let normalizedModelsEndpoint: string | undefined;
  if (params.modelsEndpoint && params.modelsEndpoint.trim()) {
    const mVal = validateCustomProviderUrl(params.modelsEndpoint);
    if (!mVal.valid || !mVal.normalizedUrl) {
      throw new Error(`Invalid models endpoint URL: ${mVal.reason}`);
    }
    normalizedModelsEndpoint = mVal.normalizedUrl;
  }

  const cleanId = (
    params.id ||
    params.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  ).slice(0, 48);

  if (!cleanId) throw new Error('Valid provider ID or name is required.');

  const logo = resolveLogoForEntity({
    provider: cleanId,
    logoKey: params.logoKey || 'openrouter',
  });

  const entry: Omit<PlatformProviderConfig, 'connected'> = {
    id: cleanId,
    name: params.name.trim().slice(0, 64),
    shortLabel: params.name.trim().slice(0, 20),
    adapter: params.adapter,
    baseUrl: urlValidation.normalizedUrl,
    secretEnvName: params.secretEnvName.trim(),
    modelsEndpoint: normalizedModelsEndpoint || `${urlValidation.normalizedUrl}/models`,
    logoKey: logo.key,
    accentColor: params.accentColor || '#6366f1',
    supportsStreaming: true,
    supportsVision: true,
    supportsDiscovery: true,
    isBuiltin: false,
    enabled: params.enabled !== false,
    notes: params.notes?.slice(0, 200),
  };

  const idx = platformState.customProviders.findIndex((p) => p.id === cleanId);
  if (idx >= 0) {
    platformState.customProviders[idx] = entry;
  } else {
    platformState.customProviders.push(entry);
  }
  persistPlatformState();
  return entry;
}

export function upsertCustomModel(params: {
  id?: string;
  name: string;
  providerId: string;
  upstreamModelId: string;
  pricingStatus: ModelPricingTierStatus;
  contextLength: number;
  maxOutputTokens: number;
  capabilities: string[];
  description?: string;
  logoKey?: string;
  enabled?: boolean;
}): CatalogModelEntry {
  const providerList = getAllPlatformProviders();
  const provider = providerList.find((p) => p.id === params.providerId);
  if (!provider) {
    throw new Error(`Provider "${params.providerId}" not found.`);
  }
  const cleanId = (
    params.id ||
    `${params.providerId}:${params.upstreamModelId}`
      .toLowerCase()
      .replace(/[^a-z0-9._:-]+/g, '-')
  ).slice(0, 120);

  const logo = resolveLogoForEntity({
    provider: params.providerId,
    modelId: params.upstreamModelId,
    logoKey: params.logoKey || provider.logoKey,
  });

  const entry: CatalogModelEntry = {
    id: cleanId,
    name: params.name.trim().slice(0, 96),
    providerId: provider.id,
    providerLabel: provider.name,
    upstreamModelId: params.upstreamModelId.trim().slice(0, 120),
    adapter: provider.adapter,
    pricingStatus: params.pricingStatus,
    pricingNote: `Configured in Admin (${params.pricingStatus})`,
    contextLength: Math.max(2048, Math.min(2000000, Number(params.contextLength) || 128000)),
    maxOutputTokens: Math.max(256, Math.min(65536, Number(params.maxOutputTokens) || 8192)),
    capabilities: params.capabilities.slice(0, 8),
    description: (params.description || `${provider.name} custom model`).slice(0, 240),
    logoPath: logo.logoPath,
    accentColor: logo.accentColor,
    enabled: params.enabled !== false,
    isCustom: true,
    addedAt: Date.now(),
    category: provider.name,
    tier:
      params.pricingStatus === 'FREE' || params.pricingStatus === 'FREE_TIER'
        ? 'free'
        : 'plus',
    executable: false,
    zeroCostAllowed:
      params.pricingStatus === 'FREE' || params.pricingStatus === 'FREE_TIER',
  };

  const idx = platformState.customModels.findIndex((m) => m.id === cleanId);
  if (idx >= 0) {
    platformState.customModels[idx] = entry;
  } else {
    platformState.customModels.unshift(entry);
  }
  persistPlatformState();
  return entry;
}

export function approveDiscoveredCandidate(candidateId: string): CatalogModelEntry {
  const idx = platformState.discoveryQueue.findIndex((c) => c.id === candidateId);
  if (idx < 0) {
    throw new Error(`Discovery candidate "${candidateId}" not found.`);
  }
  const cand = platformState.discoveryQueue[idx];
  const provider = getAllPlatformProviders().find((p) => p.id === cand.providerId);
  const entry = promoteCandidateToCatalogEntry(
    cand,
    provider?.name || cand.providerLabel,
    provider?.adapter || 'openai-compatible'
  );
  platformState.discoveryQueue[idx] = { ...cand, status: 'approved' };
  const existingIdx = platformState.customModels.findIndex((m) => m.id === entry.id);
  if (existingIdx >= 0) {
    platformState.customModels[existingIdx] = entry;
  } else {
    platformState.customModels.unshift(entry);
  }
  persistPlatformState();
  return entry;
}

export function deleteCustomProvider(providerId: string): boolean {
  const before = platformState.customProviders.length;
  platformState.customProviders = platformState.customProviders.filter(
    (p) => p.id !== providerId
  );
  if (platformState.customProviders.length === before) return false;
  platformState.customModels = platformState.customModels.filter(
    (m) => m.providerId !== providerId
  );
  persistPlatformState();
  return true;
}

export function setPlatformModelEnabled(modelId: string, enabled: boolean): boolean {
  const customIdx = platformState.customModels.findIndex((m) => m.id === modelId);
  if (customIdx >= 0) {
    platformState.customModels[customIdx] = {
      ...platformState.customModels[customIdx],
      enabled,
    };
  }
  const disabledSet = new Set(platformState.disabledModelIds);
  if (enabled) {
    disabledSet.delete(modelId);
  } else {
    disabledSet.add(modelId);
  }
  platformState.disabledModelIds = Array.from(disabledSet);
  persistPlatformState();
  return true;
}

export function deleteCustomModel(modelId: string): boolean {
  const before = platformState.customModels.length;
  platformState.customModels = platformState.customModels.filter((m) => m.id !== modelId);
  if (platformState.customModels.length === before) return false;
  platformState.disabledModelIds = platformState.disabledModelIds.filter((id) => id !== modelId);
  persistPlatformState();
  return true;
}

export function rejectDiscoveredCandidate(candidateId: string): boolean {
  const idx = platformState.discoveryQueue.findIndex((c) => c.id === candidateId);
  if (idx < 0) return false;
  platformState.discoveryQueue[idx] = {
    ...platformState.discoveryQueue[idx],
    status: 'rejected',
  };
  persistPlatformState();
  return true;
}

export interface LiveDiagnosticReport {
  ranAt: string;
  durationMs: number;
  summary: DiagnosticSummary;
  providers: ProviderConnectionStatusMap;
  verification: ReturnType<typeof getLiveVerificationDebugSummary>;
  results: DiagnosticProbeItem[];
}

let lastDiagnosticReport: LiveDiagnosticReport | null = null;
let activeDiagnosticsPromise: Promise<LiveDiagnosticReport> | null = null;

export function getLastDiagnosticReport(): LiveDiagnosticReport | null {
  return lastDiagnosticReport;
}

export async function runLiveModelDiagnostics(options?: {
  forceVerify?: boolean;
  prompt?: string;
}): Promise<LiveDiagnosticReport> {
  if (activeDiagnosticsPromise) {
    return activeDiagnosticsPromise;
  }

  activeDiagnosticsPromise = (async () => {
    const suiteStart = Date.now();
    try {
      if (options?.forceVerify !== false) {
        await verifyAllConfiguredProviders({ force: true });
      } else {
        await ensureProvidersVerifiedFresh();
      }

      const testPrompt = options?.prompt || 'Sadece TAMAM yaz.';
      const catalog = getServerUnifiedCatalog();
      const targets = catalog.filter(
        (m) => m.enabled !== false && m.executable === true && isChatCapableEntry(m)
      );

      const results: DiagnosticProbeItem[] = new Array(targets.length);
      const apiKey = String(process.env.GEMINI_API_KEY || '').trim();

      const testSingleModel = async (entry: CatalogModelEntry): Promise<DiagnosticProbeItem> => {
        const started = Date.now();
        if (entry.providerId === 'google' || entry.id === 'luxo-auto-router') {
          const upstream =
            entry.id === 'luxo-auto-router'
              ? getVerifiedGoogleFallbackUpstreams()[0] || 'gemini-3.1-flash-lite'
              : entry.upstreamModelId || 'gemini-3.1-flash-lite';

          if (!apiKey) {
            return {
              id: entry.id,
              name: entry.name,
              providerId: entry.providerId,
              providerLabel: entry.providerLabel || 'Google Gemini',
              upstreamModelId: upstream,
              ok: false,
              httpStatus: 401,
              latencyMs: Date.now() - started,
              error: 'GEMINI_API_KEY tanımlı değil.',
            };
          }

          try {
            let resp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                upstream
              )}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: AbortSignal.timeout(20000),
                body: JSON.stringify({
                  contents: [{ parts: [{ text: testPrompt }] }],
                  generationConfig: { maxOutputTokens: 512 },
                }),
              }
            );
            if ((resp.status === 400 || resp.status === 404) && /^gemini-4-/i.test(upstream)) {
              resp = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(
                  apiKey
                )}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  signal: AbortSignal.timeout(20000),
                  body: JSON.stringify({
                    model: upstream,
                    input: testPrompt,
                    store: false,
                    stream: false,
                  }),
                }
              );
            }

            const latencyMs = Date.now() - started;
            if (!resp.ok) {
              const errTxt = await resp.text().catch(() => '');
              if (entry.id !== 'luxo-auto-router') {
                liveVerificationState.google.verifiedUpstreams.delete(upstream);
                liveVerificationState.google.failedUpstreams[upstream] = `HTTP ${resp.status}`;
              }
              return {
                id: entry.id,
                name: entry.name,
                providerId: entry.providerId,
                providerLabel: entry.providerLabel || 'Google Gemini',
                upstreamModelId: upstream,
                ok: false,
                httpStatus: resp.status,
                latencyMs,
                resolvedModel: upstream,
                error: errTxt.slice(0, 140) || `HTTP ${resp.status}`,
              };
            }

            const json = (await resp.json().catch(() => ({}))) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string; thought?: boolean }> };
              }>;
              outputs?: Array<{ type?: string; text?: string }>;
            };
            const firstCand = Array.isArray(json.candidates) ? json.candidates[0] : undefined;
            const extracted = extractGeminiPartsTextAndThoughts(firstCand?.content?.parts);
            const interText = Array.isArray(json.outputs)
              ? json.outputs
                  .filter((o) => o && typeof o.text === 'string')
                  .map((o) => o.text)
                  .join('\n')
              : '';
            const finalText = (extracted.text || interText || '').trim();
            if (!finalText) {
              if (entry.id !== 'luxo-auto-router') {
                liveVerificationState.google.verifiedUpstreams.delete(upstream);
                liveVerificationState.google.failedUpstreams[upstream] = 'Boş yanıt döndü';
              }
              return {
                id: entry.id,
                name: entry.name,
                providerId: entry.providerId,
                providerLabel: entry.providerLabel || 'Google Gemini',
                upstreamModelId: upstream,
                ok: false,
                httpStatus: 200,
                latencyMs,
                resolvedModel: upstream,
                error: 'Model boş yanıt döndü.',
              };
            }

            liveVerificationState.google.probeLatencyMs[upstream] = latencyMs;
            return {
              id: entry.id,
              name: entry.name,
              providerId: entry.providerId,
              providerLabel: entry.providerLabel || 'Google Gemini',
              upstreamModelId: upstream,
              ok: true,
              httpStatus: 200,
              latencyMs,
              resolvedModel: upstream,
              preview: finalText.slice(0, 60),
            };
          } catch (err) {
            const latencyMs = Date.now() - started;
            const msg = err instanceof Error ? err.message.slice(0, 120) : String(err);
            if (entry.id !== 'luxo-auto-router') {
              liveVerificationState.google.verifiedUpstreams.delete(upstream);
              liveVerificationState.google.failedUpstreams[upstream] = msg;
            }
            return {
              id: entry.id,
              name: entry.name,
              providerId: entry.providerId,
              providerLabel: entry.providerLabel || 'Google Gemini',
              upstreamModelId: upstream,
              ok: false,
              httpStatus: 504,
              latencyMs,
              resolvedModel: upstream,
              error: msg,
            };
          }
        }

        // Third-party / OpenRouter / UnoRouter
        try {
          const out = await executeMultiProviderChat({
            catalogEntry: entry,
            systemInstruction: 'Kısa ve net yanıt ver.',
            messages: [{ role: 'user', content: testPrompt }],
            maxOutputTokens: 256,
            stream: false,
            abortSignal: AbortSignal.timeout(20000),
          });
          const latencyMs = Date.now() - started;
          if (!out.text || !out.text.trim()) {
            return {
              id: entry.id,
              name: entry.name,
              providerId: entry.providerId,
              providerLabel: entry.providerLabel || entry.providerId,
              upstreamModelId: entry.upstreamModelId,
              ok: false,
              httpStatus: 200,
              latencyMs,
              resolvedModel: out.resolvedModel,
              error: 'Model boş yanıt döndü.',
            };
          }
          return {
            id: entry.id,
            name: entry.name,
            providerId: entry.providerId,
            providerLabel: entry.providerLabel || entry.providerId,
            upstreamModelId: entry.upstreamModelId,
            ok: true,
            httpStatus: 200,
            latencyMs,
            resolvedModel: out.resolvedModel,
            preview: out.text.trim().slice(0, 60),
          };
        } catch (err) {
          const latencyMs = Date.now() - started;
          const msg = err instanceof Error ? err.message.slice(0, 140) : String(err);
          if (entry.providerId === 'openrouter') {
            liveVerificationState.openrouter.verifiedUpstreamIds.delete(entry.upstreamModelId);
            liveVerificationState.openrouter.failedUpstreams[entry.upstreamModelId] = msg;
          }
          return {
            id: entry.id,
            name: entry.name,
            providerId: entry.providerId,
            providerLabel: entry.providerLabel || entry.providerId,
            upstreamModelId: entry.upstreamModelId,
            ok: false,
            httpStatus: 502,
            latencyMs,
            resolvedModel: entry.upstreamModelId,
            error: msg,
          };
        }
      };

      const concurrency = 3;
      let cursor = 0;
      const worker = async () => {
        while (cursor < targets.length) {
          const idx = cursor++;
          results[idx] = await testSingleModel(targets[idx]);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
      );

      // Re-sync Google discoveredEntries & verified flag after pruning failed models
      liveVerificationState.google.discoveredEntries =
        liveVerificationState.google.discoveredEntries.filter((e) =>
          liveVerificationState.google.verifiedUpstreams.has(e.upstreamModelId)
        );
      if (liveVerificationState.google.configured) {
        liveVerificationState.google.verified =
          liveVerificationState.google.verifiedUpstreams.size > 0;
      }

      const validResults = results.filter(Boolean);
      const report: LiveDiagnosticReport = {
        ranAt: new Date().toISOString(),
        durationMs: Date.now() - suiteStart,
        summary: buildDiagnosticSummary(validResults),
        providers: getExpandedProviderConnectionStatus(),
        verification: getLiveVerificationDebugSummary(),
        results: validResults,
      };
      lastDiagnosticReport = report;
      return report;
    } finally {
      activeDiagnosticsPromise = null;
    }
  })();

  return activeDiagnosticsPromise;
}
