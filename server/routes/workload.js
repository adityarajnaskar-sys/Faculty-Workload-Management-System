// FR5 allocation, FR6 approval
import { Router } from 'express';
import { now } from '../db.js';
import {
  LIMITS, alert, assertEditable, facultyWithLoad, fail, int, loadOf, login, requirements, status, str, userOfFaculty, usersWithRole,
} from '../lib.js';

const r = Router();

// the allocation sheet: every requirement with its faculty member (or open), plus each member's load
r.get('/allocations', login('admin', 'hod'), (req, res) => {
  const reqs = requirements(req.db);
  res.json({
    requirements: reqs,
    faculty: facultyWithLoad(req.db),
    status: status(req.db),
    open: reqs.filter((x) => !x.allocation).length,
    open_hours: reqs.filter((x) => !x.allocation).reduce((s, x) => s + x.hours, 0),
    // the office's note when the sheet came back, shown above the sheet
    returned: req.db.get("SELECT remarks, created_at FROM workload_log WHERE action LIKE 'Returned%' ORDER BY id DESC LIMIT 1") || null,
  });
});

r.post('/allocations', login('hod'), (req, res) => {
  const db = req.db;
  assertEditable(db);
  const b = req.body || {};
  const subjectId = int(b.subject_id, 'Subject');
  const sectionId = int(b.section_id, 'Section');
  const facultyId = int(b.faculty_id, 'Faculty');
  const batch = str(b.batch);
  const need = requirements(db).find((x) => x.subject_id === subjectId && x.section_id === sectionId && x.batch === batch);
  if (!need) throw fail(400, 'That subject is not taught to that section (or the batch is wrong).');
  if (need.allocation) throw fail(409, `${need.subject_code} for ${need.section}${batch ? ` ${batch}` : ''} is already given to ${need.allocation.faculty}. Remove it first.`);
  const f = db.get('SELECT * FROM faculty WHERE id=?', facultyId);
  if (!f || !f.active) throw fail(400, 'That faculty member is not active.');
  const load = loadOf(db, facultyId);
  const after = load.teaching + need.hours;
  const reason = str(b.overload_reason);
  if (after > load.max && !reason) {
    throw fail(422, `${f.name} would have ${after} teaching hours a week, above the ${load.max} hour limit for a ${f.designation}. `
      + 'Choose someone else, or allow the overload and give a reason.', { over: true, after, max: load.max });
  }
  const id = db.tx(() => {
    const newId = db.run('INSERT INTO allocations (subject_id,section_id,batch,faculty_id,hours,overload_reason,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
      subjectId, sectionId, batch, facultyId, need.hours, after > load.max ? reason : null, req.me.id, now());
    if (after > load.max) {
      alert(db, [userOfFaculty(db, facultyId), ...usersWithRole(db, 'hod', 'admin')], 'Overload',
        `${f.name} is over the weekly limit: ${after} of ${load.max} hours (${need.subject_code}, ${need.section}). Reason: ${reason}`, '/faculty');
    } else {
      alert(db, [userOfFaculty(db, facultyId)], 'Workload',
        `${need.subject_code} ${need.subject} for ${need.section}${batch ? ` batch ${batch}` : ''} (${need.hours} h/week) has been given to you.`, '/my-workload');
    }
    return newId;
  });
  res.status(201).json({ id, load: loadOf(db, facultyId) });
});

