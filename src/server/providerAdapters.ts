import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  ALL_MODELS_CONFIG,
  DEFAULT_SYSTEM_INSTRUCTION,
  getModelById,
  PROVIDER_CONFIGS,
  ProviderType,
  RETIRED_GEMINI_UPSTREAM_ALIASES,
} from '../config/models.ts';
import { extractGeminiPartsTextAndThoughts } from '../utils/diagnosticsLogic.ts';

export interface ChatMessagePayload {
  role: 'system' | 'user' | 'assistant';
  content: string;
  inlineAttachment?: {
    mimeType: string;
    data: string;
  };
}

export interface StreamChatInput {
  model: string;
  messages: ChatMessagePayload[];
  system?: string;
  params?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
    isReasoning?: boolean;
  };
  onDelta?: (deltaText: string) => void;
  signal?: AbortSignal;
  requestId?: string;
  fetchImpl?: typeof fetch;
}

export interface StreamChatResult {
  requestId: string;
  text: string;
  thinkingSteps?: string[];
  resolvedModel: string;
  provider: ProviderType;
  inputTokens: number;
  outputTokens: number;
  finishReason?: string;
  latencyMs: number;
  statusCode: number;
}

export interface TechnicalErrorDetail {
  requestId: string;
  httpStatus: number;
  provider: ProviderType;
  model: string;
  rawError: string;
  userMessage: string;
  retryAfterHeader?: string | null;
  finishReason?: string;
}

export class ProviderApiError extends Error {
  public details: TechnicalErrorDetail;
  constructor(details: TechnicalErrorDetail) {
    super(details.userMessage);
    this.name = 'ProviderApiError';
    this.details = details;
  }
}

export interface EnvStatusMap {
  GEMINI_API_KEY: boolean;
  OPENROUTER_API_KEY: boolean;
  UNOROUTER_API_KEY: boolean;
  gemini: boolean;
  openrouter: boolean;
  unorouter: boolean;
}

/**
 * Checks which provider API keys are present in process.env.
 * Strictly returns booleans — NEVER exposes any secret string or prefix.
 */
export function getEnvStatus(): EnvStatusMap {
  const gemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const openrouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const unorouter = Boolean(
    process.env.UNOROUTER_API_KEY?.trim() || process.env.UnoRounter?.trim()
  );
  return {
    GEMINI_API_KEY: gemini,
    OPENROUTER_API_KEY: openrouter,
    UNOROUTER_API_KEY: unorouter,
    gemini,
    openrouter,
    unorouter,
  };
}

/**
 * Reads provider secret key securely from process.env on the server.
 */
function getProviderSecret(provider: ProviderType): string {
  if (provider === 'unorouter') {
    return (
      process.env.UNOROUTER_API_KEY ||
      process.env.UnoRounter ||
      ''
    ).trim();
  }
  const envName = PROVIDER_CONFIGS[provider]?.secretEnvName;
  return envName ? String(process.env[envName] || '').trim() : '';
}

/**
 * Maps raw HTTP errors to clear, actionable Turkish user messages.
 */
export function formatTurkishProviderError(
  status: number,
  provider: ProviderType,
  model: string,
  rawMsg: string
): string {
  const providerLabel =
    provider === 'gemini'
      ? 'Google Gemini'
      : PROVIDER_CONFIGS[provider]?.name || provider;

  if (status === 401) {
    const keyName =
      PROVIDER_CONFIGS[provider]?.secretEnvName || 'API_KEY';
    return `${providerLabel} API anahtarı geçersiz veya eksik (${keyName}). Lütfen sunucu Secrets / ortam değişkenlerini kontrol edin.`;
  }
  if (status === 403) {
    return `${providerLabel} üzerinde "${model}" modeline erişim izni yok (HTTP 403). Anahtar geçerli; bu model mevcut planda açık olmayabilir. Farklı bir model seçin.`;
  }
  if (status === 402) {
    return `${providerLabel} hesap kredisi veya bakiyesi yetersiz (HTTP 402). Lütfen sağlayıcı panelinden bakiye yükleyin veya ücretsiz modellere geçin.`;
  }
  if (status === 404) {
    return `${providerLabel} üzerinde "${model}" modeli bulunamadı veya devre dışı (HTTP 404).`;
  }
  if (status === 429) {
    const isFree = model.includes(':free') || model.includes('free');
    return `${providerLabel} hız/kota limiti aşıldı (HTTP 429).${
      isFree
        ? ' ":free" etiketi taşıyan modellerin dakikalık ve günlük istek limitleri düşüktür. Lütfen biraz bekleyin veya farklı bir modele geçin.'
        : ' Lütfen birkaç saniye bekleyip tekrar deneyin.'
    }`;
  }
  if (status >= 500) {
    return `${providerLabel} sunucu hatası (HTTP ${status}). Sağlayıcı geçici olarak yanıt veremiyor.`;
  }
  if (status === 408 || /timeout|timed out|aborted/i.test(rawMsg)) {
    return `${providerLabel} 60 saniye içinde yanıt vermedi (Zaman aşımı).`;
  }
  return `${providerLabel} API yanıtı alınamadı (HTTP ${status}): ${rawMsg}`;
}

/**
 * Parses HTTP Retry-After header (seconds or HTTP date) with exponential backoff fallback.
 */
