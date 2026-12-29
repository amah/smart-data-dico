import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from '../navigation';
import { authApi } from '../services/ownServer';
import { errorText } from '../utils/errorText';
import { Field } from './ui/Field';
import Input from './ui/Input';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: { pathname: string; search?: string } } | null)?.from;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setError('');
    try {
      await authApi.login(username, password);
      navigate(from ? `${from.pathname}${from.search ?? ''}` : '/', { replace: true });
    } catch (err) {
      setError(errorText(err, "The server can't be reached. Try again in a moment"));
      setIsSending(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-4">
        <h1 style={{ fontSize: 'var(--fs-xl)', fontWeight: 600 }}>Log in to Smart Data Dictionary</h1>
        <Field label="Username">
          <Input width="100%" name="username" autoComplete="username" autoCapitalize="none" required autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field label="Password">
          <Input width="100%" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" style={{ fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>{error}</p>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={isSending}>{isSending ? 'Logging in…' : 'Log in'}</button>
        <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>No account, or a forgotten password? Ask whoever runs this server.</p>
      </form>
    </main>
  );
};

export default Login;
