import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getHourlySearchRegions,
  INDIAN_STATES_AND_UTS,
  REGIONS_PER_HOURLY_SEARCH,
} from './indiaRegions';

test('hourly rotation covers three regions per run and every region in twelve hours', () => {
  const firstHour = Date.UTC(2026, 0, 1, 0);
  const hoursPerCycle = INDIAN_STATES_AND_UTS.length / REGIONS_PER_HOURLY_SEARCH;
  const scheduledBatches = Array.from(
    { length: hoursPerCycle },
    (_, hour) => getHourlySearchRegions(new Date(firstHour + hour * 60 * 60 * 1000))
  );

  assert.ok(scheduledBatches.every((regions) => regions.length === REGIONS_PER_HOURLY_SEARCH));
  assert.equal(new Set(scheduledBatches.flat()).size, INDIAN_STATES_AND_UTS.length);
  assert.deepEqual(
    getHourlySearchRegions(new Date(firstHour + hoursPerCycle * 60 * 60 * 1000)),
    scheduledBatches[0]
  );
});
