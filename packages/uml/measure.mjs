/**
 * How long the engine takes on a large model, and how much memory: `node --expose-gc measure.mjs [classes]`, after
 * `node build.mjs`. The first call reads the whole model; the next ones find it read.
 */

const { newProject, UmlProject, writeModel } = await import('./dist/index.js');
const { openProject } = await import('./dist/engine.js');

const classes = Number(process.argv[2] ?? 2000);
const PER_PACKAGE = 40;
const ATTRIBUTES = 15;
const TYPES = ['String', 'Integer', 'Boolean', 'Date'];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Classes of 15 attributes, 40 in a package, each associated with the next one, also between packages. */
function largeModel() {
  const model = UmlProject.open(newProject('large')).umlModel;
  const named = (i) => `Class${i}`;
  const at = (i) => `area-${Math.floor(i / PER_PACKAGE)}`;
  let made = classes;
  return {
    ...model,
    packages: Array.from({ length: Math.ceil(classes / PER_PACKAGE) }, (_, p) => ({
      path: `area-${p}`,
      packagedElements: Array.from({ length: Math.min(PER_PACKAGE, classes - p * PER_PACKAGE) }, (_, k) => {
        const i = p * PER_PACKAGE + k;
        return [{
          metaclass: 'Class', id: id(i), name: named(i), description: `What the business calls number ${i}`,
          ownedAttributes: Array.from({ length: ATTRIBUTES }, (_, a) => ({ id: id(++made), name: `value${a}`, type: TYPES[a % 4], description: `Value ${a} of it`, multiplicity: a % 3 ? '0..1' : '1' })),
        }, ...(i === 0 ? [] : [{
          metaclass: 'Association', id: id(++made), description: `From ${i}`,
          memberEnds: [
            { type: at(i) === at(i - 1) ? named(i - 1) : `${at(i - 1)}::${named(i - 1)}`, name: 'before', multiplicity: '1' },
            { type: named(i), name: 'after', multiplicity: '0..*' },
          ],
        }])];
      }).flat(),
    })),
  };
}

const files = writeModel(largeModel());
const size = [...files.values()].reduce((n, text) => n + text.length, 0);
console.log(`${classes} classes, ${classes * ATTRIBUTES} attributes, ${files.size} files, ${(size / 1e6).toFixed(1)} MB`);

const used = () => { globalThis.gc?.(); return process.memoryUsage().heapUsed / 1e6; };
const before = used();
const project = openProject(files, { filesAt: () => files });
const time = async (name, ...args) => {
  const start = performance.now();
  const { answer } = await project.run(name, args);
  return { ms: Math.round(performance.now() - start), answer };
};
const rows = [];
for (const [what, ...call] of [
  ['one class, first call', 'classes.definition', 'area-0', 'Class1'],
  ['one class', 'classes.definition', 'area-0', 'Class2'],
  ['diagram of a package', 'diagrams.content', { package: 'area-1' }],
  ['diagram of everything', 'diagrams.content', {}],
  ['all packages', 'packages.all'],
  ['integrity', 'integrity.report'],
  ['quality', 'quality.report'],
  ['search, first call', 'search.suggestions', 'class19'],
  ['search', 'search.suggestions', 'value business'],
  ['compare with itself', 'versions.changes', 'x', ''],
]) rows.push([what, (await time(...call)).ms, (await time(...call)).ms]);
const { answer: entity } = await time('classes.one', 'area-0', 'Class1');
for (const description of ['Once', 'Twice']) {
  const { ms } = await time('classes.save', 'area-0', 'Class1', { ...entity, description });
  rows.push([`save a class (${description.toLowerCase()})`, ms, (await time('classes.definition', 'area-0', 'Class1')).ms]);
}
for (const [what, ms, again] of rows) console.log(`${what.padEnd(28)}${String(ms).padStart(7)} ms   then ${again} ms`);
console.log(`memory: ${Math.round(used() - before)} MB more than the texts`);
