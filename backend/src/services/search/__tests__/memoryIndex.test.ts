/** Search in memory gives what SQLite gives. */
import fs from 'fs';
import path from 'path';
import { dictionaryToUml } from '../../../uml/convert';
import { UmlProject } from '../../../uml/project';
import { ModelReader } from '../../../uml/reader';
import { MemoryIndex } from '../memoryIndex';
import { modelToSearchDocs, type SearchDoc } from '../searchDocuments';
import { SearchIndex } from '../searchIndex';

const WORDS = ['order', 'Order_id', 'orders', 'payment', 'Zahlungs-Übersicht', 'état', 'customer.', 'when:', 'the', 'a', 'of', 'orderLine', 'id', 'x9', 'commande. Pays', '(open)', '日本', 'e\u0301te\u0301'];
/** Always the same ones. */
function madeUp(count: number): SearchDoc[] {
  let seed = 7;
  const next = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const text = (max: number) => Array.from({ length: next(max) }, () => WORDS[next(WORDS.length)]).join(' ');
  return Array.from({ length: count }, (_, i) => ({
    id: `d${i}`, kind: (['entity', 'attribute', 'package', 'rule'] as const)[next(4)], name: text(4) || 'order', description: text(40),
    package: ['sales', 'stock'][next(2)], entityName: '', keywords: text(8), route: `/${i}`,
  } as SearchDoc));
}

function sample(root: string): SearchDoc[] {
  const files = new Map((fs.readdirSync(root, { recursive: true, withFileTypes: true }) as fs.Dirent[]).filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath ?? f.path, f.name)).map((f) => [path.relative(root, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')]));
  const isUml = [...files.keys()].some((f) => f.endsWith('.uml.yaml'));
  return modelToSearchDocs(new ModelReader(UmlProject.open(isUml ? files : dictionaryToUml(files, 'eshop').files).umlModel));
}

const QUERIES = ['order', 'ord', 'order_id', 'order the', 'pay', 'ubersicht', 'Übersicht', 'état', 'ete', 'id', 'a', '日本', 'the of a', 'x', 'nothing-like-it', 'order-payment', 'status', 'customer order', 'e', ' ', '9'];

it.each([
  ['made-up texts', () => madeUp(400)],
  ['the sample project', () => sample(path.resolve(__dirname, '../../../../../samples/eshop'))],
])('finds the same in %s', async (_, docsOf) => {
  const docs = docsOf();
  const sqlite = new SearchIndex(':memory:');
  if (!(await sqlite.open())) return; // Node before 22.5
  sqlite.rebuildFrom(docs);
  const memory = new MemoryIndex(docs);
  expect(memory.countsByKind()).toEqual(sqlite.countsByKind());
  for (const query of QUERIES) {
    for (const options of [{}, { limit: 100 }, { package: docs[0].package }, { kinds: ['attribute' as const], limit: 5 }]) {
      const rounded = (hits: ReturnType<MemoryIndex['search']>) => hits.map((hit) => ({ ...hit, score: Number(hit.score.toFixed(9)) }));
      expect({ query, options, hits: rounded(memory.search(query, options)) }).toEqual({ query, options, hits: rounded(sqlite.search(query, options)) });
    }
  }
  sqlite.close();
});
