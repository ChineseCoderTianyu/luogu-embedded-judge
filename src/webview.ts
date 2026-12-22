import katex from 'katex';
import MarkdownIt from 'markdown-it';
import texmath from 'markdown-it-texmath';
import { getDifficultyName } from './difficulty';

type Locale = 'zh-CN' | 'en';
type Sample = { input: string; output: string };
type ProblemStatement = { name: string; content: Record<string, string> };
type Problem = {
	pid: string;
	difficulty: number;
	timeLimitMs: number[];
	memoryLimitKb: number[];
	historyScore?: number;
	totalSubmit: number;
	totalAccepted: number;
	provider: string;
	locales: string[];
	originalLocale: string;
	statements: Record<string, ProblemStatement>;
	samples: Sample[];
	tags: Array<{ id: number; name: string; type: number }>;
	tagMetadataComplete: boolean;
	tagMetadataError?: string;
	interactive: boolean;
};
type TestResult = {
	index: number;
	passed: boolean;
	expected: string;
	actual: string;
	error: string;
};
type Message =
	| { type: 'problem'; problem: Problem; locale: string }
	| { type: 'results'; results: TestResult[] }
	| { type: 'error'; message: string };
type VsCodeApi = { postMessage(message: unknown): void };

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const labels = {
	'zh-CN': {
		difficulty: '难度', timeLimit: '时间限制', memoryLimit: '空间限制', history: '历史分数', submits: '提交', accepted: '通过', source: '来源',
		tags: '标签', algorithms: '算法标签', tagMetadataWarning: '标签名称暂时无法获取，以下显示标签 ID。',
		background: '题目背景', description: '题目描述', formatI: '输入格式', formatO: '输出格式', hint: '说明/提示',
		samples: '样例', running: '正在编译并运行样例…', runningShort: '运行中…', failed: '失败', passed: '通过', sample: '样例',
		copyInput: '复制输入', copyOutput: '复制输出', runSample: '运行该样例',
		input: '输入', output: '输出', expected: '预期输出', noSamples: '题目暂未提供公开样例。', error: '错误', runError: '运行错误',
		open: '在浏览器打开', submit: '提交（复制代码）', run: '运行样例',
		language: '语言', empty: '（空）'
	},
	en: {
		difficulty: 'Difficulty', timeLimit: 'Time limit', memoryLimit: 'Memory limit', history: 'Best score', submits: 'Submissions', accepted: 'Accepted', source: 'Source',
		tags: 'Tags', algorithms: 'Algorithm tags', tagMetadataWarning: 'Tag names are unavailable; showing tag IDs.',
		background: 'Background', description: 'Description', formatI: 'Input', formatO: 'Output', hint: 'Hint',
		samples: 'Samples', running: 'Compiling and running samples…', runningShort: 'Running…', failed: 'Failed', passed: 'Passed', sample: 'Sample',
		copyInput: 'Copy input', copyOutput: 'Copy output', runSample: 'Run this sample',
		input: 'Input', output: 'Output', expected: 'Expected output', noSamples: 'No public samples are available.', error: 'Error', runError: 'Run error',
		open: 'Open in Browser', submit: 'Submit (Copy Code)', run: 'Run Samples',
		language: 'Language', empty: '(empty)'
	}
} satisfies Record<Locale, Record<string, string>>;
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true })
	.use(texmath, {
		engine: katex,
		delimiters: ['dollars', 'brackets', 'beg_end'],
		katexOptions: { throwOnError: false, strict: 'ignore' }
	});

const localeNames: Record<string, string> = {
	'zh-CN': '简体中文',
	'zh-Hant': '繁體中文',
	en: 'English',
	ja: '日本語'
};
let locale: Locale = 'zh-CN';
let activeLocale = 'zh-CN';
let currentProblem: Problem | undefined;

function chromeLocale(localeCode: string): Locale {
	return localeCode.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

function localeOptionLabel(localeCode: string, originalLocale: string): string {
	const name = localeNames[localeCode] ?? localeCode;
	return localeCode === originalLocale ? `${name}（原文）` : name;
}

function updateChromeLabels(): void {
	const text = labels[locale];
	document.getElementById('open')!.textContent = text.open;
	document.getElementById('submit')!.textContent = text.submit;
	document.getElementById('run')!.textContent = text.run;
	document.getElementById('locale')!.setAttribute('aria-label', text.language);
}

const byId = (id: string): HTMLElement => {
	const element = document.getElementById(id);
	if (!element) {
		throw new Error(`Missing webview element: ${id}`);
	}
	return element;
};
const make = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	text?: string,
	className?: string
): HTMLElementTagNameMap[K] => {
	const element = document.createElement(tag);
	if (text !== undefined) {
		element.textContent = text;
	}
	if (className) {
		element.className = className;
	}
	return element;
};

