/**
 * Random and hostile input to every endpoint.
 *
 * Whatever arrives — wrong types, missing fields, huge strings, odd Unicode,
 * SQL-looking text, broken JSON, impossible dates — each handler must answer
 * with a JSON error the app can show (4xx), never a 500, and never let one
 * account read or change another's data. Synthetic accounts only.
 *
 * FUZZ_SEED repeats a run; FUZZ_N sets the requests per endpoint.
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useDatabaseForTests } from '../../../api/_lib.js';
import { resetSchemaCacheForTests } from '../../../api/_auth.js';
import * as auth from '../../../api/auth.js';
import * as admin from '../../../api/admin.js';
import * as charts from '../../../api/charts.js';
import * as cities from '../../../api/cities.js';
import * as ephemeris from '../../../api/ephemeris.js';

type Handler = (request: Request) => Promise<Response>;

const SEED = Number(process.env.FUZZ_SEED ?? Date.now() % 1_000_000_007);
const N = Number(process.env.FUZZ_N ?? 60);

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BIRTH = {
  date: { year: 1995, month: 6, day: 15 },
  time: { hour: 8, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 18.94, longitude: 72.84, label: 'Testpur' },
};

const NASTY = [
  '', ' ', 'a', 'x'.repeat(5000), "'; DROP TABLE app_users; --", '%', '_', '\\', '\u0000', '😀🌕', 'ā ṣ ॐ', '<script>alert(1)</script>',
  '00000000-0000-0000-0000-000000000000', 'not-a-uuid', '1e309', 'NaN', '-0', '2026-02-31', '9999-12-31', '0000-00-00',
];

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const schema = readFileSync(new URL('../../../db/schema.sql', import.meta.url), 'utf8')
    .replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', '');
  await pg.exec(schema);
  useDatabaseForTests({ query: async (text, params) => (await pg.query(text, params ? [...params] : [])).rows as Record<string, unknown>[] });
  resetSchemaCacheForTests();
  process.env.ADMIN_EMAILS = 'fuzz-admin@example.com, fuzz-admin2@example.com';
}, 60_000);
afterAll(async () => { useDatabaseForTests(undefined); await pg.close(); });

function browser() {
  let cookie = '';
  return {
    async call(handler: Handler, path: string, method: string, body?: string, contentType = 'application/json') {
      const headers: Record<string, string> = {};
      if (cookie) headers.cookie = cookie;
      if (body !== undefined) headers['content-type'] = contentType;
      const response = await handler(new Request(`https://astro.test${path}`, { method, headers, ...(body !== undefined ? { body } : {}) }));
      const set = response.headers.get('set-cookie');
      if (set) { const [pair] = set.split(';'); cookie = pair!.endsWith('=') ? '' : pair!; }
      const text = await response.text();
      return { status: response.status, text };
    },
  };
}

/** A random JSON value, nested a little. */
function randomValue(r: () => number, depth = 0): unknown {
  const k = Math.floor(r() * (depth > 2 ? 6 : 9));
  switch (k) {
    case 0: return null;
    case 1: return r() < 0.5;
    case 2: return [0, -1, 1e308, -1e308, 0.5, 2 ** 53, -2999, 3000, 13, 32, 60, 91, 181][Math.floor(r() * 13)];
    case 3: case 4: return NASTY[Math.floor(r() * NASTY.length)];
    case 5: return Math.floor(r() * 100) - 50;
    case 6: return Array.from({ length: Math.floor(r() * 4) }, () => randomValue(r, depth + 1));
    default: {
      const o: Record<string, unknown> = {};
      for (let i = 0; i < 1 + Math.floor(r() * 4); i++) o[pick(r, ['date', 'time', 'zone', 'place', 'name', 'year', 'kind', 'x', 'latitude'])] = randomValue(r, depth + 1);
      return o;
    }
  }
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

/** A valid body with one random part replaced, removed or retyped. */
function mutate(r: () => number, valid: Record<string, unknown>): unknown {
  const copy = JSON.parse(JSON.stringify(valid)) as Record<string, any>;
  const paths: string[][] = [];
  const walk = (o: any, p: string[]) => {
    if (o && typeof o === 'object') for (const k of Object.keys(o)) { paths.push([...p, k]); walk(o[k], [...p, k]); }
  };
  walk(copy, []);
  if (paths.length === 0) return randomValue(r);
  for (let n = 0; n < 1 + Math.floor(r() * 3); n++) {
    const path = pick(r, paths);
    let o: any = copy;
    for (const k of path.slice(0, -1)) { if (!o || typeof o !== 'object') break; o = o[k]; }
    if (!o || typeof o !== 'object') continue;
    if (r() < 0.25) delete o[path[path.length - 1]!]; else o[path[path.length - 1]!] = randomValue(r);
  }
  return copy;
}

function randomBody(r: () => number, valid: Record<string, unknown>): string {
  const u = r();
  if (u < 0.1) return pick(r, ['{', 'null', '[]', '"x"', '{"a":', 'true', '', '{}'.repeat(3)]);
  if (u < 0.25) return JSON.stringify(randomValue(r));
  return JSON.stringify(mutate(r, valid));
}

describe(`hostile input to every endpoint (seed ${SEED}, ${N} per endpoint)`, () => {
  it('never answers with a server error', async () => {
    const r = rng(SEED);
    const anon = browser();
    const cust = browser();
    const boss = browser();
    const other = browser();
    expect((await cust.call(auth.POST, '/api/auth?action=register', 'POST', JSON.stringify({ email: 'fuzz-c@example.com', password: 'correct horse battery', name: 'Fuzz C', birth: BIRTH }))).status).toBe(201);
    expect((await other.call(auth.POST, '/api/auth?action=register', 'POST', JSON.stringify({ email: 'fuzz-admin2@example.com', password: 'correct horse battery', name: 'Fuzz O', birth: BIRTH }))).status).toBe(201);
    expect((await boss.call(auth.POST, '/api/auth?action=register', 'POST', JSON.stringify({ email: 'fuzz-admin@example.com', password: 'correct horse battery', name: 'Fuzz A', birth: BIRTH }))).status).toBe(201);
    const saved = await other.call(charts.POST, '/api/charts', 'POST', JSON.stringify({ name: 'Other’s chart', birth: BIRTH, settings: {}, summary: {} }));
    expect(saved.status).toBe(201);
    const otherChartId = (JSON.parse(saved.text) as { chart?: { id: string }; id?: string }).chart?.id ?? (JSON.parse(saved.text) as { id: string }).id;

    const valid: Record<string, Record<string, unknown>> = {
      register: { email: 'new@example.com', password: 'correct horse battery', name: 'New', birth: BIRTH },
      login: { email: 'fuzz-c@example.com', password: 'wrong wrong wrong' },
      password: { current: 'correct horse battery', next: 'another long password' },
      profile: { name: 'Fuzz C', birth: BIRTH },
      request: { note: 'Please fix my time' },
      chart: { name: 'Fuzz chart', birth: BIRTH, settings: { houseSystem: 'placidus' }, summary: {} },
      adminProfile: { name: 'Changed', birth: BIRTH },
      reset: { password: 'temporary password 1' },
      decline: { note: 'no' },
    };
    const calls: Array<() => Promise<{ status: number; text: string; what: string }>> = [];
    const who = () => pick(r, [anon, cust, boss]);
    const qid = () => (r() < 0.3 ? '' : `&id=${encodeURIComponent(pick(r, [...NASTY, otherChartId]))}`);
    const wrap = (what: string, p: Promise<{ status: number; text: string }>) => p.then((x) => ({ ...x, what }));
    for (let i = 0; i < N; i++) {
      for (const action of ['register', 'login', 'password', 'profile', 'request', 'logout', 'nonsense']) {
        const body = randomBody(r, valid[action] ?? {});
        calls.push(() => wrap(`auth ${action} ${body.slice(0, 120)}`, who().call(auth.POST, `/api/auth?action=${action}`, 'POST', body, r() < 0.1 ? 'text/plain' : 'application/json')));
      }
      for (const action of ['me', 'requests', pick(r, NASTY)]) {
        calls.push(() => wrap(`auth GET ${action}`, who().call(auth.GET, `/api/auth?action=${encodeURIComponent(action)}`, 'GET')));
      }
      for (const action of ['profile', 'grant', 'decline', 'lock', 'reset', pick(r, NASTY)]) {
        const body = randomBody(r, valid[action === 'profile' ? 'adminProfile' : action] ?? {});
        calls.push(() => wrap(`admin ${action} ${body.slice(0, 120)}`, who().call(admin.POST, `/api/admin?action=${encodeURIComponent(action)}${qid()}`, 'POST', body)));
      }
      calls.push(() => wrap('admin GET', who().call(admin.GET, `/api/admin?action=${pick(r, ['users', 'user', 'x'])}${qid()}`, 'GET')));
      calls.push(() => wrap('admin DELETE', who().call(admin.DELETE, `/api/admin?x=1${qid()}`, 'DELETE')));
      const cbody = randomBody(r, valid.chart!);
      calls.push(() => wrap(`charts POST ${cbody.slice(0, 120)}`, who().call(charts.POST, '/api/charts', 'POST', cbody)));
      calls.push(() => wrap('charts GET', who().call(charts.GET, `/api/charts?x=1${qid()}`, 'GET')));
      calls.push(() => wrap('charts DELETE', who().call(charts.DELETE, `/api/charts?x=1${qid()}`, 'DELETE')));
      calls.push(() => wrap('cities', anon.call(cities.GET, `/api/cities?q=${encodeURIComponent(pick(r, NASTY))}&limit=${encodeURIComponent(pick(r, NASTY))}&country=${encodeURIComponent(pick(r, ['IN', 'in', 'X', ...NASTY]))}`, 'GET')));
      calls.push(() => wrap('ephemeris', anon.call(ephemeris.GET, `/api/ephemeris?from=${encodeURIComponent(pick(r, NASTY))}&to=${encodeURIComponent(pick(r, NASTY))}`, 'GET')));
    }

    const server: string[] = [];
    const notJson: string[] = [];
    for (const call of calls) {
      const x = await call();
      if (x.status >= 500) server.push(`${x.status} ${x.what} → ${x.text.slice(0, 160)}`);
      try { JSON.parse(x.text); } catch { notJson.push(`${x.status} ${x.what}`); }
    }
    expect(server, `seed ${SEED}`).toEqual([]);
    expect(notJson, `seed ${SEED}`).toEqual([]);

    // Nothing above may have reached the other account's chart.
    const list = await other.call(charts.GET, '/api/charts', 'GET');
    expect(list.text).toContain(otherChartId);
  }, 600_000);
});
