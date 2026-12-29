import { useAnswer } from '../model/hooks';
import type { OrmVocabulary } from '../types/settings';

/** The reserved `orm.*` names, null until they are there. */
export const useOrmVocabulary = (): OrmVocabulary | null => useAnswer('settings.ormVocabulary', []).answer ?? null;
