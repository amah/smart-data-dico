/** Between the pages and what answers: keeps the answers, and tells why something was refused. */
import {
  RefusedError, type AnswerOf, type ArgumentsOf, type ChangeName, type Feature, type ModelSource, type OperationName, type ReadName, type Refusal,
} from './operations';
import { eachPart, hasMoreParts, withSameParts } from './sameParts';

/** What is known of one question. */
export interface Answered<A = unknown> {
  answer?: A;
  /** The state of the model the answer is from, in words of the source. */
  version?: string;
  /** Why the last reading failed. The answer from before stays. */
  refusal?: Refusal;
  isReading: boolean;
}

/** Where the answers are kept. A host can give its own; `reduxAnswers` keeps them in a Redux store. */
export interface AnswerStore {
  /** The same object until another one is put. */
  get: (key: string) => Answered | undefined;
  put: (key: string, value: Answered) => void;
  drop: (keys: string[]) => void;
  /** Calls `listener` after every change. Gives a function that ends it. */
  subscribe: (listener: () => void) => () => void;
}

export function memoryAnswers(): AnswerStore {
  const answers = new Map<string, Answered>();
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    get: (key) => answers.get(key),
    put: (key, value) => { answers.set(key, value); tell(); },
    drop: (keys) => { keys.forEach((key) => answers.delete(key)); tell(); },
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

/** The name of the part of a Redux store that `answersReducer` keeps. */
export const ANSWERS = 'dicoAnswers';
type AnswersState = Record<string, Answered>;
type AnswersAction = { type: `${typeof ANSWERS}/put`; key: string; value: Answered } | { type: `${typeof ANSWERS}/drop`; keys: string[] };

export function answersReducer(state: AnswersState = {}, action: { type: string }): AnswersState {
  const known = action as AnswersAction;
  if (known.type === `${ANSWERS}/put`) return { ...state, [known.key]: known.value };
  if (known.type === `${ANSWERS}/drop`) {
    const rest = { ...state };
    for (const key of known.keys) delete rest[key];
    return rest;
  }
  return state;
}

/** In a Redux store that has `answersReducer` under `ANSWERS`. */
export function reduxAnswers(store: { getState: () => unknown; dispatch: (action: AnswersAction) => unknown; subscribe: (listener: () => void) => () => void }): AnswerStore {
  return {
    get: (key) => (store.getState() as Record<string, AnswersState | undefined>)[ANSWERS]?.[key],
    put: (key, value) => { store.dispatch({ type: `${ANSWERS}/put`, key, value }); },
    drop: (keys) => { store.dispatch({ type: `${ANSWERS}/drop`, keys }); },
    subscribe: store.subscribe,
  };
}

export type ChangeResult<A = unknown> = { saved: true; answer: A } | { saved: false; refusal: Refusal };

export const keyOf = (name: ReadName, args: readonly unknown[]) => {
  const given = [...args];
  while (given.length && given[given.length - 1] === undefined) given.pop();
  return JSON.stringify([name, ...given]);
};

function refusalOf(error: unknown, fallback: string): Refusal {
  // By its shape: a host can bring its own copy of the class.
  const refusal = (error as { refusal?: Refusal } | undefined)?.refusal;
  if (refusal?.reason) return refusal;
  console.error(fallback, error);
  return { kind: 'unavailable', reason: fallback };
}
const NOT_OFFERED: Refusal = { kind: 'notOffered', reason: 'This is not available here.' };

/** Answers nobody shows any more that are kept, for a page that is opened again. */
const KEPT = 30;
/**
 * An answer with more values than this isn't kept. It is about 1.5 MB in memory: everything of 300 classes, but the diagram
 * of one package has 6,000. Everything of 5,000 classes has 750,000, 20 MB.
 */
const LARGE = 50_000;
/** How long a large one stays, so that the next page can show the same one without reading it again. */
const STAYS = 1000;

/** A save is told as done after this time, even when what is shown is still being read. */
const LONGEST_WAIT = 5000;
async function atMost(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise<void>((resolve) => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
}

interface Round { running: Promise<void>; next?: { area: string; done: Promise<void> } }

export class ModelAccess {
  /** The questions on their way, by key. Only the last answer to each counts. */
  private asked = new Map<string, { number: number; done: Promise<Answered>; ask: () => Promise<Answered> }>();
  private count = 0;
  /** What is on the screen, with how to ask it again. */
  private shown = new Map<string, { times: number; ask: () => Promise<Answered> }>();
  /** The answers in the store that nobody shows, the oldest first. */
  private unseen = new Set<string>();
  /** Reading again what is shown: one round runs, and at most one waits for it. */
  private round?: Round;
  /** The areas that changed since `together` began. */
  private held?: Set<string>;
  private isOver = false;
  private stopListening?: () => void;
  /** The version each part of an answer was last seen at. Nothing is kept for a source without versions. */
  private versions = new WeakMap<object, string>();

  constructor(readonly source: ModelSource, readonly answers: AnswerStore) {
    this.stopListening = source.onOutsideChange?.(() => { void this.readAgain(); });
  }

  /** Forgets every answer, also those on their way. */
  dispose() {
    this.stopListening?.();
    this.isOver = true;
    this.answers.drop([...new Set([...this.asked.keys(), ...this.shown.keys(), ...this.unseen])]);
  }

  offers(name: OperationName | Feature): boolean { return this.source.offers(name); }

  known<N extends ReadName>(key: string): Answered<AnswerOf<N>> | undefined {
    return this.answers.get(key) as Answered<AnswerOf<N>> | undefined;
  }

  /** Has the answer kept. Asking what is being asked already waits for that answer. */
  async ask<N extends ReadName>(name: N, args: ArgumentsOf<N>): Promise<Answered<AnswerOf<N>>> {
    const key = keyOf(name, args);
    return (await (this.asked.get(key)?.done ?? this.askAnew(key, name, args))) as Answered<AnswerOf<N>>;
  }

  /** Asks even when it is being asked already, for an answer that has what was just changed. */
  async askAgain<N extends ReadName>(name: N, args: ArgumentsOf<N>): Promise<Answered<AnswerOf<N>>> {
    return (await this.askAnew(keyOf(name, args), name, args)) as Answered<AnswerOf<N>>;
  }

  /**
   * The answer as it is now, for what happens on a click. It is the caller's own copy, to change and save.
   * Rejects with a `RefusedError`. A page shows `useAnswer` instead.
   */
  async read<N extends ReadName>(name: N, args: ArgumentsOf<N>): Promise<AnswerOf<N>> {
    const { answer, refusal, version } = await this.askAgain(name, args);
    if (refusal) throw new RefusedError(refusal);
    const copy = structuredClone(answer) as AnswerOf<N>;
    this.seen(copy, version);
    return copy;
  }

  /**
   * Never rejects. Is done once saved and what is on the screen was read again.
   *
   * `edited` is what the change was made from, an answer or a part of one, the same object as the page got it: the source is
   * told its version, and refuses with `conflict` when it has changed since. A form that replaces a whole object gives the one
   * it was filled with. One that changes a few values of the newest object gives that one.
   */
  async change<N extends ChangeName>(name: N, args: ArgumentsOf<N>, edited?: object): Promise<ChangeResult<AnswerOf<N>>> {
    if (!this.offers(name)) return { saved: false, refusal: NOT_OFFERED };
    try {
      const { answer, version } = await this.source.run(name, args, { basedOn: edited && this.versions.get(edited) });
      this.seen(answer, version);
      // The user's own lists aren't in the model.
      const area = name.startsWith('bookmarks.') ? 'bookmarks.' : '';
      if (this.held) this.held.add(area);
      else await atMost(this.readAgain(area), LONGEST_WAIT);
      return { saved: true, answer };
    } catch (error) {
      const refusal = refusalOf(error, 'This could not be saved.');
      // Shows what the others did. What was edited and is still the same follows to the new version.
      if (refusal.kind === 'conflict') await atMost(this.readAgain(), LONGEST_WAIT);
      return { saved: false, refusal };
    }
  }

  /** As `change`, for where an error is expected: gives the answer, or rejects with a `RefusedError`. */
  async save<N extends ChangeName>(name: N, args: ArgumentsOf<N>, edited?: object): Promise<AnswerOf<N>> {
    const result = await this.change(name, args, edited);
    if (!result.saved) throw new RefusedError(result.refusal);
    return result.answer;
  }

  /** Several changes for one action of the person: what is shown is read again once, after the last. */
  async together<T>(changes: () => Promise<T>): Promise<T> {
    if (this.held) return changes();
    this.held = new Set();
    try {
      return await changes();
    } finally {
      const areas = [...this.held];
      this.held = undefined;
      if (areas.length) await atMost(this.readAgain(areas.length === 1 ? areas[0] : ''), LONGEST_WAIT);
    }
  }

  /** Reads again what is shown and forgets the rest, for questions that start with `area`. */
  readAgain(area = ''): Promise<void> {
    if (this.isOver) return Promise.resolve();
    const round = this.round;
    if (!round) {
      const started: Round = { running: this.runRound(area) };
      this.round = started;
      void started.running.finally(() => { if (this.round === started && !started.next) this.round = undefined; });
      return started.running;
    }
    if (round.next) {
      if (round.next.area !== area) round.next.area = '';
    } else {
      const next = { area, done: Promise.resolve() };
      next.done = round.running.then(() => { this.round = undefined; return this.readAgain(next.area); });
      round.next = next;
    }
    return round.next.done;
  }

  private async runRound(area: string): Promise<void> {
    const isOf = (key: string) => key.startsWith(`["${area}`);
    // An answer still on its way can be from before the change, so it is asked again too.
    const again = new Map<string, { ask: () => Promise<Answered> }>([...this.asked, ...this.shown]);
    this.forget([...this.unseen].filter((key) => isOf(key) && !again.has(key)));
    await Promise.all([...again].filter(([key]) => isOf(key)).map(([, { ask }]) => ask()));
  }

  private seen(answer: unknown, version: string | undefined) {
    if (version !== undefined) eachPart(answer, (part) => this.versions.set(part, version));
  }

  private forget(keys: string[]) {
    if (!keys.length) return;
    keys.forEach((key) => this.unseen.delete(key));
    this.answers.drop(keys);
  }

  /** While something shows the answer. Gives a function that ends it. */
  show<N extends ReadName>(name: N, args: ArgumentsOf<N>): () => void {
    const key = keyOf(name, args);
    const entry = this.shown.get(key) ?? { times: 0, ask: () => this.askAnew(key, name, args) };
    entry.times++;
    this.shown.set(key, entry);
    this.unseen.delete(key);
    return () => {
      if (--entry.times > 0) return;
      this.shown.delete(key);
      this.leave(key);
    };
  }

  private leave(key: string) {
    if (this.isOver || this.asked.has(key)) return;
    this.unseen.delete(key);
    this.unseen.add(key);
    if (this.unseen.size > KEPT) this.forget([...this.unseen].slice(0, this.unseen.size - KEPT));
    if (!hasMoreParts(this.answers.get(key)?.answer, LARGE)) return;
    setTimeout(() => { if (!this.isOver && this.unseen.has(key)) this.forget([key]); }, STAYS);
  }

  private askAnew<N extends ReadName>(key: string, name: N, args: ArgumentsOf<N>): Promise<Answered> {
    const number = ++this.count;
    const run = async (): Promise<Answered> => {
      const before = this.known(key);
      if (!this.isOver) this.answers.put(key, { ...before, isReading: true });
      let value: Answered;
      try {
        if (!this.offers(name)) throw new RefusedError(NOT_OFFERED);
        const { answer, version } = await this.source.run(name, args, {});
        const kept = withSameParts(before?.answer, answer);
        this.seen(kept, version);
        value = { answer: kept, version, isReading: false };
      } catch (error) {
        value = { answer: before?.answer, version: before?.version, refusal: refusalOf(error, 'The model could not be read.'), isReading: false };
      }
      if (this.isOver) return value;
      const last = this.asked.get(key);
      // Asked again meanwhile: who waits for this one gets that one.
      if (last?.number !== number) return last?.done ?? this.known(key) ?? value;
      this.asked.delete(key);
      this.answers.put(key, value);
      if (!this.shown.has(key)) this.leave(key);
      return value;
    };
    const entry = { number, done: Promise.resolve({ isReading: true } as Answered), ask: () => this.askAnew(key, name, args) };
    this.asked.set(key, entry);
    entry.done = run();
    return entry.done;
  }
}

// The app is on a page once, see `look.tsx`.
let current: ModelAccess | undefined;
/** Before the first page, and again for another project: the answers of the one before are forgotten. */
export function startModel(source: ModelSource, answers: AnswerStore = memoryAnswers()): ModelAccess {
  current?.dispose();
  current = new ModelAccess(source, answers);
  return current;
}
/** Forgets the answers, unless another model was started since. */
export function endModel(access: ModelAccess): void {
  access.dispose();
  if (current === access) current = undefined;
}
export function model(): ModelAccess {
  if (!current) throw new Error('Call startModel before showing a page.');
  return current;
}
