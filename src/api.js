// Small fetch wrapper for the /api routes. Errors come back as { error } with a status code.
import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.body = body || {};
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// loads a GET route for a page; reload() fetches it again after a change
// (the old data stays on screen while a new filter loads, so the page does not jump)
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null });
  const last = useRef(path);
  const load = useCallback(() => {
    if (!path) return;
    last.current = path;
    api(path)
      .then((data) => { if (last.current === path) setState({ data, error: null }); })
      .catch((error) => { if (last.current === path) setState({ data: null, error }); });
  }, [path]);
  useEffect(load, [load]);
  return { ...state, reload: load };
}

// reads a <form> into a plain object
export const formData = (form) => Object.fromEntries(new FormData(form).entries());

// today's local date as YYYY-MM-DD (toISOString would give the UTC date)
export function todayYmd() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-12-04" -> "04 Dec 2026"
export function day(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]} ${MON[+m[2] - 1]} ${m[1]}` : '';
}
// "2026-12-02 10:15:00" -> "02 Dec 2026, 10:15"
export const when = (s) => (s ? `${day(s)}, ${String(s).slice(11, 16)}` : '');
export const initials = (name) => name.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const ROLE = { admin: 'Academic office', hod: 'Head of Department', faculty: 'Faculty' };

// true on phone-width screens
export function useNarrow(px = 700) {
  const q = `(max-width: ${px}px)`;
  const [n, setN] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setN(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return n;
}

export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const PERIODS = ['', '09:30', '10:20', '11:10', '12:00', '13:40', '14:30', '15:20'];
export const PERIOD_END = ['', '10:20', '11:10', '12:00', '12:50', '14:30', '15:20', '16:10'];
// "Dr. Mousumi Banerjee" -> "M. Banerjee"
export const short = (n) => n.replace(/^(Dr|Mr|Ms|Mrs)\.\s*/, '').split(' ').map((w, i, a) => (i < a.length - 1 ? `${w[0]}.` : w)).join(' ');
