/**
 * The shared authoring rules (single source of truth for the format contract the
 * in-app agent follows) must cover the key constructs, and must not drift from the
 * doc the external Claude Code skill reads (`docs/format-reference.md`).
 */
import fs from 'fs';
import path from 'path';
import { checkModel } from '../../../uml/checkModel.js';
import { readUml } from '../../../uml/umlFiles.js';
import { AUTHORING_RULES } from '../authoringRules.js';

// Constructs that MUST appear in both the agent rules and the format spec.
const CONSTRUCTS = [
  'system.hidden', 'system.style', 'hideRules', 'elementStyles', 'styleRules',
  'isAbstract', 'extends', 'implements', 'literals', 'multiplicity', 'aggregation', 'composite', '.dico/profiles/',
];

describe('AUTHORING_RULES', () => {
  it('covers the reserved keys + config sections and the core hard rules', () => {
    for (const c of CONSTRUCTS) expect(AUTHORING_RULES).toContain(c);
    expect(AUTHORING_RULES).toMatch(/UUID/);
    expect(AUTHORING_RULES.toLowerCase()).toContain('unique across the whole package');
    // the three governance concepts are named
    for (const k of ['Validation', 'Constraint', 'Rule']) expect(AUTHORING_RULES).toContain(k);
  });

  it('does not drift from docs/format-reference.md on the new constructs', () => {
    const doc = fs.readFileSync(path.resolve(process.cwd(), '../docs/format-reference.md'), 'utf8');
    for (const c of CONSTRUCTS) expect(doc).toContain(c);
  });

  it('names what docs/uml-format.md has around the classes', () => {
    const doc = fs.readFileSync(path.resolve(process.cwd(), '../docs/uml-format.md'), 'utf8');
    for (const c of ['Actor', 'UseCase', 'includes', 'extends', 'subjects', 'provided', 'realizations', 'manifestations', 'deployments', 'ExecutionEnvironment']) {
      expect(AUTHORING_RULES).toContain(c);
      expect(doc).toContain(c);
    }
  });

  it('does not drift from what the skill says about the earlier format', () => {
    const skill = fs.readFileSync(path.resolve(process.cwd(), '../docs/authoring-earlier-format.md'), 'utf8');
    for (const c of ['kind', 'isAbstract', 'extends', 'implements', 'literals', 'multiplicity', 'aggregation', '.dico/profiles/']) expect(skill).toContain(c);
  });
});

describe('the authoring skill', () => {
  const skill = fs.readFileSync(path.resolve(process.cwd(), '../docs/SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const examples = [...skill.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]);

  it('has examples that are a correct model', () => {
    const [invoice, association, profile] = examples;
    const { model } = readUml(new Map([
      ['dico.config.json', '{ "version": 1, "format": "uml" }'],
      ['model.uml.yaml', 'model: shop\nprofileApplications: [ddd]\n'],
      ['.dico/profiles/shop.profile.yaml', profile],
      ['billing/Invoice.uml.yaml', invoice],
      ['billing/InvoiceLine.uml.yaml', 'package: billing\npackagedElements:\n  - { metaclass: Class, name: InvoiceLine, appliedStereotypes: { "shop::Secured": { level: internal } } }\n'],
      ['billing/associations.uml.yaml', `package: billing\npackagedElements:\n${association}`],
    ]));
    expect(model.packages[0].packagedElements.map((e) => e.metaclass).sort()).toEqual(['Association', 'Class', 'Class']);
    expect(checkModel(model)).toEqual([]);
  });

  it('links only to pages that are installed with it', () => {
    for (const [, file] of skill.matchAll(/`([a-z-]+\.md)`/g)) expect(fs.existsSync(path.resolve(process.cwd(), '../docs', file))).toBe(true);
  });
});
