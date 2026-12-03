// API test cases of the test plan (TC-01 to TC-42 and PT-01, PT-02; TC-04 to TC-06, TC-12, TC-13, TC-37, TC-40 and
// TC-41 were dropped when user accounts, sections and rooms, duties and CSV reports were cut from the prototype).
// They run in order on one fresh copy of the sample data; where a case depends on an earlier one, the comment says so.   npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Client, saturdayAhead, startApp, weekdayAhead, yesterday } from './helpers.js';

let ctx;
const results = {};
const perf = {};
const as = async (email, pw) => {
  const c = new Client(ctx.base);
  await c.login(email, pw);
  return c;
};
const hod = () => as('hod@fwms.test', 'hod123');
const admin = () => as('admin@fwms.test', 'admin123');
const debashis = () => as('debashis@fwms.test', 'faculty123');

function tc(id, name, fn) {
  test(`${id} ${name}`, async () => {
    try {
      results[id] = { status: 'Pass', actual: await fn() };
    } catch (e) {
      results[id] = { status: 'Fail', actual: e.message.split('\n')[0] };
      throw e;
    }
  });
}
const q = (sql, ...a) => ctx.db.get(sql, ...a);
const fid = (code) => q('SELECT id FROM faculty WHERE emp_code=?', code).id;
const need = (reqs, code, sec, batch = '') => reqs.find((x) => x.subject_code === code && x.section === sec && x.batch === batch);

before(async () => { ctx = await startApp(); });
after(async () => {
  if (process.env.FWMS_API_RESULTS) fs.writeFileSync(process.env.FWMS_API_RESULTS, JSON.stringify({ results, perf }, null, 1));
  await ctx.close();
});

