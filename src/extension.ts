import * as vscode from 'vscode';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { normalizeFileNamePattern, problemIdFromRelativePath, renderProblemPath, type ProblemLetter } from './fileStructure';
import { extractSampleInteractor, hasInteractiveTag, parseLentilleContext, parseTagCatalog, resolveProblemTags, type LuoguTag } from './luoguData';
import { parseDefaultLanguage, resolveInitialLanguage, resolveProblemLanguages, type ProblemStatement } from './problemLanguage';
import { readPositiveLimits, sampleTimeoutMs } from './problemLimits';
import { decodeSourceBuffer } from './sourceEncoding';

type Locale = 'zh-CN' | 'en';
type Sample = { input: string; output: string };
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
	tags: LuoguTag[];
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
type WebviewCommand = {
	type?: string;
	locale?: string;
	sampleIndex?: number;
	text?: string;
};
type BuildTask = {
	command?: unknown;
	args?: unknown;
	options?: { cwd?: unknown };
	group?: { kind?: unknown; isDefault?: unknown };
	type?: unknown;
};
type CppProperties = {
	compilerPath?: unknown;
	compilerArgs?: unknown;
};
type BuildConfiguration = {
	command: string;
	args: string[];
	cwd: string;
};

const problemIdPattern = /^[PBTU]\d+$/;
const problemLetters: ProblemLetter[] = ['P', 'B', 'U', 'T'];
let tagCatalogPromise: Promise<Map<number, LuoguTag>> | undefined;

export function activate(context: vscode.ExtensionContext): void {
	context.subscriptions.push(
		vscode.commands.registerCommand('luogu.openProblem', () => reportErrors(openEmbeddedProblem(context.extensionUri))),
		vscode.commands.registerCommand('luogu.openInBrowser', () => reportErrors(openProblemInBrowser())),
		vscode.commands.registerCommand('luogu.submit', () => reportErrors(submitProblem())),
		vscode.commands.registerCommand('luogu.runSamples', () => reportErrors(runCurrentSamples()))
	);
}

export function deactivate(): void {}

async function reportErrors(task: Promise<void>): Promise<void> {
	try {
		await task;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		await vscode.window.showErrorMessage(`洛谷扩展 / Luogu extension: ${message}`);
	}
}

async function openEmbeddedProblem(extensionUri: vscode.Uri): Promise<void> {
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	const pid = (activeUri && await problemIdFromUri(activeUri)) || await getProblemId();
	if (!pid) {
		return;
	}

	const panel = vscode.window.createWebviewPanel(
		'luoguProblem',
		`洛谷 / Luogu ${pid}`,
		vscode.ViewColumn.Beside,
		{
			enableScripts: true,
			retainContextWhenHidden: true,
			localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'out')]
		}
	);
	panel.webview.html = getWebviewHtml(panel.webview, extensionUri);

	let activeLocale = 'zh-CN';
	let loadedProblem: Problem | undefined;
	const loadProblem = async (): Promise<void> => {
		const problem = await fetchProblem(pid);
		loadedProblem = problem;
		activeLocale = resolveInitialLanguage(problem.locales, problem.originalLocale, configuredDefaultLanguage());
		panel.title = `${problem.pid} ${problemStatement(problem, activeLocale).name}`;
		await panel.webview.postMessage({ type: 'problem', problem, locale: activeLocale });
	};

	panel.webview.onDidReceiveMessage(async (message: WebviewCommand) => {
		try {
			switch (message.type) {
				case 'setLocale': {
					const requested = message.locale;
					if (!loadedProblem || typeof requested !== 'string' || !loadedProblem.locales.includes(requested)) {
						throw new Error('请求的题面语言不可用。 / Requested statement language is unavailable.');
					}
					activeLocale = requested;
					panel.title = `${loadedProblem.pid} ${problemStatement(loadedProblem, activeLocale).name}`;
					break;
				}
				case 'openBrowser':
					await openProblemInBrowser(pid);
					break;
				case 'submit':
					await submitProblem(pid);
					break;
				case 'runSamples': {
					const results = await evaluateSamples(pid);
					await panel.webview.postMessage({ type: 'results', results });
					break;
				}
				case 'runSample': {
					const sampleIndex = message.sampleIndex;
					if (!Number.isInteger(sampleIndex) || sampleIndex === undefined || !loadedProblem?.samples[sampleIndex]) {
						throw new Error('请求的样例不存在。');
					}
					const results = await evaluateSamples(pid, sampleIndex);
					await panel.webview.postMessage({ type: 'results', results });
					break;
				}
				case 'copySampleText':
					if (typeof message.text !== 'string') {
						throw new Error('没有可复制的样例内容。');
					}
					await vscode.env.clipboard.writeText(message.text);
					break;
			}
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			await panel.webview.postMessage({ type: 'error', message: `评测错误 / Evaluation error: ${text}` });
		}
	}, undefined, []);

	await loadProblem();
}

