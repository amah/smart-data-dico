/**
 * Actors and use cases, components, and what they are deployed on, for the AI
 * tools of the chat and of the MCP server. The tools speak in names, while
 * `systemModelService` takes ids; this module translates both ways.
 */
import { z } from 'zod';
import { NODES, PLAIN_KEYS, REFERENCES } from '../../uml/system.js';
import { SYSTEM_METACLASSES, type SystemMetaclass } from '../../uml/types.js';
import type { TypeRef } from '../../uml/reader.js';
import type { SystemElementInput, SystemModel } from '../systemModelService.js';
import { registerAgentTool, type AgentToolCategory } from './agentToolRegistry.js';

type Element = SystemModel['elements'][number];
type Candidate = { id?: string; name: string; package: string; metaclass?: string };
type Extend = { extendedCase: string; extensionPoint?: string; condition?: string };
type Args = { packageName: string; name: string; metaclass?: SystemMetaclass; newName?: string; description?: string; linkedTo?: string[]; [key: string]: unknown };

const REF_HINT = 'by name, or "package/Name" for one in another package';
const names = (what: string) => z.array(z.string()).optional().describe(`${what}, ${REF_HINT}. [] clears`);

const contents = {
  description: z.string().optional(),
  isAbstract: z.boolean().optional().describe('Actor, UseCase'),
  generalizations: names('Actor, UseCase: the more general ones of the same kind'),
  subjects: names('UseCase: components that offer it'),
  includes: names('UseCase: use cases that are always part of it'),
  extensionPoints: z.array(z.string()).optional().describe('UseCase: named places where others can add to it. [] clears'),
  extends: z.array(z.object({
    extendedCase: z.string().describe('The use case it adds to'),
    extensionPoint: z.string().optional().describe('One of the extensionPoints of that use case'),
    condition: z.string().optional(),
  })).optional().describe('UseCase: use cases it sometimes adds to. This is not inheritance, which is generalizations. [] clears'),
  provided: names('Component: interfaces it offers'),
  required: names('Component: interfaces it needs'),
  realizations: names('Component: classes that implement it'),
  manifestations: names('Artifact: components in it'),
  deployments: names('Node, Device, ExecutionEnvironment: artifacts on it'),
  linkedTo: names('Actor: its use cases. UseCase: its actors. Node, Device, ExecutionEnvironment: nodes it communicates with'),
};
const metaclass = z.enum(SYSTEM_METACLASSES);
const which = {
  packageName: z.string().describe('Package it is in'),
  name: z.string().describe('Its current name'),
  metaclass: metaclass.optional().describe('Its kind. Only needed when the package has several with that name'),
};

