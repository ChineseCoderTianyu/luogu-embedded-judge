const fs = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');

async function build() {
	const root = __dirname;
	const output = path.join(root, 'out');
	const katex = path.join(root, 'node_modules', 'katex', 'dist');
	const katexOutput = path.join(output, 'katex');

	await esbuild.build({
		entryPoints: [path.join(root, 'src', 'webview.ts')],
		bundle: true,
		minify: true,
		platform: 'browser',
		format: 'iife',
		target: ['es2022'],
		outfile: path.join(output, 'webview.js')
	});
	await fs.mkdir(katexOutput, { recursive: true });
	await fs.copyFile(path.join(katex, 'katex.min.css'), path.join(katexOutput, 'katex.min.css'));
	await fs.cp(path.join(katex, 'fonts'), path.join(katexOutput, 'fonts'), { recursive: true });
}

build().catch(error => {
	console.error(error);
	process.exitCode = 1;
});
