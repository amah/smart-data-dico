import { Suspense, type ComponentType, type ReactNode } from 'react';
import type { PluginModule } from '@hamak/microkernel-spi';
import { ROUTE_REGISTRY_TOKEN, type IRouteRegistry, type Registration, type RouteContribution } from '@hamak/ui-shell/api';
import type { Theme } from '../look';
import type { AnswerStore } from '../model/access';
import type { ModelSource } from '../model/operations';
import { lazyPage } from '../utils/lazyPage';

/** What answers for the project that is open. */
export interface DictionaryModel {
  source: ModelSource;
  /** Where the answers are kept. In memory when left out. */
  answers?: AnswerStore;
}

export interface Look {
  theme?: Theme;
  /** Values for the variables of `tokens.css`, such as `{ '--accent': '#0a7' }`. */
  tokens?: Record<`--${string}`, string>;
}

export interface DictionaryPluginOptions {
  /** Where the pages are in the host, such as `/models`. */
  path: string;
  /**
   * What answers, or a React hook that gives it, for a host whose person can change projects. The hook gives the same
   * object as long as the project is the same: with another one the pages start again. While it gives undefined the
   * pages wait, and `{ shows }` puts something of the host in their place.
   */
  model: DictionaryModel | (() => DictionaryModel | { shows: ReactNode } | undefined);
  /** A React hook, so that the pages follow the theme of the host. Without it the person chooses the theme. */
  useLook?: () => Look;
  /** `() => import('cytoscape-elk')`: better layouts of behaviour and system diagrams, with a library under EPL-2.0. */
  elk?: () => Promise<{ default: unknown }>;
  /** The name of the plugin in the host's reports. */
  name?: string;
}

const NO_LOOK: Look = {};

/** Gives the plugin that adds the pages to the host's `ROUTE_REGISTRY_TOKEN`, with one route for all of them. */
export function createDictionaryPlugin({ path, model, useLook = () => NO_LOOK, elk, name = 'smart-data-dico' }: DictionaryPluginOptions): PluginModule {
  const base = path.split('/').filter(Boolean).map((part) => `/${part}`).join('');
  const useModel = typeof model === 'function' ? model : () => model;
  const Pages = lazyPage(async () => {
    const pages = await import('./pages');
    pages.offerElk(elk);
    return { default: pages.DictionaryPages };
  });

  function Dictionary() {
    const given = useModel();
    const look = useLook();
    if (given && 'shows' in given) return <>{given.shows}</>;
    return <Suspense fallback={null}><Pages base={base} model={given} {...look} /></Suspense>;
  }

  let registration: Registration<RouteContribution<ComponentType>> | undefined;
  return {
    initialize(ctx) {
      const routes = ctx.resolve(ROUTE_REGISTRY_TOKEN) as IRouteRegistry<ComponentType>;
      registration = routes.register({ path: `${base}/*`, component: Dictionary, title: 'Data dictionary', plugin: name });
      if (!registration.accepted) throw new Error(`${name}: another plugin already has the address ${base}/*`);
    },
    activate() {},
    deactivate() {
      if (registration?.accepted) registration.dispose();
      registration = undefined;
    },
  };
}
