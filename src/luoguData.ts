export type LuoguTag = {
	id: number;
	name: string;
	type: number;
};

export function parseLentilleContext(html: string): unknown {
	const scripts = /<script\b([^>]*)>([\s\S]*?)(?:<\/script\s*>|$)/gi;
	for (const match of html.matchAll(scripts)) {
		const attributes = match[1];
		if (!/\bid\s*=\s*(["'])lentille-context\1/i.test(attributes)) {
			continue;
		}
		try {
			return JSON.parse(match[2]);
		} catch {
			throw new Error('洛谷题目数据不完整或格式无效，可能是下载内容被截断。');
		}
	}
	throw new Error('洛谷页面未提供题目数据，内容可能被截断。请确认题号有效，并检查网络或登录/访问限制。');
}

export function parseTagCatalog(value: unknown): Map<number, LuoguTag> {
	if (!isRecord(value) || !Array.isArray(value.tags)) {
		throw new Error('洛谷返回的标签数据格式不受支持。');
	}
	const tags = new Map<number, LuoguTag>();
	for (const item of value.tags) {
		if (!isRecord(item) || !Number.isInteger(item.id) || !Number.isInteger(item.type) || typeof item.name !== 'string') {
			continue;
		}
		tags.set(item.id as number, { id: item.id as number, name: item.name, type: item.type as number });
	}
	if (tags.size === 0) {
		throw new Error('洛谷返回的标签列表为空。');
	}
	return tags;
}

export function resolveProblemTags(value: unknown, catalog: ReadonlyMap<number, LuoguTag>): {
	tags: LuoguTag[];
	complete: boolean;
} {
	if (!Array.isArray(value)) {
		return { tags: [], complete: true };
	}
	const ids = [...new Set(value.filter((id): id is number => Number.isInteger(id)))];
	let complete = true;
	const tags = ids.map(id => {
		const tag = catalog.get(id);
		if (tag) {
			return tag;
		}
		complete = false;
		return { id, name: `#${id}`, type: 6 };
	});
	return { tags, complete };
}

export function hasInteractiveTag(value: unknown): boolean {
	return Array.isArray(value) && value.some(id => id === 103);
}

export function extractSampleInteractor(content: Record<string, string>): string | undefined {
	const text = Object.values(content).join('\n');
	const marker = /(?:样例交互库(?:源代码|源码)|sample\s+interactor(?:\s+source\s+code)?)(?:\s*[:：])?/i.exec(text);
	if (!marker) {
		return undefined;
	}
	const afterMarker = text.slice(marker.index + marker[0].length);
	const code = /```(?:[ \t]*(?:cpp|c\+\+|c)?[ \t]*)\r?\n([\s\S]*?)```/i.exec(afterMarker)?.[1];
	const source = code?.replace(/^\uFEFF/, '').trim();
	return source || undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