export function parseRetryAfterMs(
  retryAfterHeader: string | null | undefined,
  attempt: number
): number {
  const backoff = Math.min(1200 * Math.pow(2, Math.max(0, attempt - 1)), 6000);
  if (!retryAfterHeader || !retryAfterHeader.trim()) {
    return backoff;
  }
  const trimmed = retryAfterHeader.trim();
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(Math.max(Math.round(asSeconds * 1000), 200), 10000);
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diff = parsedDate - Date.now();
    if (diff > 0) {
      return Math.min(Math.max(diff, 200), 10000);
    }
  }
  return backoff;
}

/**
 * Extracts strictly the answer text from OpenAI-compatible message.content / delta.content.
 * Supports string or content parts array ({ type: 'text', text }).
 * NEVER returns reasoning / reasoning_content as answer text.
 */
export function extractOpenAiContentText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          (part as { type?: string }).type === 'text' &&
          typeof (part as { text?: unknown }).text === 'string'
        ) {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

/**
 * Resolves provider + upstream model ID from a user-requested model identifier.
 * Unknown bare IDs without a known config entry are checked against provider rules:
 * - known ID in ALL_MODELS_CONFIG -> exact provider & modelId
 * - 'unorouter:...' -> provider 'unorouter'
 * - 'vendor/model' (contains '/') -> provider 'openrouter'
 * - 'gemini-...' or 'gemma-...' -> provider 'gemini'
 * - anything else unrecognized -> 'unknown' so caller receives a real 404 Turkish error!
 */
export function resolveProviderAndModel(requestedModel: string): {
  provider: ProviderType;
  upstreamModel: string;
  isReasoning: boolean;
  defaultMaxTokens: number;
  knownInConfig: boolean;
} {
  const clean = String(requestedModel || '').trim();
  const retiredGoogleTarget = RETIRED_GEMINI_UPSTREAM_ALIASES[clean.toLowerCase()];
  if (retiredGoogleTarget) {
    return {
      provider: 'gemini',
      upstreamModel: retiredGoogleTarget,
      isReasoning: false,
      defaultMaxTokens: 8192,
      knownInConfig: true,
    };
  }

  const modelDef = getModelById(clean);
  if (modelDef) {
    return {
      provider: modelDef.provider,
      upstreamModel: modelDef.modelId,
      isReasoning: Boolean(modelDef.isReasoning),
      defaultMaxTokens: modelDef.defaultMaxTokens || 4096,
      knownInConfig: true,
    };
  }

  if (clean.startsWith('unorouter:')) {
    const rawId = clean.replace(/^unorouter:/, '');
    return {
      provider: 'unorouter',
      upstreamModel: rawId,
      isReasoning: /\b(r1|reason|o1|o3|o4)\b/i.test(rawId),
      defaultMaxTokens: 4096,
      knownInConfig: false,
    };
  }

  // Çok modelli yönlendiriciler: "<sağlayıcı>:<upstream-model>" (ör. "requesty:google/gemma-4-31b-it")
  const prefixedMatch = clean.match(/^([a-z][a-z0-9-]*):(.+)$/i);
  if (prefixedMatch) {
    const prefix = prefixedMatch[1].toLowerCase() as ProviderType;
    if (
      prefix !== 'gemini' &&
      PROVIDER_CONFIGS[prefix] &&
      prefixedMatch[2].trim()
    ) {
      const upstream = prefixedMatch[2].trim();
      return {
        provider: prefix,
        upstreamModel: upstream,
        isReasoning: /\b(r1|reason|thinking|o1|o3|o4)\b/i.test(upstream),
        defaultMaxTokens: 4096,
        knownInConfig: false,
      };
    }
  }

  if (clean.includes('/')) {
    return {
      provider: 'openrouter',
      upstreamModel: clean.replace(/^openrouter:/, ''),
      isReasoning: /\b(r1|reason|o1|o3|o4)\b/i.test(clean),
      defaultMaxTokens: 4096,
      knownInConfig: false,
    };
  }

  if (/^(gemini|gemma|learnlm)-/i.test(clean)) {
    return {
      provider: 'gemini',
      upstreamModel: clean,
      isReasoning: /thinking|reason/i.test(clean),
      defaultMaxTokens: 8192,
      knownInConfig: false,
    };
  }

  // Unrecognized model ID — throw explicit 404 instead of silently overriding to Gemini!
  throw new ProviderApiError({
    requestId: crypto.randomUUID(),
    httpStatus: 404,
    provider: 'gemini',
    model: clean || '(boş)',
    rawError: `Model "${clean}" yapılandırmada bulunamadı ve geçerli bir sağlayıcı ön ekine sahip değil.`,
    userMessage: `Seçilen "${clean}" modeli bulunamadı (HTTP 404). Lütfen model listesinden geçerli bir model seçin.`,
  });
}

function logStructuredProviderCall(meta: {
  requestId: string;
  provider: ProviderType;
  model: string;
  resolvedModel?: string;
  statusCode: number;
  latencyMs: number;
  finishReason?: string;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
}) {
  // Strictly NO secret keys or Authorization headers logged
  const payload = {
    ts: new Date().toISOString(),
    event: 'ai_provider_call',
    requestId: meta.requestId,
    provider: meta.provider,
    model: meta.model,
    ...(meta.resolvedModel ? { resolvedModel: meta.resolvedModel } : {}),
    statusCode: meta.statusCode,
    latencyMs: meta.latencyMs,
    ...(meta.finishReason ? { finishReason: meta.finishReason } : {}),
    ...(typeof meta.inputTokens === 'number'
      ? { inputTokens: meta.inputTokens }
      : {}),
    ...(typeof meta.outputTokens === 'number'
      ? { outputTokens: meta.outputTokens }
      : {}),
    ...(meta.error ? { error: meta.error.slice(0, 240) } : {}),
  };
  if (meta.error) {
    console.warn(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Builds an OpenAI-compatible request payload in standard format.
 * Never truncates message history; keeps system instruction first.
 */
export function buildOpenAiRequestBody(opts: {
  model: string;
  messages: ChatMessagePayload[];
  system?: string;
  stream: boolean;
  maxTokens: number;
  temperature?: number;
  isReasoning?: boolean;
  omitTemperature?: boolean;
  useLegacyMaxTokensField?: boolean;
}): {
  body: Record<string, unknown>;
  formattedMessages: { role: 'system' | 'user' | 'assistant'; content: string }[];
} {
  const formattedMessages: {
    role: 'system' | 'user' | 'assistant';
    content: string;
  }[] = [];

  const effectiveSystem = (opts.system || DEFAULT_SYSTEM_INSTRUCTION).trim();
  if (effectiveSystem) {
    formattedMessages.push({ role: 'system', content: effectiveSystem });
  }

  for (const m of opts.messages) {
    if (m.content && m.content.trim()) {
      formattedMessages.push({
        role: m.role,
        content: m.content,
      });
    }
  }

  if (
    formattedMessages.length === 0 ||
    !formattedMessages.some((m) => m.role === 'user')
  ) {
    formattedMessages.push({ role: 'user', content: 'Merhaba' });
  }

  const shouldOmitTemp = Boolean(opts.omitTemperature || opts.isReasoning);
  const useMaxCompletion =
    Boolean(opts.isReasoning) && !opts.useLegacyMaxTokensField;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: formattedMessages,
    stream: opts.stream,
    ...(useMaxCompletion
      ? { max_completion_tokens: opts.maxTokens }
      : { max_tokens: opts.maxTokens }),
    ...(!shouldOmitTemp && typeof opts.temperature === 'number'
      ? { temperature: opts.temperature }
      : {}),
  };

  return { body, formattedMessages };
}

/**
 * Central Stream & Chat Execution Adapter for OpenRouter, UnoRouter, and Google Gemini
 */
export async function streamChat(
  input: StreamChatInput
): Promise<StreamChatResult> {
  const reqStart = Date.now();
  const requestId = input.requestId || crypto.randomUUID();
  const resolved = resolveProviderAndModel(input.model);
  const secretKey = getProviderSecret(resolved.provider);

  if (!secretKey) {
    const keyName =
      PROVIDER_CONFIGS[resolved.provider]?.secretEnvName || 'API_KEY';
    const errMsg = `${PROVIDER_CONFIGS[resolved.provider].name} API anahtarı (${keyName}) sunucuda tanımlı değil. Lütfen platform Settings > Secrets bölümünden ekleyin.`;
    const errDetail: TechnicalErrorDetail = {
      requestId,
      httpStatus: 401,
      provider: resolved.provider,
      model: resolved.upstreamModel,
      rawError: `Missing secret env: ${keyName}`,
      userMessage: errMsg,
    };
    logStructuredProviderCall({
      requestId,
      provider: resolved.provider,
      model: resolved.upstreamModel,
      statusCode: 401,
      latencyMs: Date.now() - reqStart,
      error: errDetail.rawError,
    });
    throw new ProviderApiError(errDetail);
  }

  const systemInstruction = (
    input.system || DEFAULT_SYSTEM_INSTRUCTION
  ).trim();

  if (resolved.provider === 'gemini') {
    return executeGeminiOfficial({
      requestId,
      model: resolved.upstreamModel,
      messages: input.messages,
      system: systemInstruction,
      params: {
        ...input.params,
        maxTokens: input.params?.maxTokens || resolved.defaultMaxTokens,
      },
      onDelta: input.onDelta,
      signal: input.signal,
      secretKey,
      reqStart,
    });
  }

  return executeOpenAiCompatibleWithRetry({
    requestId,
    provider: resolved.provider,
    model: resolved.upstreamModel,
    messages: input.messages,
    system: systemInstruction,
    params: {
      ...input.params,
      maxTokens: input.params?.maxTokens || resolved.defaultMaxTokens,
      isReasoning: input.params?.isReasoning ?? resolved.isReasoning,
    },
    onDelta: input.onDelta,
    signal: input.signal,
    secretKey,
    reqStart,
    fetchImpl: input.fetchImpl,
  });
}

/**
 * Executes chat using @google/genai SDK strictly on server.
 * Adheres to AI Studio Gemini conventions (roles: 'user' | 'model').
 */
async function executeGeminiOfficial(opts: {
  requestId: string;
  model: string;
  messages: ChatMessagePayload[];
  system: string;
  params?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
  };
  onDelta?: (deltaText: string) => void;
  signal?: AbortSignal;
  secretKey: string;
  reqStart: number;
}): Promise<StreamChatResult> {
  const {
    requestId,
    model,
    messages,
    system,
    params,
    onDelta,
    signal,
    secretKey,
    reqStart,
  } = opts;
  const ai = new GoogleGenAI({ apiKey: secretKey });
  const stream = params?.stream !== false;
  const effectiveMaxTokens = params?.maxTokens || 4096;
  const effectiveTemp =
    typeof params?.temperature === 'number' ? params.temperature : 0.7;

  const contents = messages
    .filter((m) => (m.content && m.content.trim().length > 0) || m.inlineAttachment)
    .map((m) => {
      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];
      if (m.inlineAttachment?.data && m.inlineAttachment?.mimeType) {
        parts.push({
          inlineData: {
            mimeType: m.inlineAttachment.mimeType,
            data: m.inlineAttachment.data,
          },
        });
      }
      if (m.content && m.content.trim()) {
        parts.push({ text: m.content });
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Merhaba' }] });
  }

  const timeoutSignal = AbortSignal.timeout(60000);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  try {
    if (stream) {
      const streamResp = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          abortSignal: combinedSignal,
          ...(system ? { systemInstruction: system } : {}),
          maxOutputTokens: effectiveMaxTokens,
          temperature: effectiveTemp,
        },
      });

      let fullText = '';
      const thoughts: string[] = [];
      let measuredInTokens = 0;
      let measuredOutTokens = 0;
      let finishReason = 'stop';

      for await (const chunk of streamResp) {
        const chunkCand = (
          chunk as {
            candidates?: Array<{
              finishReason?: string;
              content?: { parts?: Array<{ text?: string; thought?: boolean }> };
            }>;
          }
        ).candidates?.[0];
        if (chunkCand?.finishReason) {
          finishReason = String(chunkCand.finishReason).toLowerCase();
        }
        const extracted = extractGeminiPartsTextAndThoughts(
          chunkCand?.content?.parts,
          chunk.text
        );
        if (extracted.thoughts.length > 0) {
          for (const t of extracted.thoughts) {
            if (t && !thoughts.includes(t)) thoughts.push(t);
          }
        }
        if (extracted.text) {
          fullText += extracted.text;
          onDelta?.(extracted.text);
        }
        const usage = (
          chunk as {
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
            };
          }
        ).usageMetadata;
        if (usage?.promptTokenCount) {
          measuredInTokens = Number(usage.promptTokenCount);
        }
        if (usage?.candidatesTokenCount) {
          measuredOutTokens = Number(usage.candidatesTokenCount);
        }
      }

      const trimmedText = fullText.trim();
      if (!trimmedText) {
        throw new Error(
          finishReason === 'max_tokens' || finishReason === 'length'
            ? 'Gemini maxOutputTokens limit reached with empty output'
            : 'Gemini stream returned empty text'
        );
      }

      const latencyMs = Date.now() - reqStart;
      const inTokens =
        measuredInTokens ||
        Math.round(
          messages.reduce((acc, m) => acc + (m.content?.length || 0), 0) / 4
        );
      const outTokens =
        measuredOutTokens || Math.round(trimmedText.length / 4);

      logStructuredProviderCall({
        requestId,
        provider: 'gemini',
        model,
        resolvedModel: model,
        statusCode: 200,
        latencyMs,
        finishReason,
        inputTokens: inTokens,
        outputTokens: outTokens,
      });

      return {
        requestId,
        text: trimmedText,
        ...(thoughts.length > 0 ? { thinkingSteps: thoughts.slice(0, 8) } : {}),
        resolvedModel: model,
        provider: 'gemini',
        inputTokens: inTokens,
        outputTokens: outTokens,
        finishReason,
        latencyMs,
        statusCode: 200,
      };
    }

    const resp = await ai.models.generateContent({
      model,
      contents,
      config: {
        abortSignal: combinedSignal,
        ...(system ? { systemInstruction: system } : {}),
        maxOutputTokens: effectiveMaxTokens,
        temperature: effectiveTemp,
      },
    });

    const firstCand = (
      resp as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      }
    ).candidates?.[0];
    const finishReason = firstCand?.finishReason
      ? String(firstCand.finishReason).toLowerCase()
      : 'stop';
    const extracted = extractGeminiPartsTextAndThoughts(
      firstCand?.content?.parts,
      resp.text
    );
    const trimmedText = extracted.text.trim();
    if (!trimmedText) {
      throw new Error('Gemini returned empty text');
    }

    const latencyMs = Date.now() - reqStart;
    const usage = (
      resp as {
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      }
    ).usageMetadata;
    const inTokens =
      usage?.promptTokenCount ||
      Math.round(
        messages.reduce((acc, m) => acc + (m.content?.length || 0), 0) / 4
      );
    const outTokens =
      usage?.candidatesTokenCount || Math.round(trimmedText.length / 4);

    logStructuredProviderCall({
      requestId,
      provider: 'gemini',
      model,
      resolvedModel: model,
      statusCode: 200,
      latencyMs,
      finishReason,
      inputTokens: inTokens,
      outputTokens: outTokens,
    });

    return {
      requestId,
      text: trimmedText,
      ...(extracted.thoughts.length > 0
        ? { thinkingSteps: extracted.thoughts.slice(0, 8) }
        : {}),
      resolvedModel: model,
      provider: 'gemini',
      inputTokens: inTokens,
      outputTokens: outTokens,
      finishReason,
      latencyMs,
      statusCode: 200,
    };
  } catch (err: unknown) {
    const rawError = err instanceof Error ? err.message : String(err);
    let status = 500;
    if (/429|quota|rate limit|resource_exhausted/i.test(rawError)) status = 429;
    else if (/503|unavailable|high demand|overloaded/i.test(rawError)) status = 503;
    else if (/404|not found|is not supported/i.test(rawError)) status = 404;
    else if (/401|403|unauthorized|api key|permission_denied/i.test(rawError))
      status = 401;
    else if (/timeout|timed out|aborted/i.test(rawError)) status = 408;

    logStructuredProviderCall({
      requestId,
      provider: 'gemini',
      model,
      statusCode: status,
      latencyMs: Date.now() - reqStart,
      error: rawError,
    });

    throw new ProviderApiError({
      requestId,
      httpStatus: status,
      provider: 'gemini',
      model,
      rawError,
      userMessage: formatTurkishProviderError(status, 'gemini', model, rawError),
    });
  }
}

