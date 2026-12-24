/** Converts whole projects, and proves nothing is lost by converting them back. */
import { differences, readDictionary, sorted, writeDictionary, type ProjectFiles } from './dictionaryFormat.js';
import { checkModel, type Problem } from './checkModel.js';
import { toUml } from './fromDictionary.js';
import { toDictionary } from './toDictionary.js';
import type { UmlModel } from './types.js';
import { readUml, writeUml } from './umlFiles.js';

export interface Conversion {
  files: ProjectFiles;
  model: UmlModel;
  /** Files that aren't part of the model, to copy as they are. */
  otherFiles: string[];
  /** What the converter had to decide or set aside. */
  notes: string[];
  /** Anything that would be different after converting back. Empty when nothing is lost. */
  losses: string[];
  problems: Problem[];
}

export function dictionaryToUml(input: ProjectFiles, name: string): Conversion {
  const { project, notes, otherFiles } = readDictionary(input);
  const converted = toUml(project, name);
  const files = writeUml(converted.model);
  // Through the files in both directions, so what is checked is what is written.
  const { model } = readUml(files);
  const back = readDictionary(writeDictionary(toDictionary(model).project)).project;
  return {
    files, model, otherFiles, notes: [...notes, ...converted.notes],
    losses: differences(sorted(project), sorted(back)), problems: checkModel(model),
  };
}

export function umlToDictionary(input: ProjectFiles): Conversion {
  const { model, otherFiles } = readUml(input);
  const { project, limits } = toDictionary(model);
  return { files: writeDictionary(project), model, otherFiles, notes: limits, losses: [], problems: checkModel(model) };
}