async function openProblemInBrowser(pid?: string): Promise<void> {
	const id = pid ?? await getProblemId();
	if (!id) {
		return;
	}
	await vscode.env.openExternal(vscode.Uri.parse(problemUrl(id)));
}

async function submitProblem(pid?: string): Promise<void> {
	const id = pid ?? await getProblemId();
	if (!id) {
		return;
	}
	const { source } = await getSolution(id);
	await vscode.env.clipboard.writeText(source);
	await vscode.env.openExternal(vscode.Uri.parse(`${problemUrl(id)}#submit`));
	vscode.window.showInformationMessage(`已复制 ${id} 的代码，并打开提交页。 / Copied ${id}'s source code and opened its submit page.`);
}

async function runCurrentSamples(): Promise<void> {
	const pid = await getProblemId();
	if (!pid) {
		return;
	}
	const results = await evaluateSamples(pid);
	const passed = results.filter(result => result.passed).length;
	vscode.window.showInformationMessage(`${pid} 样例评测：${passed}/${results.length} 通过。 / Sample tests: ${passed}/${results.length} passed.`);
}

async function getProblemId(): Promise<string | undefined> {
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	const activeId = activeUri ? await problemIdFromUri(activeUri) : undefined;
	const input = await vscode.window.showInputBox({
		title: '洛谷题号 / Luogu Problem ID',
		prompt: activeId
			? `当前文件对应 ${activeId}，可直接确认或输入其他题号 / Current file matches ${activeId}; confirm or enter another ID`
			: '输入题号（例如 P1000、B2001、U669399 或 T771148） / Enter an ID (e.g. P1000, B2001, U669399, or T771148)',
		value: activeId,
		placeHolder: 'P1000',
		validateInput: value => problemIdPattern.test(value.trim().toUpperCase())
			? undefined
			: '题号必须以 P、B、U 或 T 开头，后接数字。 / ID must start with P, B, U, or T followed by digits.'
	});
	const id = input?.trim().toUpperCase();
	return id && problemIdPattern.test(id) ? id : undefined;
}

async function problemIdFromUri(uri: vscode.Uri): Promise<string | undefined> {
	const mode = vscode.workspace.getConfiguration('luogu').get<string>('file_structure', 'default');
	if (mode !== 'custom') {
		const match = uri.fsPath.match(/[\\/]Luogu[\\/](P|B|U|T)[\\/]\1\d+\.cpp$/i);
		return match?.[0].match(/([PBTU]\d+)\.cpp$/i)?.[1].toUpperCase();
	}

	for (const letter of problemLetters) {
		const folderSetting = getProblemFolderSetting(letter);
		const configuredFolder = (vscode.workspace.getConfiguration('luogu').get<string | null>(folderSetting) ?? '').trim();
		if (!configuredFolder) {
			continue;
		}
		const folderUri = resolveFolderUri(configuredFolder, vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath);
		if (!folderUri) {
			continue;
		}
		const relative = path.relative(folderUri.fsPath, uri.fsPath);
		if (!relative || !isPathInside(folderUri.fsPath, uri.fsPath)) {
			continue;
		}
		const pattern = vscode.workspace.getConfiguration('luogu').get<string>('file_structure_file_name', '%index%.cpp');
		const pid = problemIdFromRelativePath(relative, pattern, letter);
		if (pid) {
			return pid;
		}
	}
	return undefined;
}

function problemUrl(pid: string): string {
	return `https://www.luogu.com.cn/problem/${encodeURIComponent(pid)}`;
}

