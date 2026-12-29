/**
 * Search plugin: owns the search and table routes. The search itself is an
 * operation of the model (`search.results` in `src/model/operations.ts`).
 */
import type { PluginModule } from '@hamak/microkernel-spi';

export function createSearchPlugin(): PluginModule {
  return {
    async initialize(ctx) {
      ctx.views.register('routes.search', () => ({
        routes: ['/search', '/entities/flat', '/flat/**', '/tree/**'],
      }));
    },

    async activate() {
      console.log('[search] Plugin activated');
    },
  };
}
