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

**Versions** follow the file format. A change that makes files of an earlier version unreadable is a major version.

## Development

The code is `backend/src/uml/` of the repository, which the server uses too: there is no second implementation.
`npm run build` here bundles it, after `npm ci` in `backend/`. `backend/src/uml/__tests__/package.test.ts` packs it,
installs it in an empty project and uses it there.
