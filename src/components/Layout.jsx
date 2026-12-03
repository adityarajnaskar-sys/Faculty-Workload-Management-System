// Page shell (top bar with the menu, toast) and the small pieces every screen uses.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { ROLE, initials, when } from '../api.js';
import Icon from './Icon.jsx';

const starts = (x) => (p) => p === x || p.startsWith(`${x}/`);
const home = (p) => p === '/';

// four to six places per role; alerts are the bell
function menuFor(role) {
  if (role === 'faculty') {
    return [['My week', '/', home], ['Timetable', '/my-timetable', starts('/my-timetable')], ['My subjects', '/my-workload', starts('/my-workload')], ['Leave', '/leave', starts('/leave')]];
  }
  if (role === 'hod') {
    return [['Home', '/', home], ['Faculty', '/faculty', starts('/faculty')], ['Subjects', '/subjects', starts('/subjects')],
      ['Allocation', '/allocation', starts('/allocation')], ['Timetable', '/timetable', starts('/timetable')], ['Leave', '/leave', starts('/leave')]];
  }
  return [['Home', '/', home], ['Approval', '/workload', starts('/workload')], ['Faculty', '/faculty', starts('/faculty')], ['Timetable', '/timetable', starts('/timetable')]];
}

function Links() {
  const { me } = useSession();
  const { pathname } = useLocation();
  return menuFor(me.role).map(([label, to, on]) => <Link key={to} to={to} aria-current={on(pathname) ? 'page' : undefined}>{label}</Link>);
}

function TopBar() {
  const { me, unread, logout } = useSession();
  const navigate = useNavigate();
  const out = async () => {
    await logout();
    navigate('/login');
  };
  return (
    <header className="top">
      <div className="top-in">
        <Link className="brand" to="/" aria-label="FWMS home"><Mark />FWMS</Link>
        <nav className="menu" aria-label="Main"><Links /></nav>
        <div className="top-right">
          <Link to="/alerts" className="bell" aria-label={`Alerts${unread ? `, ${unread} new` : ''}`} title="Alerts">
            <Icon name="bell" />{unread > 0 && <span className="count">{unread}</span>}
          </Link>
          <div className="who">
            <span className="avatar" aria-hidden="true">{initials(me.name)}</span>
            <div className="who-text"><b>{me.name}</b><span>{ROLE[me.role]}</span></div>
          </div>
          <button type="button" className="icon-btn" title="Sign out" aria-label="Sign out" onClick={out}><Icon name="logout" /></button>
        </div>
      </div>
    </header>
  );
}

export const Mark = () => <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>;

// the same menu as a sideways-scrolling row on phones
function Strip() {
  const { pathname } = useLocation();
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [pathname]);
  return <nav className="strip" aria-label="Main (small screens)" ref={ref}><div className="strip-in"><Links /></div></nav>;
}

