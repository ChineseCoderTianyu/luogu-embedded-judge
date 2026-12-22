# Luogu Embedded Judge / 洛谷嵌入评测

## 免责声明 / Disclaimer

- **登录限制**：本扩展不支持登录洛谷，仅以未登录身份读取公开题面。部分设置了访问权限的个人/团队题目（例如部分 U、T 开头的题目）可能无法打开。 / This extension does not support logging in to Luogu and only reads public problems anonymously. Some access-restricted personal or team problems (for example some U/T problems) may not open.
- **图标与商用限制**：扩展的快捷图标为洛谷图标，相关权利归洛谷所有；严禁将本扩展或相关素材用于商业化用途。 / The shortcut icon is the Luogu icon, whose rights belong to Luogu; any commercial use of this extension or its assets is strictly prohibited.
- **本地运行安全**：本地样例评测**无沙箱**，也不会确认文件安全性。请仅运行你信任的程序，相关风险由使用者自行承担。 / Local sample evaluation runs **without a sandbox** and does not verify file safety. Only run programs you trust; you assume all related risks.

This VS Code extension opens a Luogu problem in an embedded panel, displays its statement and samples, and runs the public samples against the matching C++ file in `Luogu/{P,B,U,T}/{problem-id}.cpp`.

## Commands / 命令

- **洛谷：打开嵌入题面 / Luogu: Open Embedded Problem** — opens the problem for the active Luogu source file, or prompts for a problem ID.
- **洛谷：在浏览器打开题目 / Luogu: Open Problem in Browser** — opens its Luogu page in the default browser.
- **洛谷：复制代码并打开提交页 / Luogu: Copy Code and Open Submit Page** — reads the matching source as UTF-8 or GBK using VS Code's encoding metadata and validated decoding, copies the decoded text, and opens the page at `#submit`.
- **洛谷：运行样例评测 / Luogu: Run Sample Tests** — compiles the matching C++ file and compares its output with the public samples.

The source layout defaults to `Luogu/{P,B,U,T}/{problem-id}.cpp`. Set `luogu.file_structure` to `custom` to configure `luogu.file_structure_p_folder`, `luogu.file_structure_b_folder`, `luogu.file_structure_u_folder`, `luogu.file_structure_t_folder`, and `luogu.file_structure_file_name`. Folder paths may be workspace-relative or absolute; the filename pattern is relative to that folder, must end in `.cpp`, and may include subdirectories. Patterns support `%index%` (full ID), `%idx_num%` (digits), `%idx_letter%` (leading letter), `**sth**` (arbitrary text), `%%` (literal percent), and `**` (literal asterisk). Patterns must include `%index%` or `%idx_num%`.

The embedded view renders Markdown and LaTeX locally, loads HTTPS-hosted statement images, and reads every statement language Luogu publishes for the problem (the original plus translations such as English). The language dropdown in the toolbar lists only the languages available for the current problem and marks the original with `（原文）`; switching it updates both the statement (problem name and content) and the extension UI labels. `luogu.defaultLanguage` sets the language used when a problem is opened and accepts only `zh-CN` (Simplified Chinese, the default) or `en` (English). When the problem does not provide the configured language, the extension falls back to the original or another available statement. The view also displays Luogu tags with algorithm tags collapsed by default; algorithm, source/region/year, and special-problem tags use distinct colors. Each sample has buttons to copy its input/output or run that sample alone. The editor title bar shows the configured problem-opening icon for default Luogu paths and for C++ files when custom layout is selected.

Problem metadata is displayed as responsive cards; duplicate official time and memory limits are collapsed, and long values, tables, images, and display equations are constrained to the webview width.

Evaluation is local and only uses public samples; it does not submit code to Luogu. For interactive problems (tag ID `103`), the extension extracts the sample interactor C++ code from the statement's “样例交互库源代码” section and compiles it together with the matched solution source, then runs the sample input through the interactor's entry point and compares its output with the sample output. For compilation, the extension uses the default C++ build task from `.vscode/tasks.json` (its compiler, arguments, output path, and working directory), and falls back to `.vscode/c_cpp_properties.json` when no C++ build task exists. `luogu.compilerPath` can override the configured compiler executable. If neither a C++ build task nor `c_cpp_properties.json` is available, the extension uses `g++ -std=c++14 -O2 -static` and places the executable beside the source. The problem's official time and memory limits are shown in the embedded view. Each sample's runtime timeout is `luogu.runTimeMultiplier × the official time limit` (default multiplier: `2`). The program runs with the source file directory as its working directory. It runs directly on your machine, not in a sandbox, so only run code you trust. Configure `luogu.compileTimeout` and `luogu.runTimeMultiplier` in VS Code settings if needed.

