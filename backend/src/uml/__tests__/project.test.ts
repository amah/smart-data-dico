import { dictionaryToUml } from '../convert.js';
import { differences, readDictionaryDocs, sorted, type ProjectDocs, type Raw } from '../dictionaryFormat.js';
import { UmlEditError, UmlProject } from '../project.js';
import { asFiles, dense } from './denseProject.js';
import { handWritten } from './handWritten.js';

const canonical = (view: ProjectDocs) => sorted(readDictionaryDocs([...view.keys()], (p) => view.get(p)).project);

/** The project after changing one file of the view, and the UML files that were written. */
function change(project: UmlProject, path: string, edit: (doc: Raw) => void) {
  const doc = structuredClone(project.view.get(path)) as Raw;
  edit(doc);
  return project.edit(new Map([[path, doc]]));
}

function changedLines(before: string, after: string): string[] {
  const old = new Set(before.split('\n'));
  return after.split('\n').filter((l) => !old.has(l)).map((l) => l.trim());
}

describe.each([
  ['a converted project', () => dictionaryToUml(asFiles(dense()), 'dense').files],
  ['a hand-written project', handWritten],
])('saving %s', (_, files) => {
  const project = UmlProject.open(files());

  it('opens without problems', () => {
    expect(project.problems).toEqual([]);
  });

  it('writes nothing when nothing changed', () => {
    for (const [path, doc] of project.view) {
      expect([path, [...project.edit(new Map([[path, structuredClone(doc)]])).files.keys()]]).toEqual([path, []]);
    }
  });

  it('keeps every changed text, or refuses the change', () => {
    const lost: string[] = [];
    let saved = 0;
    let refused = 0;
    let n = 0;
    for (const [path, doc] of project.view) {
      const places: Array<Array<string | number>> = [];
      const visit = (v: unknown, at: Array<string | number>): void => {
        if (typeof v === 'string') places.push(at);
        else if (v && typeof v === 'object') Object.keys(v).forEach((k) => visit((v as Raw)[k], [...at, Array.isArray(v) ? Number(k) : k]));
      };
      visit(doc, []);
      for (const at of places) {
        // Ids are refused or followed elsewhere, and trying each place takes too long here.
        if (at[at.length - 1] === 'uuid' || n++ % 4 !== 0) continue;
        const edited = structuredClone(doc) as Raw;
        const holder = at.slice(0, -1).reduce<Raw>((o, k) => o[k], edited);
        const key = at[at.length - 1];
        holder[key] += 'x';
        let result: UmlProject;
        let wanted;
        try {
          wanted = canonical(new Map([...project.view, [path, edited]]));
        } catch {
          continue; // the earlier format can't hold it either
        }
        try {
          result = project.edit(new Map([[path, edited]])).project;
        } catch (e) {
          expect(e).toBeInstanceOf(UmlEditError);
          refused++;
          continue;
        }
        saved++;
        // What follows from it elsewhere may change too, such as names of renamed classes.
        differences(wanted, canonical(result.view)).filter((d) => d.includes('x" became') || d.includes('became nothing')).forEach((d) => lost.push(`${path} ${at.join('.')}: ${d}`));
      }
    }
    expect(lost).toEqual([]);
    expect(saved).toBeGreaterThan(refused * 5);
  });
});

