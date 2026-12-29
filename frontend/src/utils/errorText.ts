import type { Refusal } from '../model/operations';

const refusalIn = (error: unknown) => (error as { refusal?: Refusal } | undefined)?.refusal;

/** What went wrong in the words of the model or the server, else the fallback. */
export function errorText(error: unknown, fallback: string): string {
  const message = refusalIn(error)?.reason ?? (error as { response?: { data?: { message?: unknown } } } | undefined)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** Each mistake that a change was refused for. */
export function errorTexts(error: unknown, fallback: string): string[] {
  const details = refusalIn(error)?.details;
  return details?.length ? details : [errorText(error, fallback)];
}
