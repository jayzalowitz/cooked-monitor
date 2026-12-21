// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../docs/js/search.js';
import * as T from '../docs/js/tracker.js';

const { occupations } = JSON.parse(fs.readFileSync(new URL('../docs/data/occupations.json', import.meta.url)));
const { titles } = JSON.parse(fs.readFileSync(new URL('../docs/data/titles.json', import.meta.url)));
const { industries } = JSON.parse(fs.readFileSync(new URL('../docs/data/tracker.json', import.meta.url)));
const index = S.buildIndex(occupations, titles, industries, soc => T.industryOf(soc, industries));
const top = q => S.search(index, q).jobs[0]?.soc;

test('every alias and title points at a real occupation', () => {
  const socs = new Set(occupations.map(o => o.soc));
  for (const soc of Object.keys(titles)) assert.ok(socs.has(soc), soc);
});

test('everyday names find the right job', () => {
  const cases = {
    lawyer: '23-1011', attorney: '23-1011', rn: '29-1141', 'i am a nurse': '29-1141',
    'uber driver': '53-3054', doordash: '43-5021', 'software engineer': '15-1252', swe: '15-1252',
    'prompt engineer': '15-1252', barista: '35-3023', cpa: '13-2011', 'my job is accountant': '13-2011',
    realtor: '41-9022', 'amazon warehouse': '53-7062', 'line cook': '35-2014', ceo: '11-1011',
    consultant: '13-1111', vet: '29-1131', cop: '33-3051', paralegal: '23-2011',
  };
  for (const [q, soc] of Object.entries(cases)) assert.equal(top(q), soc, `"${q}" -> ${top(q)}`);
});

test('typos still match', () => {
  assert.equal(top('atorney'), '23-1011');
  assert.equal(top('electrcian'), '47-2111');
  assert.equal(top('dental hygenist'), '29-1292');
});

test('typo matching does not swamp exact words', () => {
  const socs = S.search(index, 'lawyer').jobs.map(j => j.soc);
  assert.ok(!socs.includes('53-7062'), '"lawyer" should not match "Tie Layer"');
});

test('industry words offer the industry', () => {
  const ind = q => S.search(index, q).industries.map(d => d.key);
  assert.deepEqual(ind('banking'), ['finance']);
  assert.ok(ind('law').includes('legal'));
  assert.deepEqual(ind('hospital'), ['healthcare']);
  assert.deepEqual(ind('warehouse'), ['logistics']);
});

test('search is fast', () => {
  const t0 = performance.now();
  for (const q of ['nurse', 'sofware enginer', 'amazon warehouse driver', 'a', 'stay at home parent']) S.search(index, q);
  assert.ok(performance.now() - t0 < 200);
});
