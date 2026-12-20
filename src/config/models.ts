export type ProviderType =
  | 'openrouter'
  | 'unorouter'
  | 'gemini'
  | 'requesty'
  | 'kilo'
  | 'vercel-gateway'
  | 'aimlapi'
  | 'electronhub'
  | 'routeway'
  | 'bazaarlink'
  | 'opencode-zen'
  | 'chutes'
  | 'tokenrouter'
  | 'openllm';

export interface ModelDefinition {
  id: string;
  label: string;
  provider: ProviderType;
  modelId: string;
  isReasoning?: boolean;
  defaultMaxTokens: number;
  contextLength?: number;
  description?: string;
  category: 'Google Gemini' | 'OpenRouter' | 'UnoRouter';
  badge?: string;
  freeTier?: boolean;
}

export interface ProviderEndpointConfig {
  id: ProviderType;
  name: string;
  baseUrl: string;
  secretEnvName: string;
  modelsEndpoint: string;
}

export const DEFAULT_SYSTEM_INSTRUCTION =
  'Sen yardımcı, net, doğru ve profesyonel bir yapay zeka asistanısın. Her zaman kullanıcının yazdığı dilde (çoğunlukla Türkçe) yanıt ver. Cevaplarını okunaklı Markdown başlıkları, listeler, tablolar ve dil etiketli kod bloklarıyla düzenle. Bilmediğin veya emin olmadığın bilgileri uydurma.';

export const UNOROUTER_BASE_URL = (
  (typeof globalThis !== 'undefined' &&
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.UNOROUTER_BASE_URL) ||
  'https://api.unorouter.com/v1'
).replace(/\/+$/, '');

export const PROVIDER_CONFIGS: Record<ProviderType, ProviderEndpointConfig> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (Resmi)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    secretEnvName: 'GEMINI_API_KEY',
    modelsEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter AI',
    baseUrl: 'https://openrouter.ai/api/v1',
    secretEnvName: 'OPENROUTER_API_KEY',
    modelsEndpoint: 'https://openrouter.ai/api/v1/models',
  },
  unorouter: {
    id: 'unorouter',
    name: 'UnoRouter AI',
    baseUrl: UNOROUTER_BASE_URL,
    secretEnvName: 'UNOROUTER_API_KEY',
    modelsEndpoint: `${UNOROUTER_BASE_URL}/models`,
  },
  requesty: {
    id: 'requesty',
    name: 'Requesty Router',
    baseUrl: 'https://router.requesty.ai/v1',
    secretEnvName: 'REQUESTY_API_KEY',
    modelsEndpoint: 'https://router.requesty.ai/v1/models',
  },
  kilo: {
    id: 'kilo',
    name: 'Kilo Gateway',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    secretEnvName: 'KILO_API_KEY',
    modelsEndpoint: 'https://ai-gateway.kilo.ai/api/v1/models',
  },
  'vercel-gateway': {
    id: 'vercel-gateway',
    name: 'Vercel AI Gateway',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    secretEnvName: 'VERCEL_AI_GATEWAY_API_KEY',
    modelsEndpoint: 'https://ai-gateway.vercel.sh/v1/models',
  },
  aimlapi: {
    id: 'aimlapi',
    name: 'AI/ML API',
    baseUrl: 'https://api.aimlapi.com/v1',
    secretEnvName: 'AIMLAPI_KEY',
    modelsEndpoint: 'https://api.aimlapi.com/v1/models',
  },
  electronhub: {
    id: 'electronhub',
    name: 'ElectronHub',
    baseUrl: 'https://api.electronhub.ai/v1',
    secretEnvName: 'ELECTRONHUB_API_KEY',
    modelsEndpoint: 'https://api.electronhub.ai/v1/models',
  },
  routeway: {
    id: 'routeway',
    name: 'Routeway',
    baseUrl: 'https://api.routeway.ai/v1',
    secretEnvName: 'ROUTEWAY_API_KEY',
    modelsEndpoint: 'https://api.routeway.ai/v1/models',
  },
  bazaarlink: {
    id: 'bazaarlink',
    name: 'BazaarLink',
    baseUrl: 'https://api.bazaarlink.ai/v1',
    secretEnvName: 'BAZAARLINK_API_KEY',
    modelsEndpoint: 'https://api.bazaarlink.ai/v1/models',
  },
  'opencode-zen': {
    id: 'opencode-zen',
    name: 'OpenCode Zen',
    baseUrl: 'https://opencode.ai/zen/v1',
    secretEnvName: 'OPENCODE_ZEN_API_KEY',
    modelsEndpoint: 'https://opencode.ai/zen/v1/models',
  },
  chutes: {
    id: 'chutes',
    name: 'Chutes',
    baseUrl: 'https://llm.chutes.ai/v1',
    secretEnvName: 'CHUTES_API_KEY',
    modelsEndpoint: 'https://llm.chutes.ai/v1/models',
  },
  tokenrouter: {
    id: 'tokenrouter',
    name: 'TokenRouter',
    baseUrl: 'https://api.tokenrouter.com/v1',
    secretEnvName: 'TOKENROUTER_API_KEY',
    modelsEndpoint: 'https://api.tokenrouter.com/v1/models',
  },
  openllm: {
    id: 'openllm',
    name: 'OpenLLM',
    baseUrl: 'https://www.openllm.sh/v1',
    secretEnvName: 'OPENLLM_API_KEY',
    modelsEndpoint: 'https://www.openllm.sh/v1/models',
  },
};

