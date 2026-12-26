/** For requests that don't go through `services/api.ts`. */
export const authHeader = (): { Authorization: string } => ({ Authorization: `Bearer ${localStorage.getItem('auth_token') || 'mock-token-for-testing'}` });