describe('the files of a hand-written project', () => {
  const project = UmlProject.open(handWritten());
  const text = (p: UmlProject, path: string) => p.files.get(path)!.text;

  it('only change where the edit was, and keep their comments', () => {
    const { project: next, files } = change(project, 'people/Customer.model.yaml', (d) => { d.entities[0].description = 'Buys things'; });
    expect([...files.keys()]).toEqual(['people/Customer.uml.yaml']);
    const [before, after] = [project, next].map((p) => text(p, 'people/Customer.uml.yaml'));
    expect(changedLines(before, after)).toEqual([expect.stringMatching(/^id: /), 'description: Buys things']);
  });

  it('follow a renamed class', () => {
    const { project: next, files } = change(project, 'sales/Address.model.yaml', (d) => { d.entities[0].name = 'Place'; });
    expect([...files.keys()].sort()).toEqual(['people/Customer.uml.yaml', 'sales/sales.uml.yaml']);
    expect(text(next, 'people/Customer.uml.yaml')).toContain('type: sales::Place');
    expect((text(next, 'sales/sales.uml.yaml').match(/#/g) ?? []).length).toBe((text(project, 'sales/sales.uml.yaml').match(/#/g) ?? []).length);
  });

  it('hold every stereotype of a class, in the order given', () => {
    const order = (p: UmlProject) => (p.view.get('sales/Order.model.yaml') as Raw).entities[0];
    const stereotypes = (p: UmlProject) => [order(p).stereotype, ...(order(p).additionalStereotypes ?? [])];
    const set = (list: string[]) => change(project, 'sales/Order.model.yaml', (d) => {
      const [main, ...others] = list;
      Object.assign(d.entities[0], { stereotype: main, additionalStereotypes: others });
    }).project;
    expect(stereotypes(project)).toEqual(['aggregate-root', 'audited']);
    for (const list of [['audited', 'aggregate-root'], ['audited'], ['aggregate-root'], ['repository', 'audited'], ['aggregate-root', 'repository', 'audited']]) {
      expect(stereotypes(set(list))).toEqual(list);
      // From the files too, not only in memory.
      expect(stereotypes(UmlProject.open(new Map([...set(list).files].map(([path, x]) => [path, x.text]))))).toEqual(list);
    }
    expect(text(set(['audited', 'aggregate-root']), 'sales/sales.uml.yaml')).toMatch(/house::Audited: \{ owner: Finance, level: high \}\n\s+ddd::AggregateRoot: \{ bounded-context: sales \}/);
  });

  it('put a value under the stereotype that defines it', () => {
    const { project: next } = change(project, 'sales/Address.model.yaml', (d) => {
      Object.assign(d.entities[0], { stereotype: 'value-object', additionalStereotypes: ['audited'], metadata: [{ name: 'owner', value: 'Legal' }] });
    });
    expect(text(next, 'sales/sales.uml.yaml')).toMatch(/ddd::ValueObject: \{\}\s+house::Audited: \{ owner: Legal \}/);
  });

  it('put a new class in a file of its own and delete it again', () => {
    const entity = { uuid: '33333333-3333-4333-8333-333333333333', name: 'New', attributes: [] };
    const added = project.edit(new Map([['sales/New.model.yaml', { entities: [entity] }]]));
    expect([...added.files.keys()]).toEqual(['sales/New.uml.yaml']);
    const removed = added.project.edit(new Map([['sales/New.model.yaml', undefined]]));
    expect([...removed.files]).toEqual([['sales/New.uml.yaml', undefined]]);
  });

  it('keep a change made to them meanwhile', () => {
    const texts = handWritten();
    texts.set('people/Customer.uml.yaml', texts.get('people/Customer.uml.yaml')!.replace('name: home', 'name: residence'));
    const latest = UmlProject.open(texts);
    const doc = structuredClone(project.view.get('people/Customer.model.yaml')) as Raw;
    doc.entities[0].description = 'Buys things';
    const { project: next } = project.edit(new Map([['people/Customer.model.yaml', doc]]), latest);
    expect(text(next, 'people/Customer.uml.yaml')).toMatch(/name: residence/);
    expect(text(next, 'people/Customer.uml.yaml')).toMatch(/Buys things/);
  });

  it('are left alone while one of them cannot be read', () => {
    const texts = handWritten();
    texts.set('people/Customer.uml.yaml', 'package: people\npackagedElements: [');
    const broken = UmlProject.open(texts);
    expect(broken.problems).toEqual([expect.stringContaining('people/Customer.uml.yaml')]);
    expect(broken.view.has('sales/Order.model.yaml')).toBe(true);
    expect(() => change(broken, 'sales/Order.model.yaml', (d) => { d.entities[0].description = 'x'; })).toThrow(UmlEditError);
  });
});

describe('a file with a mistake inside an element', () => {
  const open = (element: string) => UmlProject.open(new Map([...handWritten(), ['sales/bad.uml.yaml', `package: sales\npackagedElements:\n  - ${element}\n`]]));

  it.each([
    ['{ metaclass: Class, name: Bad, ownedAttributes: [email] }', /element 1 \(Bad\): item 1 of `ownedAttributes` must be written with its keys/],
    ['{ metaclass: Class, name: Bad, ownedAttributes: [null] }', /item 1 of `ownedAttributes`/],
    ['{ metaclass: Class, name: Bad, ownedAttributes: [{ name: a, type: 5 }] }', /Bad\), a: `type` must be a text/],
    ['{ metaclass: Class, name: Bad, generalizations: Good }', /`generalizations` must be a list/],
    ['{ metaclass: Class, name: Bad, ownedBehaviors: [{ metaclass: StateMachine, name: life }] }', /life: needs `subvertices`/],
    ['{ metaclass: Class, name: Bad, nestedClassifiers: [{ metaclass: Class, name: In, ownedOperations: [run] }] }', /Bad\), In: item 1 of `ownedOperations`/],
    ['{ metaclass: Association, memberEnds: [null, { type: Order }] }', /item 1 of `memberEnds`/],
    ['', /element 1: `metaclass` must be one of/],
  ])('shows the rest and names the file: %s', (element, reason) => {
    const project = open(element);
    expect(project.problems).toEqual([expect.stringMatching(/^sales\/bad\.uml\.yaml/)]);
    expect(project.problems[0]).toMatch(reason);
    expect(project.view.has('sales/Order.model.yaml')).toBe(true);
  });

  it('takes numbers for names of literals', () => {
    const project = open('{ metaclass: Enumeration, name: Level, ownedLiterals: [1, 2, { name: 3 }] }');
    expect(project.problems).toEqual([]);
    expect(project.umlModel.packages.flatMap((p) => p.packagedElements).find((e) => e.name === 'Level')).toMatchObject({ ownedLiterals: ['1', '2', { name: '3' }] });
  });
});

it('keeps the comment of an element that no longer fits on its line', () => {
  const project = UmlProject.open(handWritten());
  const { files } = change(project, 'sales/Order.model.yaml', (doc) => { doc.entities[0].attributes[0].description = 'A long text about what this number is for, and where it comes from'; });
  expect(files.get('sales/sales.uml.yaml')).toContain('printed on the invoice');
});

it('gives a new element no id that a renamed one already has', () => {
  const files = new Map([['dico.config.json', '{"format":"uml"}'], ['a/a.uml.yaml', 'package: a\npackagedElements:\n  - { metaclass: Class, name: Order }\n']]);
  const renamed = change(UmlProject.open(files), 'a/Order.model.yaml', (doc) => { doc.entities[0].name = 'Purchase'; }).files.get('a/a.uml.yaml')!;
  const both = UmlProject.open(new Map([...files, ['a/a.uml.yaml', `${renamed}  - { metaclass: Class, name: Order }\n`]]));
  const ids = both.umlModel.packages[0].packagedElements.map((e) => e.id);
  expect(new Set(ids).size).toBe(2);
  expect(both.problems).toEqual([]);
});
