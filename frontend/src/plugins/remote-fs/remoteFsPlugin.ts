/**
 * Remote FS Plugin
 *
 * Registers @hamak/ui-remote-fs against the backend raw-fs mount (/fs/raw).
 * Per slice 6d, the backend exposes two semantic-explicit mounts over the
 * same workspace: /fs/raw (file-level, what the git plugin and file browser
 * see) and /fs/logical (projection-routed, entity-level). This plugin
 * addresses the raw view; a second plugin can be added when a consumer
 * needs the logical view.
 */

import type { PluginModule } from '@hamak/microkernel-spi';
import { createRemoteFsPlugin, HttpWorkspaceClient } from '@hamak/ui-remote-fs';
import { Pathway } from '@hamak/shared-utils';
import axios from 'axios';
import { authHeader } from '../../utils/authHeader';

/** The files need a login too, when the server asks for one. */
function client(): HttpWorkspaceClient {
  const axiosInstance = axios.create({ baseURL: '/fs/raw', timeout: 30_000, headers: { 'Content-Type': 'application/json' } });
  axiosInstance.interceptors.request.use((config) => {
    Object.entries(authHeader()).forEach(([name, value]) => config.headers.set(name, value));
    return config;
  });
  return new HttpWorkspaceClient({ workspaceId: 'dictionaries', baseUrl: '/fs/raw', axiosInstance });
}

export function createAppRemoteFsPlugin(): PluginModule {
  return createRemoteFsPlugin({
    workspaceId: 'dictionaries',
    mountPoint: Pathway.ofRoot().resolve('dictionaries'),
    baseUrl: '/fs/raw',
    customClient: client(),
    autoReload: true,
    debug: import.meta.env.DEV,
  });
}
