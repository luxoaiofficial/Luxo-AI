export interface GeminiPartLike {
  text?: string;
  thought?: boolean;
}

export function extractGeminiPartsTextAndThoughts(
  parts?: GeminiPartLike[] | null,
  fallbackText?: string
): { text: string; thoughts: string[] } {
  if (!Array.isArray(parts) || parts.length === 0) {
    return {
      text: typeof fallbackText === 'string' ? fallbackText : '',
      thoughts: [],
    };
  }

  let text = '';
  const thoughts: string[] = [];

  for (const part of parts) {
    if (!part || typeof part.text !== 'string' || part.text.length === 0) {
      continue;
    }
    if (part.thought === true) {
      thoughts.push(part.text);
    } else {
      text += part.text;
    }
  }

  if (!text && thoughts.length === 0 && typeof fallbackText === 'string') {
    text = fallbackText;
  }

  return { text, thoughts };
}

export function isOpenRouterQuotaError(status: number, errText: string): boolean {
  if (status === 402) return true;
  if (status === 429) {
    return /free-models-per-day|rate limit exceeded|credits|quota|insufficient/i.test(
      errText || ''
    );
  }
  return /free-models-per-day|rate limit exceeded.*free|insufficient credits/i.test(
    errText || ''
  );
}

export interface DiagnosticProbeItem {
  id: string;
  name: string;
  providerId: string;
  providerLabel: string;
  upstreamModelId: string;
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  resolvedModel?: string;
  preview?: string;
  error?: string;
}

export interface DiagnosticSummary {
  total: number;
  passed: number;
  failed: number;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
}

export function buildDiagnosticSummary(results: DiagnosticProbeItem[]): DiagnosticSummary {
  const total = results.length;
  if (total === 0) {
    return {
      total: 0,
      passed: 0,
      failed: 0,
      avgLatencyMs: 0,
      minLatencyMs: 0,
      maxLatencyMs: 0,
    };
  }

  let passed = 0;
  let failed = 0;
  const latencies: number[] = [];

  for (const item of results) {
    if (item.ok) {
      passed += 1;
    } else {
      failed += 1;
    }
    if (typeof item.latencyMs === 'number' && Number.isFinite(item.latencyMs) && item.latencyMs >= 0) {
      latencies.push(Math.round(item.latencyMs));
    }
  }

  if (latencies.length === 0) {
    return {
      total,
      passed,
      failed,
      avgLatencyMs: 0,
      minLatencyMs: 0,
      maxLatencyMs: 0,
    };
  }

  const sum = latencies.reduce((acc, v) => acc + v, 0);
  return {
    total,
    passed,
    failed,
    avgLatencyMs: Math.round(sum / latencies.length),
    minLatencyMs: Math.min(...latencies),
    maxLatencyMs: Math.max(...latencies),
  };
}