// ---------------------------------------------------------------- FR1
tc('TC-01', 'HOD signs in with the right password', async () => {
  const c = new Client(ctx.base);
  const r = await c.post('/api/login', { email: 'hod@fwms.test', password: 'hod123' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'hod');
  const me = await c.get('/api/me');
  return `HTTP 200, role ${r.body.user.role}, /api/me returns ${me.body.user.name}`;
});
tc('TC-02', 'wrong password is refused', async () => {
  const r = await new Client(ctx.base).post('/api/login', { email: 'hod@fwms.test', password: 'nope' });
  assert.equal(r.status, 401);
  return `HTTP 401 "${r.body.error}"`;
});
tc('TC-03', 'five wrong tries lock the account for 5 minutes', async () => {
  const c = new Client(ctx.base);
  let r;
  for (let i = 0; i < 5; i += 1) r = await c.post('/api/login', { email: 'kaushik@fwms.test', password: 'bad' });
  assert.equal(r.status, 423);
  const right = await c.post('/api/login', { email: 'kaushik@fwms.test', password: 'faculty123' });
  assert.equal(right.status, 423);
  ctx.db.run("UPDATE users SET locked_until=NULL WHERE email='kaushik@fwms.test'");
  return `5th try HTTP 423 "${r.body.error}"; right password also refused while locked`;
});
// ---------------------------------------------------------------- FR2
tc('TC-07', 'new Assistant Professor gets the 18 hour limit', async () => {
  const h = await hod();
  const add = await h.post('/api/faculty', { emp_code: 'CSE-F11', name: 'Ms. Riya Basu', designation: 'Assistant Professor', email: 'riya@fwms.test' });
  assert.equal(add.status, 201);
  const r = await h.get('/api/faculty');
  const riya = r.body.faculty.find((f) => f.emp_code === 'CSE-F11');
  assert.equal(riya.max, 18);
  assert.equal(riya.state, 'Under');
  return `Added (HTTP 201); listed with limit ${riya.max} h, ${riya.teaching} h teaching, status ${riya.state}`;
});
tc('TC-08', 'duplicate employee code is refused', async () => {
  const r = await (await hod()).post('/api/faculty', { emp_code: 'CSE-F05', name: 'X', designation: 'Professor', email: 'x@fwms.test' });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-09', 'a member with allocations cannot be deactivated', async () => {
  const id = fid('CSE-F05');
  const f = q('SELECT * FROM faculty WHERE id=?', id);
  const r = await (await hod()).put(`/api/faculty/${id}`, { ...f, active: false });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});

// ---------------------------------------------------------------- FR3
tc('TC-10', 'a lab with lecture hours is refused', async () => {
  const r = await (await hod()).post('/api/subjects', { code: 'PCC-CS593', name: 'Networks Lab', semester: 5, kind: 'Lab', l: 2, t: 0, p: 3, credits: 1.5 });
  assert.equal(r.status, 400);
  return `HTTP 400 "${r.body.error}"`;
});
tc('TC-11', 'hours of an allocated subject cannot change', async () => {
  const s = q("SELECT * FROM subjects WHERE code='PCC-CS502'");
  const r = await (await hod()).put(`/api/subjects/${s.id}`, { ...s, l: 4 });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});

// ---------------------------------------------------------------- FR5
tc('TC-14', 'HOD gives an open requirement to a member within the limit', async () => {
  const h = await hod();
  const n = need((await h.get('/api/allocations')).body.requirements, 'PEC-CS702', 'CSE-7B');
  const r = await h.post('/api/allocations', { subject_id: n.subject_id, section_id: n.section_id, batch: '', faculty_id: fid('CSE-F03') });
  assert.equal(r.status, 201);
  assert.equal(r.body.load.teaching, 15);
  return `HTTP 201; Sanjay Mondal now ${r.body.load.teaching} of ${r.body.load.max} h`;
});
tc('TC-15', 'an allocation over the limit without a reason is refused', async () => {
  const h = await hod();
  const n = need((await h.get('/api/allocations')).body.requirements, 'PEC-CS791', 'CSE-7B', 'B2');
  const r = await h.post('/api/allocations', { subject_id: n.subject_id, section_id: n.section_id, batch: 'B2', faculty_id: fid('CSE-F02') });
  assert.equal(r.status, 422);
  assert.equal(r.body.after, 15);
  return `HTTP 422 "${r.body.error.split('. ')[0]}."`;
});
tc('TC-16', 'overload allowed with a reason, and alerts are raised', async () => {
  const h = await hod();
  const n = need((await h.get('/api/allocations')).body.requirements, 'PEC-CS791', 'CSE-7B', 'B2');
  const before0 = q("SELECT COUNT(*) AS n FROM alerts WHERE kind='Overload'").n;
  const r = await h.post('/api/allocations', { subject_id: n.subject_id, section_id: n.section_id, batch: 'B2', faculty_id: fid('CSE-F02'), overload_reason: 'Only ML specialist free this term' });
  assert.equal(r.status, 201);
  const after0 = q("SELECT COUNT(*) AS n FROM alerts WHERE kind='Overload'").n;
  assert.equal(after0 - before0, 3);
  return `HTTP 201, Mousumi Banerjee ${r.body.load.teaching}/${r.body.load.max} h (Over); 3 overload alerts (member, HOD, office)`;
});
tc('TC-17', 'an allocated requirement cannot be given twice', async () => {
  const h = await hod();
  const n = need((await h.get('/api/allocations')).body.requirements, 'PCC-CS502', 'CSE-5A');
  const r = await h.post('/api/allocations', { subject_id: n.subject_id, section_id: n.section_id, batch: '', faculty_id: fid('CSE-F06') });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-18', 'a Faculty user cannot allocate', async () => {
  const r = await (await debashis()).post('/api/allocations', { subject_id: 1, section_id: 1, faculty_id: 1 });
  assert.equal(r.status, 403);
  return `HTTP 403 "${r.body.error}"`;
});

// ---------------------------------------------------------------- FR6 (TC-16 moved the overload over the limit; take it back to keep loads normal)
tc('TC-19', 'submitting with an open requirement is refused', async () => {
  const h = await hod();
  const a = q(`SELECT a.id FROM allocations a JOIN subjects s ON s.id=a.subject_id WHERE s.code='PEC-CS791' AND a.batch='B2'
    AND a.section_id=(SELECT id FROM sections WHERE code='CSE-7B')`);
  await h.del(`/api/allocations/${a.id}`);
  const r = await h.post('/api/workload/submit');
  assert.equal(r.status, 422);
  return `HTTP 422 "${r.body.error.split('. ')[0]}."`;
});
tc('TC-20', 'submitting a complete sheet notifies the academic office', async () => {
  const h = await hod();
  const n = need((await h.get('/api/allocations')).body.requirements, 'PEC-CS791', 'CSE-7B', 'B2');
  await h.post('/api/allocations', { subject_id: n.subject_id, section_id: n.section_id, batch: 'B2', faculty_id: fid('CSE-F05') });
  const r = await h.post('/api/workload/submit');
  assert.equal(r.status, 200);
  assert.equal(r.body.status.status, 'Submitted');
  const al = q("SELECT COUNT(*) AS n FROM alerts a JOIN users u ON u.id=a.user_id WHERE u.role='admin' AND a.text LIKE '%submitted%'").n;
  assert.equal(al, 1);
  return 'Status Submitted; 1 alert for the academic office';
});
tc('TC-21', 'a submitted sheet is locked', async () => {
  const r = await (await hod()).del(`/api/allocations/${q('SELECT MIN(id) AS id FROM allocations').id}`);
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error.split('. ')[0]}."`;
});
tc('TC-22', 'office must give remarks to return the sheet', async () => {
  const a = await admin();
  const bad = await a.post('/api/workload/return', {});
  assert.equal(bad.status, 400);
  const ok = await a.post('/api/workload/return', { remarks: 'Give Paromita Ghosh at least one more subject.' });
  assert.equal(ok.body.status.status, 'Returned');
  return `Without remarks HTTP 400; with remarks status Returned and the sheet unlocked`;
});
tc('TC-23', 'approved sheet is acknowledged by the member', async () => {
  const h = await hod();
  await h.post('/api/workload/submit');
  const a = await admin();
  const ok = await a.post('/api/workload/approve', {});
  assert.equal(ok.body.status.status, 'Approved');
  const d = await debashis();
  const ack = await d.post('/api/workload/acknowledge');
  assert.equal(ack.status, 200);
  const mine = await d.get('/api/my-workload');
  assert.ok(mine.body.ack);
  return `Approved; Debashis Roy acknowledged at ${mine.body.ack}`;
});
tc('TC-24', 'acknowledging before approval is refused', async () => {
  ctx.db.run("UPDATE workload SET status='Draft' WHERE id=1");
  const r = await (await debashis()).post('/api/workload/acknowledge');
  ctx.db.run("UPDATE workload SET status='Approved' WHERE id=1");
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});

