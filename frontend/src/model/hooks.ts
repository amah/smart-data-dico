import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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

/** The same question about several things: all their answers, once every one is there. */
export function useAnswers<N extends ReadName>(name: N, questions: Array<ArgumentsOf<N>>): { answers?: Array<AnswerOf<N>>; refusal?: Refusal } {
  const access = model();
  const all = JSON.stringify(questions);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const given = useMemo(() => questions, [all]);
  const last = useRef<Array<Answered<AnswerOf<N>> | undefined>>([]);
  const known = useSyncExternalStore(access.answers.subscribe, () => {
    const next = given.map((args) => access.known<N>(keyOf(name, args)));
    if (next.length !== last.current.length || next.some((one, i) => one !== last.current[i])) last.current = next;
    return last.current;
  });
  useEffect(() => {
    const ends = given.map((args) => access.show(name, args));
    given.forEach((args) => { void access.ask(name, args); });
    return () => ends.forEach((end) => end());
  }, [access, given, name]);
  return useMemo(() => ({
    answers: known.every((one) => one?.answer !== undefined) ? known.map((one) => one!.answer as AnswerOf<N>) : undefined,
    refusal: known.find((one) => one?.refusal)?.refusal,
  }), [known]);
}

/**
 * The answer as it was when the page opened. For what must not change under the person's hands, such as a diagram
 * whose boxes would all move.
 */
export function useAnswerAtOpening<N extends ReadName>(name: N, args: ArgumentsOf<N>): Pick<AnswerState<AnswerOf<N>>, 'answer' | 'refusal' | 'isReading'> {
  const access = model();
  const key = keyOf(name, args);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const given = useMemo(() => args, [key]);
  const [state, setState] = useState<Answered<AnswerOf<N>>>(NOTHING);
  useEffect(() => {
    let isCurrent = true;
    setState((before) => ({ answer: before.answer, isReading: true }));
    void access.askAgain(name, given).then((next) => { if (isCurrent) setState({ ...next, isReading: false }); });
    return () => { isCurrent = false; };
  }, [access, given, name]);
  return state;
}

/** Whether something can be asked or changed here. A page hides what can't. */
export const useOffers = (name: OperationName): boolean => model().offers(name);
