/**
 * Cloudflare Workers giriş noktası (Freecode Publish).
 *
 * Express tabanlı `server.ts` yalnızca Node ortamında çalışır (WebSocket, dosya sistemi, alt süreçler).
 * Bu dosya yayınlanan sürüm için çekirdek özellikleri Workers üzerinde sağlar:
 *   - Statik ön yüz (Vite build çıktısı `dist/`, ASSETS binding'i ile)
 *   - POST /api/chat  → OpenRouter, Kilo Gateway, Vercel AI Gateway ve diğer OpenAI uyumlu yönlendiriciler
 *   - GET  /api/catalog, /api/providers/status, /api/models  → canlı model listesi ve sağlayıcı durumu
 *   - POST /api/models/test, /api/routers/sync
 *
 * Sağlayıcı anahtarları `process.env` üzerinden okunur (Cloudflare secrets: KILO_API_KEY, OPENROUTER_API_KEY, ...).
 * Anahtarlar hiçbir zaman istemciye gönderilmez; yalnızca boolean durum bilgisi döner.
 */
import {
  DEFAULT_MODEL_ID,
  DEFAULT_SYSTEM_INSTRUCTION,
  PROVIDER_CONFIGS,
  getModelById,
  normalizeLegacyModelId,
  type ProviderType,
} from '../src/config/models.ts';
import {
  BUILTIN_PROVIDERS,
  EXTENDED_V2_MODELS,
} from '../src/utils/providerRegistry.ts';
import {
  ProviderApiError,
  formatTurkishProviderError,
  resolveProviderAndModel,
  streamChat,
  type ChatMessagePayload,
} from '../src/server/providerAdapters.ts';
import { getEmailVerificationStatus, handleEmailCodeRoutes } from './emailCode.ts';
import type {
  CatalogModelEntry,
  PlatformProviderConfig,
  ProviderConnectionStatusMap,
} from '../src/types/luxo.ts';

interface Env {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
    delete(key: string): Promise<void>;
  };
  [key: string]: unknown;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function hasEnvSecret(name?: string, extraNames: string[] = []): boolean {
  if (!name) return false;
  for (const key of [name, ...extraNames]) {
    const val = String(process.env[key] || '').trim();
    if (val && !val.startsWith('MY_') && !val.startsWith('YOUR_')) return true;
  }
  return false;
}

function extraEnvNamesFor(providerId: string): string[] {
  if (providerId === 'xai') return ['GROK_API_KEY'];
  if (providerId === 'qwen') return ['QWEN_API_KEY'];
  if (providerId === 'unorouter') return ['UnoRounter', 'UNOROUTER_KEY'];
  if (providerId === 'google') return ['GEMINI_API_KEY'];
  return [];
}

function isProviderConnected(provider: { id: string; secretEnvName: string; secondaryEnvName?: string }): boolean {
  if (provider.id === 'cloudflare') {
    return (
      hasEnvSecret('CLOUDFLARE_API_TOKEN') && hasEnvSecret('CLOUDFLARE_ACCOUNT_ID')
    );
  }
  if (provider.id === 'freellm') {
    return hasEnvSecret('FREELLM_API_KEY') && hasEnvSecret('FREELLM_BASE_URL');
  }
  return hasEnvSecret(provider.secretEnvName, extraEnvNamesFor(provider.id));
}

// Worker örneği yaşadığı sürece canlı model listesi önbelleği (5 dk)
const ROUTER_CACHE_TTL_MS = 5 * 60 * 1000;

// 403/404 dönen modeller (o anahtarla erişilemeyenler) katalogdan gizlenir
const unavailableModelIds = new Set<string>();
const routerModelCache = new Map<
  string,
  { at: number; models: CatalogModelEntry[] }
>();

interface RawRouterModel {
  id?: string;
  name?: string;
  context_length?: number;
  context_window?: number;
  top_provider?: { context_length?: number; max_completion_tokens?: number; max_tokens?: number };
  pricing?: {
    prompt?: string | number;
    completion?: string | number;
    input?: string | number;
    output?: string | number;
  };
  architecture?: { modality?: string; input_modalities?: string[] };
}

