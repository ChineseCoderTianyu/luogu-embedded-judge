export type ProblemLetter = 'P' | 'B' | 'U' | 'T';

type Capture = 'index' | 'number' | 'letter';

const letters: ProblemLetter[] = ['P', 'B', 'U', 'T'];
const namedTokens = ['%index%', '%idx_num%', '%idx_letter%'] as const;

export function normalizeFileNamePattern(pattern: string): string {
	const normalized = pattern.replace(/\\/g, '/');
	if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
		throw new Error('文件名结构必须是自定义文件夹内的相对路径。');
	}
	if (!normalized.toLowerCase().endsWith('.cpp')) {
		throw new Error('文件名结构必须以 .cpp 结尾。');
	}
	if (normalized.split('/').some(part => part === '..' || part === '')) {
		throw new Error('文件名结构不能包含空目录或 .. 路径片段。');
	}
	let hasProblemIdentifier = false;
	for (let index = 0; index < normalized.length;) {
		if (normalized.startsWith('**sth**', index)) {
			index += '**sth**'.length;
			continue;
		}
		const token = namedTokens.find(candidate => normalized.startsWith(candidate, index));
		if (token) {
			hasProblemIdentifier ||= token === '%index%' || token === '%idx_num%';
			index += token.length;
			continue;
		}
		if (normalized.startsWith('%%', index) || normalized.startsWith('**', index)) {
			index += 2;
			continue;
		}
		if (normalized[index] === '%') {
			throw new Error(`文件名结构包含不支持的占位符，位置 ${index + 1}。请用 %% 表示百分号。`);
		}
		index++;
	}
	if (!hasProblemIdentifier) {
		throw new Error('文件名结构必须包含 %index% 或 %idx_num%，以便根据题号定位代码文件。');
	}
	return normalized;
}

export function renderProblemPath(pattern: string, pid: string): string | undefined {
	const normalized = normalizeFileNamePattern(pattern);
	let output = '';
	let hasWildcard = false;

	for (let index = 0; index < normalized.length;) {
		if (normalized.startsWith('**sth**', index)) {
			hasWildcard = true;
			output += '*';
			index += '**sth**'.length;
			continue;
		}
		if (normalized.startsWith('%index%', index)) {
			output += pid;
			index += '%index%'.length;
			continue;
		}
		if (normalized.startsWith('%idx_num%', index)) {
			output += pid.slice(1);
			index += '%idx_num%'.length;
			continue;
		}
		if (normalized.startsWith('%idx_letter%', index)) {
			output += pid[0];
			index += '%idx_letter%'.length;
			continue;
		}
		if (normalized.startsWith('%%', index)) {
			output += '%';
			index += 2;
			continue;
		}
		if (normalized.startsWith('**', index)) {
			output += '*';
			index += 2;
			continue;
		}
		if (normalized[index] === '%') {
			throw new Error(`文件名结构包含不支持的占位符，位置 ${index + 1}。请用 %% 表示百分号。`);
		}
		output += normalized[index];
		index++;
	}

	const result = output;
	if (result.split(/[\\/]/).some(part => part === '..' || part === '')) {
		throw new Error('展开后的文件名结构不能包含空目录或 .. 路径片段。');
	}
	return hasWildcard ? undefined : result;
}

export function problemIdFromRelativePath(
	relativePath: string,
	pattern: string,
	folderLetter: ProblemLetter
): string | undefined {
	const normalized = normalizeFileNamePattern(pattern);
	let source = '^';
	const captures: Capture[] = [];

	for (let index = 0; index < normalized.length;) {
		if (normalized.startsWith('**sth**', index)) {
			source += '[\\s\\S]*?';
			index += '**sth**'.length;
			continue;
		}
		const token = namedTokens.find(candidate => normalized.startsWith(candidate, index));
		if (token) {
			if (token === '%index%') {
				source += '([PBTU]\\d+)';
				captures.push('index');
			} else if (token === '%idx_num%') {
				source += '(\\d+)';
				captures.push('number');
			} else {
				source += '([PBTU])';
				captures.push('letter');
			}
			index += token.length;
			continue;
		}
		if (normalized.startsWith('%%', index)) {
			source += '%';
			index += 2;
			continue;
		}
		if (normalized.startsWith('**', index)) {
			source += '\\*';
			index += 2;
			continue;
		}
		if (normalized[index] === '%') {
			throw new Error(`文件名结构包含不支持的占位符，位置 ${index + 1}。请用 %% 表示百分号。`);
		}
		source += escapeRegExp(normalized[index]);
		index++;
	}
	source += '$';

	const match = new RegExp(source, 'i').exec(relativePath.replace(/\\/g, '/'));
	if (!match) {
		return undefined;
	}

	let letter: string | undefined;
	let number: string | undefined;
	for (const [captureIndex, capture] of captures.entries()) {
		const value = match[captureIndex + 1];
		if (capture === 'index') {
			if (letter && letter !== value[0].toUpperCase() || number && number !== value.slice(1)) {
				return undefined;
			}
			letter = value[0].toUpperCase();
			number = value.slice(1);
		} else if (capture === 'letter') {
			const currentLetter = value.toUpperCase();
			if (letter && letter !== currentLetter) {
				return undefined;
			}
			letter = currentLetter;
		} else {
			if (number && number !== value) {
				return undefined;
			}
			number = value;
		}
	}

	if (!number || (letter ?? folderLetter) !== folderLetter || !letters.includes((letter ?? folderLetter) as ProblemLetter)) {
		return undefined;
	}
	return `${letter ?? folderLetter}${number}`;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