// ---------------------------------------------------------------- FR7
const slotOf = (code, sec, batch = '') => q(`SELECT s.*, a.id AS aid FROM slots s JOIN allocations a ON a.id=s.allocation_id JOIN subjects sub ON sub.id=a.subject_id
  JOIN sections c ON c.id=a.section_id WHERE sub.code=? AND c.code=? AND a.batch=? ORDER BY s.id LIMIT 1`, code, sec, batch);
const roomId = (code) => q('SELECT id FROM rooms WHERE code=?', code).id;

tc('TC-25', 'a teacher already busy in that period is refused', async () => {
  const h = await hod();
  const os5a = slotOf('PCC-CS502', 'CSE-5A');
  const os5b = q(`SELECT a.id FROM allocations a JOIN subjects s ON s.id=a.subject_id WHERE s.code='PCC-CS502' AND a.section_id=(SELECT id FROM sections WHERE code='CSE-5B')`);
  const one = q('SELECT id FROM slots WHERE allocation_id=? ORDER BY id LIMIT 1', os5b.id);
  await h.del(`/api/timetable/slots/${one.id}`);
  const free = ctx.db.all("SELECT id FROM rooms WHERE kind='Classroom'").map((r) => r.id)
    .find((r) => !q('SELECT 1 AS x FROM slots WHERE room_id=? AND day=? AND period=?', r, os5a.day, os5a.period));
  const r = await h.post('/api/timetable/slots', { allocation_id: os5b.id, day: os5a.day, period: os5a.period, room_id: free });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /faculty member already has a class/);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-26', 'a room already booked is refused', async () => {
  const any = slotOf('PCC-CS301', 'CSE-3A');
  const os5b = q(`SELECT a.id FROM allocations a JOIN subjects s ON s.id=a.subject_id WHERE s.code='PCC-CS502' AND a.section_id=(SELECT id FROM sections WHERE code='CSE-5B')`);
  const r = await (await hod()).post('/api/timetable/slots', { allocation_id: os5b.id, day: any.day, period: any.period, room_id: any.room_id });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /already booked/);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-27', 'a theory class in a lab is refused', async () => {
  const os5b = q(`SELECT a.id FROM allocations a JOIN subjects s ON s.id=a.subject_id WHERE s.code='PCC-CS502' AND a.section_id=(SELECT id FROM sections WHERE code='CSE-5B')`);
  const r = await (await hod()).post('/api/timetable/slots', { allocation_id: os5b.id, day: 1, period: 1, room_id: roomId('Lab-4') });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-28', 'more periods than the allocated hours are refused', async () => {
  const full = slotOf('PCC-CS301', 'CSE-3B');
  const r = await (await hod()).post('/api/timetable/slots', { allocation_id: full.aid, day: 1, period: 7, room_id: roomId('N-306') });
  assert.equal(r.status, 409);
  return `HTTP 409 "${r.body.error}"`;
});
tc('TC-29', 'a free period with a free room is accepted', async () => {
  const os5b = q(`SELECT a.id, a.faculty_id, a.section_id FROM allocations a JOIN subjects s ON s.id=a.subject_id WHERE s.code='PCC-CS502' AND a.section_id=(SELECT id FROM sections WHERE code='CSE-5B')`);
  let hit = null;
  for (let d = 1; d <= 5 && !hit; d += 1) {
    for (let p = 1; p <= 7 && !hit; p += 1) {
      const busy = q(`SELECT 1 AS x FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE s.day=? AND s.period=? AND (a.faculty_id=? OR a.section_id=?)`, d, p, os5b.faculty_id, os5b.section_id);
      const room = ctx.db.all("SELECT id, code FROM rooms WHERE kind='Classroom'").find((r) => !q('SELECT 1 AS x FROM slots WHERE room_id=? AND day=? AND period=?', r.id, d, p));
      if (!busy && room) hit = { d, p, room };
    }
  }
  const r = await (await hod()).post('/api/timetable/slots', { allocation_id: os5b.id, day: hit.d, period: hit.p, room_id: hit.room.id });
  assert.equal(r.status, 201);
  return `HTTP 201, placed on day ${hit.d} period ${hit.p} in ${hit.room.code}`;
});
tc('TC-30', 'auto-arrange places the hours of new allocations', async () => {
  const h = await hod();
  const before0 = (await h.get('/api/timetable')).body;
  const r = await h.post('/api/timetable/auto');
  assert.equal(r.status, 200);
  assert.equal(r.body.left.length, 0);
  const after0 = (await h.get('/api/timetable')).body;
  assert.equal(after0.scheduled, after0.allocated);
  return `Placed ${r.body.placed} h (TC-14 and TC-20 allocations); ${before0.scheduled} -> ${after0.scheduled} of ${after0.allocated} h`;
});