## Development

Run `npm install`, then `npm run compile`. Open this folder in VS Code and press F5 to launch the Extension Development Host.

---

## 中文说明

这是一个 VS Code 扩展，可在内嵌面板中查看洛谷题面、样例、时空限制，并对公开样例进行本地评测。

### 命令

- **洛谷：打开嵌入题面 / Luogu: Open Embedded Problem** — 打开当前洛谷源文件对应题目，或手动输入题号。
- **洛谷：在浏览器打开题目 / Luogu: Open Problem in Browser** — 在默认浏览器中打开题目。
- **洛谷：复制代码并打开提交页 / Luogu: Copy Code and Open Submit Page** — 结合 VS Code 文档编码校验 UTF-8/GBK 后复制源码，并打开题目提交页。
- **洛谷：运行样例评测 / Luogu: Run Sample Tests** — 编译对应 C++ 源文件并运行公开样例。

### 文件结构

默认使用 `Luogu/{P,B,U,T}/{题号}.cpp`。将 `luogu.file_structure` 设为 `custom`，可配置 P/B/U/T 四种题目文件夹及 `luogu.file_structure_file_name` 文件名模板。文件夹支持工作区相对路径或绝对路径；模板相对于题目文件夹，必须以 `.cpp` 结尾，并包含 `%index%` 或 `%idx_num%`。支持 `%idx_letter%`、`**sth**`、`%%` 和 `**` 转义。

### 题面与样例

题面支持 Markdown、LaTeX 和 HTTPS 图片。扩展会读取洛谷为每道题提供的多语言题面（原文及翻译）；工具栏的语言下拉框只列出当前题目实际支持的语言，并在原文语言后标注“（原文）”。切换语言时会同时切换题目名称、题面内容以及扩展界面文字（含难度名称、按钮和提示）。默认打开语言由 `luogu.defaultLanguage` 设置控制，仅允许 `zh-CN`（简体中文，默认值）或 `en`（English）；若题目没有提供所设置的默认语言，则自动回退到原文或其他可用题面语言。每个样例均可复制输入、复制输出或单独运行；评测结果显示在对应样例卡片中。题目时空限制会显示为响应式信息卡片，重复的限制值会合并。

洛谷难度按 1–8 映射为：入门、普及-、普及、普及+/提高-、提高、提高+/省选-、省选/NOI-、NOI/NOI+/CTS。

提交辅助会结合 VS Code 文档编码并校验 UTF-8、GBK 两种解码；未保存的编辑内容直接使用编辑器中的文本，避免按错误编码复制成乱码。

题目标签也会显示在题面上：算法标签默认折叠并使用深蓝色，来源/区域/年份标签使用浅蓝色，特殊题目标签使用橙色。交互题由洛谷标签 ID `103` 识别；运行样例时，扩展会提取题目“样例交互库源代码”代码块，将交互库和当前题目源码一并编译，然后把样例输入交给交互库的入口程序运行并比较输出。

### 编译与运行

扩展优先使用 `.vscode/tasks.json` 中默认的 C++ 构建任务；不存在时读取 `.vscode/c_cpp_properties.json`。两者都不存在时使用 `g++ -std=c++14 -O2 -static`，并将可执行文件放在源文件同目录。样例运行时限为 `luogu.runTimeMultiplier × 题目官方时限`，默认倍率为 `2`。

本地评测不会向洛谷提交代码，程序也不是在沙箱中运行；请只运行可信的代码。可在 VS Code 设置中调整 `luogu.compileTimeout` 和 `luogu.runTimeMultiplier`。

### 开发

运行 `npm install` 和 `npm run compile`，然后在 VS Code 中打开本扩展文件夹并按 F5 启动扩展开发宿主。
