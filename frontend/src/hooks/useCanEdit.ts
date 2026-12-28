import { useEffect, useState } from 'react';
import { authApi } from '../services/api';
import type { User } from '../types';
import { useAppMode } from './useAppMode';

/** The role for a login, asked once. */
let known: { token: string | null; role: Promise<User['role'] | undefined> } | undefined;
function currentRole(): Promise<User['role'] | undefined> {
  const token = localStorage.getItem('auth_token');
  if (known?.token !== token) {
    const role = authApi.getCurrentUser().then((r: { data?: User }) => r.data?.role).catch(() => { known = undefined; return undefined; });
    known = { token, role };
  }
  return known!.role;
}

/** False for a viewer. The server decides; this only keeps the page from offering what it would refuse. */
export function useCanEdit(): boolean {
  const { mode } = useAppMode();
  const [isViewer, setIsViewer] = useState(false);
  useEffect(() => {
    if (mode === 'desktop') return;
    let cancelled = false;
    void currentRole().then((role) => { if (!cancelled) setIsViewer(role === 'viewer'); });
    return () => { cancelled = true; };
  }, [mode]);
  return mode === 'desktop' || !isViewer;
}