/**
 * Canlı API testlerinden geçen, hızlı ve ücretsiz kullanılabilen 4 model.
 * Testlerde hata veren (401/403/408/429/503) veya ücretli anahtar gerektiren tüm modeller
 * "freeTier: false" (Ücretli · Plus) olarak işaretlenir.
 */
export const VERIFIED_FREE_MODEL_IDS = new Set<string>([
  'gemini-3-1-flash-lite',
  'gemini-3-5-flash-lite',
  'openrouter:nemotron-3-5-super-free',
  'openrouter:glm-5-3-free',
]);

/**
 * Google tarafından kapatılan/devre dışı bırakılan (HTTP 404 dönen) eski Gemini kimliklerini
 * canlı çalışan Google Gemini modellerine otomatik yükselten eşleme tablosu.
 */
export const RETIRED_GEMINI_UI_ALIASES: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3-5-flash-lite',
  'gemini-2-5-flash': 'gemini-3-5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3-5-flash-lite',
  'gemini-2-5-flash-lite': 'gemini-3-5-flash-lite',
  'gemini-3-flash-preview': 'gemini-3-5-flash-lite',
  'gemini-3.0-flash-preview': 'gemini-3-5-flash-lite',
  'gemini-flash-lite-latest': 'gemini-3-5-flash-lite',
  'gemini-flash-latest': 'gemini-3-5-flash-lite',
  'gemini-3.1-flash-lite-preview': 'gemini-3-1-flash-lite',
  'gemini-2.5-pro': 'gemini-3-1-flash-lite',
  'gemini-2-5-pro': 'gemini-3-1-flash-lite',
  'gemini-3.1-pro-preview': 'gemini-3-1-flash-lite',
  'gemini-3-1-pro-preview': 'gemini-3-1-flash-lite',
  'gemini-3-1-pro': 'gemini-3-1-flash-lite',
  'gemini-3-8-pro': 'gemini-3-1-flash-lite',
  'gemini-3-8-flash': 'gemini-3-5-flash-lite',
  'gemini-3-8-live-think': 'gemini-3-5-flash-lite',
  'unorouter:gemini-2-5-flash': 'unorouter:gemini-3-5-flash-lite',
  'unorouter:gemini-2.5-flash': 'unorouter:gemini-3-5-flash-lite',
};

export const RETIRED_GEMINI_UPSTREAM_ALIASES: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2-5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2-5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-3-flash-preview': 'gemini-3.5-flash-lite',
  'gemini-3.0-flash-preview': 'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest': 'gemini-3.5-flash-lite',
  'gemini-flash-latest': 'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview': 'gemini-3.1-flash-lite',
  'gemini-2.5-pro': 'gemini-3.1-flash-lite',
  'gemini-2-5-pro': 'gemini-3.1-flash-lite',
  'gemini-3.1-pro-preview': 'gemini-3.1-flash-lite',
  'gemini-3-1-pro-preview': 'gemini-3.1-flash-lite',
  'gemini-3-1-pro': 'gemini-3.1-flash-lite',
  'gemini-3-8-pro': 'gemini-3.1-flash-lite',
  'gemini-3-8-flash': 'gemini-3.5-flash-lite',
  'gemini-3-8-live-think': 'gemini-3.5-flash-lite',
};