// the message after an action: bottom-left toast; good news goes away by itself, problems stay until closed
export function Flash() {
  const { msg, clearMsg } = useSession();
  const { pathname } = useLocation();
  const show = msg && msg.path === pathname;
  useEffect(() => {
    if (!show || msg.type !== 'ok') return undefined;
    const t = setTimeout(clearMsg, 6000);
    return () => clearTimeout(t);
  }, [show, msg, clearMsg]);
  if (!show) return null;
  return (
    <div className={`flash toast ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'} key={msg.id}>
      <Icon name={msg.type === 'ok' ? 'check' : 'alert'} />
      <div className="toast-text">{msg.text}</div>
      <button type="button" className="icon-btn" aria-label="Close message" onClick={clearMsg}><Icon name="close" /></button>
    </div>
  );
}

// page header: a small line above, a big title, one plain sentence, and the page's main button on the right
export function Page({ eyebrow, title, sub, actions, children }) {
  useEffect(() => { document.title = `${typeof title === 'string' ? title : 'FWMS'} | FWMS`; }, [title]);
  return (
    <>
      <header className="page-head">
        <div className="ph-text">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
          {sub && <p className="sub">{sub}</p>}
        </div>
        {actions && <div className="actions">{actions}</div>}
      </header>
      <Flash />
      {children}
    </>
  );
}

export function Shell({ children }) {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  return (
    <div className="app">
      <a className="skip" href="#content">Skip to content</a>
      <TopBar />
      <Strip />
      <main className="wrap" id="content" tabIndex="-1">{children}</main>
      <footer>Faculty Workload Management System, Department of Computer Science and Engineering. Sample data only.</footer>
    </div>
  );
}

function Skeleton() {
  return <div className="skel" aria-busy="true" aria-label="Loading"><i className="h" /><i className="s" /><i className="b" /></div>;
}

// shows a page once its data is in; 401 goes back to sign-in
export function Load({ q, children }) {
  const { setMe } = useSession();
  const s = q.error?.status;
  useEffect(() => { if (s === 401) setMe(null); }, [s, setMe]);
  if (q.error) {
    if (s === 401) return null;
    return <Page eyebrow={`Error ${s || ''}`} title={q.error.message}><p><Link to="/">Back to the first page</Link></p></Page>;
  }
  if (!q.data) return <Skeleton />;
  return children(q.data);
}

export function Tag({ kind = '', children }) {
  return <span className={`tag ${kind}`}>{children}</span>;
}
export const stateTag = (s) => (s === 'OK' ? null : <Tag kind={s === 'Over' ? 'bad' : 'wait'}>{s === 'Over' ? 'Over limit' : 'Under-loaded'}</Tag>);
export const statusKind = (s) => ({ Approved: 'ok', Submitted: 'info', Pending: 'wait', Returned: 'bad', Rejected: 'bad', Draft: '' }[s] ?? '');

export function Stats({ items }) {
  return (
    <dl className="stats">
      {items.map(([label, value, note, tone]) => (
        <div key={label} className={`stat ${tone || ''}`}><dt>{label}</dt><dd><b>{value}</b>{note && <em>{note}</em>}</dd></div>
      ))}
    </dl>
  );
}

// teaching hours against the weekly limit: violet within, saffron under the minimum, red past the limit.
// `add` shows hours about to be given (striped).
export function LoadBar({ teaching, max, min = 0, add = 0, big }) {
  const after = teaching + add;
  const scale = Math.max(max + 2, after);
  const pc = (h) => `${(100 * h) / scale}%`;
  const tone = after > max ? 'over' : after < min ? 'under' : '';
  return (
    <span className={`load ${tone} ${big ? 'big' : ''}`} title={`${after} of ${max} teaching hours a week`}>
      <span className="bar" aria-hidden="true">
        <span className="fill" style={{ width: pc(teaching) }} />
        {add > 0 && <span className="add" style={{ left: pc(teaching), width: pc(add) }} />}
        <span className="tick" style={{ left: pc(max) }} />
      </span>
      <span className="n">{after} <small>of {max} h</small></span>
    </span>
  );
}

// Draft -> Submitted -> Approved; "Returned" takes the place of Draft when the office sent it back
const FLOW = ['Draft', 'Submitted', 'Approved'];
export function Steps({ status, log = [] }) {
  const at = status === 'Returned' ? 0 : FLOW.indexOf(status);
  const last = (a) => log.find((l) => l.action.startsWith(a));
  const dates = { Draft: status === 'Returned' ? last('Returned') : null, Submitted: last('Submitted'), Approved: last('Approved') };
  return (
    <ol className="steps">
      {FLOW.map((s, i) => {
        const cls = i < at || (i === at && s === 'Approved') ? 'done' : i === at ? (status === 'Returned' ? 'bad' : 'now') : '';
        const d = i <= at ? dates[s] : null;
        return <li key={s} className={cls}><b>{s === 'Draft' && status === 'Returned' ? 'Returned' : s}</b>{d ? when(d.created_at) : i === at ? 'now' : ''}</li>;
      })}
    </ol>
  );
}

// focus stays inside an open panel; Escape closes it
function useDialog(onClose) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement;
    const box = ref.current;
    box?.querySelector('[autofocus], select, input, textarea, button.btn')?.focus();
    const key = (e) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && box) {
        const f = [...box.querySelectorAll('a[href], button:not(:disabled), input, select, textarea')];
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); prev?.focus?.(); };
  }, []);
  return ref;
}

export function Drawer({ title, onClose, children }) {
  const ref = useDialog(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        <div className="body">{children}</div>
      </aside>
    </>
  );
}

// ask before something that cannot be undone: const [ask, dialog] = useConfirm(); if (await ask({...})) ...
export function useConfirm() {
  const [q, setQ] = useState(null);
  const ask = useCallback((opts) => new Promise((resolve) => setQ({ ...opts, resolve })), []);
  const close = useCallback((ok) => { setQ((x) => { x?.resolve(ok); return null; }); }, []);
  return [ask, q && <ConfirmBox q={q} close={close} />];
}
function ConfirmBox({ q, close }) {
  const ref = useDialog(() => close(false));
  return (
    <>
      <div className="scrim" onClick={() => close(false)} />
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-d" ref={ref}>
        <h2 id="cf-t">{q.title}</h2>
        <p id="cf-d">{q.text}</p>
        <div className="form-actions">
          <button type="button" className="btn red" onClick={() => close(true)}>{q.yes || 'Remove'}</button>
          <button type="button" className="btn ghost" onClick={() => close(false)}>Keep it</button>
        </div>
      </div>
    </>
  );
}

export function Note({ kind = '', icon = 'info', children, action }) {
  return (
    <div className={`note ${kind}`} role="note">
      <Icon name={icon} />
      <div className="note-text">{children}</div>
      {action}
    </div>
  );
}

export function Empty({ icon = 'check', title, children, action }) {
  return (
    <div className="empty">
      <div className="pic"><Icon name={icon} /></div>
      {title && <b>{title}</b>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Card({ title, note, tools, flush, className = '', children }) {
  return (
    <section className={`card ${flush ? 'flush' : ''} ${className}`}>
      {title && <div className="card-head"><h2>{title}</h2>{note && <small>{note}</small>}{tools && <span className="tools">{tools}</span>}</div>}
      {children}
    </section>
  );
}

// one colour per subject in a timetable: the codes on screen are sorted and take the palette in turn
const PALETTE = [
  ['#efe8ff', '#7a4fe0', '#4b2aa8'], ['#fff0d9', '#f09a16', '#7a4800'], ['#e2f5ec', '#1f9d6b', '#0f5b3d'], ['#e4eeff', '#3d6fd6', '#1f428e'],
  ['#ffe6ee', '#d6336c', '#8f1c44'], ['#e2f5f7', '#139aa8', '#0b5e67'], ['#f3ecdc', '#a77d16', '#5e4507'], ['#f3e8f8', '#a33cbf', '#64207a'],
  ['#ebf4e0', '#5f9612', '#37580a'], ['#ffece2', '#e6600f', '#8a3505'],
];
export function colours(codes) {
  const list = [...new Set(codes)].sort();
  return Object.fromEntries(list.map((c, i) => {
    const [bg, b, ink] = PALETTE[i % PALETTE.length];
    return [c, { '--c-bg': bg, '--c-b': b, '--c-ink': ink }];
  }));
}
