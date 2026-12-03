// FR2 faculty members with their load against the weekly limit
import { useState } from 'react';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Drawer, Load, LoadBar, Page, Tag, stateTag } from '../components/Layout.jsx';

const DESIG = ['Professor', 'Associate Professor', 'Assistant Professor'];

function FacultyForm({ row, limits, onDone }) {
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault();
    // the record keeps specialisation and phone; this short form leaves them as they were
    const body = { specialisation: row?.specialisation || '', phone: row?.phone || '', ...formData(e.target) };
    body.active = e.target.active ? e.target.active.checked : true;
    try {
      if (row) await api(`/faculty/${row.id}`, { method: 'PUT', body });
      else await api('/faculty', { method: 'POST', body });
      onDone(row ? `${body.name} updated.` : `${body.name} added.`);
    } catch (ex) {
      setErr(ex.message);
    }
  };
  return (
    <form onSubmit={save}>
      <label htmlFor="name">Full name</label>
      <input id="name" name="name" defaultValue={row?.name} placeholder="Ms. Riya Basu" required />
      <label htmlFor="designation">Designation</label>
      <select id="designation" name="designation" defaultValue={row?.designation || ''} required>
        <option value="" disabled>Choose</option>
        {DESIG.map((d) => <option key={d} value={d}>{d} (up to {limits[d][0]} h a week)</option>)}
      </select>
      <div className="row">
        <div><label htmlFor="emp_code">Employee code</label><input id="emp_code" name="emp_code" defaultValue={row?.emp_code} placeholder="CSE-F11" required /></div>
        <div><label htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={row?.email} required /></div>
      </div>
      {row && <label className="check" style={{ marginTop: 18 }}><input type="checkbox" name="active" defaultChecked={!!row.active} /> Still teaching in the department</label>}
      {err && <div className="flash error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="form-actions"><button className="btn" type="submit">{row ? 'Save changes' : 'Add member'}</button></div>
    </form>
  );
}

export default function Faculty() {
  const { me, flash } = useSession();
  const q = useApi('/faculty');
  const [edit, setEdit] = useState(null); // null closed, {} new, a row to edit
  const canEdit = me.role !== 'faculty';
  return (
    <Load q={q}>
      {(d) => (
        <Page title="Faculty" sub={`${d.faculty.length} members. The weekly limit comes from the designation (AICTE norms).`}
          actions={canEdit && <button type="button" className="btn" onClick={() => setEdit({})}>Add member</button>}>
          <Card flush>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th className="hide-sm">Code</th><th>Teaching load</th><th className="hide-sm" /><th /></tr></thead>
                <tbody>
                  {d.faculty.map((f) => (
                    <tr key={f.id}>
                      <td><span className="cell-main">{f.name}</span><span className="cell-sub">{f.designation}</span></td>
                      <td className="mono hide-sm">{f.emp_code}</td>
                      <td style={{ minWidth: 190 }}><LoadBar teaching={f.teaching} max={f.max} min={f.min} /></td>
                      <td className="hide-sm">{f.active ? stateTag(f.state) : <Tag>Inactive</Tag>}</td>
                      <td className="act">{canEdit && <button type="button" className="link-btn" onClick={() => setEdit(f)} aria-label={`Edit ${f.name}`}>Edit</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {edit && (
            <Drawer title={edit.id ? `Edit ${edit.name}` : 'Add a member'} onClose={() => setEdit(null)}>
              <FacultyForm row={edit.id ? edit : null} limits={d.limits} onDone={(m) => { setEdit(null); flash(m); q.reload(); }} />
            </Drawer>
          )}
        </Page>
      )}
    </Load>
  );
}
