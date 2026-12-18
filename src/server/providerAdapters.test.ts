import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenAiRequestBody,
  executeOpenAiCompatibleWithRetry,
  extractOpenAiContentText,
  formatTurkishProviderError,
  getEnvStatus,
  parseRetryAfterMs,
  ProviderApiError,
  resolveProviderAndModel,
} from './providerAdapters.ts';
import { ALL_MODELS_CONFIG, getModelById } from '../config/models.ts';

test('formatTurkishProviderError maps 401, 402, 404, 429, 500 to clear Turkish explanations', () => {
  const err401 = formatTurkishProviderError(
    401,
    'openrouter',
    'openai/gpt-4o',
    'Invalid Key'
  );
  assert.equal(err401.includes('OPENROUTER_API_KEY'), true);
  assert.equal(err401.includes('geçersiz veya eksik'), true);

  const err402 = formatTurkishProviderError(
    402,
    'openrouter',
    'anthropic/claude-3.5-sonnet',
    'No credits'
  );
  assert.equal(err402.includes('kredisi veya bakiyesi yetersiz'), true);

  const err404 = formatTurkishProviderError(
    404,
    'unorouter',
    'unknown-model-xyz',
    'Not found'
  );
  assert.equal(err404.includes('bulunamadı'), true);

  const err429Free = formatTurkishProviderError(
    429,
    'openrouter',
    'deepseek/deepseek-r1:free',
    'Rate limited'
  );
  assert.equal(err429Free.includes('limitleri düşüktür'), true);

  const err500 = formatTurkishProviderError(
    502,
    'unorouter',
    'gpt-4o',
    'Bad Gateway'
  );
  assert.equal(err500.includes('sunucu hatası (HTTP 502)'), true);
});

test('getEnvStatus returns strictly boolean indicators without leaking secrets', () => {
  const status = getEnvStatus();
  assert.equal(typeof status.GEMINI_API_KEY, 'boolean');
  assert.equal(typeof status.OPENROUTER_API_KEY, 'boolean');
  assert.equal(typeof status.UNOROUTER_API_KEY, 'boolean');
  assert.equal(typeof status.gemini, 'boolean');
  assert.equal(typeof status.openrouter, 'boolean');
  assert.equal(typeof status.unorouter, 'boolean');
  for (const [, v] of Object.entries(status)) {
    assert.equal(typeof v, 'boolean');
  }
});

test('ALL_MODELS_CONFIG contains properly categorized models for all 3 providers', () => {
  assert.equal(ALL_MODELS_CONFIG.length >= 15, true);
  const geminiModels = ALL_MODELS_CONFIG.filter((m) => m.provider === 'gemini');
  const openrouterModels = ALL_MODELS_CONFIG.filter(
    (m) => m.provider === 'openrouter'
  );
  const unorouterModels = ALL_MODELS_CONFIG.filter(
    (m) => m.provider === 'unorouter'
  );

  assert.equal(geminiModels.length >= 5, true);
  assert.equal(openrouterModels.length >= 5, true);
  assert.equal(unorouterModels.length >= 5, true);

  const foundFlashLite = getModelById('gemini-3-1-flash-lite');
  assert.equal(foundFlashLite !== undefined, true);
  assert.equal(foundFlashLite?.provider, 'gemini');
  assert.equal(foundFlashLite?.freeTier, true);

  const nonWorkingOrPaid = ALL_MODELS_CONFIG.filter(
    (m) => m.id === 'gemini-3-6-flash' || m.id === 'openrouter:gemma-4-31b-free' || m.provider === 'unorouter'
  );
  for (const m of nonWorkingOrPaid) {
    assert.equal(m.freeTier, false, `Expected ${m.id} to be marked paid`);
  }
});

test('resolveProviderAndModel upgrades retired Gemini 404 aliases to working models', () => {
  const upgradedFlash = resolveProviderAndModel('gemini-2.5-flash');
  assert.equal(upgradedFlash.provider, 'gemini');
  assert.equal(upgradedFlash.upstreamModel, 'gemini-3.5-flash-lite');

  const upgradedPro = resolveProviderAndModel('gemini-3.1-pro-preview');
  assert.equal(upgradedPro.provider, 'gemini');
  assert.equal(upgradedPro.upstreamModel, 'gemini-3.1-flash-lite');
});

test('resolveProviderAndModel throws 404 ProviderApiError on unknown model IDs instead of falling back', () => {
  assert.throws(
    () => resolveProviderAndModel('yanlis-model-xyz'),
    (err: unknown) =>
      err instanceof ProviderApiError &&
      err.details.httpStatus === 404 &&
      err.message.includes('bulunamadı')
  );
});