export interface SystemTool {
  name: string;
  title: string;
  category: AgentToolCategory;
  description: string;
  shape: z.ZodRawShape;
  /** Throws, with what to do about it, when it can't be done. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: (args: any) => Promise<Record<string, unknown>>;
}

export const SYSTEM_TOOLS: readonly SystemTool[] = [
  {
    name: 'listSystemElements',
    title: 'List actors, use cases, components and nodes',
    category: 'read',
    description: 'List the UML elements around the classes, with what each refers to and is linked to: actors, use cases, components, artifacts, and the nodes they are deployed on.',
    shape: {
      packageName: z.string().optional().describe('Only those in this package'),
      metaclass: metaclass.optional().describe('Only this kind'),
      query: z.string().optional().describe('Only those with this text in their name or description'),
      limit: z.number().optional().describe('Most to return (default 50, max 100)'),
    },
    run: list,
  },
  {
    name: 'createSystemElement',
    title: 'Create an actor, use case, component or node',
    category: 'create',
    description: 'Create an actor, use case, component, artifact, node, device or execution environment in an existing package, with what it refers to. What it refers to must exist, so create that first. Only for projects in the UML format.',
    shape: { packageName: z.string().describe('Existing package to put it in'), metaclass, name: z.string(), ...contents },
    run: create,
  },
  {
    name: 'updateSystemElement',
    title: 'Change an actor, use case, component or node',
    category: 'modify',
    description: 'Change or rename an actor, use case, component, artifact or node. What you leave out is kept; a list you give replaces the whole list.',
    shape: { ...which, newName: z.string().optional().describe('New name. What refers to it follows'), ...contents },
    run: update,
  },
  {
    name: 'deleteSystemElement',
    title: 'Delete an actor, use case, component or node',
    category: 'delete',
    description: 'Delete an actor, use case, component, artifact or node, its links, and the references other elements have to it.',
    shape: which,
    run: remove,
  },
];

let registered = false;

/** Idempotently adds these tools to the AI chat. */
export function registerSystemAgentTools(): void {
  if (registered) return;
  registered = true;
  for (const tool of SYSTEM_TOOLS) {
    const inputSchema = z.object(tool.shape);
    const { $schema: _, ...jsonSchema } = z.toJSONSchema(inputSchema, { io: 'input' });
    registerAgentTool({
      name: tool.name,
      category: tool.category,
      description: tool.description,
      inputSchema,
      jsonSchema,
      execute: async (args) => {
        try {
          return { success: true, ...(await tool.run(args)) };
        } catch (e) {
          return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
      },
    });
  }
}

// --- the tools ----------------------------------------------------------------

/** Loaded when first needed, so that listing the tools stays cheap. */
const service = () => import('../systemModelService.js');

async function list(args: { packageName?: string; metaclass?: SystemMetaclass; query?: string; limit?: number }) {
  const model = await (await service()).readSystemModel();
  const text = args.query?.trim().toLowerCase();
  const found = model.elements.filter((e) =>
    (!args.packageName || e.package === args.packageName)
    && (!args.metaclass || e.metaclass === args.metaclass)
    && (!text || `${e.name} ${e.description ?? ''}`.toLowerCase().includes(text)));
  const limit = Math.min(Math.max(Math.floor(Number(args.limit) || 50), 1), 100);
  return {
    total: found.length,
    elements: await Promise.all(found.slice(0, limit).map((e) => describe(e, model))),
    ...(found.length > limit && { note: `Only the first ${limit}. Narrow it down with packageName, metaclass or query.` }),
    ...(!model.canHold && { note: 'This project is in the earlier file format, which has no room for these elements. It has to be converted to UML first, in the project menu.' }),
  };
}

async function create(args: Args) {
  const { readSystemModel } = await service();
  const model = await readSystemModel();
  const kind = args.metaclass!;
  return save({ metaclass: kind, package: args.packageName }, args.name, kind, args, model);
}

async function update(args: Args) {
  const { readSystemModel } = await service();
  const model = await readSystemModel();
  const element = pick(args, model);
  return save({ ...asInput(element, args), id: element.id }, args.newName ?? element.name, element.metaclass, args, model);
}

async function remove(args: Args) {
  const { deleteSystemElement, readSystemModel } = await service();
  const element = pick(args, await readSystemModel());
  await deleteSystemElement(element.id!);
  return { deleted: element.name, metaclass: element.metaclass, package: element.package };
}

async function save(base: SystemElementInput, name: string, kind: SystemMetaclass, args: Args, model: SystemModel) {
  const { readSystemModel, saveSystemElement } = await service();
  const allowed = keysOf(kind);
  const wrong = Object.keys(contents).filter((key) => args[key] !== undefined && !allowed.includes(key) && !isEmpty(args[key]));
  if (wrong.length > 0) throw new Error(`${kind} has no ${wrong.join(', ')}. It can have ${allowed.join(', ')}.`);

  const input: SystemElementInput = { ...base, name };
  for (const key of allowed) {
    const value = args[key];
    if (value === undefined) continue;
    if (key === 'linkedTo') input.linked = idsOf(value as string[], key, kind, args.packageName, model);
    else if (key === 'extends') {
      input.extends = (value as Extend[]).map((x) => ({ ...x, extendedCase: idsOf([x.extendedCase], key, kind, args.packageName, model)[0] }));
    } else if (key in REFERENCES[kind]) input[key] = idsOf(value as string[], key, kind, args.packageName, model);
    else input[key] = value;
  }
  const id = await saveSystemElement(input);
  const after = await readSystemModel();
  return { element: await describe(after.elements.find((e) => e.id === id)!, after) };
}

// --- names and ids --------------------------------------------------------------

const isNode = (kind: string | undefined) => (NODES as readonly unknown[]).includes(kind);
const isEmpty = (value: unknown) => value === false || (Array.isArray(value) && value.length === 0);

/** What can be said about an element of this kind. */
const keysOf = (kind: SystemMetaclass): string[] => [
  'description', ...PLAIN_KEYS[kind], ...Object.keys(REFERENCES[kind]),
  ...(kind === 'UseCase' ? ['extends'] : []), ...(kind === 'Component' || kind === 'Artifact' ? [] : ['linkedTo']),
];

/** What a list can name, and what to call it when it isn't found. */
function choices(key: string, kind: SystemMetaclass, model: SystemModel): [Candidate[], string] {
  const of = (wanted: SystemMetaclass, called: string): [Candidate[], string] => [model.elements.filter((e) => e.metaclass === wanted), called];
  switch (key) {
    case 'provided': case 'required': return [model.interfaces, 'interface'];
    case 'realizations': return [model.classes, 'class'];
    case 'subjects': case 'manifestations': return of('Component', 'component');
    case 'deployments': return of('Artifact', 'artifact');
    case 'includes': case 'extends': return of('UseCase', 'use case');
    case 'linkedTo':
      if (isNode(kind)) return [model.elements.filter((e) => isNode(e.metaclass)), 'node'];
      return kind === 'Actor' ? of('UseCase', 'use case') : of('Actor', 'actor');
    default: return of(kind, kind === 'Actor' ? 'actor' : 'use case');
  }
}

/** One in the element's own package wins. Never guesses between others. */
function idsOf(refs: string[], key: string, kind: SystemMetaclass, home: string, model: SystemModel): string[] {
  const [all, called] = choices(key, kind, model);
  return refs.map((ref) => {
    const named = all.filter((c) => c.id === ref || c.name === ref || `${c.package}/${c.name}` === ref);
    const own = named.filter((c) => c.package === home);
    const found = own.length > 0 ? own : named;
    if (found.length === 1 && found[0].id) return found[0].id;
    if (found.length > 1) throw new Error(`${key}: "${ref}" is ambiguous. Use one of: ${found.map((c) => `${c.package}/${c.name}`).join(', ')}.`);
    throw new Error(`${key}: there is no ${called} "${ref}". Create it first, or find its name with ${['interface', 'class'].includes(called) ? 'listEntities' : 'listSystemElements'}.`);
  });
}

function pick(args: Args, model: SystemModel): Element {
  const found = model.elements.filter((e) => e.package === args.packageName && (e.name === args.name || e.id === args.name) && (!args.metaclass || e.metaclass === args.metaclass));
  if (found.length === 1) return found[0];
  if (found.length > 1) throw new Error(`${args.packageName} has several called "${args.name}". Say which with metaclass: ${found.map((e) => e.metaclass).join(', ')}.`);
  throw new Error(`${args.packageName} has no ${args.metaclass ?? 'actor, use case, component, artifact or node'} "${args.name}". Find it with listSystemElements.`);
}

/** The element as it is, for the service, which replaces all of it. */
function asInput(element: Element, args: Args): SystemElementInput {
  const idOf = (ref: TypeRef, key: string): string => {
    if (ref.id) return ref.id;
    if (args[key] !== undefined) return ref.name; // about to be replaced
    throw new Error(`${element.name} refers to "${ref.name}" in ${key}, which doesn't exist. Give ${key} again without it.`);
  };
  const input: SystemElementInput = { metaclass: element.metaclass, package: element.package };
  for (const key of ['description', ...PLAIN_KEYS[element.metaclass]]) input[key] = element[key as keyof Element];
  for (const key of Object.keys(REFERENCES[element.metaclass])) input[key] = (element[key as keyof Element] as TypeRef[] | undefined)?.map((ref) => idOf(ref, key));
  if (element.extends) input.extends = element.extends.map((x) => ({ ...x, extendedCase: idOf(x.extendedCase, 'extends') }));
  return input;
}

/** The element with names in place of ids. */
async function describe(e: Element, model: SystemModel): Promise<Record<string, unknown>> {
  const { systemRoute } = await import('../search/searchDocuments.js');
  const nameOf = (ref: TypeRef) => (ref.package && ref.package !== e.package ? `${ref.package}/${ref.name}` : ref.name);
  const linkedTo = model.links.flatMap(({ memberEnds: [a, b] }) =>
    (a.type?.id === e.id ? [b.type] : b.type?.id === e.id ? [a.type] : [])).filter((ref) => ref !== undefined).map(nameOf);
  const lists = Object.keys(REFERENCES[e.metaclass]).flatMap((key) => {
    const refs = e[key as keyof Element] as TypeRef[] | undefined;
    return refs?.length ? [[key, refs.map(nameOf)]] : [];
  });
  return {
    metaclass: e.metaclass,
    name: e.name,
    package: e.package,
    ...(e.description && { description: e.description }),
    ...(e.isAbstract && { isAbstract: true }),
    ...(e.stereotypes?.length && { stereotypes: e.stereotypes }),
    ...Object.fromEntries(lists),
    ...(e.extensionPoints?.length && { extensionPoints: e.extensionPoints }),
    ...(e.extends?.length && { extends: e.extends.map((x) => ({ ...x, extendedCase: nameOf(x.extendedCase) })) }),
    ...(linkedTo.length > 0 && { linkedTo }),
    route: systemRoute(e, e.package),
  };
}
