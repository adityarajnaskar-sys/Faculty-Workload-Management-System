// Starts FWMS on a free port with a throwaway copy of the sample data, plus a tiny cookie-keeping HTTP client.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

export async function startApp() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fwms-test-'));
  const { app, db } = createApp({ dbFile: path.join(tmp, 'test.db'), reset: true });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const close = () => new Promise((resolve) => {
    server.close(() => {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
      resolve();
    });
  });
  return { base, db, close };
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookie = '';
  }

  async call(method, url, body) {
    const headers = { cookie: this.cookie };
    let payload;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(this.base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* CSV or empty */ }
    return { status: res.status, body: json, text, type: res.headers.get('content-type') || '' };
  }

  get(url) { return this.call('GET', url); }
  post(url, body = {}) { return this.call('POST', url, body); }
  put(url, body = {}) { return this.call('PUT', url, body); }
  del(url) { return this.call('DELETE', url); }

  async login(email, password) {
    const r = await this.post('/api/login', { email, password });
    if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status}`);
    return r;
  }
}

// next weekday at least n days ahead, and the next Saturday, as YYYY-MM-DD (local time)
const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export function weekdayAhead(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return ymd(d);
}
export function saturdayAhead() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() !== 6) d.setDate(d.getDate() + 1);
  return ymd(d);
}
export const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return ymd(d); };
