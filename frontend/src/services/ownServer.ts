/**
 * What only our own server has: sign-in, projects and folders, SQL, reverse engineering, the settings of the chat.
 * It isn't part of the model, so it isn't in `src/model`. The pages that use it are listed in `.eslintrc.cjs`;
 * an application that shows the others has its own way of doing these things.
 */
import { createHttpClient } from './httpClient';

export { authApi, dictionaryApi, filesystemApi, projectApi, reverseEngineerApi } from './api';
export type { ConversionPlan, ReDetectEvent, ReProgressEvent, ReverseEngineerResult } from './api';

const http = createHttpClient();

export interface AiConfig { provider?: string; model?: string; baseURL?: string; name?: string; configPath?: string }
export const aiConfigApi = {
  get: async (): Promise<AiConfig> => (await http.get('/ai/config')).data,
  save: async (config: AiConfig & { apiKey?: string }) => (await http.post('/ai/config', config)).data,
};
