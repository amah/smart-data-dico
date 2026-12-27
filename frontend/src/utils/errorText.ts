/** What went wrong in the server's own words, else the fallback. */
export function errorText(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { message?: unknown } } } | undefined)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
}
