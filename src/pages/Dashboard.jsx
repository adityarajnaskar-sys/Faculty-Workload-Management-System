// FR12 home page for the HOD and the academic office, FR8 "My week" for a faculty member
import { Link } from 'react-router-dom';
import { DAYS, PERIODS, PERIOD_END, api, day, todayYmd, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Empty, Load, LoadBar, Note, Page, Stats, Steps, Tag, colours, stateTag } from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';

// the single thing to do next, worked out from the figures
function nextStep(role, k, s) {
  const unplaced = k.allocated - k.scheduled;
  if (role === 'hod') {
    if (s === 'Submitted') return { calm: true, title: 'Waiting for the academic office', text: 'The sheet is with the office. It is locked until they approve it or send it back.' };
    if (s === 'Approved') return { calm: true, title: 'The workload is approved', text: 'Everyone can now see and acknowledge their subjects.' };
    if (k.open) return { title: `${k.open} hours still need a teacher`, text: 'Give each open subject to someone with free hours.', to: '/allocation', go: 'Open allocation' };
    if (unplaced) return { title: `${unplaced} hours are not in the timetable yet`, text: 'Place them by hand or let the system arrange them.', to: '/timetable', go: 'Open timetable' };
    return { title: 'Everything is allocated and placed', text: s === 'Returned' ? 'Make the changes the office asked for, then send it again.' : 'Send the workload to the academic office for approval.', to: '/allocation', go: 'Review and submit' };
  }
  if (s === 'Submitted') return { title: 'The HOD has sent the workload', text: 'Check the loads and approve it, or send it back with a note.', to: '/workload', go: 'Review it' };
  if (s === 'Approved') return { calm: true, title: 'The workload is approved and locked', text: 'Members are acknowledging their subjects.' };
  return { calm: true, title: 'The HOD is still preparing the sheet', text: `${k.open} hours are still open. You will get an alert when it is sent.` };
}

