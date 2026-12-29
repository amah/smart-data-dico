/** Why an operation was refused, as the pages' interface has it. */
export type RefusalKind = 'invalid' | 'conflict' | 'forbidden' | 'missing' | 'unavailable' | 'notOffered';
export interface Refusal {
  kind: RefusalKind;
  /** For a person: what is wrong and, where it helps, what to do. */
  reason: string;
  /** Each mistake, when there are several. */
  details?: string[];
}

export class RefusedError extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.reason);
    this.name = 'RefusedError';
  }
}

const KINDS: Record<number, RefusalKind> = { 400: 'invalid', 401: 'forbidden', 403: 'forbidden', 404: 'missing', 409: 'conflict', 422: 'invalid' };

/** As the pages read a refusal of our server (`refusalFrom` in `frontend/src/model/server.ts`). */
export function refusalOf(status: number, answer: unknown): Refusal {
  const { message, error, errors } = (answer ?? {}) as { message?: unknown; error?: unknown; errors?: unknown };
  const details = Array.isArray(errors) ? errors.map((e) => (typeof e === 'string' ? e : String(e?.message ?? JSON.stringify(e)))) : [];
  const said = [message, error, details[0]].find((text): text is string => typeof text === 'string' && !!text);
  return { kind: KINDS[status] ?? 'unavailable', reason: said ?? 'This could not be done.', ...(details.length > 0 ? { details } : {}) };
}