const LIVE_ROUTER_PROVIDERS = new Set([
  'openrouter',
  'kilo',
  'vercel-gateway',
  'requesty',
  'aimlapi',
  'electronhub',
  'routeway',
  'bazaarlink',
  'opencode-zen',
  'chutes',
  'tokenrouter',
  'openllm',
]);

function classifyLiveModelPricing(
  providerName: string,
  modelId: string,
  m: RawRouterModel
): { status: 'FREE' | 'FREE_TIER' | 'PAID' | 'UNKNOWN'; note: string } {
  if (modelId.endsWith(':free') || /-free($|:)/.test(modelId)) {
    return { status: 'FREE', note: `${providerName} ücretsiz rota` };
  }
  const price = m.pricing || {};
  const prompt = Number(price.prompt ?? price.input);
  const completion = Number(price.completion ?? price.output);
  const hasPricing =
    (price.prompt !== undefined || price.input !== undefined) &&
    (price.completion !== undefined || price.output !== undefined);
  if (hasPricing && prompt === 0 && completion === 0) {
    return { status: 'FREE', note: 'Sıfır ücretli ($0) model' };
  }
  if (hasPricing && prompt > 0) {
    return { status: 'PAID', note: `${providerName} ücretli model (kredi gerekli)` };
  }
  if (providerName === 'Kilo Gateway' || providerName === 'Vercel AI Gateway') {
    return { status: 'FREE_TIER', note: `${providerName} ücretsiz katman / kredi` };
  }
  return { status: 'UNKNOWN', note: `${providerName} modeli` };
}

// Modeli geliştiren firma: görünen ad + logo (Google favicon/SVG kaynaklarından)
const SELLER_INFO: Record<string, { name: string; logo: string }> = {
  nvidia: { name: 'NVIDIA', logo: '/logos/nvidia.svg' },
  google: { name: 'Google', logo: '/logos/gemini.svg' },
  deepseek: { name: 'DeepSeek', logo: '/logos/deepseek.svg' },
  'z-ai': { name: 'Z.ai', logo: '/logos/zai.svg' },
  liquid: { name: 'Liquid AI', logo: '/logos/liquid.svg' },
  'prime-intellect': { name: 'Prime Intellect', logo: '/logos/sellers/primeintellect.png' },
  recursive: { name: 'Recursive', logo: '/logos/sellers/recursive.png' },
  upstage: { name: 'Upstage', logo: '/logos/sellers/upstage.png' },
  subquadratic: { name: 'Subquadratic', logo: '/logos/sellers/subquadratic.png' },
  stealth: { name: 'Stealth', logo: '' },
  openai: { name: 'OpenAI', logo: '/logos/openai.svg' },
  anthropic: { name: 'Anthropic', logo: '/logos/anthropic.svg' },
  meta: { name: 'Meta', logo: '/logos/meta.svg' },
  mistralai: { name: 'Mistral AI', logo: '/logos/mistral.svg' },
  mistral: { name: 'Mistral AI', logo: '/logos/mistral.svg' },
  qwen: { name: 'Qwen', logo: '/logos/qwen.svg' },
  xai: { name: 'xAI', logo: '/logos/grok.svg' },
  cohere: { name: 'Cohere', logo: '/logos/cohere.svg' },
  perplexity: { name: 'Perplexity', logo: '/logos/perplexity.svg' },
  openrouter: { name: 'OpenRouter', logo: '/logos/openrouter.svg' },
  'kilo-auto': { name: 'Kilo', logo: '/logos/providers/kilo.png' },
  kilo: { name: 'Kilo', logo: '/logos/providers/kilo.png' },
  tokenrouter: { name: 'TokenRouter', logo: '/logos/providers/tokenrouter.png' },
  openllm: { name: 'OpenLLM', logo: '/logos/providers/openllm.png' },
};

