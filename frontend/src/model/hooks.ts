import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { keyOf, model, type Answered } from './access';
import type { AnswerOf, ArgumentsOf, OperationName, ReadName, Refusal } from './operations';

const NOTHING: Answered<never> = { isReading: true };

export interface AnswerState<A> {
  /** Undefined until it is there. While it is read again, and when that fails, the one from before stays. */
  answer?: A;
  /** To give with a change of this answer. A form keeps the one it was filled with. */
  version?: string;
  refusal?: Refusal;
  isReading: boolean;
  /** Reads it again, and is done once `answer` is the new one. */
  refresh: () => Promise<void>;
}

/**
 * The answer to a question about the model, read when the page opens, again after each change, and when
 * `version` changes. With `undefined` for the arguments nothing is asked, for a page that doesn't know yet what to ask.
 */
export function useAnswer<N extends ReadName>(name: N, args: ArgumentsOf<N> | undefined, version?: unknown): AnswerState<AnswerOf<N>> {
  const access = model();
  const key = args ? keyOf(name, args) : undefined;
  // The same ones as long as they ask the same.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const given = useMemo(() => args, [key]);
  const known = useSyncExternalStore(access.answers.subscribe, () => (key ? access.known<N>(key) : undefined));
  const refresh = useCallback(async () => {
    if (given) await access.askAgain(name, given);
  }, [access, given, name]);

  useEffect(() => {
    if (!given) return;
    const end = access.show(name, given);
    void access.ask(name, given);
    return end;
  }, [access, given, name]);
  const lastVersion = useRef(version);
  useEffect(() => {
    if (lastVersion.current === version) return;
    lastVersion.current = version;
    void refresh();
  }, [version, refresh]);

  return { ...(known ?? (key ? NOTHING : { isReading: false })), refresh };
}

/** Whether something can be asked or changed here. A page hides what can't. */
export const useOffers = (name: OperationName): boolean => model().offers(name);
