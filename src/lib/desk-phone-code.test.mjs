import assert from 'node:assert/strict';
import test from 'node:test';
import { getNextDeskPhoneCode } from './desk-phone-code.ts';

test('desk phone codes increment independently by company', () => {
  const deskPhones = [
    { deviceCode: 'SUB-DP.8' },
    { deviceCode: 'SUB-DP.12' },
    { deviceCode: 'CORP-DP.4' },
    { deviceCode: 'CORP-GRP.99' }
  ];

  assert.equal(getNextDeskPhoneCode('SUB', deskPhones), 'SUB-DP.13');
  assert.equal(getNextDeskPhoneCode('CORP', deskPhones), 'CORP-DP.5');
});

test('desk phone numbering starts at one and rejects invalid company codes', () => {
  assert.equal(getNextDeskPhoneCode('SUB', []), 'SUB-DP.1');
  assert.equal(getNextDeskPhoneCode(undefined, []), '');
});
