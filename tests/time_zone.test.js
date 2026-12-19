import test from 'node:test';
import assert from 'node:assert/strict';
import {zoneLabel,rangeZoneLabel} from '../time-zone.js';

test('time zone labels follow the intended zone and season',()=>{
 const east='America/New_York';
 assert.equal(zoneLabel(east,new Date('2026-12-19')),'Eastern Standard Time');
 assert.equal(zoneLabel(east,new Date('2026-07-19')),'Eastern Daylight Time');
 assert.equal(zoneLabel('America/Los_Angeles',new Date('2026-12-19')),'Pacific Standard Time');
 assert.equal(rangeZoneLabel(east),'Eastern Time');
});