export function Dashboard() {
  const { me } = useSession();
  const q = useApi('/dashboard');
  return (
    <Load q={q}>
      {(d) => {
        const k = d.kpi;
        const n = nextStep(me.role, k, d.status.status);
        return (
          <Page eyebrow={d.status.term} title="Department workload" sub={`${k.faculty} members. Who teaches how many hours a week, against the AICTE limit.`}>
            <div className={`next ${n.calm ? 'calm' : ''}`}>
              <Icon name={n.calm ? 'check' : 'arrow'} />
              <div><h2>{n.title}</h2><p>{n.text}</p></div>
              {n.to && <Link className="btn" to={n.to}>{n.go}</Link>}
            </div>
            {me.role === 'hod' && k.pending_leave > 0 && (
              <p className="also"><Link to="/leave">{k.pending_leave} leave request{k.pending_leave > 1 ? 's are' : ' is'} waiting for you</Link></p>
            )}
            <Stats items={[
              ['Hours allocated', `${k.allocated} of ${k.needed}`, k.open ? `${k.open} h open` : 'nothing open', k.open ? 'warn' : 'good'],
              ['In the timetable', `${k.scheduled} h`, k.allocated - k.scheduled ? `${k.allocated - k.scheduled} h to place` : 'all placed', k.allocated - k.scheduled ? 'warn' : ''],
              ['Over the limit', k.over, k.over ? 'members' : 'nobody', k.over ? 'bad' : ''],
              ['Leave waiting', k.pending_leave, 'requests', k.pending_leave ? 'warn' : ''],
            ]} />
            <div className="cols">
              <Card title="Teaching load" note="the dark tick is the weekly limit">
                <ul className="people">
                  {d.faculty.map((f) => (
                    <li key={f.id}>
                      <span className="nm"><b>{f.name}</b><small>{f.designation}</small></span>
                      <LoadBar teaching={f.teaching} max={f.max} min={f.min} />
                      <span>{stateTag(f.state)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="Approval">
                <Steps status={d.status.status} />
                <p className="muted" style={{ margin: '18px 0 0' }}>The HOD sends the sheet, the academic office approves it, then every member acknowledges their own subjects.</p>
              </Card>
            </div>
          </Page>
        );
      }}
    </Load>
  );
}

// minutes since midnight for "09:30"
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

// one day's seven periods: classes in their subject colour, free periods, lunch; the next class is marked
function DayPlan({ cells, subs, weekday, live }) {
  const nowM = live ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
  const col = colours([...cells, ...subs].map((c) => c.subject_code));
  const items = [];
  let marked = false;
  for (let p = 1; p <= 7; p += 1) {
    if (p === 5) items.push(<li key="lunch" className="lunch">Lunch, 12:50 to 13:40</li>);
    const c = cells.find((x) => x.day === weekday && x.period === p);
    const s = subs.find((x) => x.period === p);
    const busy = c || s;
    const past = live && mins(PERIOD_END[p]) <= nowM;
    const next = busy && live && !past && !marked;
    if (next) marked = true;
    items.push(
      <li key={p} className={`${busy ? 'class' : 'free'} ${past ? 'past' : ''} ${next ? 'next' : ''}`}>
        <span className="t"><b>{PERIODS[p]}</b>Period {p}</span>
        <span className="what" style={busy ? col[(c || s).subject_code] : undefined}>
          {c && <><b>{c.subject_code} {c.subject}</b><span>{c.section}{c.batch ? ` ${c.batch}` : ''}, room {c.room}</span></>}
          {s && <><b>{s.subject_code} <Tag kind="wait">Cover</Tag></b><span>{s.section}{s.batch ? ` ${s.batch}` : ''}, room {s.room}, for {s.absent}</span></>}
          {!busy && 'Free'}
        </span>
      </li>,
    );
  }
  return <ul className="today">{items}</ul>;
}

export function MyWeek() {
  const { flash } = useSession();
  const tt = useApi('/my-timetable');
  const wl = useApi('/my-workload');
  const weekday = new Date().getDay();
  const working = weekday >= 1 && weekday <= 5;
  const q = { data: tt.data && wl.data ? { t: tt.data, w: wl.data } : null, error: tt.error || wl.error };
  const ack = async () => {
    try {
      await api('/workload/acknowledge', { method: 'POST' });
      flash('Thank you. Your acknowledgement is recorded.');
      wl.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
  };
  return (
    <Load q={q}>
      {({ t, w }) => {
        const today = todayYmd();
        const todaySubs = working ? t.substitutions.filter((s) => s.date === today) : [];
        const coming = t.substitutions.filter((s) => s.date > today);
        const n = working ? t.cells.filter((c) => c.day === weekday).length + todaySubs.length : 0;
        const first = w.faculty.name.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/, '').split(' ')[0];
        return (
          <Page eyebrow={`${DAYS[weekday] || (weekday === 0 ? 'Sunday' : 'Saturday')}, ${day(today)}`} title={`Hello, ${first}`}
            sub={working ? (n ? `You have ${n} class${n > 1 ? 'es' : ''} today.` : 'No classes today.') : 'No classes at the weekend. Here is your Monday.'}
            actions={<Link className="btn ghost" to="/leave">Apply for leave</Link>}>
            {w.status.status === 'Approved' && !w.ack && (
              <Note kind="wait" icon="info" action={<button type="button" className="btn small" onClick={ack}>Acknowledge</button>}>
                The workload for this term is approved. Please check your subjects and acknowledge them.
              </Note>
            )}
            <div className="cols">
              <Card title={working ? 'Today' : 'Monday'} tools={<Link to="/my-timetable">Whole week</Link>}>
                <DayPlan cells={t.cells} subs={todaySubs} weekday={working ? weekday : 1} live={working} />
              </Card>
              <div>
                <Card title="My load" tools={stateTag(w.load.state)}>
                  <LoadBar teaching={w.load.teaching} max={w.load.max} min={w.load.min} big />
                  <p className="muted" style={{ margin: '12px 0 0' }}>{w.load.teaching} teaching hours a week. {/^[AEIOU]/.test(w.faculty.designation) ? 'An' : 'A'} {w.faculty.designation} teaches at most {w.load.max} and at least {w.load.min}.</p>
                  <p style={{ margin: '10px 0 0' }}><Link to="/my-workload">See my subjects</Link></p>
                </Card>
                <Card title="Classes I am covering">
                  {coming.length ? (
                    <ul className="list">
                      {coming.map((s) => (
                        <li key={s.id}><b>{day(s.date)}, period {s.period}</b><span className="cell-sub">{s.subject_code} for {s.section}{s.batch ? ` ${s.batch}` : ''}, room {s.room}, in place of {s.absent}</span></li>
                      ))}
                    </ul>
                  ) : <Empty icon="calendar">Nothing coming up. When the HOD asks you to cover a class, it shows here.</Empty>}
                </Card>
              </div>
            </div>
          </Page>
        );
      }}
    </Load>
  );
}
