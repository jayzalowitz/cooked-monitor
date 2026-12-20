// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../docs/js/model.js';

const data = JSON.parse(fs.readFileSync(new URL('../docs/data/occupations.json', import.meta.url)));
const { occupations, domains } = data;
const bySoc = Object.fromEntries(occupations.map(o => [o.soc, o]));
const P = M.DEFAULT_PARAMS;

test('dataset covers the BLS spine', () => {
  assert.ok(occupations.length > 800, 'expected 800+ detailed occupations');
  const total = occupations.reduce((s, o) => s + o.emp, 0);
  assert.ok(total > 150000 && total < 175000, `total employment ${total}K`);
  for (const o of occupations) {
    assert.ok(domains[o.dom], `unknown domain ${o.dom} for ${o.soc}`);
    for (const k of ['x', 'phys', 'hp']) assert.ok(o[k] >= 0 && o[k] <= 1, `${o.soc}.${k}=${o[k]}`);
  }
});

test('shares stay within [0, 1] and never decrease over time', () => {
  for (const o of occupations) {
    const dom = domains[o.dom];
    let prev = -1;
    for (let t = 2020; t <= 2080; t += 1) {
      const v = M.realisedShare(o, dom, t, P);
      assert.ok(v >= 0 && v <= 1 + 1e-9, `${o.soc} ${t} ${v}`);
      assert.ok(v >= prev - 1e-9, `${o.soc} not monotone at ${t}`);
      prev = v;
    }
  }
});

test('realised automation lags technical feasibility', () => {
  const o = bySoc['15-1252'];
  const dom = domains[o.dom];
  for (const t of [2027, 2030, 2035]) {
    assert.ok(M.realisedShare(o, dom, t, P) <= M.techShare(o, dom, t, P) + 1e-9);
  }
});

test('earlier AGI never makes a job cook later', () => {
  for (const soc of ['15-1252', '23-1011', '29-1141', '47-2181', '53-3032', '43-4051']) {
    const o = bySoc[soc];
    const fast = M.analyse(o, domains, { ...P, agiYear: 2028 }).fullyCooked ?? Infinity;
    const slow = M.analyse(o, domains, { ...P, agiYear: 2050 }).fullyCooked ?? Infinity;
    assert.ok(fast <= slow, `${soc}: fast ${fast} > slow ${slow}`);
  }
});

test('slower adoption never makes a job cook earlier', () => {
  const o = bySoc['13-2011'];
  const a = M.analyse(o, domains, { ...P, adoption: 0.5 }).wellDone;
  const b = M.analyse(o, domains, { ...P, adoption: 1.75 }).wellDone;
  assert.ok(a <= b);
});

test('human-premium floor: clergy and athletes never fully cook', () => {
  assert.equal(M.analyse(bySoc['21-2011'], domains, P).fullyCooked, null);
  assert.equal(M.analyse(bySoc['27-2021'], domains, P).fullyCooked, null);
});

test('sanity ordering: desk jobs are more exposed today than roofers', () => {
  const t = soc => M.analyse(bySoc[soc], domains, P).techNow;
  assert.ok(t('43-4051') > t('47-2181'));
  assert.ok(t('15-1252') > t('35-9021'));
});

test('US-wide realised automation today is small but nonzero', () => {
  const v = M.weightedRealised(occupations, domains, M.NOW, P);
  assert.ok(v > 0.005 && v < 0.1, `realised today ${v}`);
});

test('tiers are ordered and cover [0,1]', () => {
  assert.equal(M.tierOf(0).key, 'raw');
  assert.equal(M.tierOf(0.99).key, 'burnt');
  for (let i = 1; i < M.TIERS.length; i++) assert.ok(M.TIERS[i].min > M.TIERS[i - 1].min);
});

test('national curve is smooth (no year-by-year staircase)', () => {
  for (const agiYear of [2027, 2030, 2047]) {
    const p = { ...P, agiYear };
    const v = [];
    for (let t = 2027; t <= 2045; t += 0.25) v.push(M.weightedRealised(occupations, domains, t, p));
    const slope = v.slice(1).map((x, i) => (x - v[i]) * 4);
    const jumps = slope.slice(1).map((s, i) => Math.abs(s - slope[i]));
    assert.ok(Math.max(...jumps) < 0.06, `AGI ${agiYear}: slope jumps by ${Math.max(...jumps).toFixed(3)}/yr`);
  }
});
