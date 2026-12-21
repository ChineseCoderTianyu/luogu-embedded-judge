export type SourceEncoding = 'utf-8' | 'gbk';

export type DecodedSource = {
	text: string;
	encoding: SourceEncoding;
};

export function decodeSourceBuffer(buffer: Uint8Array, preferredEncoding?: string): DecodedSource {
	const utf8 = decodeWithEncoding(buffer, 'utf-8');
	const gbk = decodeWithEncoding(buffer, 'gbk');
	const preferred = normalizeEncoding(preferredEncoding);

	if (preferred === 'gbk' && gbk !== undefined) {
		return { text: gbk, encoding: 'gbk' };
	}
	if (preferred === 'utf-8' && utf8 !== undefined) {
		return { text: utf8, encoding: 'utf-8' };
	}
	if (utf8 !== undefined) {
		return { text: utf8, encoding: 'utf-8' };
	}
	if (gbk !== undefined) {
		return { text: gbk, encoding: 'gbk' };
	}
	throw new Error('源码既不是有效的 UTF-8，也不是有效的 GBK 编码。');
}

function decodeWithEncoding(buffer: Uint8Array, encoding: SourceEncoding): string | undefined {
	try {
		return new TextDecoder(encoding, { fatal: true }).decode(buffer);
	} catch (error) {
		if (error instanceof TypeError || error instanceof RangeError) {
			return undefined;
		}
		throw error;
	}
}

function normalizeEncoding(encoding: string | undefined): SourceEncoding | undefined {
	const normalized = encoding?.toLowerCase().replace(/[-_]/g, '');
	if (normalized === 'gbk' || normalized === 'cp936' || normalized === 'windows936' || normalized === 'gb2312') {
		return 'gbk';
	}
	if (normalized === 'utf8' || normalized === 'utf8bom') {
		return 'utf-8';
	}
	return undefined;
}