r.delete('/allocations/:id', login('hod'), (req, res) => {
  assertEditable(req.db);
  const id = int(req.params.id, 'Allocation');
  const a = req.db.get('SELECT * FROM allocations WHERE id=?', id);
  if (!a) throw fail(404, 'No such allocation.');
  req.db.tx(() => {
    req.db.run('DELETE FROM substitutions WHERE slot_id IN (SELECT id FROM slots WHERE allocation_id=?)', id);
    req.db.run('DELETE FROM slots WHERE allocation_id=?', id);
    req.db.run('DELETE FROM allocations WHERE id=?', id);
  });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- approval
r.get('/workload', login(), (req, res) => {
  const db = req.db;
  res.json({
    status: status(db),
    log: db.all('SELECT l.*, u.name AS by_name FROM workload_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC'),
    faculty: facultyWithLoad(db).map((f) => ({ ...f, ack: db.get('SELECT at FROM acknowledgements WHERE faculty_id=?', f.id)?.at || null })),
    open: requirements(db).filter((x) => !x.allocation).length,
    overloads: db.all(`SELECT a.id, a.batch, a.overload_reason AS reason, sub.code AS subject_code, sec.code AS section, f.name AS faculty, f.id AS faculty_id
      FROM allocations a JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id JOIN faculty f ON f.id=a.faculty_id
      WHERE a.overload_reason IS NOT NULL ORDER BY f.name`),
  });
});

function setStatus(db, to, userId, action, remarks = null) {
  db.run('UPDATE workload SET status=?, updated_at=? WHERE id=1', to, now());
  db.run('INSERT INTO workload_log (action,user_id,remarks,created_at) VALUES (?,?,?,?)', action, userId, remarks, now());
}

r.post('/workload/submit', login('hod'), (req, res) => {
  const db = req.db;
  const s = status(db).status;
  if (s === 'Submitted' || s === 'Approved') throw fail(409, `The workload is already ${s.toLowerCase()}.`);
  const open = requirements(db).filter((x) => !x.allocation);
  if (open.length) {
    throw fail(422, `${open.length} requirement${open.length > 1 ? 's are' : ' is'} still open, for example ${open[0].subject_code} for ${open[0].section}${open[0].batch ? ` ${open[0].batch}` : ''}. Allocate every requirement before submitting.`,
      { open: open.map((x) => x.key) });
  }
  db.tx(() => {
    setStatus(db, 'Submitted', req.me.id, 'Submitted for approval', str(req.body?.remarks) || null);
    alert(db, usersWithRole(db, 'admin'), 'Workload', `${req.me.name} submitted the department workload for approval.`, '/workload');
  });
  res.json({ status: status(db) });
});

r.post('/workload/approve', login('admin'), (req, res) => {
  const db = req.db;
  if (status(db).status !== 'Submitted') throw fail(409, 'Only a submitted workload can be approved.');
  db.tx(() => {
    setStatus(db, 'Approved', req.me.id, 'Approved', str(req.body?.remarks) || null);
    db.run('DELETE FROM acknowledgements');
    alert(db, [...usersWithRole(db, 'hod', 'faculty')], 'Workload', 'The odd semester workload is approved. Please open My workload and acknowledge it.', '/my-workload');
  });
  res.json({ status: status(db) });
});

r.post('/workload/return', login('admin'), (req, res) => {
  const db = req.db;
  if (status(db).status !== 'Submitted') throw fail(409, 'Only a submitted workload can be returned.');
  const remarks = str(req.body?.remarks);
  if (!remarks) throw fail(400, 'Write what needs to change before returning the workload.');
  db.tx(() => {
    setStatus(db, 'Returned', req.me.id, 'Returned to HOD', remarks);
    alert(db, usersWithRole(db, 'hod'), 'Workload', `The academic office returned the workload: ${remarks}`, '/workload');
  });
  res.json({ status: status(db) });
});

r.post('/workload/acknowledge', login('hod', 'faculty'), (req, res) => {
  const db = req.db;
  if (status(db).status !== 'Approved') throw fail(409, 'You can acknowledge only after the workload is approved.');
  if (!req.me.faculty_id) throw fail(400, 'Your account is not linked to a faculty record.');
  db.run('INSERT OR REPLACE INTO acknowledgements (faculty_id, at) VALUES (?,?)', req.me.faculty_id, now());
  res.json({ ok: true });
});

// my own sheet (faculty and HOD)
r.get('/my-workload', login('hod', 'faculty'), (req, res) => {
  const db = req.db;
  const id = req.me.faculty_id;
  if (!id) throw fail(400, 'Your account is not linked to a faculty record.');
  const f = db.get('SELECT * FROM faculty WHERE id=?', id);
  res.json({
    faculty: f,
    load: loadOf(db, id),
    limits: LIMITS[f.designation],
    status: status(db),
    ack: db.get('SELECT at FROM acknowledgements WHERE faculty_id=?', id)?.at || null,
    allocations: db.all(`SELECT a.id, a.batch, a.hours, sub.code, sub.name AS subject, sub.kind, sec.code AS section
      FROM allocations a JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id WHERE a.faculty_id=? ORDER BY sec.semester, sec.code`, id),
  });
});

export default r;
