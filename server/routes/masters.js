// FR2 faculty, FR3 subjects (sections and rooms come with the sample data)
import { Router } from 'express';
import { now } from '../db.js';
import { EMAIL, LIMITS, facultyWithLoad, fail, int, login, str, text } from '../lib.js';

const r = Router();
const staff = login('admin', 'hod');
const flag = (v, old) => (v === undefined ? old : v ? 1 : 0);

// ---------------------------------------------------------------- faculty
r.get('/faculty', login(), (req, res) => {
  const all = req.query.all === '1';
  res.json({ faculty: facultyWithLoad(req.db, all ? '1=1' : 'f.active=1'), limits: LIMITS });
});

function readFaculty(b) {
  const f = {
    emp_code: text(b.emp_code, 'Employee code', 20).toUpperCase(),
    name: text(b.name, 'Name', 80),
    designation: str(b.designation),
    specialisation: str(b.specialisation).slice(0, 120),
    email: text(b.email, 'Email', 120).toLowerCase(),
    phone: str(b.phone),
  };
  if (!/^[A-Z0-9-]{3,20}$/.test(f.emp_code)) throw fail(400, 'Employee code may have only letters, digits and hyphens.');
  if (!LIMITS[f.designation]) throw fail(400, 'Choose a designation.');
  if (!EMAIL.test(f.email)) throw fail(400, 'Enter a valid email address.');
  if (f.phone && !/^\d{10}$/.test(f.phone)) throw fail(400, 'Phone number must have 10 digits.');
  return f;
}

r.post('/faculty', staff, (req, res) => {
  const f = readFaculty(req.body || {});
  if (req.db.get('SELECT 1 AS x FROM faculty WHERE emp_code=? OR email=?', f.emp_code, f.email)) throw fail(409, 'Employee code or email is already used by another member.');
  const id = req.db.run('INSERT INTO faculty (emp_code,name,designation,specialisation,email,phone,created_at) VALUES (?,?,?,?,?,?,?)',
    f.emp_code, f.name, f.designation, f.specialisation, f.email, f.phone, now());
  res.status(201).json({ id });
});

r.put('/faculty/:id', staff, (req, res) => {
  const id = int(req.params.id, 'Faculty');
  const old = req.db.get('SELECT * FROM faculty WHERE id=?', id);
  if (!old) throw fail(404, 'No such faculty member.');
  const f = readFaculty(req.body || {});
  if (req.db.get('SELECT 1 AS x FROM faculty WHERE (emp_code=? OR email=?) AND id<>?', f.emp_code, f.email, id)) throw fail(409, 'Employee code or email is already used by another member.');
  const active = flag(req.body.active, old.active);
  if (!active && req.db.get('SELECT 1 AS x FROM allocations WHERE faculty_id=?', id)) throw fail(409, 'This member still has subjects allocated. Move them to someone else first.');
  req.db.run('UPDATE faculty SET emp_code=?, name=?, designation=?, specialisation=?, email=?, phone=?, active=? WHERE id=?',
    f.emp_code, f.name, f.designation, f.specialisation, f.email, f.phone, active, id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- subjects
r.get('/subjects', login(), (req, res) => {
  res.json({
    subjects: req.db.all(`SELECT s.*, (SELECT COUNT(*) FROM allocations a WHERE a.subject_id=s.id) AS allocated
      FROM subjects s ORDER BY s.semester, s.kind DESC, s.code`),
  });
});

function readSubject(b) {
  const s = {
    code: text(b.code, 'Subject code', 20).toUpperCase(),
    name: text(b.name, 'Subject name', 100),
    semester: int(b.semester, 'Semester', { min: 1, max: 8 }),
    kind: b.kind === 'Lab' ? 'Lab' : b.kind === 'Theory' ? 'Theory' : null,
    l: int(b.l ?? 0, 'Lecture hours', { min: 0, max: 6 }),
    t: int(b.t ?? 0, 'Tutorial hours', { min: 0, max: 3 }),
    p: int(b.p ?? 0, 'Practical hours', { min: 0, max: 6 }),
    credits: b.credits === undefined || b.credits === '' ? null : Number(b.credits),
  };
  if (!s.kind) throw fail(400, 'Choose Theory or Lab.');
  if (!/^[A-Z0-9-]{3,20}$/.test(s.code)) throw fail(400, 'Subject code may have only letters, digits and hyphens.');
  // the form asks only for weekly hours; credits default to the usual 1 per lecture hour, 1 per 2 lab hours
  if (s.credits === null) s.credits = s.kind === 'Lab' ? s.p / 2 : s.l + s.t;
  if (!(s.credits >= 0 && s.credits <= 6)) throw fail(400, 'Credits must be between 0 and 6.');
  if (s.kind === 'Lab' && (s.p < 1 || s.l || s.t)) throw fail(400, 'A lab needs practical hours only (P at least 1, L and T zero).');
  if (s.kind === 'Theory' && (s.l + s.t < 1 || s.p)) throw fail(400, 'A theory subject needs lecture or tutorial hours and no practical hours.');
  return s;
}

r.post('/subjects', staff, (req, res) => {
  const s = readSubject(req.body || {});
  if (req.db.get('SELECT 1 AS x FROM subjects WHERE code=?', s.code)) throw fail(409, `Subject code ${s.code} already exists.`);
  const id = req.db.run('INSERT INTO subjects (code,name,semester,kind,l,t,p,credits) VALUES (?,?,?,?,?,?,?,?)',
    s.code, s.name, s.semester, s.kind, s.l, s.t, s.p, s.credits);
  res.status(201).json({ id });
});

r.put('/subjects/:id', staff, (req, res) => {
  const id = int(req.params.id, 'Subject');
  const old = req.db.get('SELECT * FROM subjects WHERE id=?', id);
  if (!old) throw fail(404, 'No such subject.');
  const s = readSubject(req.body || {});
  if (req.db.get('SELECT 1 AS x FROM subjects WHERE code=? AND id<>?', s.code, id)) throw fail(409, `Subject code ${s.code} already exists.`);
  const used = req.db.get('SELECT COUNT(*) AS n FROM allocations WHERE subject_id=?', id).n;
  const changed = s.kind !== old.kind || s.l !== old.l || s.t !== old.t || s.p !== old.p || s.semester !== old.semester;
  if (used && changed) throw fail(409, 'This subject is already allocated. Hours, type and semester cannot change now.');
  const active = flag(req.body.active, old.active);
  if (!active && used) throw fail(409, 'This subject is allocated; remove the allocations before switching it off.');
  req.db.run('UPDATE subjects SET code=?, name=?, semester=?, kind=?, l=?, t=?, p=?, credits=?, active=? WHERE id=?',
    s.code, s.name, s.semester, s.kind, s.l, s.t, s.p, s.credits, active, id);
  res.json({ ok: true });
});

export default r;
