// FR9 leave and substitution
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DAYS, PERIODS, api, day, todayYmd, useApi, when } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Empty, Load, Page, Tag, statusKind } from '../components/Layout.jsx';

function ApplyForm({ onDone }) {
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const dow = date ? new Date(`${date}T12:00:00`).getDay() : null;
  const weekend = dow === 0 || dow === 6;
  const save = async (e) => {
    e.preventDefault();
    if (weekend) return;
    setBusy(true);
    try {
      await api('/leaves', { method: 'POST', body: { date, reason } });
      setDate('');
      setReason('');
      setErr('');
      onDone('Leave request sent to the HOD.');
    } catch (ex) {
      setErr(ex.message);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <label htmlFor="date" style={{ marginTop: 0 }}>Date</label>
      <input id="date" type="date" min={todayYmd()} required value={date} onChange={(e) => { setDate(e.target.value); setErr(''); }} aria-invalid={weekend} />
      {weekend && <div className="field-err">That is a {dow === 0 ? 'Sunday' : 'Saturday'}. Leave is only needed on working days.</div>}
      <label htmlFor="reason">Reason</label>
      <textarea id="reason" required placeholder="A few words for the HOD" value={reason} onChange={(e) => setReason(e.target.value)} />
      {err && <div className="flash error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="form-actions"><button className="btn" type="submit" disabled={busy || weekend}>{busy ? 'Sending...' : 'Send request'}</button></div>
    </form>
  );
}

export function LeavePage() {
  const { me, flash } = useSession();
  const q = useApi('/leaves');
  const staff = me.role !== 'faculty';
  return (
    <Load q={q}>
      {(d) => {
        // waiting requests first, then the newest
        const rows = [...d.leaves].sort((a, b) => (a.status === 'Pending') === (b.status === 'Pending') ? b.date.localeCompare(a.date) : a.status === 'Pending' ? -1 : 1);
        const waiting = rows.filter((l) => l.status === 'Pending').length;
        const list = rows.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th>{staff && <th>Member</th>}<th className="hide-sm">Reason</th><th>Status</th>{staff && <th />}</tr></thead>
              <tbody>{rows.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{day(l.date)}</td>
                  {staff && <td>{l.faculty}</td>}
                  <td className="hide-sm">{l.reason}{l.remarks && <span className="cell-sub">HOD: {l.remarks}</span>}</td>
                  <td><Tag kind={statusKind(l.status)}>{l.status}</Tag></td>
                  {staff && <td className="act">{l.faculty_id !== me.faculty_id && <Link className={l.status === 'Pending' ? 'btn small' : 'link-btn'} to={`/leave/${l.id}`}>{l.status === 'Pending' ? 'Decide' : 'Open'}</Link>}</td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty icon="calendar" title="No leave requests">{staff ? 'Requests from members show here.' : 'Your requests and the HOD\'s answers show here.'}</Empty>;
        if (staff) {
          return (
            <Page title="Leave" sub={waiting ? `${waiting} request${waiting > 1 ? 's are' : ' is'} waiting. Approve or reject, then give each class of that day to a free colleague.` : 'Nothing is waiting for a decision.'}>
              <Card flush>{list}</Card>
            </Page>
          );
        }
        return (
          <Page title="Leave" sub="Ask for leave on a working day. The HOD arranges cover for your classes.">
            <div className="cols-even">
              <Card title="New request"><ApplyForm onDone={(m) => { flash(m); q.reload(); }} /></Card>
              <Card title="My requests" flush>{list}</Card>
            </div>
          </Page>
        );
      }}
    </Load>
  );
}

export function LeaveDetail({ id }) {
  const { me, flash } = useSession();
  const q = useApi(`/leaves/${id}`);
  const [remarks, setRemarks] = useState('');
  const [needRemarks, setNeedRemarks] = useState(false);
  const [pick, setPick] = useState({});
  const post = async (path, body, ok) => {
    try {
      await api(path, { method: 'POST', body });
      flash(ok);
      q.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
  };
  return (
    <Load q={q}>
      {({ leave: l, classes, day: dow }) => {
        const open = classes.filter((c) => !c.substitute).length;
        const reject = () => {
          if (!remarks.trim()) { setNeedRemarks(true); return; }
          post(`/leaves/${l.id}/reject`, { remarks }, 'Leave rejected.');
        };
        return (
          <Page eyebrow={<Link to="/leave">Leave</Link>} title={l.faculty} sub={`${dow}, ${day(l.date)}. "${l.reason}"`}
            actions={<Tag kind={statusKind(l.status)}>{l.status}</Tag>}>
            {l.status === 'Pending' && (
              <Card title="Decision">
                <p className="muted" style={{ margin: 0 }}>{l.faculty} has {classes.length} class{classes.length === 1 ? '' : 'es'} that day. After approving you can give each one to a free colleague.</p>
                <label htmlFor="remarks">Note <small className="muted" style={{ fontWeight: 400 }}>(needed to reject)</small></label>
                <input id="remarks" value={remarks} onChange={(e) => { setRemarks(e.target.value); setNeedRemarks(false); }} aria-invalid={needRemarks && !remarks.trim()} />
                {needRemarks && !remarks.trim() && <div className="field-err">Say why the leave is rejected.</div>}
                <div className="form-actions">
                  <button type="button" className="btn" onClick={() => post(`/leaves/${l.id}/approve`, { remarks }, 'Leave approved. Now arrange cover for the classes.')}>Approve</button>
                  <button type="button" className="btn ghost" onClick={reject}>Reject</button>
                </div>
              </Card>
            )}
            {l.status !== 'Pending' && l.decided_by_name && <p className="muted">{l.status} by {l.decided_by_name}, {when(l.decided_at)}{l.remarks ? `: "${l.remarks}"` : '.'}</p>}
            <Card title={`Classes on ${DAYS.indexOf(dow) > 0 ? dow : 'that day'}`} flush
              note={l.status === 'Approved' ? (open ? `${open} still need cover. The list shows colleagues free in that period, fewest extra classes first.` : 'Every class has cover.') : undefined}>
              {classes.length ? (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Period</th><th>Class</th><th>Cover</th></tr></thead>
                    <tbody>{classes.map((c) => {
                      const chosen = c.free.find((f) => String(f.id) === String(pick[c.slot_id])) || c.free[0];
                      return (
                        <tr key={c.slot_id}>
                          <td><b>P{c.period}</b><span className="cell-sub">{PERIODS[c.period]}</span></td>
                          <td><span className="cell-main">{c.subject_code}</span><span className="cell-sub">{c.section}{c.batch ? ` ${c.batch}` : ''}, room {c.room}</span></td>
                          <td>
                            {c.substitute ? <Tag kind="ok">{c.substitute}</Tag> : l.status !== 'Approved' ? <span className="muted">After approval</span> : !c.free.length ? <Tag kind="bad">Nobody free</Tag>
                              : me.role !== 'hod' ? <span className="muted">Not yet given</span> : (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                  <select aria-label={`Cover for P${c.period}`} value={chosen.id} onChange={(e) => setPick({ ...pick, [c.slot_id]: e.target.value })} style={{ width: 'auto', minWidth: 200 }}>
                                    {c.free.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.teaching}/{f.max} h)</option>)}
                                  </select>
                                  <button type="button" className="btn small" onClick={() => post('/substitutions', { leave_id: l.id, slot_id: c.slot_id, substitute_id: chosen.id }, `${chosen.name} will take ${c.subject_code} in P${c.period} and has been told.`)}>Assign</button>
                                </div>
                              )}
                          </td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              ) : <Empty icon="calendar">No classes that day, so no cover is needed.</Empty>}
            </Card>
          </Page>
        );
      }}
    </Load>
  );
}