const NAME_ACRONYMS: Record<string, string> = {
  vl: 'VL',
  it: 'IT',
  lfm: 'LFM',
  glm: 'GLM',
  llm: 'LLM',
  ai: 'AI',
  deepseek: 'DeepSeek',
  gguf: 'GGUF',
  moe: 'MoE',
};

function formatModelToken(tok: string): string {
  const lower = tok.toLowerCase();
  if (NAME_ACRONYMS[lower]) return NAME_ACRONYMS[lower];
  // 550b, 1.7b, 30b, a55b, a3b gibi boyut belirteçleri
  if (/^(a)?\d+(\.\d+)?[bmk]$/i.test(tok)) return tok.toUpperCase();
  // v4.1, v1.1 gibi sürümler
  if (/^v\d+(\.\d+)*$/i.test(tok)) return `V${tok.slice(1)}`;
  if (/^\d/.test(tok)) return tok;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** "nvidia/nemotron-3.5-super-vl:free" → "Nemotron 3.5 Super VL" */
function formatModelSlug(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map(formatModelToken)
    .join(' ');
}

function resolveSeller(
  vendor: string | null,
  slug: string,
  provider: PlatformProviderConfig
): { name: string; logo: string } {
  const v = (vendor || '').toLowerCase();
  if (v && SELLER_INFO[v]) return SELLER_INFO[v];
  if (!vendor) {
    // Satıcı adı içermeyen kısa adlar (ultra, lite vb.) sağlayıcıya aittir
    const key = provider.id;
    return (
      SELLER_INFO[key] || {
        name: provider.shortLabel || provider.name,
        logo: provider.id === 'openllm' ? '/logos/providers/openllm.png' : '',
      }
    );
  }
  const s = slug.toLowerCase();
  for (const key of Object.keys(SELLER_INFO)) {
    if (s.includes(key.split('-')[0])) return SELLER_INFO[key];
  }
  const pretty = v
    .split(/[-_]/)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
    .join(' ');
  return { name: pretty, logo: '' };
}

function mapLiveRouterModels(
  provider: PlatformProviderConfig,
  payload: { data?: RawRouterModel[] }
): CatalogModelEntry[] {
  const list = Array.isArray(payload?.data) ? payload.data : [];
  const out: CatalogModelEntry[] = [];
  const now = Date.now();
  for (const m of list) {
    const rawId = String(m.id || '').trim();
    if (!rawId) continue;
    if (/whisper|tts|embedding|rerank|dall-e|imagetext|image-|video|audio|lyria|sora|veo/i.test(rawId)) {
      continue;
    }
    const modality = String(m.architecture?.modality || '').toLowerCase();
    const inputMods = Array.isArray(m.architecture?.input_modalities)
      ? m.architecture.input_modalities
      : [];
    const caps = ['Text', 'Streaming'];
    if (modality.includes('image') || inputMods.includes('image')) caps.push('Vision');
    if (/coder|code|devstral|deepseek/i.test(rawId)) caps.push('Code');
    if (/r1|reasoning|thinking|o3|o4|qwq|reasoner/i.test(rawId)) caps.push('Reasoning');
    // Araç çağrısı zorunlu tutan özel modeller normal sohbette 400 verir
    if (/toolcall/i.test(rawId)) continue;
    const pricing = classifyLiveModelPricing(provider.name, rawId, m);
    // Ücretli/kotalı modeller bu hesapta çalışamaz (OpenRouter 403, Kilo 402 döner).
    // OpenLLM paket içi çıkarımla çalıştığı için oradaki tüm modeller kalır; diğer
    // yönlendiricilerde yalnızca gerçekten ücretsiz ($0 / :free) modeller listelenir.
    if (provider.id !== 'openllm' && pricing.status !== 'FREE') continue;
    // Görünen ad: "satıcı/model:free" → "Model Adı"; kısa adlar (ultra, lite) → "OpenLLM Ultra"
    const slashIdx = rawId.indexOf('/');
    const vendorRaw = slashIdx > 0 ? rawId.slice(0, slashIdx) : null;
    // "~recursive", "~z-ai" gibi ~ önekli satıcı adlarını normalleştir
    const vendor = vendorRaw
      ? (vendorRaw.replace(/^~/, '') === 'z-ai' ? 'z-ai' : vendorRaw.replace(/^~/, ''))
      : null;
    const rawSlug = (slashIdx > 0 ? rawId.slice(slashIdx + 1) : rawId)
      .replace(/^~/, '')
      .replace(/:free$/i, '')
      .replace(/-free$/i, '')
      .replace(/:(batch|nitro|floor|online)$/i, '');
    const slug = rawSlug.replace(/^~/, '');
    const seller = resolveSeller(vendor, slug, provider);
    const formattedSlug = formatModelSlug(slug);
    const isOpenEnded = provider.id === 'openllm' || provider.id === 'kilo';
    const effectiveStatus =
      provider.id === 'openllm'
        ? 'FREE'
        : isOpenEnded && pricing.status === 'FREE_TIER'
          ? 'FREE'
          : pricing.status;
    let displayName: string;
    if (!vendor) {
      displayName = `${provider.shortLabel || provider.name} ${formattedSlug}`;
    } else if (!formattedSlug || /^free$/i.test(formattedSlug)) {
      const vendorName =
        vendor === 'kilo-auto' ? 'Kilo Auto' : SELLER_INFO[vendor]?.name || formatModelSlug(vendor);
      displayName = `${vendorName} Free`;
    } else {
      displayName = formattedSlug;
    }
    out.push({
      id: `${provider.id}:${rawId}`,
      name: displayName,
      providerId: provider.id,
      providerLabel: provider.name,
      upstreamModelId: rawId,
      ...(provider.id === 'openrouter' ? { openRouterModelId: rawId } : {}),
      adapter: 'openai-compatible',
      pricingStatus: pricing.status,
      pricingNote: pricing.note,
      contextLength:
        Number(m.context_length ?? m.context_window ?? m.top_provider?.context_length) ||
        128000,
      maxOutputTokens:
        Number(m.top_provider?.max_completion_tokens ?? m.top_provider?.max_tokens) || 8192,
      capabilities: caps,
      description: `${provider.name} üzerinden ${rawId}`,
      logoPath:
        seller.logo ||
        SELLER_INFO[provider.id]?.logo ||
        '',
      sellerName: seller.name,
      sellerLogoPath: seller.logo || undefined,
      accentColor: provider.accentColor || '#6366f1',
      enabled: true,
      isDiscovered: true,
      discoveredAt: now,
      addedAt: now,
      category: provider.name,
      tier: effectiveStatus === 'FREE' || effectiveStatus === 'FREE_TIER' ? 'free' : 'plus',
      executable: true,
      zeroCostAllowed: effectiveStatus === 'FREE' || effectiveStatus === 'FREE_TIER',
    });
  }
  return out;
}

async function fetchLiveRouterModels(
  provider: PlatformProviderConfig
): Promise<CatalogModelEntry[]> {
  const cached = routerModelCache.get(provider.id);
  if (cached && Date.now() - cached.at < ROUTER_CACHE_TTL_MS) return cached.models;
  if (!provider.modelsEndpoint) return [];
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (isProviderConnected(provider)) {
      const key = String(
        process.env[provider.secretEnvName] ||
          extraEnvNamesFor(provider.id).map((n) => process.env[n]).find(Boolean) ||
          ''
      ).trim();
      if (key) headers.Authorization = `Bearer ${key}`;
    }
    const resp = await fetch(provider.modelsEndpoint, {
      headers,
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) return cached?.models || [];
    const payload = (await resp.json()) as { data?: RawRouterModel[] };
    const models = mapLiveRouterModels(provider, payload);
    if (models.length > 0) {
      routerModelCache.set(provider.id, { at: Date.now(), models });
      return models;
    }
  } catch {
    // ağ hatasında son önbelleği ya da boş listeyi kullan
  }
  return cached?.models || [];
}

async function buildWorkerCatalog(): Promise<{
  models: CatalogModelEntry[];
  providers: PlatformProviderConfig[];
  statusMap: ProviderConnectionStatusMap;
}> {
  const providers: PlatformProviderConfig[] = BUILTIN_PROVIDERS.map((p) => ({
    ...p,
    connected: isProviderConnected(p) && p.enabled !== false,
  }));
  const providerById = new Map(providers.map((p) => [p.id, p]));
  const statusMap: ProviderConnectionStatusMap = {} as ProviderConnectionStatusMap;
  for (const p of providers) statusMap[p.id] = p.connected;

  const modelsById = new Map<string, CatalogModelEntry>();

  for (const ext of EXTENDED_V2_MODELS) {
    const connected = Boolean(statusMap[ext.providerId]);
    modelsById.set(ext.id, {
      ...ext,
      providerLabel: providerById.get(ext.providerId)?.name || ext.providerLabel,
      executable: connected && ext.enabled !== false,
      zeroCostAllowed: true,
    });
  }

  // Anahtarı tanımlı yönlendiricilerden canlı model listelerini çek
  const liveTargets = providers.filter(
    (p) => p.connected && LIVE_ROUTER_PROVIDERS.has(p.id) && p.modelsEndpoint
  );
  const liveResults = await Promise.all(
    liveTargets.map((p) => fetchLiveRouterModels(p).catch(() => [] as CatalogModelEntry[]))
  );
  // Canlı listesi başarıyla gelen sağlayıcılarda statik (eski) kayıtların yerine
  // yalnızca sağlayıcının güncel listesi kullanılır; böylece kaldırılmış modeller görünmez.
  const liveProviderIds = new Set<string>();
  liveTargets.forEach((p, i) => {
    if (liveResults[i]?.length) liveProviderIds.add(p.id);
  });
  if (liveProviderIds.size > 0) {
    for (const [id, entry] of modelsById) {
      if (liveProviderIds.has(entry.providerId) && !entry.isDiscovered) {
        modelsById.delete(id);
      }
    }
  }
  for (const list of liveResults) {
    for (const entry of list) {
      modelsById.set(entry.id, entry);
    }
  }

  return {
    models: Array.from(modelsById.values()).filter(
      (m) => !unavailableModelIds.has(m.id) && m.pricingStatus !== 'PAID'
    ),
    providers,
    statusMap,
  };
}

function buildChatMessages(body: Record<string, unknown>): ChatMessagePayload[] {
  const out: ChatMessagePayload[] = [];
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  for (const raw of rawMessages) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Record<string, unknown>;
    const rawRole = String(m.role || 'user');
    const role = rawRole === 'assistant' || rawRole === 'model' ? 'assistant' : rawRole === 'system' ? 'system' : 'user';
    const content = String(m.content || '');
    if (content.trim()) out.push({ role, content });
  }
  if (out.length === 0 && typeof body.prompt === 'string' && body.prompt.trim()) {
    out.push({ role: 'user', content: body.prompt.trim() });
  }
  return out;
}

