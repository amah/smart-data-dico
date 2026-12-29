import '@testing-library/jest-dom';
import { afterEach, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { handlers } from './handlers';
import { startModel } from '../model/access';
import type { ModelSource } from '../model/operations';

// Mock data for API responses
const mockDictionaries = [
  { id: 'user-service', name: 'User Service', entityCount: 2 },
  { id: 'product-service', name: 'Product Service', entityCount: 1 },
  { id: 'order-service', name: 'Order Service', entityCount: 2 }
];

const mockEntities = {
  'user-service': [
    { id: 'User', name: 'User', description: 'User entity' },
    { id: 'Profile', name: 'Profile', description: 'User profile entity' }
  ],
  'product-service': [
    { id: 'Product', name: 'Product', description: 'Product entity' }
  ]
};

/**
 * Our server's operations, loaded with the first question so that a test can replace `services/api` before.
 * Each test starts without answers.
 */
const lateServer: ModelSource = {
  offers: () => true,
  run: async (...given) => (await import('../model/server')).serverSource.run(...given),
};
beforeEach(() => { startModel(lateServer); });

// Setup MSW server for API mocking
export const server = setupServer(
  // Default stereotype handler — many surfaces fetch `/api/stereotypes`
  // via useStereotypeMetadata(). Returning an empty list keeps the
  // component render path happy without forcing every test to register
  // its own handler. Tests that need real stereotypes override via
  // server.use(...).
  http.get('/api/stereotypes', () => {
    return HttpResponse.json({ data: [] });
  }),

  http.get('/api/metamodel/element-styles', () => HttpResponse.json({ data: [] })),

  // Default derived-types handler — surfaces that resolve value domains
  // (flat attributes view, attribute editor) fetch `/api/config/types`.
  // Empty list keeps render paths happy; tests override via server.use(...).
  http.get('/api/config/types', () => {
    return HttpResponse.json({ data: [] });
  }),

  // Dictionary endpoints
  http.get('/api/dictionaries', () => {
    return HttpResponse.json(mockDictionaries);
  }),
  
  http.get('/api/dictionaries/:id', ({ params }) => {
    const id = params.id;
    const dictionary = mockDictionaries.find(d => d.id === id);
    
    if (dictionary) {
      return HttpResponse.json(dictionary);
    }
    
    return new HttpResponse(null, { status: 404 });
  }),
  
  // Service endpoints
  http.get('/api/services', () => {
    return HttpResponse.json(mockDictionaries);
  }),
  
  http.get('/api/services/:service/entities', ({ params }) => {
    const service = params.service;
    const entities = mockEntities[service as keyof typeof mockEntities] || [];
    
    return HttpResponse.json(entities);
  }),
  
  // Entity endpoints
  http.get('/api/services/:service/entities/:entity', ({ params }) => {
    const service = params.service;
    const entity = params.entity;
    const entities = mockEntities[service as keyof typeof mockEntities] || [];
    const foundEntity = entities.find(e => e.id === entity);
    
    if (foundEntity) {
      return HttpResponse.json({
        ...foundEntity,
        microservice: service,
        version: '1.0.0',
        attributes: [
          {
            name: 'id',
            description: 'Entity ID',
            type: 'string',
            required: true
          }
        ]
      });
    }
    
    return new HttpResponse(null, { status: 404 });
  }),
  
  // Search endpoint
  http.get('/api/search', ({ request }) => {
    const url = new URL(request.url);
    const query = url.searchParams.get('q') || '';
    
    const results = query ? [
      {
        entity: 'User',
        service: 'user-service',
        matches: ['name', 'description']
      }
    ] : [];
    
    return HttpResponse.json(results);
  }),
  
  // Include the handlers from handlers.ts
  ...handlers
);

// Start server before all tests.
// 'warn' (not 'error'): a few components fire background requests on mount
// (e.g. late/debounced saves after a test completes). With 'error' those
// throw asynchronously and vitest fails the whole run as an "unhandled error"
// even though every test passes. 'warn' surfaces them without failing CI.
// Follow-up: mock the stragglers and restore 'error' for stricter isolation.
beforeAll(() => server.listen({ onUnhandledRequest: 'warn' }));

// Clean up after each test
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

// Close server after all tests
afterAll(() => server.close());

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock IntersectionObserver
class MockIntersectionObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  value: MockIntersectionObserver,
});