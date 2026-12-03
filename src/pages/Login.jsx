// FR1: sign in
import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Mark } from '../components/Layout.jsx';

const DEMO = [
  ['Academic office', 'admin@fwms.test', 'admin123'],
  ['HOD', 'hod@fwms.test', 'hod123'],
  ['Faculty', 'debashis@fwms.test', 'faculty123'],
];

// a few filled cells for the little week on the left: a = theory, b = lab, c = cover
const WEEK = { '1-1': 'a', '1-3': 'a', '2-5': 'b', '2-6': 'b', '2-7': 'b', '3-3': 'a', '3-4': 'c', '4-2': 'a', '4-5': 'a', '5-1': 'a', '5-4': 'a', '3-6': 'b', '3-7': 'b' };

export default function Login() {
  const { me, refresh } = useSession();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const next = params.get('next') || '/';
  if (me) return <Navigate to={next} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api('/login', { method: 'POST', body: form });
      await refresh();
      navigate(next.startsWith('/') ? next : '/', { replace: true });
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="login-page">
      <aside className="login-art">
        <div className="brand"><Mark />FWMS</div>
        <div>
          <h1>Faculty Workload Management System</h1>
          <p>Fair teaching loads, a timetable without clashes, and cover for classes when someone is on leave.</p>
          <div className="week" aria-hidden="true">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d, i) => [
              <b key={d}>{d}</b>,
              ...[1, 2, 3, 4, 5, 6, 7].map((p) => <span key={`${d}${p}`} className={WEEK[`${i + 1}-${p}`] || ''} />),
            ])}
          </div>
        </div>
        <small>Department of Computer Science and Engineering</small>
      </aside>
      <div className="login-form">
        <div className="login">
          <h2>Sign in</h2>
          <p className="muted">Use the email your department gave you.</p>
          {err && <div className="flash error" role="alert">{err}</div>}
          <form onSubmit={submit}>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" value={form.email} onChange={set('email')} required autoFocus />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" value={form.password} onChange={set('password')} required />
            <div className="form-actions"><button className="btn wide" type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button></div>
          </form>
          <div className="demo">
            <h3>Demo accounts (sample data): click one to fill the form</h3>
            {DEMO.map(([role, email, pw]) => (
              <button type="button" key={email} onClick={() => { setForm({ email, password: pw }); setErr(''); }}>
                <b>{role}</b><span>{email}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
