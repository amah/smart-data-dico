import type { Refusal } from '../model/operations';

/**
 * Pull the human-readable reason out of a failed API call.
 *
 * The backend answers `{ message, errors? }`, where `errors` holds strings or
 * `{ message }` objects and is more specific than `message`. Returns undefined
 * when the server gave no reason (e.g. it could not be reached).
 */
export function apiErrorDetail(err: unknown): string | undefined {
  const refusal = (err as { refusal?: Refusal })?.refusal;
  if (refusal) return refusal.details?.join('. ') || refusal.reason;
  const data = (err as { response?: { data?: { message?: unknown; errors?: unknown } } })?.response?.data;
  if (!data) return undefined;
  if (Array.isArray(data.errors)) {
    const details = data.errors
      .map((e) => (typeof e === 'string' ? e : (e as { message?: unknown })?.message))
      .filter((m): m is string => typeof m === 'string' && m.length > 0);
    if (details.length > 0) return details.join('. ');
  }
  return typeof data.message === 'string' ? data.message : undefined;
}
