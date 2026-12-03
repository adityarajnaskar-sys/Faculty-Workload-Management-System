// FR6 workload approval (academic office) and the member's own subjects with the acknowledgement
import { useState } from 'react';
import { api, useApi, when } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Empty, Load, LoadBar, Note, Page, Steps, Tag, stateTag, statusKind } from '../components/Layout.jsx';

export function Approval() {
  const { me, flash, refresh } = useSession();
  const q = useApi('/workload');
  const [remarks, setRemarks] = useState('');
  const [needRemarks, setNeedRemarks] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = async (path, ok, body) => {
    setBusy(true);
    try {
      await api(path, { method: 'POST', body });
      flash(ok);
      setRemarks('');
      q.reload();
      refresh();
    } catch (ex) {
      flash(ex.message, 'error');
    }
    setBusy(false);
  };
  const giveBack = () => {
    if (!remarks.trim()) { setNeedRemarks(true); return; }
    act('/workload/return', 'Sent back to the HOD.', { remarks });
  };
  return (
    <Load q={q}>
      {(d) => {
        const s = d.status.status;
        const deciding = me.role === 'admin' && s === 'Submitted';
        const acks = d.faculty.filter((f) => f.ack).length;
        const total = d.faculty.reduce((a, f) => a + f.teaching, 0);
        const over = new Map(d.overloads.map((o) => [o.faculty_id, o.reason]));
        return (
          <Page eyebrow={d.status.term} title="Workload approval"
            sub={deciding ? 'The HOD has sent the workload. Look through the loads below, then approve it or send it back.' : `${d.faculty.length} members, ${total} teaching hours a week.`}
            actions={<Tag kind={statusKind(s)}>{s}</Tag>}>
            {s === 'Approved' && <Note kind="ok" icon="check">Approved and locked. {acks} of {d.faculty.length} members have acknowledged their subjects.</Note>}
            {me.role === 'admin' && (s === 'Draft' || s === 'Returned') && <Note icon="clock">The HOD has not sent the sheet yet. You will get an alert when it arrives.</Note>}
            <div className="cols">
              <Card title="Members" flush note={`${total} hours in all`}>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Name</th><th>Teaching load</th><th>{s === 'Approved' ? 'Acknowledged' : 'Note'}</th></tr></thead>
                    <tbody>{d.faculty.map((f) => (
                      <tr key={f.id}>
                        <td><span className="cell-main">{f.name}</span><span className="cell-sub">{f.designation}</span></td>
                        <td style={{ minWidth: 200 }}><LoadBar teaching={f.teaching} max={f.max} min={f.min} /></td>
                        <td>{s === 'Approved'
                          ? (f.ack ? <Tag kind="ok">{when(f.ack)}</Tag> : <span className="muted">Not yet</span>)
                          : over.has(f.id) ? <><Tag kind="bad">Overload</Tag><span className="cell-sub">"{over.get(f.id)}"</span></> : stateTag(f.state)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </Card>
              <div>
                <Card title="Where it stands"><Steps status={s} log={d.log} /></Card>
                {deciding && (
                  <Card title="Your decision">
                    <p className="muted" style={{ margin: 0 }}>{d.overloads.length ? `${d.overloads.length} overload${d.overloads.length > 1 ? 's' : ''}, each with the HOD's reason in the list.` : 'Nobody is over the weekly limit.'}</p>
                    <label htmlFor="remarks">Note to the HOD <small className="muted" style={{ fontWeight: 400 }}>(needed to send it back)</small></label>
                    <textarea id="remarks" value={remarks} aria-invalid={needRemarks && !remarks.trim()} onChange={(e) => { setRemarks(e.target.value); setNeedRemarks(false); }}
                      placeholder="What should change" />
                    {needRemarks && !remarks.trim() && <div className="field-err">Write what needs to change before sending it back.</div>}
                    <div className="form-actions">
                      <button type="button" className="btn" disabled={busy} onClick={() => act('/workload/approve', 'Workload approved and locked.', { remarks })}>Approve</button>
                      <button type="button" className="btn ghost" disabled={busy} onClick={giveBack}>Send back</button>
                    </div>
                  </Card>
                )}
                <Card title="History">
                  {d.log.length ? (
                    <ul className="list">
                      {d.log.slice(0, 5).map((l) => (
                        <li key={l.id}><b>{l.action}</b> <span className="muted">by {l.by_name}</span>
                          {l.remarks && <span className="cell-sub">"{l.remarks}"</span>}<span className="cell-sub">{when(l.created_at)}</span></li>
                      ))}
                    </ul>
                  ) : <Empty icon="clock">Nothing has happened yet.</Empty>}
                </Card>
              </div>
            </div>
          </Page>
        );
      }}
    </Load>
  );
}

export function MyWorkload() {
  const { flash } = useSession();
  const q = useApi('/my-workload');
  const ack = async () => {
    try {
      await api('/workload/acknowledge', { method: 'POST' });
      flash('Thank you. Your acknowledgement is recorded.');
      q.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
  };
  return (
    <Load q={q}>
      {(d) => {
        const approved = d.status.status === 'Approved';
        return (
          <Page eyebrow={d.status.term} title="My subjects" sub={`What you teach this term. ${/^[AEIOU]/.test(d.faculty.designation) ? 'An' : 'A'} ${d.faculty.designation} teaches at most ${d.limits[0]} hours a week.`}
            actions={approved && !d.ack && <button type="button" className="btn" onClick={ack}>Acknowledge</button>}>
            {approved && !d.ack && <Note kind="wait" icon="info">The workload is approved. Check the list, then press Acknowledge.</Note>}
            {d.ack && <Note kind="ok" icon="check">You acknowledged this sheet on {when(d.ack)}.</Note>}
            {!approved && <Note icon="clock">The sheet is {d.status.status.toLowerCase()}. You can acknowledge it once the academic office approves it.</Note>}
            <div className="cols">
              <Card title="Subjects" flush>
                {d.allocations.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Subject</th><th>Class</th><th className="num">Hours</th></tr></thead>
                      <tbody>{d.allocations.map((a) => (
                        <tr key={a.id}><td><span className="cell-main">{a.code}</span><span className="cell-sub">{a.subject}</span></td>
                          <td>{a.section}{a.batch ? ` ${a.batch}` : ''}</td><td className="num">{a.hours}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <Empty icon="inbox" title="No subjects yet">When the HOD gives you a subject, it appears here and you get an alert.</Empty>}
              </Card>
              <Card title="My load" tools={stateTag(d.load.state)}>
                <LoadBar teaching={d.load.teaching} max={d.load.max} min={d.load.min} big />
                <p className="muted" style={{ margin: '12px 0 0' }}>{d.load.teaching} hours a week, limit {d.load.max}, minimum {d.load.min}.</p>
              </Card>
            </div>
          </Page>
        );
      }}
    </Load>
  );
}
