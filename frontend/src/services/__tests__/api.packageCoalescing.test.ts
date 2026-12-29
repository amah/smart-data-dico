import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const use = vi.fn();

vi.mock('axios', () => ({
  default: {
    create: () => ({
      get,
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      interceptors: { request: { use }, response: { use } },
    }),
  },
}));

describe('package API request coalescing', () => {
  beforeEach(() => {
    get.mockReset();
    use.mockReset();
  });

  it('shares overlapping reads but fetches again after completion', async () => {
    const firstPackages = [{ id: 'one', name: 'one' }];
    let resolveFirst!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }));

    const { entityApi, getAllPackageHierarchies } = await import('../api');
    const first = entityApi.getAllPackages();
    const overlapping = getAllPackageHierarchies();

    expect(get).toHaveBeenCalledTimes(1);
    expect(first).toBe(overlapping);
    resolveFirst({ data: { data: firstPackages } });
    await expect(first).resolves.toEqual(firstPackages);

    const secondPackages = [{ id: 'two', name: 'two' }];
    get.mockResolvedValueOnce({ data: { data: secondPackages } });
    await expect(entityApi.getAllPackages()).resolves.toEqual(secondPackages);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
