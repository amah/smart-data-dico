const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const idOf = (value: unknown) => (isObject(value) ? value.uuid ?? value.id : undefined);

/**
 * `now`, with every part that is as it was `before` being the same object as before. So nothing is drawn again for it,
 * and a form knows whether what it was filled with is still what the model has.
 */
export function withSameParts<T>(before: unknown, now: T): T {
  if (Object.is(before, now)) return now;
  if (!isObject(before) || !isObject(now) || Array.isArray(before) !== Array.isArray(now)) return now;
  if (Array.isArray(now)) {
    const old = before as unknown as unknown[];
    const byId = new Map(old.flatMap((one) => (idOf(one) === undefined ? [] : [[idOf(one), one] as const])));
    const parts = now.map((one, i) => withSameParts(byId.get(idOf(one)) ?? old[i], one));
    return (old.length === parts.length && parts.every((one, i) => one === old[i]) ? before : parts) as T;
  }
  const keys = Object.keys(now);
  const parts = Object.fromEntries(keys.map((key) => [key, withSameParts(before[key], now[key])]));
  const isSame = keys.length === Object.keys(before).length && keys.every((key) => key in before && parts[key] === before[key]);
  return (isSame ? before : parts) as T;
}

/** Whether there are more than `most` values in `value`. Doesn't look at more than that. */
export function hasMoreParts(value: unknown, most: number): boolean {
  const open = [value];
  let count = 0;
  while (open.length) {
    count++;
    if (count + open.length > most + 1) return true;
    const next = open.pop();
    if (isObject(next)) for (const key in next) open.push(next[key]);
  }
  return false;
}

/** Calls `tell` for every object in `value`. */
export function eachPart(value: unknown, tell: (part: object) => void): void {
  if (!isObject(value)) return;
  tell(value);
  Object.values(value).forEach((part) => eachPart(part, tell));
}