function formatTimeLimit(milliseconds: number): string {
	return milliseconds % 1000 === 0
		? `${milliseconds / 1000} s`
		: `${milliseconds} ms`;
}

function formatMemoryLimit(kilobytes: number): string {
	const megabytes = kilobytes / 1024;
	return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
}

byId('locale').addEventListener('change', event => {
	const selectedLocale = (event.currentTarget as HTMLSelectElement).value;
	if (!currentProblem || !currentProblem.locales.includes(selectedLocale)) {
		(byId('locale') as HTMLSelectElement).value = activeLocale;
		return;
	}
	renderProblem(currentProblem, selectedLocale);
	vscode.postMessage({ type: 'setLocale', locale: selectedLocale });
});
byId('open').addEventListener('click', () => vscode.postMessage({ type: 'openBrowser' }));
byId('submit').addEventListener('click', () => vscode.postMessage({ type: 'submit' }));
byId('run').addEventListener('click', () => {
	byId('status').textContent = labels[locale].running;
	document.querySelectorAll<HTMLElement>('.sample-result').forEach(result => {
		result.textContent = labels[locale].runningShort;
		result.className = 'sample-result';
	});
	document.querySelectorAll('.sample-result-details').forEach(details => details.remove());
	vscode.postMessage({ type: 'runSamples' });
});

function renderMarkdown(target: HTMLElement, source: string): void {
	target.innerHTML = markdown.render(source);
	target.querySelectorAll<HTMLAnchorElement>('a').forEach(link => {
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
	});
	target.querySelectorAll<HTMLImageElement>('img').forEach(image => {
		image.referrerPolicy = 'no-referrer';
	});
}