test('extractOpenAiContentText reads string and parts arrays while never leaking reasoning', () => {
  assert.equal(extractOpenAiContentText('Merhaba dünya'), 'Merhaba dünya');
  assert.equal(
    extractOpenAiContentText([
      { type: 'text', text: 'Parça 1 ' },
      { type: 'image_url', url: 'x' },
      { type: 'text', text: 'Parça 2' },
    ]),
    'Parça 1 Parça 2'
  );
  assert.equal(extractOpenAiContentText(null), '');
});

test('parseRetryAfterMs honors seconds header and exponential fallback', () => {
  assert.equal(parseRetryAfterMs('2', 1), 2000);
  assert.equal(parseRetryAfterMs('0.5', 1), 500);
  assert.equal(parseRetryAfterMs(null, 1), 1200);
  assert.equal(parseRetryAfterMs(null, 2), 2400);
});

test('buildOpenAiRequestBody keeps full message history and omits temperature for reasoning models', () => {
  const { body, formattedMessages } = buildOpenAiRequestBody({
    model: 'deepseek/deepseek-r1:free',
    messages: [
      { role: 'user', content: 'Soru 1' },
      { role: 'assistant', content: 'Cevap 1' },
      { role: 'user', content: 'Soru 2' },
    ],
    system: 'Özel talimat',
    stream: true,
    maxTokens: 4096,
    temperature: 0.7,
    isReasoning: true,
  });

  assert.equal(formattedMessages.length, 4);
  assert.equal(formattedMessages[0].role, 'system');
  assert.equal(formattedMessages[3].content, 'Soru 2');
  assert.equal('temperature' in body, false);
  assert.equal(body.max_completion_tokens, 4096);
});

test('executeOpenAiCompatibleWithRetry parses SSE ignoring comments, strips 400 temp, and retries length limit once', async () => {
  // 1) Reasoning-only + finish_reason: length -> auto-increases max_tokens & retries once
  let lengthCalls = 0;
  const mockFetchLength: typeof fetch = async (_url, init) => {
    lengthCalls++;
    const body = JSON.parse(String(init?.body || '{}'));
    if (lengthCalls === 1) {
      assert.equal(body.max_tokens, 2048);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '',
                reasoning_content: 'hidden thought that must NOT leak',
              },
              finish_reason: 'length',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    assert.equal(body.max_tokens, 4096);
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: { content: 'Gerçek yanıt başarıyla geldi.' },
            finish_reason: 'stop',
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  const resLength = await executeOpenAiCompatibleWithRetry({
    requestId: 'req-length-test',
    provider: 'openrouter',
    model: 'deepseek/deepseek-chat',
    messages: [{ role: 'user', content: 'Merhaba' }],
    system: 'Yardımcı ol',
    params: { maxTokens: 2048, stream: false },
    secretKey: 'test-only',
    reqStart: Date.now(),
    fetchImpl: mockFetchLength,
  });

  assert.equal(lengthCalls, 2);
  assert.equal(resLength.text, 'Gerçek yanıt başarıyla geldi.');

  // 2) SSE with comment lines + [DONE]
  const encoder = new TextEncoder();
  const sseStream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(': OPENROUTER PROCESSING\n\n'));
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: 'Selam ' } }],
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            choices: [{ delta: { reasoning: 'should-ignore' } }],
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: 'dünya!' }, finish_reason: 'stop' }],
          })}\n\n`
        )
      );
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });

  const deltas: string[] = [];
  const resSse = await executeOpenAiCompatibleWithRetry({
    requestId: 'req-sse-test',
    provider: 'unorouter',
    model: 'gpt-4o',
    messages: [{ role: 'user', content: 'Selam' }],
    system: 'Yardımcı ol',
    params: { stream: true },
    onDelta: (d) => deltas.push(d),
    secretKey: 'test-only',
    reqStart: Date.now(),
    fetchImpl: async () =>
      new Response(sseStream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }),
  });

  assert.equal(resSse.text, 'Selam dünya!');
  assert.deepEqual(deltas, ['Selam ', 'dünya!']);

  // 3) 400 unsupported temperature -> strips temperature and retries
  let tempCalls = 0;
  const resTemp = await executeOpenAiCompatibleWithRetry({
    requestId: 'req-400-temp',
    provider: 'openrouter',
    model: 'openai/o1',
    messages: [{ role: 'user', content: 'Test' }],
    system: 'Yardımcı ol',
    params: { stream: false, temperature: 0.7 },
    secretKey: 'test-only',
    reqStart: Date.now(),
    fetchImpl: async (_url, init) => {
      tempCalls++;
      const parsed = JSON.parse(String(init?.body || '{}'));
      if (tempCalls === 1) {
        assert.equal(parsed.temperature, 0.7);
        return new Response(
          JSON.stringify({
            error: { message: 'Unsupported parameter: temperature' },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        );
      }
      assert.equal('temperature' in parsed, false);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Sıcaklık olmadan tamam.' }, finish_reason: 'stop' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  assert.equal(tempCalls, 2);
  assert.equal(resTemp.text, 'Sıcaklık olmadan tamam.');
});
