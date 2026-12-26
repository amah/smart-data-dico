/**
 * Tests for the model snapshot loader's whole-model paths.
 *
 * Verifies:
 *   - The new `'all-services'` SnapshotSource variant loads every service
 *     from the working copy into one ModelSnapshot.
 *   - Each PackageSnapshot carries its service name, so multi-service
 *     diffs can group by service downstream.
 *   - A package that can't be read is an error, not an empty package.
 */
jest.mock('../../utils/logger');
jest.mock('../../utils/fileOperations', () => ({
  listMicroservices: jest.fn(),
  loadPackage: jest.fn(),
  normalizedRelationships: (r: unknown) => r,
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { loadModelSnapshot } = require('../modelSnapshotLoader');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { listMicroservices, loadPackage } = require('../../utils/fileOperations');

const entity = (uuid: string, name: string) => ({
  uuid,
  name,
  description: '',
  status: 'draft',
  attributes: [],
});

const pkg = (...entities: unknown[]) => ({ entities, relationships: [], rules: [] });

beforeEach(() => {
  jest.clearAllMocks();
});

describe("loadModelSnapshot — { type: 'all-services' }", () => {
  it('loads every service and populates the `service` field on each package', async () => {
    listMicroservices.mockResolvedValue(['order-service', 'user-service']);
    loadPackage.mockImplementation(async (name: string) =>
      name === 'order-service' ? pkg(entity('o1', 'Order')) : pkg(entity('u1', 'User')),
    );

    const snap = await loadModelSnapshot({ type: 'all-services' });

    expect(snap.packages).toHaveLength(2);
    expect(snap.packages.map((p: any) => p.service).sort()).toEqual([
      'order-service',
      'user-service',
    ]);
    expect(snap.packages.map((p: any) => p.packageName).sort()).toEqual([
      'order-service',
      'user-service',
    ]);
    const order = snap.packages.find((p: any) => p.service === 'order-service');
    expect(order.entities[0].name).toBe('Order');
  });

  it('refuses, naming the package, when one is unreadable', async () => {
    listMicroservices.mockResolvedValue(['broken', 'ok-service']);
    loadPackage.mockImplementation(async (name: string) => {
      if (name === 'broken') throw new Error('disk ate my entities');
      return pkg(entity('e1', 'E'));
    });

    await expect(loadModelSnapshot({ type: 'all-services' })).rejects.toThrow('"broken" of the current files can\'t be read: disk ate my entities');
  });

  it("also populates `service` for { type: 'service' } (single-service path)", async () => {
    listMicroservices.mockResolvedValue(['order-service']);
    loadPackage.mockResolvedValue(pkg(entity('o1', 'Order')));

    const snap = await loadModelSnapshot({ type: 'service', name: 'order-service' });
    expect(snap.packages).toHaveLength(1);
    expect(snap.packages[0].service).toBe('order-service');
    expect(snap.packages[0].packageName).toBe('order-service');
  });
});