function configuredDefaultLanguage(): Locale {
	return parseDefaultLanguage(vscode.workspace.getConfiguration('luogu').get<unknown>('defaultLanguage'));
}

function problemStatement(problem: Problem, locale: string): ProblemStatement {
	return problem.statements[locale]
		?? problem.statements[problem.originalLocale]
		?? Object.values(problem.statements)[0]
		?? { name: problem.pid, content: {} };
}

async function getSolution(pid: string): Promise<{ source: string; filePath: string; directory: string; workspaceFolder?: string }> {
	const activeEditor = vscode.window.activeTextEditor;
	if (activeEditor && await problemIdFromUri(activeEditor.document.uri) === pid) {
		const source = activeEditor.document.isDirty
			? activeEditor.document.getText()
			: decodeSourceBuffer(await readFile(activeEditor.document.uri.fsPath), activeEditor.document.encoding).text;
		return {
			source,
			filePath: activeEditor.document.uri.fsPath,
			directory: path.dirname(activeEditor.document.uri.fsPath),
			workspaceFolder: vscode.workspace.getWorkspaceFolder(activeEditor.document.uri)?.uri.fsPath
		};
	}

	const file = await resolveSolutionUri(pid);
	if (file) {
		const document = await vscode.workspace.openTextDocument(file.uri);
		const source = document.isDirty
			? document.getText()
			: decodeSourceBuffer(await readFile(file.uri.fsPath), document.encoding).text;
		return {
			source,
			filePath: file.uri.fsPath,
			directory: path.dirname(file.uri.fsPath),
			workspaceFolder: file.workspaceFolder
		};
	}
	throw new Error(`找不到 ${pid} 对应的 C++ 源文件。请检查文件结构设置和文件名模板。`);
}

function getProblemFolderSetting(letter: ProblemLetter): string {
	return `file_structure_${letter.toLowerCase()}_folder`;
}

function resolveFolderUri(configuredFolder: string, workspaceFolder?: string): vscode.Uri | undefined {
	if (path.isAbsolute(configuredFolder)) {
		return vscode.Uri.file(path.resolve(configuredFolder));
	}
	return workspaceFolder ? vscode.Uri.file(path.resolve(workspaceFolder, configuredFolder)) : undefined;
}

async function resolveSolutionUri(pid: string): Promise<{ uri: vscode.Uri; workspaceFolder?: string } | undefined> {
	const mode = vscode.workspace.getConfiguration('luogu').get<string>('file_structure', 'default');
	const folders = vscode.workspace.workspaceFolders ?? [];
	if (mode !== 'custom') {
		for (const folder of folders) {
			const uri = vscode.Uri.joinPath(folder.uri, 'Luogu', pid[0], `${pid}.cpp`);
			try {
				await vscode.workspace.fs.stat(uri);
				return { uri, workspaceFolder: folder.uri.fsPath };
			} catch (error) {
				if (!isNodeError(error, 'ENOENT')) {
					throw error;
				}
			}
		}
		return undefined;
	}

	const config = vscode.workspace.getConfiguration('luogu');
	const pattern = normalizeFileNamePattern(config.get<string | null>('file_structure_file_name') ?? '%index%.cpp');
	const renderedPath = renderProblemPath(pattern, pid);
	const bases = new Map<string, { basePath: string; workspaceFolder?: string }>();
	for (const folder of folders) {
		const configuredFolder = (config.get<string | null>(getProblemFolderSetting(pid[0] as ProblemLetter)) ?? '').trim();
		if (!configuredFolder) {
			throw new Error(`请在设置 luogu.${getProblemFolderSetting(pid[0] as ProblemLetter)} 中配置 ${pid[0]} 题目文件夹。`);
		}
		const base = resolveFolderUri(configuredFolder, folder.uri.fsPath);
		if (base) {
			const basePath = path.resolve(base.fsPath);
			bases.set(basePath.toLowerCase(), { basePath, workspaceFolder: folder.uri.fsPath });
		}
	}
	if (bases.size === 0) {
		const configuredFolder = (config.get<string | null>(getProblemFolderSetting(pid[0] as ProblemLetter)) ?? '').trim();
		if (!configuredFolder) {
			throw new Error(`请在设置 luogu.${getProblemFolderSetting(pid[0] as ProblemLetter)} 中配置 ${pid[0]} 题目文件夹。`);
		}
		const base = resolveFolderUri(configuredFolder);
		if (base) {
			const basePath = path.resolve(base.fsPath);
			bases.set(basePath.toLowerCase(), { basePath });
		}
	}

	const matches: Array<{ uri: vscode.Uri; workspaceFolder?: string }> = [];
	for (const { basePath, workspaceFolder } of bases.values()) {
		const baseUri = vscode.Uri.file(basePath);
		if (renderedPath !== undefined) {
			const uri = vscode.Uri.file(path.resolve(basePath, renderedPath));
			if (!isPathInside(basePath, uri.fsPath)) {
				throw new Error('展开后的文件名结构超出配置文件夹。');
			}
			try {
				await vscode.workspace.fs.stat(uri);
				matches.push({ uri, workspaceFolder });
			} catch (error) {
				if (!isNodeError(error, 'ENOENT')) {
					throw error;
				}
			}
			continue;
		}

		let candidates: vscode.Uri[];
		try {
			candidates = await findCppFiles(baseUri);
		} catch (error) {
			if (isNodeError(error, 'ENOENT')) {
				continue;
			}
			throw error;
		}
		for (const uri of candidates) {
			const relative = path.relative(basePath, uri.fsPath);
			if (!isPathInside(basePath, uri.fsPath)) {
				continue;
			}
			if (problemIdFromRelativePath(relative, pattern, pid[0] as ProblemLetter) === pid) {
				matches.push({ uri, workspaceFolder });
			}
		}
	}

	if (matches.length <= 1) {
		return matches[0];
	}
	const selected = await vscode.window.showQuickPick(
		matches.map(match => ({ label: path.basename(match.uri.fsPath), description: match.uri.fsPath, match })),
		{ placeHolder: `找到多个 ${pid} 源文件，请选择一个` }
	);
	return selected?.match;
}

