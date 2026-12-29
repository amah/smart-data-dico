/**
 * `@hamak/smart-data-dico-ui`: the pages about a model, for an application built on `@hamak`. This entry is small. The
 * pages are loaded when the first of them is opened.
 */
export { createDictionaryPlugin } from './plugin';
export type { DictionaryModel, DictionaryPluginOptions, Look } from './plugin';
export { RefusedError, sourceFrom, sourceFromRemote } from '../model/operations';
export type {
  AnswerOf, ArgumentsOf, ChangeName, Changes, Feature, ModelSource, OperationName, OperationTable, ReadName, Reads, Refusal, RefusalKind,
  RemoteSource,
} from '../model/operations';
export type { Answered, AnswerStore } from '../model/access';
export type { Theme } from '../look';
