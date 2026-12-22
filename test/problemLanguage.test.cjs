const test = require('node:test');
const assert = require('node:assert/strict');
const {
	parseDefaultLanguage,
	resolveInitialLanguage,
	resolveProblemLanguages
} = require('../out/problemLanguage.js');

test('collects every Luogu translation and falls back to the original for missing fields', () => {
	const content = {
		name: '超级玛丽游戏',
		background: '背景',
		description: '中文描述',
		formatI: '输入',
		formatO: '输出',
		hint: '提示',
		locale: 'zh-CN'
	};
	const translations = {
		en: { name: 'Super Mario Game', description: 'English description', formatI: 'Input', formatO: 'Output', hint: '', locale: 'en' },
		'zh-CN': content
	};
	const result = resolveProblemLanguages(content, translations, 'P1000');

	assert.deepEqual(result.locales, ['en', 'zh-CN']);
	assert.equal(result.originalLocale, 'zh-CN');
	assert.deepEqual(result.statements.en, {
		name: 'Super Mario Game',
		content: { background: '背景', description: 'English description', formatI: 'Input', formatO: 'Output' }
	});
	assert.deepEqual(result.statements['zh-CN'], {
		name: '超级玛丽游戏',
		content: { background: '背景', description: '中文描述', formatI: '输入', formatO: '输出', hint: '提示' }
	});
});

test('uses an English original as 原文 when a Chinese translation is provided', () => {
	const content = { name: 'Lexicography', description: 'English statement', locale: 'en' };
	const result = resolveProblemLanguages(content, {
		en: content,
		'zh-CN': { name: '词典序', description: '中文翻译', locale: 'zh-CN' }
	}, 'P12945');

	assert.equal(result.originalLocale, 'en');
	assert.deepEqual(result.locales, ['en', 'zh-CN']);
	assert.equal(result.statements.en.content.description, 'English statement');
	assert.equal(result.statements['zh-CN'].content.description, '中文翻译');
});

test('keeps the original statement when translations are absent or malformed', () => {
	const content = { name: '入门测试题目', description: '求两个整数的和。', locale: 'zh-CN' };
	const result = resolveProblemLanguages(content, { en: 'invalid' }, 'B2001');

	assert.deepEqual(result.locales, ['zh-CN']);
	assert.equal(result.originalLocale, 'zh-CN');
	assert.deepEqual(result.statements['zh-CN'], { name: '入门测试题目', content: { description: '求两个整数的和。' } });

	const fallback = resolveProblemLanguages({ description: '无 locale 的题面' }, undefined, 'P1001');
	assert.deepEqual(fallback.locales, ['zh-CN']);
	assert.equal(fallback.statements['zh-CN'].name, 'P1001');
});

test('only accepts zh-CN and en as the configured default language', () => {
	assert.equal(parseDefaultLanguage('zh-CN'), 'zh-CN');
	assert.equal(parseDefaultLanguage('en'), 'en');
	assert.equal(parseDefaultLanguage('ja'), 'zh-CN');
	assert.equal(parseDefaultLanguage(undefined), 'zh-CN');
});

test('resolves the initial language from the languages the problem actually provides', () => {
	assert.equal(resolveInitialLanguage(['en', 'zh-CN'], 'zh-CN', 'zh-CN'), 'zh-CN');
	assert.equal(resolveInitialLanguage(['en', 'zh-CN'], 'zh-CN', 'en'), 'en');
	assert.equal(resolveInitialLanguage(['zh-CN'], 'zh-CN', 'en'), 'zh-CN');
	assert.equal(resolveInitialLanguage(['en'], 'en', 'zh-CN'), 'en');
	assert.equal(resolveInitialLanguage([], 'zh-CN', 'en'), 'zh-CN');
});
