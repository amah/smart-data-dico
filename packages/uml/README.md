# @hamak/smart-data-dico-uml

Reads, checks and writes the UML models of [Smart Data Dictionary](https://github.com/amah/smart-data-dico), without
the app or its server. It works on texts and touches no disk, so it runs in Node and in a browser. The files are
described in [uml-format.md](https://github.com/amah/smart-data-dico/blob/main/docs/uml-format.md).

```js
import { checkModel, ModelReader, readModel, UmlProject, writeModel } from '@hamak/smart-data-dico-uml';

// The texts of a project's files, by their path in its folder.
const files = new Map([
  ['dico.config.json', '{ "version": 1, "format": "uml" }'],
  ['model.uml.yaml', 'model: shop\numl: 2.5.1'],
  ['orders/Order.uml.yaml', 'package: orders\npackagedElements:\n  - metaclass: Class\n    name: Order'],
]);

const { model, problems, otherFiles } = readModel(files);
```

| | |
|---|---|
| `readModel(files)` | The model, with an id on every element. `problems` names each file that can't be read, and where; the model is without it. `otherFiles` hold nothing of the model |
| `checkModel(model)` | Mistakes in a model that could be read, such as a type that doesn't exist |
| `new ModelReader(model)` | The model with every name resolved to the element it means |
| `writeModel(model)` | The files of a new project. Throws when the files couldn't say what the model says |
| `UmlProject.open(files).editModel(change)` | Changes a project. Gives only the files that change, `undefined` for those to delete, and keeps comments and layout |
| `compareModels(before, after)`, `qualityOf(reader)` | What the app shows on Changes and Quality; both take `ModelReader`s |
| `newProject(name)` | The files of an empty project |
| `dictionaryToUml(files, name)` | Converts a project of the earlier format |
| `BUILT_IN_PROFILES`, `LIBRARY_PROFILES` | The profiles every project can use |

`editModel` gets a copy of the model, which it may change:

```js
const { files: changed } = UmlProject.open(files).editModel((model) => {
  model.packages[0].packagedElements[0].description = 'What a customer buys';
  return model;
});
```

## The work of the server, without the server

`@hamak/smart-data-dico-uml/engine` answers what the app's pages ask and change: classes, diagrams, search, integrity,
quality, cases, comparison and so on. It takes projects in both formats.

```js
import { openProject, RefusedError } from '@hamak/smart-data-dico-uml/engine';

const project = openProject(files);
const { answer } = await project.run('classes.one', ['orders', 'Order']);

try {
  const { files: changed } = await project.run('classes.save', ['orders', 'Order', { ...answer, description: 'What a customer buys' }]);
  for (const [path, text] of changed) { /* write it, or delete it when text is null */ }
} catch (error) {
  if (error instanceof RefusedError) console.log(error.refusal.reason); // nothing has changed
}
```

The operations and their arguments are those of
[`operations.ts`](https://github.com/amah/smart-data-dico/blob/main/frontend/src/model/operations.ts), without
`session.*` and `bookmarks.*`, which are about a person. `project.offers(name)` says whether there is one.

- A change gives **all files to write, together**. The project goes on with them: when they can't be written, give
  the old ones to `project.update(files)`, which also takes over what was edited elsewhere.
- Each project is on its own. Calls of all projects are done **one after the other**, so give each large project a
  worker of its own when several people wait for answers.
- `versions.changes` needs `openProject(files, { filesAt: (version) => … })`, which gives the files at a version.
  `compareProjects(before, after)` does the same from the texts alone.
- It needs `structuredClone` and `crypto.getRandomValues`: Node 20 or a browser, also in a worker.

The first call reads the whole model; the next ones find it read. Measured with `node --expose-gc measure.mjs` on a
Windows desktop with Node 24, for models of 15 attributes a class:

| | 1,000 classes (2.7 MB) | 5,000 classes (13.6 MB) |
|---|---|---|
| First call | 1.7 s | 6.6 s |
| A class, then | 25 ms | 110 ms |
| Diagram of a package | 7 ms | 13 ms |
| All packages | 90 ms | 480 ms |
| Search, first and then | 400 ms, 6 ms | 1.4 s, 20 ms |
| Comparison of two versions | 0.8 to 1 s | 3.4 to 3.8 s |
| Saving a class | 0.8 to 1.4 s | 4 to 5.4 s |
| Memory besides the texts | 52 MB | 260 MB |

**Versions** follow the file format and the operations. A change that makes files of an earlier version unreadable, or
that removes an operation or changes its arguments, is a major version. A new operation is a minor one.

## Development

The code is `backend/src/uml/` and `backend/src/engine/` of the repository, with the server's own services and
controllers behind it: there is no second implementation. `backend/src/engine/__tests__/sameAsServer.test.ts` asks a
running server and the engine the same, for every operation.
`npm run build` here bundles it, after `npm ci` in `backend/`. `backend/src/uml/__tests__/package.test.ts` packs it,
installs it in an empty project and uses it there.