/**
 * Executes OpenAI-compatible fetch calls with:
 * - 60s timeout
 * - Up to 2 retries on 429/502/503 respecting Retry-After + exponential backoff
 * - 400 unsupported parameter stripping (temperature, max_completion_tokens)
 * - Automatic 1-time max_tokens increase & retry when finish_reason === 'length' & content empty
 * - SSE comment line skipping (: OPENROUTER PROCESSING) and [DONE] handling
 * - Non-streaming fallback if SSE stream breaks without text
 */
export async function executeOpenAiCompatibleWithRetry(opts: {
  requestId: string;
  provider: Exclude<ProviderType, 'gemini'>;
  model: string;
  messages: ChatMessagePayload[];
  system: string;
  params?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
    isReasoning?: boolean;
  };
  onDelta?: (deltaText: string) => void;
  signal?: AbortSignal;
  secretKey: string;
  reqStart: number;
  fetchImpl?: typeof fetch;
}): Promise<StreamChatResult> {
  let transientAttempt = 0;
  const maxTransientRetries = 2;
  let omitTemperature = Boolean(opts.params?.isReasoning);
  let useLegacyMaxTokens = false;
  let currentMaxTokens = opts.params?.maxTokens || 4096;
  let forceNonStream = opts.params?.stream === false;
  let lengthRetried = false;
  let paramRetried = false;
  let streamFallbackUsed = false;

  while (true) {
    try {
      const result = await executeOpenAiCompatibleSingle({
        ...opts,
        params: {
          ...opts.params,
          maxTokens: currentMaxTokens,
          stream: !forceNonStream,
          temperature: omitTemperature
            ? undefined
            : (opts.params?.temperature ?? 0.7),
        },
        omitTemperature,
        useLegacyMaxTokens,
      });

      logStructuredProviderCall({
        requestId: opts.requestId,
        provider: opts.provider,
        model: opts.model,
        resolvedModel: result.resolvedModel,
        statusCode: result.statusCode,
        latencyMs: result.latencyMs,
        finishReason: result.finishReason,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });

      return result;
    } catch (err) {
      if (opts.signal?.aborted) {
        throw err;
      }
      if (err instanceof ProviderApiError) {
        const { httpStatus, rawError, finishReason, retryAfterHeader } =
          err.details;

        // 1) finish_reason === 'length' with empty content -> increase max_tokens & retry ONCE
        if (finishReason === 'length' && !lengthRetried) {
          lengthRetried = true;
          currentMaxTokens = Math.min(
            Math.max(currentMaxTokens * 2, 4096),
            16384
          );
          continue;
        }

        // 2) 400 Unsupported parameter (e.g. temperature or max_completion_tokens)
        if (httpStatus === 400 && !paramRetried) {
          if (/max_completion_tokens/i.test(rawError) && !useLegacyMaxTokens) {
            paramRetried = true;
            useLegacyMaxTokens = true;
            continue;
          }
          if (
            /temperature|top_p|unsupported.*param/i.test(rawError) &&
            !omitTemperature
          ) {
            paramRetried = true;
            omitTemperature = true;
            continue;
          }
        }

        // 3) 429 / 502 / 503 transient retry with Retry-After + exponential backoff (max 2)
        if (
          (httpStatus === 429 || httpStatus === 502 || httpStatus === 503) &&
          transientAttempt < maxTransientRetries
        ) {
          transientAttempt++;
          const delayMs = parseRetryAfterMs(retryAfterHeader, transientAttempt);
          await sleep(delayMs);
          continue;
        }

        // 4) Streaming failure -> fall back to non-streaming mode once
        if (
          !forceNonStream &&
          !streamFallbackUsed &&
          /stream|event-stream|network|premature/i.test(rawError)
        ) {
          streamFallbackUsed = true;
          forceNonStream = true;
          continue;
        }

        logStructuredProviderCall({
          requestId: opts.requestId,
          provider: opts.provider,
          model: opts.model,
          statusCode: httpStatus,
          latencyMs: Date.now() - opts.reqStart,
          finishReason,
          error: rawError,
        });
        throw err;
      }
      throw err;
    }
  }
}