function renderProblem(problem: Problem, requestedLocale: string): void {
	currentProblem = problem;
	const statementLocale = problem.locales.includes(requestedLocale)
		? requestedLocale
		: problem.locales.includes(problem.originalLocale)
			? problem.originalLocale
			: problem.locales[0] ?? problem.originalLocale;
	activeLocale = statementLocale;
	locale = chromeLocale(statementLocale);
	const localizedStatement = problem.statements[statementLocale]
		?? Object.values(problem.statements)[0]
		?? { name: problem.pid, content: {} };
	const text = labels[locale];
	updateChromeLabels();
	const localeSelect = byId('locale') as HTMLSelectElement;
	localeSelect.replaceChildren(...problem.locales.map(code => {
		const option = document.createElement('option');
		option.value = code;
		option.textContent = localeOptionLabel(code, problem.originalLocale);
		option.selected = code === statementLocale;
		return option;
	}));
	localeSelect.value = statementLocale;
	byId('title').textContent = `${problem.pid} ${localizedStatement.name}`;
	byId('samplesTitle').textContent = text.samples;
	const stats: Array<[string, string]> = [
		[text.difficulty, getDifficultyName(problem.difficulty, locale) ?? String(problem.difficulty)]
	];
	const timeLimits = Array.isArray(problem.timeLimitMs)
		? problem.timeLimitMs.filter(limit => Number.isFinite(limit) && limit > 0)
		: [];
	const memoryLimits = Array.isArray(problem.memoryLimitKb)
		? problem.memoryLimitKb.filter(limit => Number.isFinite(limit) && limit > 0)
		: [];
	if (timeLimits.length) {
		stats.push([text.timeLimit, timeLimits.map(formatTimeLimit).join(' / ')]);
	}
	if (memoryLimits.length) {
		stats.push([text.memoryLimit, memoryLimits.map(formatMemoryLimit).join(' / ')]);
	}
	if (problem.historyScore !== undefined) {
		stats.push([text.history, String(problem.historyScore)]);
	}
	stats.push(
		[text.submits, problem.totalSubmit.toLocaleString()],
		[text.accepted, problem.totalAccepted.toLocaleString()],
		[text.source, problem.provider]
	);
	byId('meta').replaceChildren(...stats.map(([label, value]) => {
		const item = make('div', undefined, 'problem-stat');
		item.append(make('span', label, 'problem-stat-label'), make('strong', value, 'problem-stat-value'));
		return item;
	}));
	const tagsElement = byId('tags');
	tagsElement.replaceChildren();
	if (problem.tags.length > 0) {
		tagsElement.append(make('h2', text.tags, 'tags-title'));
		const tagList = make('div', undefined, 'tag-list');
		const tagClass = (type: number): string => type === 2
			? 'tag-pill tag-algorithm'
			: type === 5 ? 'tag-pill tag-special'
				: [1, 3, 4].includes(type) ? 'tag-pill tag-associated' : 'tag-pill tag-other';
		const appendTags = (target: HTMLElement, tags: Problem['tags']): void => {
			for (const tag of tags) {
				target.append(make('span', tag.name, tagClass(tag.type)));
			}
		};
		const algorithmTags = problem.tags.filter(tag => tag.type === 2);
		appendTags(tagList, problem.tags.filter(tag => tag.type !== 2));
		if (algorithmTags.length > 0) {
			const algorithmGroup = make('details', undefined, 'algorithm-tags');
			algorithmGroup.append(make('summary', `${text.algorithms} (${algorithmTags.length})`));
			const algorithmList = make('div', undefined, 'tag-list');
			appendTags(algorithmList, algorithmTags);
			algorithmGroup.append(algorithmList);
			tagList.append(algorithmGroup);
		}
		tagsElement.append(tagList);
		if (!problem.tagMetadataComplete) {
			const details = problem.tagMetadataError ? ` (${problem.tagMetadataError})` : '';
			tagsElement.append(make('p', `${text.tagMetadataWarning}${details}`, 'tag-warning'));
		}
	}

	const statement = byId('statement');
	statement.replaceChildren();
	for (const [key, title] of [
		['background', text.background],
		['description', text.description],
		['formatI', text.formatI],
		['formatO', text.formatO],
		['hint', text.hint]
	] as const) {
		const content = localizedStatement.content[key];
		if (content) {
			const section = make('section');
			const body = make('div', undefined, 'text');
			section.append(make('h2', title), body);
			renderMarkdown(body, content);
			statement.append(section);
		}
	}

	const samples = byId('samples');
	samples.replaceChildren();
	if (!problem.samples.length) {
		samples.append(make('p', text.noSamples));
	}
	problem.samples.forEach((sample, index) => {
		const block = make('div', undefined, 'sample');
		block.dataset.sampleIndex = String(index);
		const header = make('div', undefined, 'sample-header');
		header.append(
			make('strong', `${text.sample} ${index + 1}`),
			make('span', '', 'sample-result')
		);
		const actions = make('div', undefined, 'sample-actions');
		const copyInput = make('button', text.copyInput);
		copyInput.addEventListener('click', () => vscode.postMessage({ type: 'copySampleText', text: sample.input }));
		const copyOutput = make('button', text.copyOutput);
		copyOutput.addEventListener('click', () => vscode.postMessage({ type: 'copySampleText', text: sample.output }));
		const runSample = make('button', text.runSample);
		runSample.addEventListener('click', () => {
			byId('status').textContent = text.running;
			byId('status').className = 'status';
			const result = block.querySelector<HTMLElement>('.sample-result');
			if (result) {
				result.textContent = text.runningShort;
				result.className = 'sample-result';
			}
			block.querySelector('.sample-result-details')?.remove();
			vscode.postMessage({ type: 'runSample', sampleIndex: index });
		});
		actions.append(copyInput, copyOutput, runSample);
		block.append(
			header,
			actions,
			make('h3', text.input),
			make('pre', sample.input || text.empty),
			make('h3', text.output),
			make('pre', sample.output)
		);
		samples.append(block);
	});
	byId('status').textContent = '';
	byId('status').className = 'status';
}

function renderResults(results: TestResult[]): void {
	results.forEach(result => {
		const sample = document.querySelector<HTMLElement>(`.sample[data-sample-index="${result.index - 1}"]`);
		if (!sample) {
			return;
		}
		const badge = sample.querySelector<HTMLElement>('.sample-result');
		if (badge) {
			badge.textContent = result.passed ? labels[locale].passed : labels[locale].failed;
			badge.className = `sample-result ${result.passed ? 'passed' : 'failed'}`;
		}
		sample.querySelector('.sample-result-details')?.remove();
		const details = make('div', undefined, 'sample-result-details');
		if (result.error) {
			details.append(make('pre', result.error));
		}
		if (!result.passed) {
			details.append(
				make('h4', labels[locale].output),
				make('pre', result.actual),
				make('h4', labels[locale].expected),
				make('pre', result.expected)
			);
		}
		if (details.childElementCount > 0) {
			sample.append(details);
		}
	});
	byId('status').textContent = '';
}

window.addEventListener('message', event => {
	const message = event.data as Message;
	if (message.type === 'problem') {
		renderProblem(message.problem, message.locale);
	} else if (message.type === 'results') {
		renderResults(message.results);
	} else if (message.type === 'error') {
		byId('status').textContent = `${labels[locale].error}: ${message.message}`;
		byId('status').className = 'status failed';
		document.querySelectorAll<HTMLElement>('.sample-result').forEach(result => {
			if (result.textContent === labels[locale].runningShort) {
				result.textContent = labels[locale].runError;
				result.className = 'sample-result failed';
			}
		});
	}
});