function isPathInside(parent: string, child: string): boolean {
	const relative = path.relative(parent, child);
	return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function findCppFiles(root: vscode.Uri): Promise<vscode.Uri[]> {
	const pending = [root];
	const files: vscode.Uri[] = [];
	while (pending.length > 0) {
		const directory = pending.pop();
		if (!directory) {
			continue;
		}
		for (const [name, type] of await vscode.workspace.fs.readDirectory(directory)) {
			const entry = vscode.Uri.joinPath(directory, name);
			if (type === vscode.FileType.Directory) {
				pending.push(entry);
			} else if (type === vscode.FileType.File && path.extname(name).toLowerCase() === '.cpp') {
				files.push(entry);
				if (files.length > 10000) {
					throw new Error(`自定义文件夹 ${root.fsPath} 中的 C++ 文件超过 10000 个，无法安全搜索。`);
				}
			}
		}
	}
	return files;
}

async function evaluateSamples(pid: string, selectedSampleIndex?: number): Promise<TestResult[]> {
	const problem = await fetchProblem(pid);
	if (problem.samples.length === 0) {
		throw new Error(`${pid} 没有可用的公开样例。`);
	}
	if (selectedSampleIndex !== undefined && (!Number.isInteger(selectedSampleIndex) || !problem.samples[selectedSampleIndex])) {
		throw new Error('请求的样例不存在。');
	}
	const solution = await getSolution(pid);
	const interactorSource = problem.interactive ? findSampleInteractor(problem) : undefined;
	if (problem.interactive && !interactorSource) {
		throw new Error(`${pid} 已标记为交互题，但题面中未找到“样例交互库源代码”代码块。`);
	}
	const build = await getBuildConfiguration(solution.filePath, solution.workspaceFolder, solution.directory);
	const compileTimeout = vscode.workspace.getConfiguration('luogu').get<number>('compileTimeout', 30000);
	const runTimeMultiplier = vscode.workspace.getConfiguration('luogu').get<number>('runTimeMultiplier', 2);
	let runTimeout: number;
	try {
		runTimeout = sampleTimeoutMs(problem.timeLimitMs, runTimeMultiplier);
	} catch (error) {
		throw new Error(`${pid}：${error instanceof Error ? error.message : String(error)}`);
	}
	const tempDir = await mkdtemp(path.join(os.tmpdir(), 'luogu-judge-'));

	try {
		const sourcePath = path.join(tempDir, path.basename(solution.filePath));
		const interactorPath = interactorSource ? path.join(tempDir, 'luogu-sample-interactor.cpp') : undefined;
		const defaultExecutable = path.join(tempDir, process.platform === 'win32' ? 'solution.exe' : 'solution');
		await writeFile(sourcePath, solution.source, 'utf8');
		if (interactorPath && interactorSource) {
			await writeFile(interactorPath, interactorSource, 'utf8');
		}
		const sourceArgumentIndex = build.args.findIndex(argument => argument === solution.filePath);
		const commandArgs = build.args.map(argument => argument === solution.filePath ? sourcePath : argument);
		if (interactorPath && sourceArgumentIndex >= 0) {
			commandArgs.splice(sourceArgumentIndex, 1, interactorPath, sourcePath);
		} else if (interactorPath) {
			commandArgs.push(interactorPath, sourcePath);
		} else if (!commandArgs.includes(sourcePath)) {
			commandArgs.push(sourcePath);
		}
		const outputOptionIndex = commandArgs.findIndex(argument => argument === '-o' || argument === '/Fe');
		const outputPath = outputOptionIndex >= 0
			? commandArgs[outputOptionIndex + 1]
			: defaultExecutable;
		if (!outputPath) {
			throw new Error('tasks.json 的编译参数缺少 -o 输出路径。');
		}
		if (outputOptionIndex < 0) {
			commandArgs.push('-o', outputPath);
		}
		commandArgs.push('-I', solution.directory);
		if (!path.isAbsolute(outputPath)) {
			commandArgs[outputOptionIndex >= 0 ? outputOptionIndex + 1 : commandArgs.length - 1] = path.resolve(build.cwd, outputPath);
		}
		await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(path.resolve(build.cwd, outputPath))));

		const compile = await runProcess(build.command, commandArgs, undefined, compileTimeout, build.cwd);
		if (compile.error) {
			throw new Error(`编译器启动失败：${compile.error}`);
		}
		if (compile.timedOut) {
			throw new Error(`编译超时（${compileTimeout} ms）。\n${compile.stderr}`);
		}
		if (compile.code !== 0) {
			throw new Error(`编译失败：\n${compile.stderr || compile.stdout}`);
		}

		const samplesToRun = selectedSampleIndex === undefined
			? problem.samples.map((sample, index) => ({ sample, index }))
			: [{ sample: problem.samples[selectedSampleIndex], index: selectedSampleIndex }];
		const results: TestResult[] = [];
		for (const { sample, index } of samplesToRun) {
			const run = await runProcess(path.resolve(build.cwd, outputPath), [], sample.input, runTimeout, solution.directory);
			const actual = run.stdout;
			const expected = sample.output;
			const passed = !run.error && !run.timedOut && run.code === 0 && normalizeOutput(actual) === normalizeOutput(expected);
			results.push({
				index: index + 1,
				passed,
				expected,
				actual,
				error: run.error ?? (run.timedOut ? `运行超时（${runTimeout} ms）` : run.code !== 0 ? run.stderr || `程序退出码：${run.code}` : '')
			});
		}
		return results;
	} finally {
		await rm(tempDir, { recursive: true, force: true });
	}
}

