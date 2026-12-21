const test = require('node:test');
const assert = require('node:assert/strict');
const {
	extractSampleInteractor,
	hasInteractiveTag,
	parseLentilleContext,
	parseTagCatalog,
	resolveProblemTags
} = require('../out/luoguData.js');

test('reads the complete lentille context regardless of script attribute order', () => {
	const html = '<html><script type="application/json" id="lentille-context">{"data":{"problem":{"pid":"P1947"}}}</script></html>';
	assert.deepEqual(parseLentilleContext(html), { data: { problem: { pid: 'P1947' } } });
});

test('reports truncated problem HTML instead of silently accepting partial data', () => {
	assert.throws(
		() => parseLentilleContext('<script id="lentille-context" type="application/json">{"data":{"problem":'),
		/不完整或格式无效/
	);
	assert.throws(
		() => parseLentilleContext('<html><body>partial page'),
		/内容可能被截断/
	);
});

test('resolves problem tag names and reports missing tag metadata', () => {
	const catalog = parseTagCatalog({
		tags: [
			{ id: 45, name: '二分', type: 2 },
			{ id: 103, name: '交互题', type: 5 }
		]
	});
	assert.deepEqual(resolveProblemTags([45, 103], catalog), {
		tags: [{ id: 45, name: '二分', type: 2 }, { id: 103, name: '交互题', type: 5 }],
		complete: true
	});
	assert.deepEqual(resolveProblemTags([45, 999], catalog), {
		tags: [{ id: 45, name: '二分', type: 2 }, { id: 999, name: '#999', type: 6 }],
		complete: false
	});
});

test('detects the interactive tag independently of label metadata', () => {
	assert.equal(hasInteractiveTag([45, 103]), true);
	assert.equal(hasInteractiveTag([45, 107]), false);
});

test('extracts the sample interactor code after its Luogu hint marker', () => {
	const code = 'int main() { return 0; }';
	assert.equal(
		extractSampleInteractor({ hint: `样例交互库源代码：\n\`\`\`cpp\n${code}\n\`\`\`` }),
		code
	);
	assert.equal(extractSampleInteractor({ hint: '这里没有样例交互库。' }), undefined);
});
