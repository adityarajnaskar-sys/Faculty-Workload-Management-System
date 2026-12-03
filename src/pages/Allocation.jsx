// FR5 allocation sheet: give each teaching requirement to a faculty member, within the weekly limit.
// FR6 starts here too: when nothing is open the HOD sends the sheet for approval.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Drawer, Empty, Load, LoadBar, Note, Page, Tag, statusKind, useConfirm } from '../components/Layout.jsx';

const label = (x) => `${x.subject_code} for ${x.section}${x.batch ? ` ${x.batch}` : ''}`;

function AssignForm({ need, faculty, onDone }) {
  const [fid, setFid] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = faculty.find((f) => String(f.id) === fid);
  const after = chosen ? chosen.teaching + need.hours : 0;
  const over = chosen && after > chosen.max;
  const save = async (e) => {
    e.preventDefault();
    if (over && !reason.trim()) {
      setErr('Write why this member has to go over the limit, or choose someone else.');
      return;
    }
    setBusy(true);
    try {
      await api('/allocations', {
        method: 'POST',
        body: { subject_id: need.subject_id, section_id: need.section_id, batch: need.batch, faculty_id: fid, overload_reason: over ? reason : '' },
      });
      onDone(`${label(need)} given to ${chosen.name}.`);
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="assign">
      <div className="summary">
        <b>{need.subject_code} {need.subject}</b>
        <span>{need.section}{need.batch ? `, lab batch ${need.batch}` : ', whole section'}, {need.hours} hours a week</span>
      </div>
      <label htmlFor="teacher">Teacher</label>
      <select id="teacher" value={fid} onChange={(e) => { setFid(e.target.value); setErr(''); }} required>
        <option value="" disabled>Choose a member</option>
        {faculty.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.teaching} of {f.max} h)</option>)}
      </select>
      {chosen && (
        <div className="preview">
          <LoadBar teaching={chosen.teaching} max={chosen.max} min={chosen.min} add={need.hours} />
          <p>{over ? `${chosen.name} would teach ${after} h a week, above the ${chosen.max} h limit.` : `${chosen.name} would teach ${after} h a week. That is within the limit.`}</p>
        </div>
      )}
      {over && (
        <>
          <label htmlFor="reason">Why the overload?</label>
          <textarea id="reason" value={reason} onChange={(e) => { setReason(e.target.value); setErr(''); }} placeholder="For example: the only member who can teach this subject this term"
            aria-invalid={!!err && !reason.trim()} />
        </>
      )}
      {err && <div className="flash error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="form-actions"><button className="btn" type="submit" disabled={!fid || busy}>{busy ? 'Saving...' : 'Allocate'}</button></div>
    </form>
  );
}

export default function Allocation() {
  const { me, flash, refresh } = useSession();
  const q = useApi('/allocations');
  const [need, setNeed] = useState(null);
  const [sec, setSec] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, confirmBox] = useConfirm();
  const hod = me.role === 'hod';
  const remove = async (a) => {
    const ok = await ask({ title: 'Remove this allocation?', text: `${label(a)} goes back to open and ${a.allocation.faculty} loses ${a.hours} h. Its timetable periods are cleared too.` });
    if (!ok) return;
    try {
      await api(`/allocations/${a.allocation.id}`, { method: 'DELETE' });
      flash(`${label(a)} is open again.`);
      q.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
  };
  const submit = async () => {
    setBusy(true);
    try {
      await api('/workload/submit', { method: 'POST' });
      flash('Sent to the academic office for approval.');
      q.reload();
      refresh();
    } catch (ex) {
      flash(ex.message, 'error');
    }
    setBusy(false);
  };
  return (
    <Load q={q}>
      {(d) => {
        const s = d.status.status;
        const locked = s === 'Submitted' || s === 'Approved';
        const sections = [...new Set(d.requirements.map((x) => x.section))];
        const openIn = (x) => d.requirements.some((r) => r.section === x && !r.allocation);
        const rows = d.requirements.filter((x) => !sec || x.section === sec);
        const shown = sec ? [sec] : sections;
        return (
          <Page eyebrow={d.status.term} title="Allocation"
            sub={d.open ? `${d.open} subject${d.open > 1 ? 's' : ''} (${d.open_hours} hours) still need${d.open > 1 ? '' : 's'} a teacher, marked in saffron.` : 'Every subject has a teacher.'}
            actions={<>
              <Tag kind={statusKind(s)}>{s}</Tag>
              {hod && !locked && <button type="button" className="btn" disabled={busy || d.open > 0} onClick={submit}
                title={d.open ? 'Give every subject a teacher first' : undefined}>Submit for approval</button>}
            </>}>
            {locked && <Note icon="lock">The workload is {s.toLowerCase()}, so the sheet is locked. It opens again only if the academic office sends it back.</Note>}
            {s === 'Returned' && d.returned && <Note kind="bad" icon="alert">The academic office sent it back: "{d.returned.remarks}"</Note>}
            <Card flush>
              <div className="toolbar" style={{ padding: '20px 24px 0' }}>
                <div className="chips" role="group" aria-label="Section">
                  <button type="button" aria-pressed={!sec} onClick={() => setSec('')}>All sections</button>
                  {sections.map((x) => (
                    <button type="button" key={x} aria-pressed={sec === x} onClick={() => setSec(x)}>{x}{openIn(x) && <span className="dot" title="has open subjects" />}</button>
                  ))}
                </div>
              </div>
              <div className="table-wrap">
                <table className="alloc-table">
                  <thead><tr><th>Subject</th><th className="cls">Class</th><th className="num hrs">Hours</th><th>Teacher</th><th /></tr></thead>
                  <tbody>
                    {shown.map((x) => [
                      !sec && <tr className="group" key={`g${x}`}><td colSpan="5">{x}</td></tr>,
                      ...rows.filter((r) => r.section === x).map((r) => (
                        <tr key={r.key} className={r.allocation ? '' : 'open'}>
                          <td><span className="cell-main">{r.subject_code}</span><span className="cell-sub">{r.subject}</span></td>
                          <td className="cls">{r.kind === 'Lab' ? `Lab batch ${r.batch}` : 'Whole section'}</td>
                          <td className="num hrs">{r.hours}</td>
                          <td>{r.allocation
                            ? <>{r.allocation.faculty} {r.allocation.overload_reason && <Tag kind="bad">Overload</Tag>}</>
                            : <Tag kind="wait">Open</Tag>}</td>
                          <td className="act">
                            {hod && !locked && (r.allocation
                              ? <button type="button" className="link-btn red" onClick={() => remove(r)}>Remove</button>
                              : <button type="button" className="btn small" onClick={() => setNeed(r)}>Assign</button>)}
                          </td>
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
                {!rows.length && <Empty icon="inbox" title="No subjects here">This section has nothing to teach this term.</Empty>}
              </div>
            </Card>
            {need && (
              <Drawer title="Assign a teacher" onClose={() => setNeed(null)}>
                <AssignForm key={need.key} need={need} faculty={d.faculty} onDone={(m) => { setNeed(null); flash(m); q.reload(); }} />
              </Drawer>
            )}
            {confirmBox}
          </Page>
        );
      }}
    </Load>
  );
}
