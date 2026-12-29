/**
 * What `packages/uml` publishes: reads and writes projects in the UML format,
 * from and to texts. Nothing here, or behind it, may touch a disk, a network or
 * the environment (`__tests__/package.test.ts`). Its version follows the file
 * format, see `packages/uml/README.md`.
 */
import { shortfalls } from './merge.js';
import { UmlEditError, UmlProject } from './project.js';
import type { UmlModel } from './types.js';
import { readUml, writeUml } from './umlFiles.js';

export interface ReadModel {
  /** With an id on every element. */
  model: UmlModel;
  /** Files that can't be read, or contradict each other, and where. The model is without them. */
  problems: string[];
  /** Files that hold nothing of the model. */
  otherFiles: string[];
}

/** Reads a project: the texts of its files, by their path in the project's folder. */
export function readModel(files: ReadonlyMap<string, string>): ReadModel {
  const project = UmlProject.open(files);
  const named = (path: string) => project.problems.some((p) => p.startsWith(path));
  return {
    model: project.umlModel,
    problems: project.problems,
    otherFiles: [...files.keys()].filter((path) => !project.files.has(path) && !named(path)).sort(),
  };
}

/**
 * The files of a new project with this model. To change a project that exists,
 * use `UmlProject.open(files).editModel(…)`, which keeps comments and layout.
 * Throws when the files wouldn't say what the model says.
 */
export function writeModel(model: UmlModel): Map<string, string> {
  const files = writeUml(model);
  const missing = shortfalls(model, readUml(files).model);
  if (missing.length > 0) throw new UmlEditError(`The model can't be written: ${missing.slice(0, 3).join('; ')}`);
  return files;
}

export { UmlEditError, UmlProject };
export { newProject, type UmlEdit } from './project.js';
export { isUmlFile, UML_VERSION } from './umlFiles.js';
export * from './types.js';
export { checkModel, type Problem } from './checkModel.js';
export { ModelReader } from './reader.js';
export type * from './reader.js';
export { compareModels, countChanges, type ChangeNode, type ChangeStatus, type PropertyChange } from './compare.js';
export { qualityOf, type ElementQuality, type Finding, type PackageQuality, type QualityReport } from './quality.js';
export { stereotypeDefinitions, type StereotypeDefinition, type TagDefinition } from './definitions.js';
export { moveClassifier, usesOf, type Use } from './references.js';
export { BUILT_IN_PROFILES } from './stereotypes.js';
export { LIBRARY_PROFILES } from './library.js';
export { dictionaryToUml, umlToDictionary, type Conversion } from './convert.js';
