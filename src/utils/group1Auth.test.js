import test from 'node:test';
import assert from 'node:assert/strict';
import { VN_PHONE_REGEX } from './formRules.js';
import { isAuthEndpoint } from './authSession.js';

test('Nhóm 1: VN_PHONE_REGEX đồng bộ với BE (chỉ 10 số đầu 03/05/07/08/09)', () => {
  assert.equal(VN_PHONE_REGEX.test('0912345678'), true);
  assert.equal(VN_PHONE_REGEX.test('0351234567'), true);
  assert.equal(VN_PHONE_REGEX.test('01234567890'), false);
  assert.equal(VN_PHONE_REGEX.test('0241234567'), false);
});

test('Nhóm 1: isAuthEndpoint nhận diện đủ các auth endpoint', () => {
  assert.equal(isAuthEndpoint('/api/auth/logout'), true);
  assert.equal(isAuthEndpoint('/api/auth/forgot-password'), true);
  assert.equal(isAuthEndpoint('/api/auth/reset-password'), true);
  assert.equal(isAuthEndpoint('/api/auth/appeal'), true);
});
