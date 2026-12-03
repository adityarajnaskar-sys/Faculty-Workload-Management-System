// FR3 subjects of the semester with their weekly hours
import { useState } from 'react';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Drawer, Load, Page, Tag } from '../components/Layout.jsx';

const weekly = (s) => (s.kind === 'Lab' ? s.p : s.l + s.t);

function SubjectForm({ row, onDone }) {
  const [err, setErr] = useState('');
  const [kind, setKind] = useState(row?.kind || 'Theory');
  const save = async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const h = Number(f.hours);
    // one "hours a week" box: lecture hours for theory, practical hours per batch for a lab.
    // When editing, unchanged hours keep the stored L-T-P split.
    const same = row && row.kind === kind && weekly(row) === h;
    const ltp = same ? { l: row.l, t: row.t, p: row.p } : kind === 'Lab' ? { l: 0, t: 0, p: h } : { l: h, t: 0, p: 0 };
    const body = { code: f.code, name: f.name, semester: f.semester, kind, ...ltp, credits: same ? row.credits : undefined };
    body.active = e.target.active ? e.target.active.checked : true;
    try {
      if (row) await api(`/subjects/${row.id}`, { method: 'PUT', body });
      else await api('/subjects', { method: 'POST', body });
      onDone(`${f.code.toUpperCase()} saved.`);
    } catch (ex) {
      setErr(ex.message);
    }
  };
  return (
    <form onSubmit={save}>
      <label htmlFor="name">Subject name</label>
      <input id="name" name="name" defaultValue={row?.name} placeholder="Computer Networks" required />
      <div className="row">
        <div><label htmlFor="code">Code</label><input id="code" name="code" defaultValue={row?.code} placeholder="PCC-CS504" required /></div>
        <div><label htmlFor="semester">Semester</label><input id="semester" name="semester" type="number" min="1" max="8" defaultValue={row?.semester || 5} required /></div>
      </div>
      <div className="row">
        <div><label htmlFor="kind">Type</label>
          <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}><option>Theory</option><option>Lab</option></select></div>
        <div><label htmlFor="hours">{kind === 'Lab' ? 'Hours a week, per batch' : 'Hours a week'}</label>
          <input id="hours" name="hours" type="number" min="1" max="6" defaultValue={row ? weekly(row) : 3} required /></div>
      </div>
      {row && <label className="check" style={{ marginTop: 18 }}><input type="checkbox" name="active" defaultChecked={!!row.active} /> Taught this semester</label>}
      {err && <div className="flash error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="form-actions"><button className="btn" type="submit">{row ? 'Save changes' : 'Add subject'}</button></div>
    </form>
  );
}

export default function Subjects() {
  const { me, flash } = useSession();
  const q = useApi('/subjects');
  const [edit, setEdit] = useState(null);
  const canEdit = me.role !== 'faculty';
  return (
    <Load q={q}>
      {(d) => {
        const sems = [...new Set(d.subjects.map((s) => s.semester))];
        return (
          <Page title="Subjects" sub="What the department teaches this term. Each theory subject needs its hours in every section; a lab needs them for every batch."
            actions={canEdit && <button type="button" className="btn" onClick={() => setEdit({})}>Add subject</button>}>
            <Card flush>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Subject</th><th>Type</th><th className="num">Hours a week</th><th /></tr></thead>
                  <tbody>
                    {sems.map((sem) => [
                      <tr className="group" key={`g${sem}`}><td colSpan="4">Semester {sem}</td></tr>,
                      ...d.subjects.filter((s) => s.semester === sem).map((s) => (
                        <tr key={s.id}>
                          <td><span className="cell-main">{s.code} {!s.active && <Tag>Not taught</Tag>}</span><span className="cell-sub">{s.name}</span></td>
                          <td>{s.kind === 'Lab' ? <Tag kind="wait">Lab</Tag> : <Tag kind="info">Theory</Tag>}</td>
                          <td className="num">{s.kind === 'Lab' ? `${s.p} per batch` : weekly(s)}</td>
                          <td className="act">{canEdit && <button type="button" className="link-btn" onClick={() => setEdit(s)} aria-label={`Edit ${s.code}`}>Edit</button>}</td>
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              </div>
            </Card>
            {edit && (
              <Drawer title={edit.id ? `Edit ${edit.code}` : 'Add a subject'} onClose={() => setEdit(null)}>
                <SubjectForm row={edit.id ? edit : null} onDone={(m) => { setEdit(null); flash(m); q.reload(); }} />
              </Drawer>
            )}
          </Page>
        );
      }}
    </Load>
  );
}
