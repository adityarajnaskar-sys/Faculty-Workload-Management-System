// Unit tests of the rules in server/lib.js and server/db.js, on a fresh copy of the sample data.   npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPassword, hashPassword, openDb } from '../server/db.js';
import { autoArrange, clash, loadOf, requirements } from '../server/lib.js';

let db;
let tmp;
const results = {};
function ut(id, name, fn) {
  test(`${id} ${name}`, () => {
    try {
      results[id] = { status: 'Pass', actual: fn() };
    } catch (e) {
      results[id] = { status: 'Fail', actual: e.message };
      throw e;
    }
  });
}
const fid = (code) => db.get('SELECT id FROM faculty WHERE emp_code=?', code).id;
const alloc = (subj, sec, batch = '') => db.get(`SELECT a.*, sub.kind FROM allocations a JOIN subjects sub ON sub.id=a.subject_id
  JOIN sections s ON s.id=a.section_id WHERE sub.code=? AND s.code=? AND a.batch=?`, subj, sec, batch);
const room = (code) => db.get('SELECT id FROM rooms WHERE code=?', code).id;

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fwms-unit-'));
  db = openDb(path.join(tmp, 'u.db'), { reset: true });
});
after(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (process.env.FWMS_UNIT_RESULTS) fs.writeFileSync(process.env.FWMS_UNIT_RESULTS, JSON.stringify(results, null, 1));
});

ut('UT-01', 'password hash is salted and checks correctly', () => {
  const a = hashPassword('secret99');
  const b = hashPassword('secret99');
  assert.ok(checkPassword('secret99', a));
  assert.ok(!checkPassword('secret98', a));
  assert.notEqual(a, b);
  return 'Right password accepted, wrong one refused, two hashes of the same password differ';
});

ut('UT-02', 'requirements cover every subject of every section, labs per batch', () => {
  const r = requirements(db);
  const hours = r.reduce((s, x) => s + x.hours, 0);
  assert.equal(r.length, 42);
  assert.equal(hours, 128);
  assert.equal(r.filter((x) => x.kind === 'Lab').length, 20);
  return `${r.length} requirements, ${hours} hours a week, 20 of them lab batches`;
});

ut('UT-03', 'load of a member against the designation limit', () => {
  const d = loadOf(db, fid('CSE-F05'));
  const p = loadOf(db, fid('CSE-F04'));
  assert.deepEqual([d.teaching, d.max, d.state], [15, 18, 'OK']);
  assert.deepEqual([p.teaching, p.min, p.state], [6, 10, 'Under']);
  return `Debashis Roy 15 of 18 h (OK); Paromita Ghosh 6 h, below 10 h (Under)`;
});

ut('UT-04', 'clash: the same teacher cannot be in two places in one period', () => {
  const os1 = alloc('PCC-CS502', 'CSE-5A');
  const busy = db.get('SELECT day, period FROM slots WHERE allocation_id=?', os1.id);
  const os2 = alloc('PCC-CS502', 'CSE-5B');
  db.run('DELETE FROM slots WHERE allocation_id=? AND id=(SELECT MIN(id) FROM slots WHERE allocation_id=?)', os2.id, os2.id);
  const free = db.all("SELECT id FROM rooms WHERE kind='Classroom'").map((r) => r.id)
    .find((r) => !db.get('SELECT 1 AS x FROM slots WHERE room_id=? AND day=? AND period=?', r, busy.day, busy.period));
  const why = clash(db, os2, busy.day, busy.period, free);
  assert.match(why || '', /faculty member already has a class/);
  return why;
});

ut('UT-05', 'clash: a theory class is refused in a lab room', () => {
  const a = alloc('PCC-CS502', 'CSE-5B');
  const why = clash(db, a, 1, 1, room('Lab-1'));
  assert.match(why || '', /is a lab; a theory class needs a classroom/);
  return why;
});

ut('UT-06', 'two lab batches may share a period, a theory class may not', () => {
  const b1 = alloc('PCC-CS391', 'CSE-3A', 'B1');
  const b2 = alloc('PCC-CS392', 'CSE-3A', 'B2');
  db.run('DELETE FROM slots WHERE allocation_id IN (?,?)', b1.id, b2.id);
  // a period where both teachers, the section and two labs are free
  const busy = (d, p) => db.get(`SELECT 1 AS x FROM slots s JOIN allocations a ON a.id=s.allocation_id
    WHERE s.day=? AND s.period=? AND (a.faculty_id IN (?,?) OR a.section_id=? OR s.room_id IN (?,?))`,
  d, p, b1.faculty_id, b2.faculty_id, b1.section_id, room('Lab-1'), room('Lab-2'));
  let d0 = 0;
  let p0 = 0;
  for (let d = 1; d <= 5 && !d0; d += 1) for (let p = 1; p <= 7 && !d0; p += 1) if (!busy(d, p)) [d0, p0] = [d, p];
  db.run('INSERT INTO slots (allocation_id,day,period,room_id) VALUES (?,?,?,?)', b1.id, d0, p0, room('Lab-1'));
  const lab = clash(db, b2, d0, p0, room('Lab-2'));
  const th = alloc('ESC301', 'CSE-3A');
  const freeRoom = db.all("SELECT id FROM rooms WHERE kind='Classroom'").map((r) => r.id)
    .find((r) => !db.get('SELECT 1 AS x FROM slots WHERE room_id=? AND day=? AND period=?', r, d0, p0));
  const theory = clash(db, { ...th, hours: 99 }, d0, p0, freeRoom);
  db.run('DELETE FROM slots WHERE allocation_id IN (?,?)', b1.id, b2.id);
  assert.equal(lab, null);
  assert.match(theory || '', /CSE-3A already has a class/);
  return `Batch B2 lab allowed next to B1; theory refused: "${theory}"`;
});

ut('UT-07', 'tx() rolls back everything when one step fails', () => {
  const before0 = db.get('SELECT COUNT(*) AS n FROM leaves').n;
  assert.throws(() => db.tx(() => {
    db.run("INSERT INTO leaves (faculty_id,date,reason,status,created_at) VALUES (1,'2026-12-14','Seminar','Pending',datetime())");
    db.run("INSERT INTO leaves (faculty_id,date,reason,status,created_at) VALUES (1,'2026-12-15','Seminar','Maybe',datetime())"); // breaks CHECK
  }));
  const after0 = db.get('SELECT COUNT(*) AS n FROM leaves').n;
  assert.equal(after0, before0);
  return `Error raised, leave count stayed ${after0}`;
});

ut('UT-08', 'auto-arrange places every hour without any double booking', () => {
  db.run('DELETE FROM substitutions');
  db.run('DELETE FROM slots');
  const out = autoArrange(db);
  const total = db.get('SELECT SUM(hours) AS n FROM allocations').n;
  const dupFac = db.get(`SELECT COUNT(*) AS n FROM (SELECT a.faculty_id, s.day, s.period FROM slots s JOIN allocations a ON a.id=s.allocation_id
    GROUP BY 1,2,3 HAVING COUNT(*)>1)`).n;
  assert.equal(out.placed, total);
  assert.equal(out.left.length, 0);
  assert.equal(dupFac, 0);
  return `${out.placed} of ${total} hours placed, 0 left, 0 teacher clashes`;
});