async function executeOpenAiCompatibleSingle(opts: {
  requestId: string;
  provider: Exclude<ProviderType, 'gemini'>;
  model: string;
  messages: ChatMessagePayload[];
  system: string;
  params?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
    isReasoning?: boolean;
  };
  omitTemperature?: boolean;
  useLegacyMaxTokens?: boolean;
  onDelta?: (deltaText: string) => void;
  signal?: AbortSignal;
  secretKey: string;
  reqStart: number;
  fetchImpl?: typeof fetch;
}): Promise<StreamChatResult> {
  const {
    requestId,
    provider,
    model,
    messages,
    system,
    params,
    onDelta,
    signal,
    secretKey,
    reqStart,
  } = opts;
  const doFetch = opts.fetchImpl || fetch;
  const isStream = params?.stream !== false;
  const maxTokens = params?.maxTokens || 4096;
  const providerCfg = PROVIDER_CONFIGS[provider];
  const endpoint = `${providerCfg.baseUrl}/chat/completions`;

  const { body: reqBody, formattedMessages } = buildOpenAiRequestBody({
    model,
    messages,
    system,
    stream: isStream,
    maxTokens,
    temperature: params?.temperature,
    isReasoning: params?.isReasoning,
    omitTemperature: opts.omitTemperature,
    useLegacyMaxTokensField: opts.useLegacyMaxTokens,
  });

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${secretKey}`,
  };

  if (provider === 'openrouter') {
    reqHeaders['HTTP-Referer'] =
      process.env.APP_URL || process.env.SHARED_APP_URL || 'https://arena.ai';
    reqHeaders['X-Title'] = 'Theo Arena AI';
  }

  const timeoutSignal = AbortSignal.timeout(60000);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  let resp: Response;
  try {
    resp = await doFetch(endpoint, {
      method: 'POST',
      signal: combinedSignal,
      headers: reqHeaders,
      body: JSON.stringify(reqBody),
      cache: 'no-store',
    });
  } catch (netErr) {
    const rawError =
      netErr instanceof Error ? netErr.message : String(netErr);
    const isTimeout = /timeout|timed out|aborted/i.test(rawError);
    throw new ProviderApiError({
      requestId,
      httpStatus: isTimeout ? 408 : 503,
      provider,
      model,
      rawError,
      userMessage: formatTurkishProviderError(
        isTimeout ? 408 : 503,
        provider,
        model,
        rawError
      ),
    });
  }

  const statusCode = resp.status;
  const retryAfterHeader = resp.headers?.get?.('retry-after') || null;

  if (!resp.ok) {
    const rawErrText = await resp.text().catch(() => '');
    let errJson: {
      error?: { message?: string; code?: string | number };
      message?: string;
    } = {};
    try {
      errJson = JSON.parse(rawErrText || '{}');
    } catch {
      errJson = {};
    }
    const rawError =
      errJson?.error?.message ||
      errJson?.message ||
      rawErrText.slice(0, 240) ||
      `HTTP ${statusCode}`;

    throw new ProviderApiError({
      requestId,
      httpStatus: statusCode,
      provider,
      model,
      rawError,
      userMessage: formatTurkishProviderError(
        statusCode,
        provider,
        model,
        rawError
      ),
      retryAfterHeader,
    });
  }

  const contentType = resp.headers?.get?.('content-type') || '';

  // 1) STREAMING SSE HANDLER
  if (isStream && resp.body && contentType.includes('text/event-stream')) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulatedText = '';
    let inTokens = 0;
    let outTokens = 0;
    let finishReason: string | undefined;
    let resolvedModel = model;

    let streamErrorEncountered = false;
    while (!streamErrorEncountered) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
      } else {
        buffer += decoder.decode(value, { stream: true });
      }

      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        // Ignore SSE comment lines (e.g. ": OPENROUTER PROCESSING", ": ping")
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;

        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;
        if (dataStr === '[DONE]') {
          streamErrorEncountered = true;
          break;
        }

        let parsed: {
          model?: string;
          choices?: {
            delta?: {
              content?: unknown;
              reasoning?: string | null;
              reasoning_content?: string | null;
            };
            message?: { content?: unknown };
            finish_reason?: string | null;
          }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string; code?: number };
        };
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          continue;
        }

        if (parsed.error?.message) {
          const errStatus = Number(parsed.error.code) || 400;
          throw new ProviderApiError({
            requestId,
            httpStatus: errStatus,
            provider,
            model,
            rawError: parsed.error.message,
            userMessage: formatTurkishProviderError(
              errStatus,
              provider,
              model,
              parsed.error.message
            ),
          });
        }

        if (parsed.model) resolvedModel = parsed.model;

        const choice = parsed.choices?.[0];
        if (choice?.finish_reason) finishReason = choice.finish_reason;

        // Read strictly content — NEVER leak reasoning / reasoning_content as answer
        const piece = extractOpenAiContentText(
          choice?.delta?.content ?? choice?.message?.content
        );
        if (piece) {
          accumulatedText += piece;
          onDelta?.(piece);
        }

        if (parsed.usage?.prompt_tokens) inTokens = parsed.usage.prompt_tokens;
        if (parsed.usage?.completion_tokens)
          outTokens = parsed.usage.completion_tokens;
      }

      if (done) break;
    }

    const trimmed = accumulatedText.trim();
    if (!trimmed) {
      if (finishReason === 'length') {
        throw new ProviderApiError({
          requestId,
          httpStatus: 200,
          provider,
          model,
          finishReason: 'length',
          rawError: 'Finish reason was length with empty content',
          userMessage:
            'Model yanıtı uzunluk sınırına (max_tokens) ulaştı ve metin üretemedi. Lütfen max_tokens değerini artırın.',
        });
      }
      throw new ProviderApiError({
        requestId,
        httpStatus: 200,
        provider,
        model,
        finishReason,
        rawError: 'Empty content returned from stream',
        userMessage:
          'Modelden boş yanıt alındı (yalnızca düşünme/akıl yürütme veya boş gövde döndü). Lütfen max_tokens değerini artırın veya farklı bir model seçin.',
      });
    }

    const latencyMs = Date.now() - reqStart;
    return {
      requestId,
      text: trimmed,
      resolvedModel,
      provider,
      inputTokens:
        inTokens ||
        Math.round(
          formattedMessages.reduce((acc, m) => acc + m.content.length, 0) / 4
        ),
      outputTokens: outTokens || Math.round(trimmed.length / 4),
      finishReason,
      latencyMs,
      statusCode,
    };
  }

  // 2) NON-STREAMING JSON HANDLER
  const payload = (await resp.json().catch(() => ({}))) as {
    model?: string;
    choices?: {
      message?: { content?: unknown };
      finish_reason?: string | null;
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string; code?: number };
  };

  if (payload.error?.message) {
    const errStatus = Number(payload.error.code) || 400;
    throw new ProviderApiError({
      requestId,
      httpStatus: errStatus,
      provider,
      model,
      rawError: payload.error.message,
      userMessage: formatTurkishProviderError(
        errStatus,
        provider,
        model,
        payload.error.message
      ),
    });
  }

  const choice = payload.choices?.[0];
  const text = extractOpenAiContentText(choice?.message?.content).trim();
  const finishReason = choice?.finish_reason || undefined;

  if (!text) {
    if (finishReason === 'length') {
      throw new ProviderApiError({
        requestId,
        httpStatus: 200,
        provider,
        model,
        finishReason: 'length',
        rawError: 'Finish reason was length with empty content',
        userMessage:
          'Model yanıtı uzunluk sınırına (max_tokens) ulaştı ve metin üretemedi. Lütfen max_tokens değerini artırın.',
      });
    }
    throw new ProviderApiError({
      requestId,
      httpStatus: 200,
      provider,
      model,
      finishReason,
      rawError: 'Empty content returned in JSON',
      userMessage: 'Modelden geçerli bir metin yanıtı alınamadı.',
    });
  }

  if (onDelta) {
    onDelta(text);
  }

  const latencyMs = Date.now() - reqStart;
  return {
    requestId,
    text,
    resolvedModel: payload.model || model,
    provider,
    inputTokens:
      payload.usage?.prompt_tokens ||
      Math.round(
        formattedMessages.reduce((acc, m) => acc + m.content.length, 0) / 4
      ),
    outputTokens: payload.usage?.completion_tokens || Math.round(text.length / 4),
    finishReason,
    latencyMs,
    statusCode,
  };
}

/**
 * Tests a single model end-to-end with a short non-streaming ping.
 */
export async function testModelConnection(modelId: string): Promise<{
  ok: boolean;
  requestId: string;
  provider: ProviderType;
  model: string;
  resolvedModel?: string;
  statusCode: number;
  latencyMs: number;
  finishReason?: string;
  preview?: string;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
  technicalDetail?: TechnicalErrorDetail;
}> {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  try {
    const result = await streamChat({
      requestId,
      model: modelId,
      messages: [
        { role: 'user', content: 'Bağlantı testi: Yalnızca tek kelimeyle "Tamam" yaz.' },
      ],
      params: {
        maxTokens: 128,
        temperature: 0.2,
        stream: false,
      },
    });
    return {
      ok: true,
      requestId: result.requestId,
      provider: result.provider,
      model: modelId,
      resolvedModel: result.resolvedModel,
      statusCode: result.statusCode,
      latencyMs: result.latencyMs,
      finishReason: result.finishReason,
      preview: result.text.slice(0, 120),
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    };
  } catch (err) {
    if (err instanceof ProviderApiError) {
      return {
        ok: false,
        requestId: err.details.requestId,
        provider: err.details.provider,
        model: modelId,
        statusCode: err.details.httpStatus,
        latencyMs: Date.now() - startedAt,
        error: err.details.userMessage,
        technicalDetail: err.details,
      };
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      requestId,
      provider: 'gemini',
      model: modelId,
      statusCode: 500,
      latencyMs: Date.now() - startedAt,
      error: rawMsg,
    };
  }
}

/**
 * Validates models in config against upstream provider /models endpoints.
 * Skips & warns cleanly when keys are absent or endpoints unreachable.
 */
export async function validateConfiguredModels(): Promise<{
  validatedAt: string;
  env: EnvStatusMap;
  warnings: string[];
  providers: Record<
    ProviderType,
    { ok: boolean; count: number; warning?: string; error?: string }
  >;
  models: Array<{
    id: string;
    label: string;
    modelId: string;
    provider: ProviderType;
    status: 'valid' | 'invalid' | 'unverified';
    error?: string;
  }>;
}> {
  const results: Array<{
    id: string;
    label: string;
    modelId: string;
    provider: ProviderType;
    status: 'valid' | 'invalid' | 'unverified';
    error?: string;
  }> = [];

  const warnings: string[] = [];
  const providerResults = Object.fromEntries(
    (Object.keys(PROVIDER_CONFIGS) as ProviderType[]).map((id) => [
      id,
      { ok: false, count: 0 },
    ])
  ) as Record<
    ProviderType,
    { ok: boolean; count: number; warning?: string; error?: string }
  >;

  const envs = getEnvStatus();

  // 1. Google Gemini Validation
  if (envs.gemini) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${getProviderSecret('gemini')}`,
        { signal: AbortSignal.timeout(10000), cache: 'no-store' }
      );
      if (resp.ok) {
        const data = (await resp.json()) as { models?: { name: string }[] };
        const geminiModelIds = new Set(
          (data.models || []).map((m) => m.name.replace(/^models\//, ''))
        );
        providerResults.gemini = { ok: true, count: geminiModelIds.size };

        for (const m of ALL_MODELS_CONFIG.filter(
          (cfg) => cfg.provider === 'gemini'
        )) {
          const isValid =
            geminiModelIds.has(m.modelId) ||
            geminiModelIds.has(`models/${m.modelId}`);
          results.push({
            id: m.id,
            label: m.label,
            modelId: m.modelId,
            provider: 'gemini',
            status: isValid ? 'valid' : 'invalid',
            error: isValid
              ? undefined
              : `Google /models kataloğunda "${m.modelId}" bulunamadı`,
          });
        }
      } else {
        const warn = `Google Gemini /models HTTP ${resp.status} döndürdü (doğrulama atlandı).`;
        warnings.push(warn);
        providerResults.gemini = { ok: false, count: 0, warning: warn, error: warn };
      }
    } catch (e) {
      const warn = `Google Gemini /models erişilemedi: ${String(e)}`;
      warnings.push(warn);
      providerResults.gemini = { ok: false, count: 0, warning: warn, error: warn };
    }
  } else {
    const warn = 'GEMINI_API_KEY tanımlı değil — Google Gemini doğrulaması atlandı.';
    warnings.push(warn);
    providerResults.gemini = { ok: false, count: 0, warning: warn, error: warn };
  }

  // 2. OpenRouter Validation
  if (envs.openrouter) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${getProviderSecret('openrouter')}` },
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = (await resp.json()) as { data?: { id: string }[] };
        const openrouterIds = new Set((data.data || []).map((m) => m.id));
        providerResults.openrouter = { ok: true, count: openrouterIds.size };

        for (const m of ALL_MODELS_CONFIG.filter(
          (cfg) => cfg.provider === 'openrouter'
        )) {
          const isValid = openrouterIds.has(m.modelId);
          results.push({
            id: m.id,
            label: m.label,
            modelId: m.modelId,
            provider: 'openrouter',
            status: isValid ? 'valid' : 'invalid',
            error: isValid
              ? undefined
              : `OpenRouter /models listesinde "${m.modelId}" eşleşmedi`,
          });
        }
      } else {
        const warn = `OpenRouter /models HTTP ${resp.status} döndürdü (doğrulama atlandı).`;
        warnings.push(warn);
        providerResults.openrouter = {
          ok: false,
          count: 0,
          warning: warn,
          error: warn,
        };
      }
    } catch (e) {
      const warn = `OpenRouter /models erişilemedi: ${String(e)}`;
      warnings.push(warn);
      providerResults.openrouter = {
        ok: false,
        count: 0,
        warning: warn,
        error: warn,
      };
    }
  } else {
    const warn =
      'OPENROUTER_API_KEY tanımlı değil — OpenRouter doğrulaması atlandı.';
    warnings.push(warn);
    providerResults.openrouter = {
      ok: false,
      count: 0,
      warning: warn,
      error: warn,
    };
  }

  // 3. UnoRouter Validation
  if (envs.unorouter) {
    try {
      const resp = await fetch(`${PROVIDER_CONFIGS.unorouter.modelsEndpoint}`, {
        headers: { Authorization: `Bearer ${getProviderSecret('unorouter')}` },
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = (await resp.json()) as { data?: { id: string }[] };
        const unorouterIds = new Set((data.data || []).map((m) => m.id));
        providerResults.unorouter = { ok: true, count: unorouterIds.size };

        for (const m of ALL_MODELS_CONFIG.filter(
          (cfg) => cfg.provider === 'unorouter'
        )) {
          const isValid = unorouterIds.has(m.modelId);
          results.push({
            id: m.id,
            label: m.label,
            modelId: m.modelId,
            provider: 'unorouter',
            status: isValid ? 'valid' : 'invalid',
            error: isValid
              ? undefined
              : `UnoRouter /models listesinde "${m.modelId}" eşleşmedi`,
          });
        }
      } else {
        const warn = `UnoRouter /models HTTP ${resp.status} döndürdü (doğrulama atlandı).`;
        warnings.push(warn);
        providerResults.unorouter = {
          ok: false,
          count: 0,
          warning: warn,
          error: warn,
        };
      }
    } catch (e) {
      const warn = `UnoRouter /models erişilemedi: ${String(e)}`;
      warnings.push(warn);
      providerResults.unorouter = {
        ok: false,
        count: 0,
        warning: warn,
        error: warn,
      };
    }
  } else {
    const warn =
      'UNOROUTER_API_KEY tanımlı değil — UnoRouter doğrulaması atlandı.';
    warnings.push(warn);
    providerResults.unorouter = {
      ok: false,
      count: 0,
      warning: warn,
      error: warn,
    };
  }

  for (const m of ALL_MODELS_CONFIG) {
    if (!results.some((r) => r.id === m.id)) {
      results.push({
        id: m.id,
        label: m.label,
        modelId: m.modelId,
        provider: m.provider,
        status: 'unverified',
        error: providerResults[m.provider]?.warning || 'Doğrulanamadı',
      });
    }
  }

  return {
    validatedAt: new Date().toISOString(),
    env: envs,
    warnings,
    providers: providerResults,
    models: results,
  };
}
