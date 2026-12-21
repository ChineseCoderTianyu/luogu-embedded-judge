const test = require('node:test');
const assert = require('node:assert/strict');
const {
	normalizeFileNamePattern,
	problemIdFromRelativePath,
	renderProblemPath
} = require('../out/fileStructure.js');

test('expands all problem ID tokens', () => {
	assert.equal(renderProblemPath('%index%.cpp', 'P1035'), 'P1035.cpp');
	assert.equal(renderProblemPath('%idx_letter%/%idx_num%.cpp', 'B2001'), 'B/2001.cpp');
	assert.equal(renderProblemPath('%idx_num%_%%_**.cpp', 'U669399'), '669399_%_*.cpp');
});

test('uses the wildcard token to find a problem ID in custom filenames', () => {
	assert.equal(
		problemIdFromRelativePath('submission_best_17832.cpp', 'submission_**sth**_%idx_num%.cpp', 'P'),
		'P17832'
	);
	assert.equal(
		problemIdFromRelativePath('archive/accepted/B2001.cpp', '**sth**/%index%.cpp', 'B'),
		'B2001'
	);
	assert.equal(problemIdFromRelativePath('P17832.cpp', '%index%.cpp', 'P'), 'P17832');
	assert.equal(problemIdFromRelativePath('B17832.cpp', '%index%.cpp', 'P'), undefined);
	assert.equal(problemIdFromRelativePath('17832.cpp', '%idx_num%.cpp', 'T'), 'T17832');
});

test('rejects unsafe or non-C++ file patterns', () => {
	assert.throws(() => normalizeFileNamePattern('../%index%.cpp'), /不能包含/);
	assert.throws(() => normalizeFileNamePattern('/%index%.cpp'), /相对路径/);
	assert.throws(() => normalizeFileNamePattern('%index%.py'), /以 .cpp 结尾/);
	assert.throws(() => normalizeFileNamePattern('solution.cpp'), /必须包含/);
	assert.throws(() => normalizeFileNamePattern('%%index%%.cpp'), /必须包含/);
	assert.throws(() => renderProblemPath('%unknown%.cpp', 'P1000'), /不支持的占位符/);
});
