// FR11 alerts, FR12 dashboard
import { Router } from 'express';
import { facultyWithLoad, login, requirements, status } from '../lib.js';

const r = Router();
const staff = login('admin', 'hod');

// ---------------------------------------------------------------- alerts
r.get('/alerts', login(), (req, res) => {
  res.json({ alerts: req.db.all('SELECT * FROM alerts WHERE user_id=? ORDER BY id DESC LIMIT 200', req.me.id) });
});

r.post('/alerts/read', login(), (req, res) => {
  const n = req.db.changes('UPDATE alerts SET is_read=1 WHERE user_id=? AND is_read=0', req.me.id);
  res.json({ marked: n });
});

// ---------------------------------------------------------------- dashboard
r.get('/dashboard', staff, (req, res) => {
  const db = req.db;
  const fac = facultyWithLoad(db);
  const reqs = requirements(db);
  const allocated = reqs.filter((x) => x.allocation).reduce((s, x) => s + x.hours, 0);
  const needed = reqs.reduce((s, x) => s + x.hours, 0);
  const scheduled = db.get('SELECT COUNT(*) AS n FROM slots').n;
  res.json({
    status: status(db),
    kpi: {
      faculty: fac.length,
      needed,
      allocated,
      open: needed - allocated,
      utilisation: Math.round((100 * fac.reduce((s, f) => s + f.teaching, 0)) / fac.reduce((s, f) => s + f.max, 0)),
      over: fac.filter((f) => f.state === 'Over').length,
      under: fac.filter((f) => f.state === 'Under').length,
      pending_leave: db.get("SELECT COUNT(*) AS n FROM leaves WHERE status='Pending'").n,
      scheduled,
    },
    faculty: fac.map((f) => ({ id: f.id, name: f.name, designation: f.designation, teaching: f.teaching, max: f.max, min: f.min, state: f.state })),
  });
});

export default r;
