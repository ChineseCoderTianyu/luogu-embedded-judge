const test = require('node:test');
const assert = require('node:assert/strict');
const { readPositiveLimits, sampleTimeoutMs } = require('../out/problemLimits.js');

test('reads valid official limits and ignores malformed values', () => {
	assert.deepEqual(readPositiveLimits([1000, null, 0, '2048', 2500, 1000, -1, 2500]), [1000, 2500]);
	assert.deepEqual(readPositiveLimits(512), [512]);
	assert.deepEqual(readPositiveLimits(undefined), []);
});

test('multiplies the strictest official time limit by the configured factor', () => {
	assert.equal(sampleTimeoutMs([1000], 2), 2000);
	assert.equal(sampleTimeoutMs([2500, 1000], 1.5), 1500);
	assert.equal(sampleTimeoutMs([1], 0.1), 1);
});

test('rejects invalid limits, multipliers, and timer overflows', () => {
	assert.throws(() => sampleTimeoutMs([], 2), /没有提供有效的时间限制/);
	assert.throws(() => sampleTimeoutMs([1000], 0), /大于 0/);
	assert.throws(() => sampleTimeoutMs([1000], Number.NaN), /大于 0/);
	assert.throws(() => sampleTimeoutMs([2_147_483_648], 1), /超出系统定时器/);
});
