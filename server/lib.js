// Rules shared by the route files: roles, load limits, requirements, timetable clash checks, alerts.
import { now } from './db.js';

// AICTE contact-hour norms per week: [max, min]
export const LIMITS = {
  Professor: [14, 8],
  'Associate Professor': [16, 10],
  'Assistant Professor': [18, 12],
};
export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const PERIODS = ['', '09:30-10:20', '10:20-11:10', '11:10-12:00', '12:00-12:50', '13:40-14:30', '14:30-15:20', '15:20-16:10'];
export const LOCK_MIN = 5;

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const fail = (status, message, extra) => new HttpError(status, message, extra);

export const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
export function int(v, name, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    const range = Number.isFinite(min) && Number.isFinite(max) ? ` between ${min} and ${max}` : Number.isFinite(min) ? ` of at least ${min}` : '';
    throw fail(400, `${name} must be a whole number${range}.`);
  }
  return n;
}
export function text(v, name, max = 120) {
  const s = str(v);
  if (!s) throw fail(400, `${name} is required.`);
  if (s.length > max) throw fail(400, `${name} is too long (at most ${max} characters).`);
  return s;
}
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------- session + roles
export function loadUser(req, _res, next) {
  const uid = req.session?.uid;
  req.me = uid ? req.db.get('SELECT * FROM users WHERE id=? AND active=1', uid) || null : null;
  next();
}
export function login(...roles) {
  return (req, _res, next) => {
    if (!req.me) return next(fail(401, 'Please sign in first.'));
    if (roles.length && !roles.includes(req.me.role)) return next(fail(403, 'Your role is not allowed to do this.'));
    next();
  };
}
export const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, role: u.role, faculty_id: u.faculty_id };

// ---------------------------------------------------------------- workload status (one row for the term)
export const status = (db) => db.get('SELECT * FROM workload WHERE id=1');
export function assertEditable(db) {
  const s = status(db).status;
  if (s === 'Submitted' || s === 'Approved') throw fail(409, `The workload is ${s.toLowerCase()} and locked. It can be changed only after the academic office returns it.`);
}

// ---------------------------------------------------------------- loads
export function loadOf(db, facultyId) {
  const f = db.get('SELECT * FROM faculty WHERE id=?', facultyId);
  const teaching = db.get('SELECT COALESCE(SUM(hours),0) AS h FROM allocations WHERE faculty_id=?', facultyId).h;
  const [max, min] = LIMITS[f.designation];
  return { teaching, max, min, state: teaching > max ? 'Over' : teaching < min ? 'Under' : 'OK' };
}
export function facultyWithLoad(db, where = 'f.active=1', ...args) {
  return db.all(`SELECT f.*,
      (SELECT COALESCE(SUM(hours),0) FROM allocations a WHERE a.faculty_id=f.id) AS teaching,
      (SELECT COUNT(*) FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE a.faculty_id=f.id) AS scheduled
    FROM faculty f WHERE ${where} ORDER BY CASE f.designation WHEN 'Professor' THEN 1 WHEN 'Associate Professor' THEN 2 ELSE 3 END, f.name`, ...args)
    .map((f) => {
      const [max, min] = LIMITS[f.designation];
      return { ...f, max, min, util: Math.round((100 * f.teaching) / max), state: f.teaching > max ? 'Over' : f.teaching < min ? 'Under' : 'OK' };
    });
}

