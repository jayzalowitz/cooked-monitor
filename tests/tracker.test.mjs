// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../docs/js/model.js';
import * as T from '../docs/js/tracker.js';

const data = JSON.parse(fs.readFileSync(new URL('../docs/data/occupations.json', import.meta.url)));
const live = JSON.parse(fs.readFileSync(new URL('../docs/data/tracker.json', import.meta.url)));
const { occupations, domains } = data;
const P = M.DEFAULT_PARAMS;
const industries = live.industries;

const fixture = {
  industries,
  benchmarks: [{
    id: 'law-test', name: 'Law test', industry: 'legal', unit: 'fraction', work_sample: true,
    human_baseline: 0.8, occupations: [],
    series: [{ date: '2025-01', score: 0.4 }, { date: '2026-06', score: 0.72 }],
  }],
  signals: [
    { date: '2026-03', industry: 'legal', type: 'adoption', title: 'Big firm rollout', effect: { param: 'lag_add', value: -1 } },
    { date: '2026-04', industry: 'transportation', domain: 'trucking', type: 'deployment', title: 'Driverless trucks', effect: { param: 'robot_y50_add', value: -1.5 } },
  ],
};

test('every occupation maps to exactly one industry', () => {
  for (const o of occupations) assert.ok(T.industryOf(o.soc, industries), `${o.soc} has no industry`);
});

test('parity uses best result so far and the human baseline', () => {
  const b = fixture.benchmarks[0];
  assert.equal(T.parity(b, 2025.5), 0.5);            // 0.4 / 0.8
  assert.ok(Math.abs(T.parity(b) - 0.9) < 1e-9);    // 0.72 / 0.8
  assert.equal(T.parity(b, 2024), null);
});

test('evidence is applied only as of its date', () => {
  const before = T.adjustmentsAsOf(fixture, occupations, 2024.5);
  const after = T.adjustmentsAsOf(fixture, occupations, Infinity);
  assert.equal(before.occ.get('23-1011').auto, null);
  assert.equal(before.occ.get('23-1011').lagAdd, 0);
  assert.ok(Math.abs(after.occ.get('23-1011').auto - T.AUTO_AT_PARITY * 0.9) < 1e-9);
  assert.equal(after.occ.get('23-1011').lagAdd, -1);
  assert.equal(after.occ.get('15-1252').lagAdd, 0, 'legal signal must not leak into software');
  assert.equal(after.dom.get('trucking'), -1.5);
});

test('strong legal evidence pulls lawyers earlier, not later', () => {
  const adj = T.adjustmentsAsOf(fixture, occupations, Infinity);
  const { occs, doms } = T.applyAdjustments(occupations, domains, adj);
  const base = M.analyse(occupations.find(o => o.soc === '23-1011'), domains, P);
  const now = M.analyse(occs.find(o => o.soc === '23-1011'), doms, P);
  assert.ok(now.fullyCooked <= base.fullyCooked, `${now.fullyCooked} > ${base.fullyCooked}`);
});

test('cumulative effects are capped', () => {
  const many = { ...fixture, benchmarks: [], signals: Array.from({ length: 20 }, (_, i) => ({ date: '2026-01', industry: 'legal', type: 'adoption', title: `s${i}`, effect: { param: 'lag_add', value: -1 } })) };
  const adj = T.adjustmentsAsOf(many, occupations, Infinity);
  assert.equal(adj.occ.get('23-1011').lagAdd, -T.CAPS.lag_add);
});

test('projection history starts with a baseline point', () => {
  const h = T.projectionHistory(fixture, occupations, domains, 'legal', P);
  assert.ok(h.points[0].baseline);
  assert.ok(h.points.length >= 3);
});

test('live tracker data produces valid adjustments', () => {
  const adj = T.adjustmentsAsOf(live, occupations, Infinity);
  for (const [soc, a] of adj.occ) {
    if (a.auto != null) assert.ok(a.auto >= T.AUTO_MIN && a.auto <= T.AUTO_AT_PARITY, `${soc} auto ${a.auto}`);
    assert.ok(Math.abs(a.eAdd) <= T.CAPS.exposure_add + 1e-9);
    assert.ok(Math.abs(a.lagAdd) <= T.CAPS.lag_add + 1e-9);
  }
});

test('domain-tagged signals only touch that domain within the industry', () => {
  const t = { industries, benchmarks: [], signals: [{ date: '2025-02', industry: 'transportation', domain: 'rail_marine', type: 'regulation', title: 'port deal', effect: { param: 'lag_add', value: 0.4 } }] };
  const adj = T.adjustmentsAsOf(t, occupations, Infinity);
  assert.equal(adj.occ.get('53-3032').lagAdd, 0, 'truck drivers untouched');
  const marine = occupations.find(o => o.dom === 'rail_marine' && T.industryOf(o.soc, industries) === 'transportation');
  assert.equal(adj.occ.get(marine.soc).lagAdd, 0.4);
});

test('benchmarks pool across an industry; direct ones count double', () => {
  const t = { industries, signals: [], benchmarks: [
    { id: 'a', name: 'A', industry: 'finance', unit: 'fraction', work_sample: true, occupations: ['13-2011'], series: [{ date: '2026-01', score: 1 }] },
    { id: 'b', name: 'B', industry: 'finance', unit: 'fraction', work_sample: true, occupations: ['13-2051'], series: [{ date: '2026-01', score: 0.4 }] },
  ] };
  const adj = T.adjustmentsAsOf(t, occupations, Infinity);
  const near = (x, y) => Math.abs(x - y) < 1e-9;
  assert.ok(near(adj.occ.get('13-2011').auto, 0.9 * (2 * 1 + 0.4) / 3));
  assert.ok(near(adj.occ.get('13-2051').auto, 0.9 * (1 + 2 * 0.4) / 3));
  const other = occupations.find(o => T.industryOf(o.soc, industries) === 'finance' && !['13-2011', '13-2051'].includes(o.soc));
  assert.ok(near(adj.occ.get(other.soc).auto, 0.9 * 0.7));
  assert.equal(adj.occ.get('23-1011').auto, null, 'other industries untouched');
});