/**
 * Katalog kimliği "sağlayıcı:kısa-ad" biçimindeyse (ör. "openrouter:deepseek-r1-free"),
 * sağlayıcıya gönderilecek gerçek upstream kimliğine çevirir (ör. "openrouter:deepseek/deepseek-r1-0528:free").
 * Katalogda karşılığı yoksa kimliği olduğu gibi bırakır.
 */
async function toUpstreamCallModel(targetModel: string): Promise<string> {
  if (!targetModel.includes(':')) return targetModel;
  try {
    const { models } = await buildWorkerCatalog();
    const hit = models.find((m) => m.id === targetModel);
    if (!hit?.upstreamModelId) return targetModel;
    const prefix = hit.providerId === 'google' ? 'gemini' : hit.providerId;
    const mapped = hit.upstreamModelId.startsWith(`${prefix}:`)
      ? hit.upstreamModelId
      : `${prefix}:${hit.upstreamModelId}`;
    return mapped;
  } catch {
    return targetModel;
  }
}

async function pickDefaultModel(statusMap: ProviderConnectionStatusMap): Promise<string> {
  const prefs = [
    'kilo:kilo-auto/free',
    'openrouter:nemotron-3-5-super-free',
    'requesty:google/gemma-4-31b-it',
    'gemini-3-1-flash-lite',
    'gemini-2.5-flash-lite',
  ];
  const catalog = await buildWorkerCatalog();
  const executable = catalog.models.filter((m) => m.executable);
  for (const id of prefs) {
    if (executable.some((m) => m.id === id)) return id;
  }
  if (executable.length > 0) return executable[0].id;
  return statusMap.openrouter ? 'openrouter:openrouter/auto' : DEFAULT_MODEL_ID;
}

