// FR1 Login and role management
import { Router } from 'express';
import { checkPassword, fmt, now } from '../db.js';
import { LOCK_MIN, fail, publicUser, status, str } from '../lib.js';

const r = Router();

r.get('/me', (req, res) => {
  const unread = req.me ? req.db.get('SELECT COUNT(*) AS n FROM alerts WHERE user_id=? AND is_read=0', req.me.id).n : 0;
  // the term and its workload state go in the top bar of every page
  const w = req.me ? status(req.db) : null;
  res.json({ user: publicUser(req.me), unread, term: w && { term: w.term, status: w.status } });
});

r.post('/login', (req, res, next) => {
  const email = str(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) throw fail(400, 'Enter your email and password.');
  const u = req.db.get('SELECT * FROM users WHERE email=?', email);
  if (!u) throw fail(401, 'Wrong email or password.');
  if (!u.active) throw fail(403, 'This account has been deactivated. Contact the academic office.');
  if (u.locked_until && u.locked_until > now()) throw fail(423, `Too many wrong tries. Try again after ${u.locked_until.slice(11, 16)}.`);
  if (!checkPassword(password, u.password_hash)) {
    const n = u.failed_logins + 1;
    if (n >= 5) {
      req.db.run('UPDATE users SET failed_logins=0, locked_until=? WHERE id=?', fmt(new Date(Date.now() + LOCK_MIN * 60000)), u.id);
      throw fail(423, `Account locked for ${LOCK_MIN} minutes after 5 wrong tries.`);
    }
    req.db.run('UPDATE users SET failed_logins=? WHERE id=?', n, u.id);
    throw fail(401, 'Wrong email or password.');
  }
  req.db.run('UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=?', u.id);
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.uid = u.id;
    res.json({ user: publicUser(u) });
  });
});

r.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

export default r;