async function getBuildConfiguration(filePath: string, workspaceFolder: string | undefined, sourceDirectory: string): Promise<BuildConfiguration> {
	const root = workspaceFolder ?? sourceDirectory;
	const relativeFile = path.relative(root, filePath);
	const basename = path.basename(filePath, path.extname(filePath));
	const variables: Record<string, string> = {
		'${workspaceFolder}': root,
		'${workspaceFolderBasename}': path.basename(root),
		'${file}': filePath,
		'${relativeFile}': relativeFile,
		'${relativeFileDirname}': path.dirname(relativeFile),
		'${fileDirname}': sourceDirectory,
		'${fileBasename}': path.basename(filePath),
		'${fileBasenameNoExtension}': basename
	};
	const resolveVariables = (value: string): string => value.replace(/\$\{[^}]+\}/g, variable => variables[variable] ?? variable);
	const tasksPath = path.join(root, '.vscode', 'tasks.json');
	const configuredCompiler = (vscode.workspace.getConfiguration('luogu').get<string | null>('compilerPath') ?? '').trim();

	try {
		const parsed: unknown = JSON.parse(await readFile(tasksPath, 'utf8'));
		if (isRecord(parsed) && Array.isArray(parsed.tasks)) {
			const tasks = parsed.tasks.filter((task): task is BuildTask =>
				isRecord(task) && task.type === 'cppbuild' && typeof task.command === 'string' && Array.isArray(task.args)
			);
			const selected = tasks.find(task => task.group?.kind === 'build' && task.group.isDefault === true) ?? tasks[0];
			if (selected && typeof selected.command === 'string' && Array.isArray(selected.args)) {
				const cwd = typeof selected.options?.cwd === 'string'
					? path.resolve(root, resolveVariables(selected.options.cwd))
					: root;
				return {
					command: configuredCompiler || resolveVariables(selected.command),
					args: selected.args.filter((argument): argument is string => typeof argument === 'string').map(resolveVariables),
					cwd
				};
			}
		}
	} catch (error) {
		if (!isNodeError(error, 'ENOENT')) {
			if (error instanceof SyntaxError) {
				throw new Error(`无法解析 ${tasksPath}，请检查 tasks.json 格式。`);
			}
			throw error;
		}
	}

	const propertiesPath = path.join(root, '.vscode', 'c_cpp_properties.json');
	try {
		const parsed: unknown = JSON.parse(await readFile(propertiesPath, 'utf8'));
		if (isRecord(parsed) && Array.isArray(parsed.configurations)) {
			const configuration = parsed.configurations.find((item): item is CppProperties =>
				isRecord(item) && typeof item.compilerPath === 'string'
			);
			if (configuration && typeof configuration.compilerPath === 'string') {
				const compilerArgs = Array.isArray(configuration.compilerArgs)
					? configuration.compilerArgs.filter((argument): argument is string => typeof argument === 'string')
					: [];
				return {
					command: configuredCompiler || configuration.compilerPath,
					args: [...compilerArgs, '-I', sourceDirectory, filePath, '-o', path.join(sourceDirectory, `${basename}${process.platform === 'win32' ? '.exe' : ''}`)],
					cwd: sourceDirectory
				};
			}
		}
	} catch (error) {
		if (!isNodeError(error, 'ENOENT')) {
			if (error instanceof SyntaxError) {
				throw new Error(`无法解析 ${propertiesPath}，请检查 c_cpp_properties.json 格式。`);
			}
			throw error;
		}
	}

	return {
		command: configuredCompiler || 'g++',
		args: ['-std=c++14', '-O2', '-static', '-I', sourceDirectory, filePath, '-o', path.join(sourceDirectory, `${basename}${process.platform === 'win32' ? '.exe' : ''}`)],
		cwd: sourceDirectory
	};
}

