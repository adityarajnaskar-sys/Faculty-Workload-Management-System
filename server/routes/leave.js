// FR9 leave and substitution
import { Router } from 'express';
import { now, parseYmd, ymd } from '../db.js';
import { DAYS, alert, fail, freeFaculty, int, login, str, text, userOfFaculty, usersWithRole } from '../lib.js';

const r = Router();

const LIST = `SELECT l.*, f.name AS faculty, f.designation, u.name AS decided_by_name,
    (SELECT COUNT(*) FROM substitutions su WHERE su.leave_id=l.id) AS covered
  FROM leaves l JOIN faculty f ON f.id=l.faculty_id LEFT JOIN users u ON u.id=l.decided_by`;

// classes of the absent member on that date, with the substitute (if given) and free colleagues
function affected(db, leave) {
  const d = parseYmd(leave.date);
  const dow = d.getDay();
  return db.all(`SELECT s.id AS slot_id, s.period, sub.code AS subject_code, sub.name AS subject, sec.code AS section, a.batch, r.code AS room,
        su.substitute_id, sf.name AS substitute
      FROM slots s JOIN allocations a ON a.id=s.allocation_id JOIN subjects sub ON sub.id=a.subject_id
      JOIN sections sec ON sec.id=a.section_id JOIN rooms r ON r.id=s.room_id
      LEFT JOIN substitutions su ON su.slot_id=s.id AND su.date=? LEFT JOIN faculty sf ON sf.id=su.substitute_id
      WHERE a.faculty_id=? AND s.day=? ORDER BY s.period`, leave.date, leave.faculty_id, dow)
    .map((c) => ({ ...c, free: freeFaculty(db, leave.date, dow, c.period, leave.faculty_id).slice(0, 6).map((f) => ({ id: f.id, name: f.name, designation: f.designation, teaching: f.teaching, max: f.max, subs: f.subs })) }));
}

r.get('/leaves', login(), (req, res) => {
  const db = req.db;
  const mine = req.me.role === 'faculty' || req.query.mine === '1';
  if (mine && !req.me.faculty_id) throw fail(400, 'Your account is not linked to a faculty record.');
  const rows = mine
    ? db.all(`${LIST} WHERE l.faculty_id=? ORDER BY l.date DESC`, req.me.faculty_id)
    : db.all(`${LIST} ORDER BY CASE l.status WHEN 'Pending' THEN 0 ELSE 1 END, l.date DESC`);
  res.json({ leaves: rows, today: ymd() });
});

r.post('/leaves', login('hod', 'faculty'), (req, res) => {
  const db = req.db;
  if (!req.me.faculty_id) throw fail(400, 'Your account is not linked to a faculty record.');
  const date = str(req.body?.date);
  const d = parseYmd(date);
  if (!d) throw fail(400, 'Choose a valid date.');
  if (date < ymd()) throw fail(400, 'Leave cannot be applied for a past date.');
  if (d.getDay() === 0 || d.getDay() === 6) throw fail(400, 'That date is a weekend; no classes are held.');
  const reason = text(req.body?.reason, 'Reason', 200);
  if (db.get("SELECT 1 AS x FROM leaves WHERE faculty_id=? AND date=? AND status<>'Rejected'", req.me.faculty_id, date)) throw fail(409, 'You have already applied for leave on that date.');
  const id = db.tx(() => {
    const newId = db.run('INSERT INTO leaves (faculty_id,date,reason,created_at) VALUES (?,?,?,?)', req.me.faculty_id, date, reason, now());
    const f = db.get('SELECT name FROM faculty WHERE id=?', req.me.faculty_id);
    alert(db, usersWithRole(db, 'hod').filter((u) => u !== req.me.id), 'Leave', `${f.name} applied for leave on ${date} (${DAYS[d.getDay()]}).`, '/leave');
    return newId;
  });
  res.status(201).json({ id });
});

r.get('/leaves/:id', login('hod', 'admin'), (req, res) => {
  const leave = req.db.get(`${LIST} WHERE l.id=?`, int(req.params.id, 'Leave'));
  if (!leave) throw fail(404, 'No such leave request.');
  res.json({ leave, classes: affected(req.db, leave), day: DAYS[parseYmd(leave.date).getDay()] });
});

function decide(to) {
  return (req, res) => {
    const db = req.db;
    const leave = db.get('SELECT * FROM leaves WHERE id=?', int(req.params.id, 'Leave'));
    if (!leave) throw fail(404, 'No such leave request.');
    if (leave.status !== 'Pending') throw fail(409, `This request is already ${leave.status.toLowerCase()}.`);
    if (leave.faculty_id === req.me.faculty_id) throw fail(403, 'You cannot decide your own leave.');
    const remarks = str(req.body?.remarks);
    if (to === 'Rejected' && !remarks) throw fail(400, 'Give a reason for rejecting the leave.');
    db.tx(() => {
      db.run('UPDATE leaves SET status=?, remarks=?, decided_by=?, decided_at=? WHERE id=?', to, remarks || null, req.me.id, now(), leave.id);
      alert(db, [userOfFaculty(db, leave.faculty_id)], 'Leave', `Your leave on ${leave.date} was ${to.toLowerCase()}${remarks ? `: ${remarks}` : '.'}`, '/leave');
    });
    res.json({ ok: true });
  };
}
r.post('/leaves/:id/approve', login('hod', 'admin'), decide('Approved'));
r.post('/leaves/:id/reject', login('hod', 'admin'), decide('Rejected'));

r.post('/substitutions', login('hod'), (req, res) => {
  const db = req.db;
  const b = req.body || {};
  const leave = db.get('SELECT * FROM leaves WHERE id=?', int(b.leave_id, 'Leave'));
  if (!leave) throw fail(404, 'No such leave request.');
  if (leave.status !== 'Approved') throw fail(409, 'Substitutes can be given only for approved leave.');
  const slotId = int(b.slot_id, 'Class');
  const subId = int(b.substitute_id, 'Substitute');
  const c = affected(db, leave).find((x) => x.slot_id === slotId);
  if (!c) throw fail(400, 'That class is not on the day of this leave.');
  if (c.substitute_id) throw fail(409, `${c.substitute} is already taking this class.`);
  if (!c.free.some((f) => f.id === subId) && !freeFaculty(db, leave.date, parseYmd(leave.date).getDay(), c.period, leave.faculty_id).some((f) => f.id === subId)) {
    throw fail(409, 'That member is not free in this period (a class, another substitution or leave).');
  }
  db.tx(() => {
    db.run('INSERT INTO substitutions (leave_id,slot_id,date,substitute_id,assigned_by,created_at) VALUES (?,?,?,?,?,?)', leave.id, slotId, leave.date, subId, req.me.id, now());
    const absent = db.get('SELECT name FROM faculty WHERE id=?', leave.faculty_id).name;
    alert(db, [userOfFaculty(db, subId)], 'Substitution',
      `Please take ${c.subject_code} for ${c.section}${c.batch ? ` ${c.batch}` : ''} in ${c.room}, period ${c.period}, on ${leave.date} in place of ${absent}.`, '/my-timetable');
  });
  res.status(201).json({ ok: true });
});

export default r;