export function normalizeLegacyModelId(id: string): string {
  const clean = String(id || '').trim();
  if (!clean) return DEFAULT_MODEL_ID;
  return RETIRED_GEMINI_UI_ALIASES[clean.toLowerCase()] || clean;
}

export const ALL_MODELS_CONFIG: ModelDefinition[] = [
  // --- GOOGLE GEMINI (RESMİ) ---
  {
    id: 'gemini-3-1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    provider: 'gemini',
    modelId: 'gemini-3.1-flash-lite',
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'Google Gemini',
    badge: 'Ücretsiz · Canlı',
    freeTier: true,
    description: 'Resmi Google GenAI SDK. Canlı doğrulandı, düşük gecikme ve 1M bağlam.',
  },
  {
    id: 'gemini-3-5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'Google Gemini',
    badge: 'Ücretsiz · Canlı',
    freeTier: true,
    description: 'Canlı doğrulandı. Dengeli çok modlu hızlı Google Gemini motoru.',
  },
  {
    id: 'gemini-3-5-flash',
    label: 'Gemini 3.5 Flash',
    provider: 'gemini',
    modelId: 'gemini-3.5-flash',
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'Google Gemini',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Yüksek kapasiteli Google Gemini 3.5 Flash (Plus/Pro API planı gerektirir).',
  },
  {
    id: 'gemini-3-6-flash',
    label: 'Gemini 3.6 Flash',
    provider: 'gemini',
    modelId: 'gemini-3.6-flash',
    isReasoning: true,
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'Google Gemini',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Google 3.6 Flash yüksek kaliteli akıl yürütme modeli (Plus/Pro erişimi gerektirir).',
  },
  {
    id: 'gemma-4-31b-it',
    label: 'Google Gemma 4 31B',
    provider: 'gemini',
    modelId: 'gemma-4-31b-it',
    defaultMaxTokens: 8192,
    contextLength: 128000,
    category: 'Google Gemini',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Google Gemma 4 31B (Yoğun sunucu yükü nedeniyle Plus/Pro planına ayrılmıştır).',
  },

  // --- OPENROUTER MODELLERİ (OpenAI Uyumlu Düz Fetch) ---
  {
    id: 'openrouter:nemotron-3-5-super-free',
    label: 'NVIDIA Nemotron 3.5 Super (Ücretsiz)',
    provider: 'openrouter',
    modelId: 'nvidia/nemotron-3.5-super-vl:free',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretsiz · Canlı',
    freeTier: true,
    description: 'Canlı doğrulandı. OpenRouter üzerinden ücretsiz NVIDIA Nemotron 3.5 Super.',
  },
  {
    id: 'openrouter:glm-5-3-free',
    label: 'Z-AI GLM 5.3 (Ücretsiz)',
    provider: 'openrouter',
    modelId: 'z-ai/glm-5.3:free',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretsiz · Canlı',
    freeTier: true,
    description: 'Canlı doğrulandı. OpenRouter üzerinden ücretsiz GLM 5.3 genel sohbet modeli.',
  },
  {
    id: 'openrouter:gemma-4-31b-free',
    label: 'Google Gemma 4 31B (OpenRouter)',
    provider: 'openrouter',
    modelId: 'google/gemma-4-31b-it:free',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Hız limiti nedeniyle yalnızca Plus/Pro özel API anahtarıyla kullanılabilir.',
  },
  {
    id: 'openrouter:gemma-4-26b-free',
    label: 'Google Gemma 4 26B (OpenRouter)',
    provider: 'openrouter',
    modelId: 'google/gemma-4-26b-a4b-it:free',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Hız limiti nedeniyle yalnızca Plus/Pro özel API anahtarıyla kullanılabilir.',
  },
  {
    id: 'openrouter:deepseek-v4-1-flash',
    label: 'DeepSeek V4.1 Flash',
    provider: 'openrouter',
    modelId: 'deepseek/deepseek-v4.1-flash',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'OpenRouter üzerinden DeepSeek V4.1 Flash (Ücretli API kredisi gerektirir).',
  },
  {
    id: 'openrouter:deepseek-chat',
    label: 'DeepSeek V3 Chat',
    provider: 'openrouter',
    modelId: 'deepseek/deepseek-chat',
    defaultMaxTokens: 4096,
    contextLength: 64000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'DeepSeek genel amaçlı diyalog modeli (Ücretli API kredisi gerektirir).',
  },
  {
    id: 'openrouter:claude-sonnet-5-5',
    label: 'Anthropic Claude Sonnet 5.5',
    provider: 'openrouter',
    modelId: 'anthropic/claude-sonnet-5.5',
    defaultMaxTokens: 8192,
    contextLength: 200000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Kodlama ve analizde üst düzey Anthropic Claude modeli (Plus planı).',
  },
  {
    id: 'openrouter:gpt-4o',
    label: 'OpenAI GPT-4o',
    provider: 'openrouter',
    modelId: 'openai/gpt-4o',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'OpenAI amiral gemisi çok modlu model (Plus planı).',
  },
  {
    id: 'openrouter:gpt-4o-mini',
    label: 'OpenAI GPT-4o Mini',
    provider: 'openrouter',
    modelId: 'openai/gpt-4o-mini',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'OpenRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'Hızlı OpenAI modeli (Ücretli API kredisi gerektirir).',
  },

  // --- UNOROUTER MODELLERİ (OpenAI Uyumlu Düz Fetch) ---
  {
    id: 'unorouter:gemini-3-1-flash-lite-free',
    label: 'UnoRouter Gemini 3.1 Flash Lite',
    provider: 'unorouter',
    modelId: 'gemini-3.1-flash-lite:free',
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter API geçidi (Geçerli ücretli UnoRouter anahtarı gerektirir).',
  },
  {
    id: 'unorouter:glm-4-5-flash-free',
    label: 'UnoRouter GLM 4.5 Flash',
    provider: 'unorouter',
    modelId: 'glm-4.5-flash:free',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter geçidi üzerinden GLM 4.5 Flash (Plus planı).',
  },
  {
    id: 'unorouter:gpt-6-astra',
    label: 'UnoRouter GPT-6 Astra',
    provider: 'unorouter',
    modelId: 'gpt-6-astra',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter API geçidi üzerinden GPT-6 Astra (Plus planı).',
  },
  {
    id: 'unorouter:claude-sonnet-5-5',
    label: 'UnoRouter Claude Sonnet 5.5',
    provider: 'unorouter',
    modelId: 'claude-sonnet-5-5_1m_',
    defaultMaxTokens: 8192,
    contextLength: 200000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter geçidi üzerinden Anthropic Claude Sonnet 5.5 (Plus planı).',
  },
  {
    id: 'unorouter:deepseek-v4-1-flash',
    label: 'UnoRouter DeepSeek V4.1 Flash',
    provider: 'unorouter',
    modelId: 'deepseek-v4.1-flash-1017',
    defaultMaxTokens: 4096,
    contextLength: 128000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter üzerinden DeepSeek V4.1 Flash (Plus planı).',
  },
  {
    id: 'unorouter:gemini-3-5-flash-lite',
    label: 'UnoRouter Gemini 3.5 Flash Lite',
    provider: 'unorouter',
    modelId: 'gemini-3.5-flash-lite',
    defaultMaxTokens: 8192,
    contextLength: 1000000,
    category: 'UnoRouter',
    badge: 'Ücretli · Plus',
    freeTier: false,
    description: 'UnoRouter geçidi üzerinden Google Gemini 3.5 Flash Lite (Plus planı).',
  },
];

export const DEFAULT_MODEL_ID = 'gemini-3-1-flash-lite';

export function getModelById(id: string): ModelDefinition | undefined {
  return ALL_MODELS_CONFIG.find((m) => m.id === id || m.modelId === id);
}

export function isModelFreeTier(modelId: string): boolean {
  const clean = String(modelId || '').trim();
  // Sadece birebir doğrulanmış canlı 4 model ücretsizdir:
  if (VERIFIED_FREE_MODEL_IDS.has(clean)) {
    return true;
  }
  const def = ALL_MODELS_CONFIG.find((m) => m.id === clean || m.modelId === clean);
  return Boolean(def && def.freeTier && VERIFIED_FREE_MODEL_IDS.has(def.id));
}

export function getProviderConfig(provider: ProviderType): ProviderEndpointConfig {
  return PROVIDER_CONFIGS[provider];
}
