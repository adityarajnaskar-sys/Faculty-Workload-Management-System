// FR7 timetable with clash checks, FR8 personal timetable
import { Router } from 'express';
import { DAYS, PERIODS, autoArrange, clash, fail, grid, int, login, slotOptions } from '../lib.js';

const r = Router();

const unscheduled = (db) => db.all(`SELECT a.id, a.batch, a.hours, sub.code AS subject_code, sub.name AS subject, sub.kind,
    sec.code AS section, sec.id AS section_id, f.name AS faculty, f.id AS faculty_id,
    a.hours - (SELECT COUNT(*) FROM slots s WHERE s.allocation_id=a.id) AS left_hours
  FROM allocations a JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id JOIN faculty f ON f.id=a.faculty_id
  WHERE a.hours > (SELECT COUNT(*) FROM slots s WHERE s.allocation_id=a.id) ORDER BY sec.code, sub.code`);

// ?by=section|faculty|room&id=N
r.get('/timetable', login(), (req, res) => {
  const by = ['section', 'faculty', 'room'].includes(req.query.by) ? req.query.by : 'section';
  const db = req.db;
  const options = {
    section: db.all('SELECT id, code AS label FROM sections WHERE active=1 ORDER BY semester, code'),
    faculty: db.all('SELECT id, name AS label FROM faculty WHERE active=1 ORDER BY name'),
    room: db.all('SELECT id, code AS label FROM rooms WHERE active=1 ORDER BY kind, code'),
  };
  if (req.me.role === 'faculty' && by !== 'faculty' && by !== 'section') throw fail(403, 'Your role is not allowed to do this.');
  const id = req.query.id ? int(req.query.id, 'Id') : options[by][0]?.id;
  res.json({
    by, id, days: DAYS, periods: PERIODS, options,
    cells: id ? grid(db, by, id) : [],
    unscheduled: req.me.role === 'faculty' ? [] : unscheduled(db).filter((u) => (by === 'section' ? u.section_id === id : by === 'faculty' ? u.faculty_id === id : true)),
    rooms: db.all('SELECT id, code, kind, capacity FROM rooms WHERE active=1 ORDER BY kind, code'),
    scheduled: db.get('SELECT COUNT(*) AS n FROM slots').n,
    allocated: db.get('SELECT COALESCE(SUM(hours),0) AS n FROM allocations').n,
  });
});

r.post('/timetable/slots', login('hod'), (req, res) => {
  const db = req.db;
  const b = req.body || {};
  const allocId = int(b.allocation_id, 'Allocation');
  const day = int(b.day, 'Day', { min: 1, max: 5 });
  const period = int(b.period, 'Period', { min: 1, max: 7 });
  const roomId = int(b.room_id, 'Room');
  const a = db.get('SELECT a.*, sub.kind FROM allocations a JOIN subjects sub ON sub.id=a.subject_id WHERE a.id=?', allocId);
  if (!a) throw fail(404, 'No such allocation.');
  const why = clash(db, a, day, period, roomId);
  if (why) throw fail(409, why);
  const id = db.run('INSERT INTO slots (allocation_id,day,period,room_id) VALUES (?,?,?,?)', allocId, day, period, roomId);
  res.status(201).json({ id });
});

r.delete('/timetable/slots/:id', login('hod'), (req, res) => {
  const id = int(req.params.id, 'Slot');
  req.db.tx(() => {
    req.db.run('DELETE FROM substitutions WHERE slot_id=?', id);
    if (!req.db.changes('DELETE FROM slots WHERE id=?', id)) throw fail(404, 'No such slot.');
  });
  res.json({ ok: true });
});

// which periods one allocation could go in, checked before the HOD clicks (the POST checks again)
r.get('/timetable/options/:id', login('hod'), (req, res) => {
  const opts = slotOptions(req.db, int(req.params.id, 'Allocation'));
  if (!opts) throw fail(404, 'No such allocation.');
  res.json({ options: opts });
});

r.post('/timetable/auto', login('hod'), (req, res) => {
  const db = req.db;
  const out = autoArrange(db);
  const info = (id) => db.get(`SELECT sub.code AS subject_code, sec.code AS section, a.batch, f.name AS faculty
    FROM allocations a JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id JOIN faculty f ON f.id=a.faculty_id WHERE a.id=?`, id);
  res.json({
    ...out,
    moves: out.moves.map((m) => ({ ...m, ...info(m.allocation_id) })),
    left: out.left.map((x) => ({ ...x, ...info(x.id) })),
    unscheduled: unscheduled(db),
  });
});

// my week plus the classes I take for colleagues on leave
r.get('/my-timetable', login('hod', 'faculty'), (req, res) => {
  const db = req.db;
  if (!req.me.faculty_id) throw fail(400, 'Your account is not linked to a faculty record.');
  res.json({
    days: DAYS, periods: PERIODS,
    cells: grid(db, 'faculty', req.me.faculty_id),
    substitutions: db.all(`SELECT su.id, su.date, s.period, s.day, sub.code AS subject_code, sub.name AS subject, sec.code AS section, a.batch,
        r.code AS room, f.name AS absent
      FROM substitutions su JOIN slots s ON s.id=su.slot_id JOIN allocations a ON a.id=s.allocation_id
      JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id JOIN rooms r ON r.id=s.room_id
      JOIN faculty f ON f.id=a.faculty_id WHERE su.substitute_id=? ORDER BY su.date DESC, s.period`, req.me.faculty_id),
  });
});

export default r;