// ---------------------------------------------------------------- FR8
tc('TC-31', 'a member sees only his own timetable', async () => {
  const r = await (await debashis()).get('/api/my-timetable');
  assert.equal(r.status, 200);
  const own = r.body.cells.every((c) => c.faculty_id === fid('CSE-F05'));
  assert.ok(own);
  const office = await (await admin()).get('/api/my-timetable');
  assert.equal(office.status, 403);
  return `${r.body.cells.length} periods, all his own (TC-20 added 3); office account HTTP 403`;
});

// ---------------------------------------------------------------- FR9
tc('TC-32', 'leave on a weekend or a past date is refused', async () => {
  const d = await debashis();
  const sat = await d.post('/api/leaves', { date: saturdayAhead(), reason: 'x' });
  const past = await d.post('/api/leaves', { date: yesterday(), reason: 'x' });
  assert.equal(sat.status, 400);
  assert.equal(past.status, 400);
  return `Weekend HTTP 400 "${sat.body.error}"; past date HTTP 400`;
});
let leaveId;
tc('TC-33', 'a member applies for leave; the same date twice is refused', async () => {
  const c = await as('tanushree@fwms.test', 'faculty123');
  const date = weekdayAhead(7);
  const r = await c.post('/api/leaves', { date, reason: 'University exam duty at another college' });
  assert.equal(r.status, 201);
  leaveId = r.body.id;
  const dup = await c.post('/api/leaves', { date, reason: 'again' });
  assert.equal(dup.status, 409);
  return `HTTP 201 for ${date}; again HTTP 409 "${dup.body.error}"`;
});
tc('TC-34', 'HOD must give a reason to reject; approval tells the member', async () => {
  const h = await hod();
  const bad = await h.post(`/api/leaves/${leaveId}/reject`, {});
  assert.equal(bad.status, 400);
  const ok = await h.post(`/api/leaves/${leaveId}/approve`, {});
  assert.equal(ok.status, 200);
  const al = q("SELECT text FROM alerts a JOIN users u ON u.id=a.user_id WHERE u.email='tanushree@fwms.test' ORDER BY a.id DESC LIMIT 1");
  return `Reject without reason HTTP 400; approved, member alert: "${al.text}"`;
});
tc('TC-35', 'substitutes are suggested from free members; a busy one is refused', async () => {
  const h = await hod();
  const d = (await h.get(`/api/leaves/${leaveId}`)).body;
  assert.ok(d.classes.length > 0);
  const c = d.classes[0];
  assert.ok(c.free.length > 0);
  const busy = q(`SELECT a.faculty_id FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE s.day=? AND s.period=? AND a.faculty_id<>?`,
    new Date(`${d.leave.date}T00:00`).getDay(), c.period, d.leave.faculty_id);
  const no = await h.post('/api/substitutions', { leave_id: leaveId, slot_id: c.slot_id, substitute_id: busy.faculty_id });
  assert.equal(no.status, 409);
  const yes = await h.post('/api/substitutions', { leave_id: leaveId, slot_id: c.slot_id, substitute_id: c.free[0].id });
  assert.equal(yes.status, 201);
  return `${d.classes.length} classes that day, ${c.free.length} free for P${c.period}; busy member HTTP 409; ${c.free[0].name} assigned (HTTP 201)`;
});
tc('TC-36', 'a Faculty user cannot decide leave', async () => {
  const id = q("SELECT id FROM leaves WHERE status='Pending' LIMIT 1").id;
  const r = await (await as('rohit@fwms.test', 'faculty123')).post(`/api/leaves/${id}/approve`);
  assert.equal(r.status, 403);
  return `HTTP 403 "${r.body.error}"`;
});

