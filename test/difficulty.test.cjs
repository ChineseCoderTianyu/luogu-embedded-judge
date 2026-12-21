const test = require('node:test');
const assert = require('node:assert/strict');
const { getDifficultyName } = require('../out/difficulty.js');

test('maps Luogu difficulty IDs 1 through 8 to the correct Chinese levels', () => {
	assert.deepEqual(
		Array.from({ length: 8 }, (_, index) => getDifficultyName(index + 1, 'zh-CN')),
		['入门', '普及-', '普及', '普及+/提高-', '提高', '提高+/省选-', '省选/NOI-', 'NOI/NOI+/CTS']
	);
});

test('maps the same Luogu difficulty IDs for the English statement UI', () => {
	assert.deepEqual(
		Array.from({ length: 8 }, (_, index) => getDifficultyName(index + 1, 'en')),
		['Beginner', 'Basic-', 'Basic', 'Basic+ / Intermediate-', 'Intermediate', 'Intermediate+ / Advanced-', 'Advanced / NOI-', 'NOI / NOI+ / CTS']
	);
});

test('returns no mapped level for unknown or malformed difficulty values', () => {
	assert.equal(getDifficultyName(0, 'zh-CN'), undefined);
	assert.equal(getDifficultyName(9, 'zh-CN'), undefined);
	assert.equal(getDifficultyName(1.5, 'zh-CN'), undefined);
});
