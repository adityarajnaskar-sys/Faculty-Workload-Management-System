// Sample data: one CSE department, odd semester 2026-27 (semesters 3, 5 and 7, two sections each).
// Two requirements of CSE-7B are left open so that allocation, submission and approval can be shown in the demo.
import { autoArrange, freeFaculty } from './lib.js';

export function seed(db, { hashPassword, now, ymd }) {
  const t = now();
  const ins = (sql, rows) => {
    const st = db.con.prepare(sql);
    for (const r of rows) st.run(...r);
  };
  db.tx(() => {
    ins('INSERT INTO faculty (emp_code,name,designation,specialisation,email,phone,created_at) VALUES (?,?,?,?,?,?,?)', [
      ['CSE-F01', 'Dr. Arindam Chatterjee', 'Professor', 'Algorithms, Theory of Computation', 'arindam@fwms.test', '9830010001', t],
      ['CSE-F02', 'Dr. Mousumi Banerjee', 'Professor', 'Machine Learning', 'mousumi@fwms.test', '9830010002', t],
      ['CSE-F03', 'Dr. Sanjay Mondal', 'Associate Professor', 'Computer Architecture, Cloud', 'sanjay@fwms.test', '9830010003', t],
      ['CSE-F04', 'Dr. Paromita Ghosh', 'Associate Professor', 'Compiler Design, Automata', 'paromita@fwms.test', '9830010004', t],
      ['CSE-F05', 'Mr. Debashis Roy', 'Assistant Professor', 'Operating Systems', 'debashis@fwms.test', '9830010005', t],
      ['CSE-F06', 'Ms. Tanushree Saha', 'Assistant Professor', 'Data Structures', 'tanushree@fwms.test', '9830010006', t],
      ['CSE-F07', 'Mr. Rohit Agarwal', 'Assistant Professor', 'Software Engineering', 'rohit@fwms.test', '9830010007', t],
      ['CSE-F08', 'Ms. Ishita Kar', 'Assistant Professor', 'Digital Electronics', 'ishita@fwms.test', '9830010008', t],
      ['CSE-F09', 'Mr. Kaushik Pal', 'Assistant Professor', 'Discrete Mathematics', 'kaushik@fwms.test', '9830010009', t],
      ['CSE-F10', 'Ms. Nabanita Sen', 'Assistant Professor', 'Object Oriented Programming', 'nabanita@fwms.test', '9830010010', t],
    ]);
    const fac = Object.fromEntries(db.all('SELECT id, emp_code FROM faculty').map((f) => [f.emp_code.slice(-3), f.id]));

    const users = [
      ['Rina Majumder', 'admin@fwms.test', 'admin123', 'admin', null],
      ['Dr. Arindam Chatterjee', 'hod@fwms.test', 'hod123', 'hod', fac.F01],
      ['Dr. Mousumi Banerjee', 'mousumi@fwms.test', 'faculty123', 'faculty', fac.F02],
      ['Dr. Sanjay Mondal', 'sanjay@fwms.test', 'faculty123', 'faculty', fac.F03],
      ['Dr. Paromita Ghosh', 'paromita@fwms.test', 'faculty123', 'faculty', fac.F04],
      ['Mr. Debashis Roy', 'debashis@fwms.test', 'faculty123', 'faculty', fac.F05],
      ['Ms. Tanushree Saha', 'tanushree@fwms.test', 'faculty123', 'faculty', fac.F06],
      ['Mr. Rohit Agarwal', 'rohit@fwms.test', 'faculty123', 'faculty', fac.F07],
      ['Ms. Ishita Kar', 'ishita@fwms.test', 'faculty123', 'faculty', fac.F08],
      ['Mr. Kaushik Pal', 'kaushik@fwms.test', 'faculty123', 'faculty', fac.F09],
      ['Ms. Nabanita Sen', 'nabanita@fwms.test', 'faculty123', 'faculty', fac.F10],
    ];
    ins('INSERT INTO users (name,email,password_hash,role,faculty_id,created_at) VALUES (?,?,?,?,?,?)',
      users.map(([n, e, pw, r, f]) => [n, e, hashPassword(pw), r, f, t]));
    const uid = Object.fromEntries(db.all('SELECT id, email FROM users').map((u) => [u.email.split('@')[0], u.id]));

    ins('INSERT INTO subjects (code,name,semester,kind,l,t,p,credits) VALUES (?,?,?,?,?,?,?,?)', [
      ['PCC-CS301', 'Data Structures and Algorithms', 3, 'Theory', 3, 0, 0, 3],
      ['PCC-CS302', 'Computer Organisation', 3, 'Theory', 3, 0, 0, 3],
      ['ESC301', 'Analog and Digital Electronics', 3, 'Theory', 3, 0, 0, 3],
      ['BSC301', 'Discrete Mathematics', 3, 'Theory', 3, 1, 0, 4],
      ['PCC-CS391', 'Data Structures Lab', 3, 'Lab', 0, 0, 3, 1.5],
      ['PCC-CS392', 'Computer Organisation Lab', 3, 'Lab', 0, 0, 3, 1.5],
      ['PCC-CS501', 'Compiler Design', 5, 'Theory', 3, 0, 0, 3],
      ['PCC-CS502', 'Operating Systems', 5, 'Theory', 3, 0, 0, 3],
      ['PCC-CS503', 'Object Oriented Programming', 5, 'Theory', 3, 0, 0, 3],
      ['ESC501', 'Software Engineering', 5, 'Theory', 3, 0, 0, 3],
      ['PCC-CS592', 'Operating Systems Lab', 5, 'Lab', 0, 0, 3, 1.5],
      ['ESC591', 'Software Engineering Lab', 5, 'Lab', 0, 0, 3, 1.5],
      ['PEC-CS701', 'Machine Learning', 7, 'Theory', 3, 0, 0, 3],
      ['PEC-CS702', 'Cloud Computing', 7, 'Theory', 3, 0, 0, 3],
      ['HSMC701', 'Project Management and Entrepreneurship', 7, 'Theory', 3, 0, 0, 3],
      ['PEC-CS791', 'Machine Learning Lab', 7, 'Lab', 0, 0, 3, 1.5],
    ]);
    const sub = Object.fromEntries(db.all('SELECT id, code FROM subjects').map((s) => [s.code, s.id]));

    ins('INSERT INTO sections (code,programme,semester,name,strength,batches) VALUES (?,?,?,?,?,?)', [
      ['CSE-3A', 'B.Tech CSE', 3, 'A', 60, 2], ['CSE-3B', 'B.Tech CSE', 3, 'B', 58, 2],
      ['CSE-5A', 'B.Tech CSE', 5, 'A', 62, 2], ['CSE-5B', 'B.Tech CSE', 5, 'B', 60, 2],
      ['CSE-7A', 'B.Tech CSE', 7, 'A', 55, 2], ['CSE-7B', 'B.Tech CSE', 7, 'B', 52, 2],
    ]);
    const sec = Object.fromEntries(db.all('SELECT id, code FROM sections').map((s) => [s.code.slice(4), s.id]));

    ins('INSERT INTO rooms (code,kind,capacity) VALUES (?,?,?)', [
      ['N-301', 'Classroom', 66], ['N-302', 'Classroom', 66], ['N-303', 'Classroom', 66], ['N-304', 'Classroom', 66],
      ['N-305', 'Classroom', 70], ['N-306', 'Classroom', 70],
      ['Lab-1', 'Lab', 36], ['Lab-2', 'Lab', 36], ['Lab-3', 'Lab', 36], ['Lab-4', 'Lab', 36],
    ]);

    // [subject, section, batch, faculty]
    const plan = [
      ['PCC-CS301', '3A', '', 'F01'], ['PCC-CS301', '3B', '', 'F01'],
      ['PCC-CS302', '3A', '', 'F03'], ['PCC-CS302', '3B', '', 'F03'],
      ['ESC301', '3A', '', 'F08'], ['ESC301', '3B', '', 'F08'],
      ['BSC301', '3A', '', 'F09'], ['BSC301', '3B', '', 'F09'],
      ['PCC-CS391', '3A', 'B1', 'F06'], ['PCC-CS391', '3A', 'B2', 'F06'], ['PCC-CS391', '3B', 'B1', 'F06'], ['PCC-CS391', '3B', 'B2', 'F06'],
      ['PCC-CS392', '3A', 'B1', 'F08'], ['PCC-CS392', '3A', 'B2', 'F08'], ['PCC-CS392', '3B', 'B1', 'F09'], ['PCC-CS392', '3B', 'B2', 'F09'],
      ['PCC-CS501', '5A', '', 'F04'], ['PCC-CS501', '5B', '', 'F04'],
      ['PCC-CS502', '5A', '', 'F05'], ['PCC-CS502', '5B', '', 'F05'],
      ['PCC-CS503', '5A', '', 'F10'], ['PCC-CS503', '5B', '', 'F10'],
      ['ESC501', '5A', '', 'F07'], ['ESC501', '5B', '', 'F07'],
      ['PCC-CS592', '5A', 'B1', 'F05'], ['PCC-CS592', '5A', 'B2', 'F05'], ['PCC-CS592', '5B', 'B1', 'F05'], ['PCC-CS592', '5B', 'B2', 'F06'],
      ['ESC591', '5A', 'B1', 'F07'], ['ESC591', '5A', 'B2', 'F07'], ['ESC591', '5B', 'B1', 'F07'], ['ESC591', '5B', 'B2', 'F10'],
      ['PEC-CS701', '7A', '', 'F02'], ['PEC-CS701', '7B', '', 'F02'],
      ['PEC-CS702', '7A', '', 'F03'],
      ['HSMC701', '7A', '', 'F03'], ['HSMC701', '7B', '', 'F01'],
      ['PEC-CS791', '7A', 'B1', 'F02'], ['PEC-CS791', '7A', 'B2', 'F02'], ['PEC-CS791', '7B', 'B1', 'F10'],
    ];
    const hours = Object.fromEntries(db.all('SELECT id, kind, l, t, p FROM subjects').map((s) => [s.id, s.kind === 'Lab' ? s.p : s.l + s.t]));
    ins('INSERT INTO allocations (subject_id,section_id,batch,faculty_id,hours,created_by,created_at) VALUES (?,?,?,?,?,?,?)',
      plan.map(([s, c, b, f]) => [sub[s], sec[c], b, fac[f], hours[sub[s]], uid.hod, t]));

    db.run("INSERT INTO workload (id,term,status,updated_at) VALUES (1,'Odd Semester 2026-27','Draft',?)", t);
    db.run("INSERT INTO workload_log (action,user_id,remarks,created_at) VALUES ('Draft started',?,'Allocation sheet opened for the odd semester',?)", uid.hod, t);
  });

  autoArrange(db);

  // leave: one approved in the past week with substitutes, one pending for the coming days, one rejected
  const day = (offset) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    let n = 0;
    while (n !== offset) {
      d.setDate(d.getDate() + Math.sign(offset));
      if (d.getDay() !== 0 && d.getDay() !== 6) n += Math.sign(offset);
    }
    return d;
  };
  const fid = (code) => db.get('SELECT id FROM faculty WHERE emp_code=?', code).id;
  const u = (email) => db.get('SELECT id FROM users WHERE email=?', email).id;
  const t2 = now();
  db.tx(() => {
    const past = day(-3);
    const leave1 = db.run("INSERT INTO leaves (faculty_id,date,reason,status,decided_by,decided_at,created_at) VALUES (?,?,?,'Approved',?,?,?)",
      fid('CSE-F07'), ymd(past), 'Family function', u('hod@fwms.test'), t2, t2);
    const dow = past.getDay();
    const his = db.all('SELECT s.* FROM slots s JOIN allocations a ON a.id=s.allocation_id WHERE a.faculty_id=? AND s.day=? ORDER BY s.period', fid('CSE-F07'), dow);
    for (const s of his) {
      const free = freeFaculty(db, ymd(past), dow, s.period, fid('CSE-F07'));
      if (free.length) {
        db.run('INSERT INTO substitutions (leave_id,slot_id,date,substitute_id,assigned_by,created_at) VALUES (?,?,?,?,?,?)', leave1, s.id, ymd(past), free[0].id, u('hod@fwms.test'), t2);
      }
    }
    db.run("INSERT INTO leaves (faculty_id,date,reason,status,created_at) VALUES (?,?,?,'Pending',?)", fid('CSE-F05'), ymd(day(2)), 'Medical check-up', t2);
    db.run("INSERT INTO leaves (faculty_id,date,reason,status,remarks,decided_by,decided_at,created_at) VALUES (?,?,?,'Rejected',?,?,?,?)",
      fid('CSE-F09'), ymd(day(-1)), 'Personal work', 'Internal assessment on that day; please take another date.', u('hod@fwms.test'), t2, t2);

    const a = (email, kind, msg, link) => db.run('INSERT INTO alerts (user_id,kind,text,link,created_at) VALUES (?,?,?,?,?)', u(email), kind, msg, link, t2);
    a('hod@fwms.test', 'Leave', `Mr. Debashis Roy applied for leave on ${ymd(day(2))}.`, '/leave');
    a('rohit@fwms.test', 'Leave', `Your leave on ${ymd(past)} was approved.`, '/leave');
    a('nabanita@fwms.test', 'Workload', 'The odd semester allocation sheet is open. Check your subjects.', '/my-workload');
    for (const s of db.all('SELECT su.*, f.name FROM substitutions su JOIN faculty f ON f.id=su.substitute_id')) {
      const usr = db.get('SELECT id FROM users WHERE faculty_id=?', s.substitute_id);
      if (usr) db.run('INSERT INTO alerts (user_id,kind,text,link,is_read,created_at) VALUES (?,?,?,?,1,?)', usr.id, 'Substitution',
        `You took a class for Mr. Rohit Agarwal on ${s.date}.`, '/my-timetable', t2);
    }
  });
}
