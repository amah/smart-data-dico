import { useState, useEffect } from 'react';

interface AppStatus {
  mode: 'desktop' | 'server';
  profile: string;
  auth: 'none' | 'jwt';
  version: string;
  /** The server hasn't said yet; the other values are those of a desktop. */
  isLoading?: boolean;
}

const defaultStatus: AppStatus = {
  mode: 'desktop',
  profile: 'local',
  auth: 'none',
  version: '',
};

let cachedStatus: AppStatus | null = null;

export function useAppMode(): AppStatus {
  const [status, setStatus] = useState<AppStatus>(cachedStatus || { ...defaultStatus, isLoading: true });

  useEffect(() => {
    if (cachedStatus) return;
    fetch('/api/status')
      .then(r => r.json())
      .then(d => {
        const s: AppStatus = {
          mode: d.mode || 'desktop',
          profile: d.profile || 'local',
          auth: d.auth || 'none',
          version: d.version || '',
        };
        cachedStatus = s;
        setStatus(s);

        // In desktop mode, ensure auth token is set for API calls
        if (s.mode === 'desktop') {
          localStorage.setItem('auth_token', 'mock-token-for-testing');
          localStorage.setItem('auth_user', JSON.stringify({ id: '1', username: 'admin', role: 'admin' }));
        } else if (localStorage.getItem('auth_token') === 'mock-token-for-testing') {
          // Left by a desktop app at the same address: not a login here.
          localStorage.removeItem('auth_token');
        }
      })
      .catch(() => setStatus(defaultStatus));
  }, []);

  return status;
}

export function isDesktopMode(): boolean {
  return cachedStatus?.mode === 'desktop' || (cachedStatus === null);
}
