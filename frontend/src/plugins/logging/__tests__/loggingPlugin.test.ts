import { afterEach, describe, expect, it, vi } from 'vitest';
import { Host } from '@hamak/microkernel-impl';
import { LOG_MANAGER_TOKEN } from '@hamak/logging/api';
import { createLoggingPlugin } from '../loggingPlugin';

// With console interception on, the framework's ConsoleTransport feeds its own
// output back into the logger, so one console.error never returns and the tab
// freezes. Asserting that the console is left alone catches a regression
// without hanging the test run.
describe('loggingPlugin', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('leaves the global console un-intercepted', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    const before = console.error;

    const host = new Host([], undefined, { debug: false });
    host.registerPlugin('logging', { name: 'logging', version: '1.0.0', entry: '' }, createLoggingPlugin());
    await host.bootstrapAllAtRoot();

    try {
      expect(console.error).toBe(before);
      console.error('handled failure');
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      await host.rootActivationCtx!.resolve<{ destroy: () => Promise<void> }>(LOG_MANAGER_TOKEN).destroy();
    }
  });
});
