import { describe, expect, it } from 'vitest';
import { apiErrorDetail } from '../apiErrorDetail';

const failed = (data: unknown) => ({ response: { data } });

describe('apiErrorDetail', () => {
  it('prefers the specific errors over the generic message', () => {
    expect(apiErrorDetail(failed({ message: 'Failed to create entity', errors: ['Entity a.Order already exists'] })))
      .toBe('Entity a.Order already exists');
  });

  it('reads object-shaped errors', () => {
    expect(apiErrorDetail(failed({ errors: [{ field: 'name', message: 'Name is taken' }] }))).toBe('Name is taken');
  });

  it('falls back to the message', () => {
    expect(apiErrorDetail(failed({ message: 'Package not found', errors: [] }))).toBe('Package not found');
  });

  it('returns undefined when the server gave no reason', () => {
    expect(apiErrorDetail(new Error('Network Error'))).toBeUndefined();
    expect(apiErrorDetail(failed('<html>502</html>'))).toBeUndefined();
  });
});
