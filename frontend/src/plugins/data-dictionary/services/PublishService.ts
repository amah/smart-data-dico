import axios, { type AxiosInstance } from 'axios';
import type { GitService } from '../../git/services/GitService';

export interface SaveResult {
  commitHash?: string;
}

/** What saving would put in the new version. `head` is the last one, or git's empty tree. */
export interface SavePreview {
  head: string;
  files: Array<{ path: string; status: 'added' | 'removed' | 'changed' }>;
}

/** What was previewed: nothing else must be applied in its place. */
export interface PreviewedResult {
  head: string;
  result: string;
}

/** What a merge or an undo would do. `head` and `result` can be compared as git refs. */
export interface VersionChangePreview extends PreviewedResult {
  files: string[];
  filesOutside: string[];
  conflicts: string[];
  unsaved: string[];
  problem?: string;
  empty: boolean;
}

/**
 * Saving, publishing, merging and undoing, owned by the data-dictionary plugin.
 *
 * Pattern B per cookbook §3b: wraps GitService (transport) with domain
 * semantics. Constructed inside `dataDictionaryPlugin.initialize` and
 * provided under `PUBLISH_SERVICE_TOKEN`. The framework's git client can't
 * merge or revert, so those use the backend's own endpoints.
 */
export class PublishService {
  private readonly http: AxiosInstance;

  constructor(
    private readonly git: GitService,
    http?: AxiosInstance,
  ) {
    this.http = http ?? PublishService.createDefaultHttp();
  }

  /** What is not saved yet. Changes nothing. */
  async previewSave(): Promise<SavePreview> {
    return (await this.http.get<{ data: SavePreview }>('/save/preview')).data.data;
  }

  /** Saves all changes of the project as a new version. */
  async save(message: string): Promise<SaveResult> {
    const response = await this.http.post<{ data: { commit: string } }>('/save', { message });
    return { commitHash: response.data.data.commit };
  }

  /** Compose: push to origin. */
  async publish(remote?: string): Promise<void> {
    await this.git.push(remote);
  }

  /** Compose: pull from origin. */
  async sync(remote?: string): Promise<void> {
    await this.git.pull(remote);
  }

  /** What undoing one saved version would change. Changes nothing. */
  async previewRevert(commitHash: string): Promise<VersionChangePreview> {
    return (await this.http.post<{ data: VersionChangePreview }>('/revert/preview', { commitHash })).data.data;
  }

  /** Undoes one saved version with a new one; later versions stay. */
  async revert(commitHash: string, previewed?: PreviewedResult): Promise<{ newCommitHash?: string }> {
    const response = await this.http.post<{ data: { newCommitHash?: string } }>(
      '/revert',
      { commitHash, ...(previewed && { head: previewed.head, result: previewed.result }) },
    );
    return { newCommitHash: response.data?.data?.newCommitHash };
  }

  /** What merging a workspace into the current one would change. Changes nothing. */
  async previewMerge(source: string): Promise<VersionChangePreview> {
    return (await this.http.post<{ data: VersionChangePreview }>('/merge/preview', { source })).data.data;
  }

  /** Merges a workspace into the current one, completely or not at all. */
  async merge(source: string, previewed: PreviewedResult): Promise<{ commit: string }> {
    const { head, result } = previewed;
    return (await this.http.post<{ data: { commit: string } }>('/merge', { source, head, result })).data.data;
  }

  private static createDefaultHttp(): AxiosInstance {
    const instance = axios.create({
      baseURL: '/api',
      headers: { 'Content-Type': 'application/json' },
    });
    instance.interceptors.request.use((config) => {
      const token = localStorage.getItem('auth_token') || 'mock-token-for-testing';
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
    return instance;
  }
}
