export class RecoveryFailure extends Error {
  constructor(
    readonly code: string,
    readonly stage: string,
    readonly httpStatus: number | null = null,
    readonly retryAfterSeconds: number | null = null,
    readonly responseShape: {
      finishReason: string;
      toolCount: number | null;
      invalidPaths: string[];
    } | null = null,
    readonly citationCheck: {
      evidenceCount: number;
      selectedCount: number;
      unknownCount: number;
      clauseLabelCount: number;
      versionIdCount: number;
      missingApplicable: boolean;
    } | null = null,
  ) {
    super(code);
  }
}
export function completionReadFailure(error: unknown, stage: string, status: number | null = null) {
  const name = error instanceof Error ? error.name : '';
  return new RecoveryFailure(
    ['AbortError', 'TimeoutError'].includes(name)
      ? 'OPENROUTER_TIMEOUT'
      : name === 'SyntaxError'
        ? 'OPENROUTER_INVALID_JSON'
        : 'OPENROUTER_TRANSPORT_ERROR',
    stage,
    status,
  );
}
export function completionHttpFailure(response: Response, now = Date.now()) {
  const header = response.headers.get('retry-after');
  const seconds =
    header === null
      ? NaN
      : /^\d+$/.test(header)
        ? Number(header)
        : (Date.parse(header) - now) / 1000;
  const retry = Number.isFinite(seconds) ? Math.max(60, Math.ceil(seconds)) : 60;
  const code =
    response.status === 429
      ? 'OPENROUTER_RATE_LIMITED'
      : [401, 402, 403].includes(response.status)
        ? 'OPENROUTER_ACCESS_DENIED'
        : 'OPENROUTER_UNAVAILABLE';
  return new RecoveryFailure(
    code,
    'COMPLETION_HTTP',
    response.status,
    response.status === 429 || (response.status === 503 && header !== null) ? retry : null,
  );
}
