import fs from 'fs';
import os from 'os';
import path from 'path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { config } from '../../kernel/config.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { resetProjectionRegistry } from '../../storage/projection/ProjectionRegistry.js';
import { createMcpServer, MCP_TOOL_NAMES, openProject } from '../server.js';

jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() } }));

describe('MCP server (#62)', () => {
  it('exposes the expected data-dictionary tools via tools/list', async () => {
    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client({ name: 'test-client', version: '0.0.0' });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([...MCP_TOOL_NAMES].sort());
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('opens a project and writes UML structure to it', async () => {
    const before = { dataDir: config.dataDir, autoCommit: config.git.autoCommit };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-mcp-'));
    fs.writeFileSync(path.join(dir, 'dico.config.json'), JSON.stringify({ version: 1 }));
    config.git.autoCommit = false;
    await openProject(dir);
    const server = createMcpServer();
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const call = async (name: string, args: object) => {
      const { isError, content } = await client.callTool({ name, arguments: { ...args } });
      const { text } = (content as Array<{ text: string }>)[0];
      return isError ? text : JSON.parse(text);
    };
    try {
      await call('createEntity', { packageName: 'pay', name: 'Method', isAbstract: true, attributes: [{ name: 'label' }] });
      expect(await call('createEntity', { packageName: 'pay', name: 'Card', extends: ['Method'], attributes: [] })).toMatchObject({ success: true });
      expect(await call('createEntity', { packageName: 'pay', name: 'Bad', implements: ['Method'], attributes: [] })).toMatch(/not an interface/);
      expect(await call('createRelationship', { packageName: 'pay', sourceEntityName: 'Card', targetEntityName: 'Method', targetMultiplicity: '0..1' }))
        .toMatchObject({ success: true, homePackage: 'pay', targetPackage: 'pay' });
      expect(await call('getEntityDetails', { packageName: 'pay', entityName: 'Card' }))
        .toMatchObject({ extends: ['Method'], relationships: [{ to: 'Method', multiplicity: '0..1', otherMultiplicity: '1' }] });
      expect(fs.existsSync(path.join(dir, 'pay', 'Card.model.yaml'))).toBe(true);
    } finally {
      await client.close();
      await server.close();
      storageRegistry.reset();
      resetProjectionRegistry();
      config.dataDir = before.dataDir;
      config.git.autoCommit = before.autoCommit;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000); // loads most of the backend
});
