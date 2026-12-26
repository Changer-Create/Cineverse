import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({window:{}});
vm.runInContext(readFileSync('home-plan-full-list-v1.js','utf8'),context);
const {visibleEntries}=context.window.CineverseHomePlan;
test('home preview prioritizes upcoming dates and keeps the complete schedule available',()=>{
  const dates=['02','12','18','15','10','09','11','19','01'];
  const entries=dates.map(day=>({plan:{plannedDate:'2026-09-'+day,status:day==='10'?'completed':day==='12'?'deferred':'planned'}}));
  const original=structuredClone(entries);
  const read=expanded=>visibleEntries(entries,'2026-09-09',expanded);
  const days=expanded=>Array.from(read(expanded).rows,x=>x.plan.plannedDate.slice(8));
  assert.equal(read(false).total,9);
  assert.deepEqual(days(false),['09','11','15','18','19']);
  assert.deepEqual(days(true),['01','02','09','10','11','12','15','18','19']);
  assert.deepEqual(entries,original);
  assert.equal(visibleEntries([], '2026-09-09',false).total,0);
});
