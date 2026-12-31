import assert from 'node:assert/strict';
import test from 'node:test';
import { getNextMonitorNumber } from './monitor-number.ts';

test('monitor number increments the largest matching company number', () => {
  const monitors = [
    { monitorNumber: 'SUB_MNT.009' },
    { monitorNumber: 'SUB_MNT.080' },
    { monitorNumber: 'CORP_MNT.120' },
    { monitorNumber: 'MON-DELL-999' }
  ];

  assert.equal(getNextMonitorNumber('SUB', monitors), 'SUB_MNT.081');
  assert.equal(getNextMonitorNumber('CORP', monitors), 'CORP_MNT.121');
});

test('monitor numbering starts at one and rejects invalid company codes', () => {
  assert.equal(getNextMonitorNumber('SUB', []), 'SUB_MNT.001');
  assert.equal(getNextMonitorNumber(undefined, []), '');
});