function normalizeOutput(value: string): string {
	return value.replace(/\r\n/g, '\n').split('\n').map(line => line.trimEnd()).join('\n').replace(/\n+$/, '');
}

type ProcessResult = {
	code: number | null;
	stdout: string;
	stderr: string;
	timedOut: boolean;
	error?: string;
};

function runProcess(command: string, args: string[], input: string | undefined, timeoutMs: number, cwd?: string): Promise<ProcessResult> {
	return new Promise(resolve => {
		let stdout = '';
		let stderr = '';
		let timedOut = false;
		let spawnError: string | undefined;
		const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill();
		}, timeoutMs);

		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', chunk => { stdout = appendBounded(stdout, String(chunk)); });
		child.stderr.on('data', chunk => { stderr = appendBounded(stderr, String(chunk)); });
		child.on('error', error => { spawnError = error.message; });
		child.on('close', code => {
			clearTimeout(timer);
			resolve({ code, stdout, stderr, timedOut, error: spawnError });
		});
		child.stdin.on('error', () => undefined);
		child.stdin.end(input ?? '');
	});
}

function appendBounded(current: string, next: string): string {
	const combined = current + next;
	return combined.length <= 1_000_000 ? combined : combined.slice(0, 1_000_000);
}

function findSampleInteractor(problem: Problem): string | undefined {
	for (const locale of new Set([problem.originalLocale, ...problem.locales])) {
		const statement = problem.statements[locale];
		const source = statement ? extractSampleInteractor(statement.content) : undefined;
		if (source) {
			return source;
		}
	}
	return undefined;
}

