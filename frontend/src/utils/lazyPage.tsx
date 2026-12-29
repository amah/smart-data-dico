import { lazy, type ComponentType } from 'react';

/** React draws again at once after an error. That must not load again, or it would never end without a network. */
const AT_ONCE = 300;

/** As `lazy`, but it is loaded again when it is shown again after that failed. `lazy` alone remembers the failure. */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> {
  let failedAt: number | undefined;
  const make = () => lazy(async () => {
    try {
      return await load();
    } catch (error) {
      failedAt = Date.now();
      throw error;
    }
  }) as unknown as ComponentType<P>;
  let Loaded = make();
  return function Page(props: P) {
    if (failedAt !== undefined && Date.now() - failedAt > AT_ONCE) {
      failedAt = undefined;
      Loaded = make();
    }
    return <Loaded {...props} />;
  };
}