async function handleChat(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'Geçersiz JSON gövdesi.' }, 400);
  }

  const requestId = crypto.randomUUID();
  const rawModel = String(body.modelId || body.model || '').trim();
  let targetModel = rawModel ? normalizeLegacyModelId(rawModel) : '';
  if (!targetModel || targetModel === 'luxo-auto-router') {
    const { statusMap } = await buildWorkerCatalog();
    targetModel = await pickDefaultModel(statusMap);
  }

  const chatMessages = buildChatMessages(body);
  if (chatMessages.length === 0) {
    chatMessages.push({ role: 'user', content: 'Merhaba' });
  }

  const systemInstruction = [
    (typeof body.system === 'string' && body.system.trim()) ||
      (typeof body.customInstructions === 'string' && body.customInstructions.trim()) ||
      DEFAULT_SYSTEM_INSTRUCTION,
    typeof body.projectContext === 'string' && body.projectContext.trim()
      ? `Ek Bağlam:\n${String(body.projectContext).slice(0, 4000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const modelDef = getModelById(targetModel);
  const callModel = await toUpstreamCallModel(targetModel);
  const temperature =
    typeof body.temperature === 'number' && Number.isFinite(body.temperature)
      ? Math.max(0, Math.min(2, body.temperature))
      : 0.7;
  const rawMax = body.maxTokens ?? body.maxOutputTokens;
  const maxTokens =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(64, Math.min(32768, Math.round(rawMax)))
      : modelDef?.defaultMaxTokens || 4096;
  const stream = body.stream !== false;

  const providerForMeta = (() => {
    try {
      return resolveProviderAndModel(callModel).provider;
    } catch {
      return modelDef?.provider || 'openrouter';
    }
  })();

  // 1) Akışsız JSON yanıtı
  if (!stream) {
    try {
      const result = await streamChat({
        requestId,
        model: callModel,
        messages: chatMessages,
        system: systemInstruction,
        params: { temperature, maxTokens, stream: false, isReasoning: modelDef?.isReasoning },
      });
      return jsonResponse({
        ok: true,
        requestId: result.requestId,
        text: result.text,
        ...(result.thinkingSteps ? { thinkingSteps: result.thinkingSteps } : {}),
        resolvedModel: result.resolvedModel,
        routedModelId: targetModel,
        provider: result.provider,
        statusCode: result.statusCode,
        finishReason: result.finishReason,
        latencyMs: result.latencyMs,
        tokenUsage: {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          totalTokens: result.inputTokens + result.outputTokens,
          maxOutputTokens: maxTokens,
          contextLimitTokens: modelDef?.contextLength || 128000,
          provider: result.provider,
          estimated: false,
          latencyMs: result.latencyMs,
        },
      });
    } catch (err) {
      if (err instanceof ProviderApiError) {
        if ([401, 402, 403, 404].includes(err.details.httpStatus)) {
          unavailableModelIds.add(targetModel);
        }
        return jsonResponse(
          {
            ok: false,
            requestId: err.details.requestId,
            provider: err.details.provider,
            modelId: targetModel,
            error: err.details.userMessage,
            technicalDetail: err.details,
          },
          err.details.httpStatus
        );
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      return jsonResponse(
        {
          ok: false,
          requestId,
          modelId: targetModel,
          error: formatTurkishProviderError(500, providerForMeta, targetModel, rawMsg),
        },
        500
      );
    }
  }

  // 2) SSE akışı
  const encoder = new TextEncoder();
  const sse = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (payload: unknown) => {
        if (closed) return;
        const line = typeof payload === 'string' ? payload : JSON.stringify(payload);
        controller.enqueue(encoder.encode(`data: ${line}\n\n`));
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // zaten kapalı
        }
      };

      request.signal.addEventListener('abort', finish);
      send({ meta: { requestId, routedModelId: targetModel, provider: providerForMeta } });

      try {
        let sentAny = false;
        const result = await streamChat({
          requestId,
          model: callModel,
          messages: chatMessages,
          system: systemInstruction,
          params: { temperature, maxTokens, stream: true, isReasoning: modelDef?.isReasoning },
          signal: request.signal,
          onDelta: (chunk) => {
            if (chunk) {
              sentAny = true;
              send({ text: chunk });
            }
          },
        });
        if (!sentAny && result.text) send({ text: result.text });
        send({
          meta: {
            requestId: result.requestId,
            resolvedModel: result.resolvedModel,
            routedModelId: targetModel,
            provider: result.provider,
            statusCode: result.statusCode,
            finishReason: result.finishReason,
            latencyMs: result.latencyMs,
            tokenUsage: {
              inputTokens: result.inputTokens,
              outputTokens: result.outputTokens,
              totalTokens: result.inputTokens + result.outputTokens,
              maxOutputTokens: maxTokens,
              contextLimitTokens: modelDef?.contextLength || 128000,
              provider: result.provider,
              estimated: false,
              latencyMs: result.latencyMs,
            },
            ...(result.thinkingSteps ? { thinkingSteps: result.thinkingSteps } : {}),
          },
        });
        send('[DONE]');
      } catch (err) {
        if (err instanceof ProviderApiError) {
          send({ error: err.details.userMessage, technicalDetail: err.details });
        } else {
          const rawMsg = err instanceof Error ? err.message : String(err);
          send({
            error: formatTurkishProviderError(500, providerForMeta, targetModel, rawMsg),
            technicalDetail: {
              requestId,
              httpStatus: 500,
              provider: providerForMeta,
              model: targetModel,
              rawError: rawMsg,
              userMessage: rawMsg,
            },
          });
        }
        send('[DONE]');
      } finally {
        finish();
      }
    },
  });

  return new Response(sse, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Accel-Buffering': 'no',
    },
  });
}

async function routeApi(request: Request, url: URL, env: Env): Promise<Response> {
  const path = url.pathname;

  // E-posta kod doğrulama (Gmail API veya Resend ile gönderim)
  const emailCodeRes =
    (await handleEmailCodeRoutes(request, path, env as Record<string, unknown>)) ||
    (await getEmailVerificationStatus(request, path, env as Record<string, unknown>));
  if (emailCodeRes) return emailCodeRes;

  if (path === '/api/health') {
    const { models, statusMap } = await buildWorkerCatalog();
    return jsonResponse({
      ok: true,
      service: 'theo-ai-studio',
      runtime: 'cloudflare-worker',
      liveApiReady: Object.values(statusMap).some(Boolean),
      catalogModelCount: models.length,
      executableModelCount: models.filter((m) => m.executable).length,
      providers: statusMap,
    });
  }

  if (path === '/api/catalog') {
    const { models, providers, statusMap } = await buildWorkerCatalog();
    return jsonResponse({
      ok: true,
      models,
      providers,
      zeroCostPolicy: {
        enabled: false,
        allowFreeTierModels: true,
        blockUnknownPricing: false,
        dailyFreeRequestCap: 500,
      },
      requestsToday: 0,
      logos: [],
      lastDiscoveryAt: null,
      verification: {
        liveVerifiedProviderCount: Object.values(statusMap).filter(Boolean).length,
      },
      freellm: { configured: false, syncedCount: 0 },
      unorouter: { configured: false, verified: false },
    });
  }

  if (path === '/api/providers/status') {
    const { models, statusMap } = await buildWorkerCatalog();
    const unlockedModelIds = models.filter((m) => m.executable).map((m) => m.id);
    return jsonResponse({
      ok: true,
      providers: statusMap,
      activeProviderCount: Object.values(statusMap).filter(Boolean).length,
      unlockedModelIds,
      lockedModelCount: models.length - unlockedModelIds.length,
      totalModelCount: models.length,
      zeroCostModeEnabled: false,
    });
  }

  if (path === '/api/models') {
    const { providers, statusMap } = await buildWorkerCatalog();
    return jsonResponse({
      ok: true,
      defaultModelId: DEFAULT_MODEL_ID,
      env: {
        GEMINI_API_KEY: Boolean(statusMap.google),
        OPENROUTER_API_KEY: Boolean(statusMap.openrouter),
        UNOROUTER_API_KEY: Boolean(statusMap.unorouter),
      },
      providers: providers.map((p) => ({
        id: p.id,
        name: p.name,
        baseUrl: p.baseUrl,
        secretEnvName: p.secretEnvName,
        connected: p.connected,
      })),
    });
  }

  if (path === '/api/models/test' && request.method === 'POST') {
    let body: Record<string, unknown> = {};
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      // boş gövde
    }
    const model = String(body.modelId || body.model || '').trim();
    if (!model) return jsonResponse({ ok: false, error: 'Test edilecek model belirtilmedi.' }, 400);
    try {
      const callModel = await toUpstreamCallModel(model);
      const result = await streamChat({
        requestId: crypto.randomUUID(),
        model: callModel,
        messages: [{ role: 'user', content: 'Kısa bir merhaba ile yanıt ver.' }],
        system: 'Kısa ve net yanıt ver.',
        params: { maxTokens: 64, stream: false },
      });
      return jsonResponse({
        ok: true,
        modelId: model,
        resolvedModel: result.resolvedModel,
        provider: result.provider,
        latencyMs: result.latencyMs,
        preview: result.text.slice(0, 80),
      });
    } catch (err) {
      if (err instanceof ProviderApiError) {
        if ([401, 402, 403, 404].includes(err.details.httpStatus)) {
          unavailableModelIds.add(model);
        }
        return jsonResponse(
          { ok: false, modelId: model, error: err.details.userMessage, technicalDetail: err.details },
          err.details.httpStatus
        );
      }
      return jsonResponse(
        { ok: false, modelId: model, error: err instanceof Error ? err.message : String(err) },
        502
      );
    }
  }

  if (path === '/api/routers/sync') {
    routerModelCache.clear();
    const { models } = await buildWorkerCatalog();
    return jsonResponse({ ok: true, modelCount: models.length, note: 'Model listesi yenilendi.' });
  }

  if (path === '/api/chat' && request.method === 'POST') {
    return handleChat(request);
  }

  return jsonResponse(
    {
      ok: false,
      error: 'Bu uç nokta yayınlanan (Worker) sürümde kullanılamıyor. Tam sunucu özellikleri için projeyi Node ortamında çalıştırın.',
      code: 'WORKER_ROUTE_UNAVAILABLE',
    },
    404
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': url.origin,
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        },
      });
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        return await routeApi(request, url, env);
      } catch (err) {
        return jsonResponse(
          {
            ok: false,
            error: 'Sunucu hatası: ' + (err instanceof Error ? err.message : String(err)),
          },
          500
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