async function fetchProblem(pid: string): Promise<Problem> {
	const response = await fetch(problemUrl(pid), {
		headers: { 'User-Agent': 'VSCode Luogu Embedded Judge' },
		signal: AbortSignal.timeout(20000)
	});
	if (!response.ok) {
		throw new Error(`洛谷返回 HTTP ${response.status}，无法读取 ${pid}。`);
	}
	const html = await response.text();
	const data = parseLentilleContext(html);
	let catalog = new Map<number, LuoguTag>();
	let tagMetadataComplete = true;
	let tagMetadataError: string | undefined;
	try {
		catalog = await getTagCatalog();
	} catch (error) {
		tagMetadataComplete = false;
		tagMetadataError = error instanceof Error ? error.message : String(error);
	}
	return toProblem(data, pid, catalog, tagMetadataComplete, tagMetadataError);
}

async function getTagCatalog(): Promise<Map<number, LuoguTag>> {
	if (!tagCatalogPromise) {
		tagCatalogPromise = (async () => {
			const response = await fetch('https://www.luogu.com.cn/_lfe/tags', {
				headers: { 'User-Agent': 'VSCode Luogu Embedded Judge' },
				signal: AbortSignal.timeout(20000)
			});
			if (!response.ok) {
				throw new Error(`洛谷标签接口返回 HTTP ${response.status}。`);
			}
			return parseTagCatalog(await response.json());
		})().catch(error => {
			tagCatalogPromise = undefined;
			throw error;
		});
	}
	return tagCatalogPromise;
}

function toProblem(
	value: unknown,
	requestedPid: string,
	catalog: ReadonlyMap<number, LuoguTag>,
	tagMetadataAvailable: boolean,
	tagMetadataError?: string
): Problem {
	if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.problem)) {
		throw new Error('洛谷返回的题目数据格式不受支持。');
	}
	const raw = value.data.problem;
	const resolvedTags = resolveProblemTags(raw.tags, catalog);
	const original = isRecord(raw.content) ? raw.content : isRecord(raw.contenu) ? raw.contenu : {};
	const { locales, originalLocale, statements } = resolveProblemLanguages(original, value.data.translations, requestedPid);
	const limits = isRecord(raw.limits) ? raw.limits : {};
	const timeLimitMs = readPositiveLimits(limits.time);
	const memoryLimitKb = readPositiveLimits(limits.memory);
	const samples: Sample[] = Array.isArray(raw.samples)
		? raw.samples.flatMap((sample: unknown) => {
			if (!Array.isArray(sample) || typeof sample[0] !== 'string' || typeof sample[1] !== 'string') {
				return [];
			}
			return [{ input: sample[0], output: sample[1] }];
		})
		: [];
	const bestRecord = isRecord(raw.bestRecord) ? raw.bestRecord : undefined;
	const historyScore = typeof bestRecord?.score === 'number'
		? bestRecord.score
		: typeof raw.score === 'number' ? raw.score : undefined;
	return {
		pid: typeof raw.pid === 'string' ? raw.pid : requestedPid,
		difficulty: typeof raw.difficulty === 'number' ? raw.difficulty : 0,
		timeLimitMs,
		memoryLimitKb,
		historyScore,
		totalSubmit: typeof raw.totalSubmit === 'number' ? raw.totalSubmit : 0,
		totalAccepted: typeof raw.totalAccepted === 'number' ? raw.totalAccepted : 0,
		provider: isRecord(raw.provider) && typeof raw.provider.name === 'string' ? raw.provider.name : '洛谷',
		locales,
		originalLocale,
		statements,
		samples,
		tags: resolvedTags.tags,
		tagMetadataComplete: tagMetadataAvailable && resolvedTags.complete,
		tagMetadataError,
		interactive: hasInteractiveTag(raw.tags)
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function isNodeError(error: unknown, code: string): boolean {
	return typeof error === 'object' && error !== null && 'code' in error
		&& (error.code === code || (code === 'ENOENT' && ['FileNotFound', 'EntryNotFound'].includes(String(error.code))));
}

function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
	const nonce = randomBytes(16).toString('base64');
	const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'out', 'webview.js'));
	const katexCssUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'out', 'katex', 'katex.min.css'));
	const csp = `default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; font-src ${webview.cspSource}; img-src ${webview.cspSource} https: data:;`;
	return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>洛谷题目 / Luogu Problem</title>