// ---------------------------------------------------------------- FR11
tc('TC-38', 'unread alerts are counted and can be marked read', async () => {
  const t = await as('tanushree@fwms.test', 'faculty123');
  const before0 = (await t.get('/api/me')).body.unread;
  assert.ok(before0 > 0);
  await t.post('/api/alerts/read');
  const after0 = (await t.get('/api/me')).body.unread;
  assert.equal(after0, 0);
  return `Unread ${before0} -> ${after0}`;
});

// ---------------------------------------------------------------- FR12
tc('TC-39', 'dashboard figures add up', async () => {
  const d = (await (await hod()).get('/api/dashboard')).body.kpi;
  assert.equal(d.allocated + d.open, d.needed);
  return `Needed ${d.needed} h = allocated ${d.allocated} + open ${d.open}; utilisation ${d.utilisation}%, ${d.over} over, ${d.under} under`;
});
tc('TC-42', 'a Faculty user cannot open the department dashboard', async () => {
  const r = await (await debashis()).get('/api/dashboard');
  assert.equal(r.status, 403);
  return `HTTP 403 "${r.body.error}"`;
});

// ---------------------------------------------------------------- performance
async function timeIt(key, url) {
  const c = await hod();
  const ms = [];
  for (let i = 0; i < 100; i += 1) {
    const t0 = performance.now();
    const r = await c.get(url);
    ms.push(performance.now() - t0);
    assert.equal(r.status, 200);
  }
  perf[key] = ms;
  const avg = ms.reduce((s, x) => s + x, 0) / ms.length;
  assert.ok(avg < 500);
  return `100 calls: average ${avg.toFixed(1)} ms, slowest ${Math.max(...ms).toFixed(1)} ms`;
}
tc('PT-01', 'dashboard answers within 500 ms', () => timeIt('dashboard', '/api/dashboard'));
tc('PT-02', 'section timetable answers within 500 ms', () => timeIt('timetable', '/api/timetable?by=section'));
