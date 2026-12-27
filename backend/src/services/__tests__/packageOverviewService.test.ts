import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { packageOverview, type PackageOverview } from '../packageOverviewService.js';

jest.mock('../../utils/logger');

const WS = wsId('dictionaries');

async function overviewOf(files: Record<string, string>): Promise<PackageOverview> {
  const memory = new InMemoryStorageBackend();
  const all = { 'dico.config.json': '{"format":"uml"}', 'model.uml.yaml': 'model: m\n', ...files };
  for (const [path, text] of Object.entries(all)) await memory.write(WS, pathOf(path), text, { createParents: true });
  storageRegistry.setBackend(new UmlStorageBackend(memory));
  return packageOverview();
}
afterEach(() => storageRegistry.reset());

const BASE = `
package: base
packagedElements:
  - { metaclass: Class, id: doc, name: Document }
  - { metaclass: Interface, id: named, name: Named }
  - { metaclass: DataType, id: money, name: Money }
  - metaclass: Class
    id: mail
    name: Mail
    nestedClassifiers: [{ metaclass: Signal, id: sent, name: mail.sent }]
    ownedOperations: [{ id: send, name: send, method: [{ metaclass: SendSignalAction, signal: mail.sent }] }]
`;

it('says how one package uses another', async () => {
  const { dependencies } = await overviewOf({
    'base/package.uml.yaml': BASE,
    'sales/package.uml.yaml': `
package: sales
packagedElements:
  - metaclass: Class
    id: order
    name: Order
    generalizations: [base::Document]
    interfaceRealizations: [base::Named]
    ownedAttributes: [{ id: a, name: total, type: base::Money }]
    ownedOperations:
      - id: close
        name: close
        method:
          - metaclass: ConditionalNode
            test: ok
            then: [{ metaclass: CallOperationAction, operation: base::Mail::send }]
          - { metaclass: AcceptEventAction, signal: base::Mail::mail.sent }
`,
  });
  expect(dependencies).toHaveLength(1);
  expect(dependencies[0]).toMatchObject({ from: 'sales', to: 'base', count: 5 });
  expect(dependencies[0].uses).toEqual(expect.arrayContaining([
    { kind: 'generalization', from: 'Order', to: 'Document' },
    { kind: 'realization', from: 'Order', to: 'Named' },
    { kind: 'type', from: 'Order', to: 'Money' },
    { kind: 'behavior', from: 'Order', to: 'Mail' },
  ]));
});

it('lists empty packages and views, and no more than 50 uses', async () => {
  const classes = Array.from({ length: 60 }, (_, i) => `  - { metaclass: Class, id: c${i}, name: C${i}, generalizations: [base::Document] }`).join('\n');
  const { packages, dependencies } = await overviewOf({
    'base/package.uml.yaml': BASE,
    'empty/package.uml.yaml': 'package: empty\ndescription: Later\npackagedElements: []\n',
    'big/package.uml.yaml': `package: big\npackagedElements:\n${classes}\n  - { metaclass: Package, id: v, name: Overview, elementImports: [C1] }\n`,
  });
  expect(packages.find((p) => p.path === 'empty')).toMatchObject({ description: 'Later', classifiers: [], cases: [] });
  expect(packages.find((p) => p.path === 'big')?.cases).toEqual([{ id: 'v', name: 'Overview' }]);
  expect(dependencies[0].count).toBe(60);
  expect(dependencies[0].uses).toHaveLength(50);
});
