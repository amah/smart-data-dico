import { useEffect, useState, type FormEvent } from 'react';
import { Field } from '../components/ui/Field';
import Input from '../components/ui/Input';
import PageHeader from '../components/ui/PageHeader';
import { useAppMode } from '../hooks/useAppMode';
import { authApi } from '../services/ownServer';
import type { User } from '../types';
import { errorText } from '../utils/errorText';

/** As on the server, which decides. */
const MIN_PASSWORD = 12;
const ROLES = { admin: 'Administrator: everything, AI settings included', editor: 'Editor: reads and changes the model', viewer: 'Viewer: reads the model' };

function PasswordForm({ username }: { username: string }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [isDone, setIsDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setIsDone(false);
    setError(next === again ? '' : "The new password isn't the same both times");
    if (next !== again) return;
    setIsSending(true);
    try {
      await authApi.changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      setIsDone(true);
    } catch (err) {
      setError(errorText(err, "The password wasn't changed. Try again in a moment"));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex max-w-xs flex-col gap-4">
      <h2 style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>Change password</h2>
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <Field label="Current password">
        <Input width="100%" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label={`New password, at least ${MIN_PASSWORD} characters`}>
        <Input width="100%" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="New password again">
        <Input width="100%" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
      </Field>
      {error && <p role="alert" style={{ fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>{error}</p>}
      {isDone && <p role="status" style={{ fontSize: 'var(--fs-sm)' }}>Password changed. Other devices have to log in again.</p>}
      <button type="submit" className="btn btn-primary btn-sm self-start" disabled={isSending}>{isSending ? 'Changing…' : 'Change password'}</button>
    </form>
  );
}

const Profile = () => {
  const { mode } = useAppMode();
  const [user, setUser] = useState<User>();
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    authApi.getCurrentUser().then((u) => { if (isCurrent) setUser(u); }, () => { if (isCurrent) setHasFailed(true); });
    return () => { isCurrent = false; };
  }, []);

  return (
    <>
      <PageHeader breadcrumb="Profile" />
      <div className="flex flex-col gap-8 p-4">
        {!user && <p role="status">{hasFailed ? "Your account can't be read. Reload the page to try again." : 'Loading…'}</p>}
        {user && (
          <div>
            <p style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{user.username}</p>
            <p style={{ color: 'var(--text-muted)' }}>{ROLES[user.role]}</p>
          </div>
        )}
        {user && mode === 'server' && <PasswordForm username={user.username} />}
      </div>
    </>
  );
};

export default Profile;
