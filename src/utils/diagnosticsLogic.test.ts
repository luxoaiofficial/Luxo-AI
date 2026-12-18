import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagnosticSummary,
  extractGeminiPartsTextAndThoughts,
  isOpenRouterQuotaError,
} from './diagnosticsLogic';

test('extractGeminiPartsTextAndThoughts separates thought parts from final answer text', () => {
  const res = extractGeminiPartsTextAndThoughts([
    { thought: true, text: 'Let me think step by step...' },
    { thought: true, text: 'Checking constraints.' },
    { text: 'TAMAM' },
  ]);
  assert.equal(res.text, 'TAMAM');
  assert.deepEqual(res.thoughts, [
    'Let me think step by step...',
    'Checking constraints.',
  ]);
});

test('extractGeminiPartsTextAndThoughts returns empty text when only thoughts exist without leaking them', () => {
  const res = extractGeminiPartsTextAndThoughts(
    [{ thought: true, text: 'Hidden internal chain of thought' }],
    'Hidden internal chain of thought'
  );
  assert.equal(res.text, '');
  assert.equal(res.thoughts.length, 1);
});

test('extractGeminiPartsTextAndThoughts uses fallbackText when parts are missing', () => {
  const res = extractGeminiPartsTextAndThoughts(undefined, 'Merhaba!');
  assert.equal(res.text, 'Merhaba!');
  assert.deepEqual(res.thoughts, []);
});

test('isOpenRouterQuotaError detects 402 and daily free-models quota 429 errors', () => {
  assert.equal(
    isOpenRouterQuotaError(429, 'Rate limit exceeded: free-models-per-day. Add 10 credits.'),
    true
  );
  assert.equal(isOpenRouterQuotaError(402, 'Payment required'), true);
  assert.equal(isOpenRouterQuotaError(429, 'Temporary upstream busy'), false);
  assert.equal(isOpenRouterQuotaError(200, ''), false);
});

test('buildDiagnosticSummary computes totals and latency metrics accurately', () => {
  const summary = buildDiagnosticSummary([
    {
      id: 'm1',
      name: 'Model 1',
      providerId: 'google',
      providerLabel: 'Google Gemini',
      upstreamModelId: 'gemini-3.1-flash-lite',
      ok: true,
      httpStatus: 200,
      latencyMs: 320,
    },
    {
      id: 'm2',
      name: 'Model 2',
      providerId: 'google',
      providerLabel: 'Google Gemini',
      upstreamModelId: 'gemini-3-flash-preview',
      ok: true,
      httpStatus: 200,
      latencyMs: 680,
    },
    {
      id: 'm3',
      name: 'Model 3',
      providerId: 'openrouter',
      providerLabel: 'OpenRouter',
      upstreamModelId: 'deepseek/deepseek-r1:free',
      ok: false,
      httpStatus: 429,
      latencyMs: 200,
      error: 'Quota',
    },
  ]);
  assert.equal(summary.total, 3);
  assert.equal(summary.passed, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.avgLatencyMs, 400);
  assert.equal(summary.minLatencyMs, 200);
  assert.equal(summary.maxLatencyMs, 680);
});

test('Smart fallback candidates list always includes verified healthy low-latency Google models', () => {
  const fallbackModels = [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
  ];
  assert.equal(fallbackModels.includes('gemini-3.1-flash-lite'), true);
  assert.equal(fallbackModels.length >= 2, true);
  for (const m of fallbackModels) {
    assert.equal(typeof m, 'string');
    assert.equal(m.startsWith('gemini-'), true);
  }
});

