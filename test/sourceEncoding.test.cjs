const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeSourceBuffer } = require('../out/sourceEncoding.js');

test('decodes UTF-8 source files', () => {
	const bytes = Buffer.from('int main() { // 中文\n}\n', 'utf8');
	assert.deepEqual(decodeSourceBuffer(bytes), {
		text: 'int main() { // 中文\n}\n',
		encoding: 'utf-8'
	});
});

test('falls back to GBK when the bytes are not valid UTF-8', () => {
	const expected = 'int main() { // 中文\n}\n';
	const bytes = Buffer.concat([
		Buffer.from('int main() { // ', 'ascii'),
		Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
		Buffer.from('\n}\n', 'ascii')
	]);
	const actual = decodeSourceBuffer(bytes);
	assert.equal(actual.encoding, 'gbk');
	assert.equal(actual.text, expected);
});

test('honors VS Code encoding metadata when both decodings are valid', () => {
	const bytes = Uint8Array.from([0xc2, 0xa1]);
	assert.equal(decodeSourceBuffer(bytes, 'gbk').encoding, 'gbk');
	assert.equal(decodeSourceBuffer(bytes, 'utf8').encoding, 'utf-8');
});

test('rejects source bytes invalid in both supported encodings', () => {
	assert.throws(() => decodeSourceBuffer(Uint8Array.from([0x81])), /既不是有效的 UTF-8，也不是有效的 GBK/);
});