// ---------------------------------------------------------------- requirements: every subject of the semester for every section (labs per batch)
export function requirements(db) {
  const rows = db.all(`SELECT s.id AS section_id, s.code AS section, s.semester, s.batches, s.strength,
      sub.id AS subject_id, sub.code AS subject_code, sub.name AS subject, sub.kind, sub.l, sub.t, sub.p
    FROM sections s JOIN subjects sub ON sub.semester=s.semester AND sub.active=1
    WHERE s.active=1 ORDER BY s.semester, s.code, sub.kind DESC, sub.code`);
  const alloc = new Map(db.all(`SELECT a.*, f.name AS faculty, f.designation FROM allocations a JOIN faculty f ON f.id=a.faculty_id`)
    .map((a) => [`${a.subject_id}|${a.section_id}|${a.batch}`, a]));
  const out = [];
  for (const r of rows) {
    const batches = r.kind === 'Lab' ? Array.from({ length: r.batches }, (_, i) => `B${i + 1}`) : [''];
    for (const b of batches) {
      const a = alloc.get(`${r.subject_id}|${r.section_id}|${b}`) || null;
      out.push({
        key: `${r.subject_id}|${r.section_id}|${b}`,
        section_id: r.section_id, section: r.section, semester: r.semester,
        subject_id: r.subject_id, subject_code: r.subject_code, subject: r.subject, kind: r.kind, batch: b,
        hours: r.kind === 'Lab' ? r.p : r.l + r.t,
        allocation: a && { id: a.id, faculty_id: a.faculty_id, faculty: a.faculty, designation: a.designation, overload_reason: a.overload_reason },
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- alerts
export function alert(db, userIds, kind, textMsg, link = null) {
  const ids = [...new Set(userIds.filter(Boolean))];
  for (const id of ids) db.run('INSERT INTO alerts (user_id,kind,text,link,created_at) VALUES (?,?,?,?,?)', id, kind, textMsg, link, now());
}
export const usersWithRole = (db, ...roles) =>
  db.all(`SELECT id FROM users WHERE active=1 AND role IN (${roles.map(() => '?').join(',')})`, ...roles).map((u) => u.id);
export const userOfFaculty = (db, facultyId) => db.get('SELECT id FROM users WHERE faculty_id=? AND active=1', facultyId)?.id;

// ---------------------------------------------------------------- timetable
const slotRows = (db, where, ...args) => db.all(`SELECT s.*, a.faculty_id, a.section_id, a.batch, a.subject_id, sub.kind
  FROM slots s JOIN allocations a ON a.id=s.allocation_id JOIN subjects sub ON sub.id=a.subject_id WHERE ${where}`, ...args);

// returns null when the allocation may use (day, period, room), otherwise the reason it may not
export function clash(db, alloc, day, period, roomId) {
  const a = alloc.kind ? alloc : db.get('SELECT a.*, sub.kind FROM allocations a JOIN subjects sub ON sub.id=a.subject_id WHERE a.id=?', alloc.id);
  const room = db.get('SELECT * FROM rooms WHERE id=? AND active=1', roomId);
  if (!room) return 'That room does not exist or is not in use.';
  if (a.kind === 'Lab' && room.kind !== 'Lab') return `${room.code} is a classroom; a lab class needs a lab.`;
  if (a.kind === 'Theory' && room.kind !== 'Classroom') return `${room.code} is a lab; a theory class needs a classroom.`;
  const sec = db.get('SELECT * FROM sections WHERE id=?', a.section_id);
  const need = a.kind === 'Lab' ? Math.ceil(sec.strength / sec.batches) : sec.strength;
  if (room.capacity < need) return `${room.code} seats ${room.capacity}; this class has ${need} students.`;
  const used = db.get('SELECT COUNT(*) AS n FROM slots WHERE allocation_id=?', a.id).n;
  if (used >= a.hours) return `All ${a.hours} weekly hours of this allocation are already in the timetable.`;
  const at = slotRows(db, 's.day=? AND s.period=?', day, period);
  if (at.some((s) => s.room_id === room.id)) return `${room.code} is already booked on ${DAYS[day]}, period ${period}.`;
  if (at.some((s) => s.faculty_id === a.faculty_id)) return `The faculty member already has a class on ${DAYS[day]}, period ${period}.`;
  // a theory class needs the whole section free; a lab batch only clashes with theory or the same batch
  const secBusy = at.filter((s) => s.section_id === a.section_id)
    .some((s) => a.kind === 'Theory' || s.kind === 'Theory' || s.batch === a.batch);
  if (secBusy) return `${sec.code}${a.batch ? ` ${a.batch}` : ''} already has a class on ${DAYS[day]}, period ${period}.`;
  return null;
}

// fills the free periods with every hour that is not yet in the timetable (labs as one block of consecutive periods)
export function autoArrange(db) {
  const allocs = db.all(`SELECT a.*, sub.kind, sub.code, sec.strength, sec.batches,
      (SELECT COUNT(*) FROM slots s WHERE s.allocation_id=a.id) AS placed
    FROM allocations a JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id
    ORDER BY sub.kind DESC, a.hours DESC, a.section_id, a.id`);
  const rooms = db.all('SELECT * FROM rooms WHERE active=1 ORDER BY capacity, code');
  let placed = 0;
  const left = [];
  const moves = []; // what was put where, so the page can say what happened
  const put = (a, day, period, room) => {
    db.run('INSERT INTO slots (allocation_id,day,period,room_id) VALUES (?,?,?,?)', a.id, day, period, room.id);
    moves.push({ allocation_id: a.id, day, period, room: room.code });
  };
  const sectionDayLoad = (secId, day) => db.get('SELECT COUNT(*) AS n FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE a.section_id=? AND s.day=?', secId, day).n;
  const tryRoom = (a, day, period) => rooms.find((r) => !clash(db, a, day, period, r.id));
  db.tx(() => {
    for (const a of allocs) {
      let need = a.hours - a.placed;
      if (need <= 0) continue;
      const days = [1, 2, 3, 4, 5].sort((x, y) => sectionDayLoad(a.section_id, x) - sectionDayLoad(a.section_id, y) || x - y);
      if (a.kind === 'Lab') {
        // a lab goes in one block of consecutive periods inside the morning (1-4) or the afternoon (5-7);
        // if no day has room for the whole block, the biggest block that fits is placed and the rest tried again
        const findBlock = (size) => {
          for (const day of days) {
            for (const [from, to] of [[1, 4], [5, 7]]) {
              for (let p0 = from; p0 + size - 1 <= to; p0 += 1) {
                const room = rooms.find((r) => r.kind === 'Lab'
                  && Array.from({ length: size }, (_, k) => p0 + k).every((p) => !clash(db, a, day, p, r.id)));
                if (room) return { day, p0, room };
              }
            }
          }
          return null;
        };
        while (need > 0) {
          let size = need;
          let spot = null;
          while (size > 0 && !(spot = findBlock(size))) size -= 1;
          if (!spot) break;
          for (let k = 0; k < size; k += 1) put(a, spot.day, spot.p0 + k, spot.room);
          placed += size;
          need -= size;
        }
        if (need > 0) left.push({ id: a.id, hours: need });
      } else {
        // theory: at most one period of the same subject per day
        for (const day of days) {
          if (need <= 0) break;
          if (db.get('SELECT 1 AS x FROM slots WHERE allocation_id=? AND day=?', a.id, day)) continue;
          for (const p of [2, 3, 1, 4, 5, 6, 7]) {
            const room = tryRoom(a, day, p);
            if (room) {
              put(a, day, p, room);
              placed += 1;
              need -= 1;
              break;
            }
          }
        }
        if (need > 0) left.push({ id: a.id, hours: need });
      }
    }
  });
  return { placed, left: left.map((x) => ({ ...x, why: whyLeft(db, x.id) })), moves };
}

// every period of the week for one allocation: free (with the rooms that fit) or the reason it is not
export function slotOptions(db, allocId) {
  const a = db.get('SELECT a.*, sub.kind FROM allocations a JOIN subjects sub ON sub.id=a.subject_id WHERE a.id=?', allocId);
  if (!a) return null;
  const sec = db.get('SELECT * FROM sections WHERE id=?', a.section_id);
  const seats = a.kind === 'Lab' ? Math.ceil(sec.strength / sec.batches) : sec.strength;
  const rooms = db.all('SELECT * FROM rooms WHERE active=1 AND kind=? AND capacity>=? ORDER BY capacity, code', a.kind === 'Lab' ? 'Lab' : 'Classroom', seats);
  const out = [];
  for (let day = 1; day <= 5; day += 1) {
    for (let period = 1; period <= 7; period += 1) {
      const at = slotRows(db, 's.day=? AND s.period=?', day, period);
      let why = null;
      if (at.some((s) => s.faculty_id === a.faculty_id)) why = 'Teacher busy';
      else if (at.filter((s) => s.section_id === a.section_id).some((s) => a.kind === 'Theory' || s.kind === 'Theory' || s.batch === a.batch)) why = 'Class busy';
      const free = why ? [] : rooms.filter((r) => !at.some((s) => s.room_id === r.id)).map((r) => r.id);
      if (!why && !free.length) why = a.kind === 'Lab' ? 'No lab free' : 'No room free';
      out.push({ day, period, why, rooms: free });
    }
  }
  return out;
}

// plain reason why auto-arrange could not place the rest of an allocation
function whyLeft(db, allocId) {
  const opts = slotOptions(db, allocId) || [];
  const free = opts.filter((o) => !o.why).length;
  if (free) return `${free} period${free === 1 ? ' is' : 's are'} still free, but not as a block of consecutive periods or not on a new day; place it by hand.`;
  const count = (w) => opts.filter((o) => o.why === w).length;
  const top = ['Teacher busy', 'Class busy', 'No lab free', 'No room free'].sort((x, y) => count(y) - count(x))[0];
  return {
    'Teacher busy': 'The teacher has no free period left that the class also has free.',
    'Class busy': 'The class has no free period left that the teacher also has free.',
    'No lab free': 'Every lab big enough is booked in the periods both are free.',
    'No room free': 'Every classroom big enough is booked in the periods both are free.',
  }[top];
}

// the timetable cells for a section, a faculty member or a room
export function grid(db, by, id) {
  const where = { section: 'a.section_id=?', faculty: 'a.faculty_id=?', room: 's.room_id=?' }[by];
  return db.all(`SELECT s.id, s.day, s.period, s.allocation_id, a.batch, a.faculty_id, f.name AS faculty, sub.code AS subject_code,
      sub.name AS subject, sub.kind, sec.code AS section, r.code AS room
    FROM slots s JOIN allocations a ON a.id=s.allocation_id JOIN faculty f ON f.id=a.faculty_id
    JOIN subjects sub ON sub.id=a.subject_id JOIN sections sec ON sec.id=a.section_id JOIN rooms r ON r.id=s.room_id
    WHERE ${where} ORDER BY s.day, s.period`, id);
}

// faculty members who are free in that period on that date (not teaching, not substituting, not on leave)
export function freeFaculty(db, date, day, period, exceptId) {
  return facultyWithLoad(db).filter((f) => f.id !== exceptId)
    .filter((f) => !db.get(`SELECT 1 AS x FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE a.faculty_id=? AND s.day=? AND s.period=?`, f.id, day, period))
    .filter((f) => !db.get(`SELECT 1 AS x FROM substitutions su JOIN slots s ON s.id=su.slot_id WHERE su.substitute_id=? AND su.date=? AND s.period=?`, f.id, date, period))
    .filter((f) => !db.get(`SELECT 1 AS x FROM leaves WHERE faculty_id=? AND date=? AND status IN ('Approved','Pending')`, f.id, date))
    // spread the extra classes: fewest substitutions that day first, then the lightest teaching load
    .map((f) => ({ ...f, subs: db.get('SELECT COUNT(*) AS n FROM substitutions WHERE substitute_id=? AND date=?', f.id, date).n }))
    .sort((x, y) => x.subs - y.subs || x.teaching - y.teaching || x.name.localeCompare(y.name));
}