<link rel="stylesheet" href="${katexCssUri}">
<style>
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:0 20px 30px;max-width:1000px;margin:auto}
header{position:sticky;top:0;background:var(--vscode-editor-background);padding:14px 0;z-index:2;border-bottom:1px solid var(--vscode-panel-border)}
h1{margin:8px 0}.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px;margin-top:12px}
.problem-stat{min-width:0;display:flex;flex-direction:column;gap:2px;padding:7px 10px;border:1px solid var(--vscode-panel-border);border-radius:4px;background:var(--vscode-editor-background)}
.problem-stat-label{font-size:.82em;color:var(--vscode-descriptionForeground)}
.problem-stat-value{overflow-wrap:anywhere;font-weight:600}
button,select{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;border-radius:6px;padding:7px 12px;margin:6px 6px 0 0;cursor:pointer}
button:hover{background:var(--vscode-button-hoverBackground)}select{color:var(--vscode-foreground);background:var(--vscode-input-background)}
.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.toolbar button,.toolbar select{margin:0}
.tags-title{margin:12px 0 6px;font-size:.95em}.tag-list{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.tag-pill{display:inline-flex;align-items:center;border-radius:999px;padding:3px 9px;font-size:.82em;font-weight:600}
.tag-algorithm{background:#174ea6;color:#fff}.tag-associated{background:#dbeafe;color:#1e40af}
.tag-special{background:#ffedd5;color:#9a3412}.tag-other{background:#e5e7eb;color:#374151}
.algorithm-tags{flex-basis:100%;margin-top:3px}.algorithm-tags summary{width:max-content;cursor:pointer;color:var(--vscode-descriptionForeground);font-size:.85em}
.algorithm-tags .tag-list{margin-top:6px}.tag-warning{font-size:.82em;color:var(--vscode-descriptionForeground);margin:5px 0}
section{margin:22px 0}h2{font-size:1.15em;border-bottom:1px solid var(--vscode-panel-border);padding-bottom:6px}
.text{overflow-wrap:anywhere;line-height:1.6}.text img{display:block;max-width:100%;height:auto;object-fit:contain}.text table{max-width:100%;border-collapse:collapse}.text th,.text td{border:1px solid var(--vscode-panel-border);padding:5px 8px}
.text .katex-display{max-width:100%;overflow-x:auto;overflow-y:hidden;padding:4px 0}
.text pre,.text blockquote{border-left:3px solid var(--vscode-panel-border);padding:8px 12px;margin-left:0}
.text pre{background:var(--vscode-textCodeBlock-background);overflow:auto}.text code{font-family:var(--vscode-editor-font-family)}
.text a{color:var(--vscode-textLink-foreground)}.sample{border:1px solid var(--vscode-panel-border);padding:10px;margin:10px 0}
.sample-header{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:26px}
.sample-result{font-size:.9em;color:var(--vscode-descriptionForeground);text-align:right}
.sample-result.passed{color:var(--vscode-testing-iconPassed)}.sample-result.failed{color:var(--vscode-testing-iconFailed)}
.sample-actions{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--vscode-textCodeBlock-background);padding:10px;overflow:auto}
.status{color:var(--vscode-descriptionForeground)}.passed{color:var(--vscode-testing-iconPassed)}.failed{color:var(--vscode-testing-iconFailed)}
</style>
</head>
<body>
<header>
<div class="toolbar">
<select id="locale" aria-label="语言 / Language"></select>
<button id="open">在浏览器打开 / Open in Browser</button><button id="submit">提交（复制代码） / Submit (Copy Code)</button><button id="run">运行样例 / Run Samples</button>
</div>
<h1 id="title">正在加载题目… / Loading problem…</h1><div id="meta" class="meta"></div><div id="status" class="status"></div>
</header>
<main><div id="tags"></div><div id="statement"></div></main><section><h2 id="samplesTitle">样例 / Samples</h2><div id="samples"></div></section>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
