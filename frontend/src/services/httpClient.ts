import axios, { type AxiosInstance } from 'axios';
import { authHeader } from '../utils/authHeader';

/** Sent on `window` when the server doesn't accept the login, or no longer. */
export const LOGIN_ENDED = 'auth:login-ended';

/** For every request to our server: sends the login, and says when it has ended. */
export function createHttpClient(baseURL = '/api', timeout = 0): AxiosInstance {
  const client = axios.create({ baseURL, timeout, headers: { 'Content-Type': 'application/json' } });
  client.interceptors.request.use((config) => {
    config.headers.Authorization = authHeader().Authorization;
    return config;
  });
  client.interceptors.response.use(undefined, (error) => {
    if (error.response?.status === 401 && error.config?.url !== '/auth/login') window.dispatchEvent(new Event(LOGIN_ENDED));
    return Promise.reject(error);
  });
  return client;
}
