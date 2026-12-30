# Resume Atelier · 简历工坊

Write a resume in Markdown, preview it on A4 or US Letter as you edit, and export it to PDF with Obsidian’s native dialog.

[Install in Obsidian](https://community.obsidian.md/plugins/resume-atelier) · [Quick start](#quick-start) · [Markdown format](#markdown-format) · [简体中文](#简体中文)

**Applying for a specific role?** [CareerOS](https://github.com/chick26/career-os#install) is an optional set of skills for Codex and Claude Code. Compare your experience with a job description and draft a tailored resume in English or Chinese. [See the same project on a QA resume and an operations resume](https://github.com/chick26/career-os#one-project-two-resumes).

![Resume Atelier workbench with an A4 resume preview and layout controls](docs/images/workbench.png)

## Highlights

- **Plain Markdown, no lock-in.** Your resume stays a normal Markdown note. Theme, spacing, paper size, and section rules are stored in note properties, keeping your text clean and portable.
- **Live page preview & side-by-side editing.** See A4 or US Letter page boundaries as you write. On a saved resume, double-click page text to jump straight to that line or click **Edit text** to write beside the preview.
- **Tailor one draft for different roles.** Switch between 5 built-in themes (or add custom CSS themes that only affect the resume page), drag to reorder sections, display a skill list as tags, or temporarily hide sections without deleting them.
- **Native Obsidian PDF export.** Exports selectable text and clickable links through Obsidian’s built-in PDF dialog, with paper size, 100% scale, and zero extra margins pre-filled for you.

## Installation

Requires Obsidian desktop **1.7.2** or later. The interface automatically follows Obsidian’s language (English and Simplified Chinese).

### From Obsidian Community Plugins (recommended)

1. Open **Settings → Community plugins → Browse**.
2. Search for **Resume Atelier**, click **Install**, and then **Enable**.
3. You can also open the plugin page directly: [Resume Atelier on Obsidian Community](https://community.obsidian.md/plugins/resume-atelier).

<details>
<summary>Manual installation (from GitHub Releases)</summary>

1. Download and unzip `resume-atelier-*.zip` from the **Assets** section on [GitHub Releases](https://github.com/chick26/resume-atelier/releases/latest).
2. Inside your vault, create `.obsidian/plugins/resume-atelier/` and put `main.js`, `manifest.json`, and `styles.css` directly in that folder (`.obsidian` may be hidden in your file manager).
3. Restart or reload Obsidian, then enable **Resume Atelier** in **Settings → Community plugins**.

</details>

## Quick start

### 1. Start with a sample or your own Markdown

- **Start from scratch.** Right-click a folder in the file explorer or Notebook Navigator and choose **New resume**. Replace the sample text with your own. You can also open Resume Atelier from the left ribbon or run **Open workbench** from the command palette. The empty workbench offers **Create sample resume** and a note picker. If you were writing a note, you can preview it directly.
- **Try your own note.** Right-click a Markdown file and choose **Preview in Resume Atelier…**. Try a theme, drag the margins, or export a PDF. Your original note stays unchanged during preview. Double-clicking text in preview shows how to start editing.
- **Open a CareerOS draft.** In the file explorer, right-click the role’s `application.md` and choose **Open linked resume in Resume Atelier** to lay out the draft for that job.
- **Keep the layout.** Choose **Save as resume** under **Layout** to save the page settings in the same note. **Save and edit** also opens the text editor beside the page. To return to a saved resume, right-click it and choose **Open in Resume Atelier**.

### 2. Write in the note or the workbench

- **In Obsidian**, Live Preview and Reading view show section dividers, date placement and skill tags using your theme’s colors and text size. Click an entry or tag in Live Preview to edit its Markdown. Sections hidden on paper stay visible in the note.
- **In the workbench**, double-click text in a saved resume or click **Edit text**. Use `⌘B` / `Ctrl+B` for bold, `Enter` to continue lists and `Tab` / `Shift+Tab` to indent. On protected resumes, **Copy and edit** creates an editable draft.
- **Adjust the page.** Choose a theme, spacing and paper size. Open **Customize** to add a photo or adjust color, margins and typography. Use **Sections & pages** to reorder sections, turn skill lists into tags or hide a section from the PDF. If the page overflows slightly, try **Fit to one page**.
- **Move a section to page 2.** In **Sections & pages**, click **Add page** and drag **Projects** into the new page, or just click its name. You can also drop it directly on **Add page**. Only that section and its contents move. Drag it back to remove the empty page, or use **Undo last action** to restore the original order. Changes save automatically.

### 3. Export and choose how the note looks

- Click **Export PDF** to use the current workbench preview. Check the page size, portrait orientation, 100% scale, no filename title and no extra margins in the native export dialog. When exporting from the note’s own `•••` menu, use a saved resume and choose the same settings.
- Uncheck **Show resume layout in note** at the bottom of **Layout** to restore the note’s usual appearance. The page and PDF keep their formatting. You can also run **Toggle resume layout in note** from the note’s command palette.
- Existing resumes show their layout by default. Saving respects any previous choice to turn it off. After the first toggle, you can also use the matching checkbox in the note’s properties. If you hide properties, the workbench and command still work.

## Markdown format

Resume Atelier formats standard Markdown headings and lists automatically:

```markdown
# Alex Morgan

> Product Designer · Hong Kong · alex@example.com

## Experience

### Senior Product Designer · Example Studio | 2022 – Present

- Redesigned a support workspace used by three teams.
- Built reusable components and usage documentation.

## Skills

- Interaction design
- Prototyping
```

- **Entry headings (`###`):** Keep spaces around `·` and `|` (`### Role · Company | Dates`) so themes can separate the role, organization, and dates.
- **Profile photo:** Click **Customize → Add photo** (or **Photo** in the editor toolbar) to insert an image from your vault, then click the photo on the page to change its ratio and corners.
- **Page breaks.** The top bar shows page usage and the estimated page count. Manage breaks in **Sections & pages** on the right. Click the page number next to a manual break to locate it, or choose **Merge with previous** to remove it. To keep sections in order, click **Edit text**, place the cursor at the start of a heading or paragraph, then choose **Sections & pages → Break at cursor**. Use Ctrl+Z (⌘Z on Mac) in **Text** to undo. Moving a section also changes its Markdown order. Each new page break is a separate `---` line with a blank line on either side.
- **Full examples:** [English · US Letter timeline](examples/sample-resume.en.md) · [中文 · A4 单栏](examples/sample-resume.zh.md)

## Advanced options

- **Read-only folders:** In **Settings → Resume Atelier → Advanced**, list folders whose resumes should open read-only so master copies stay untouched. Click **Copy and edit** whenever you want to spin off an editable draft.
- **Custom CSS themes:** Click the gear icon next to **Theme** to create, duplicate, import, or export CSS themes. Theme CSS is scoped to the resume page and will not alter Obsidian’s interface.

---

## 简体中文

**简历工坊（Resume Atelier）** 让你在 Obsidian 里写 Markdown 简历，边写边看 A4 或 US Letter 的分页效果，排好版后用原生对话框导出 PDF。

[社区插件页](https://community.obsidian.md/plugins/resume-atelier) · [安装方式](#安装方式) · [三步上手](#三步上手) · [Markdown 写作格式](#markdown-写作格式)

**想针对岗位改简历？** 可以给 Codex 或 Claude Code 选装 [CareerOS 求职 Skills](https://github.com/chick26/career-os#安装)，用已有经历对照职位要求，写出中文或英文定制稿。[看看同一段经历投测试岗和运营岗怎么写](https://github.com/chick26/career-os#同一段经历两份简历)。

### 核心功能

- **纯 Markdown 正文，无格式锁定。** 简历始终是普通 Markdown 笔记，主题、纸张、页边距和栏目设置保存在笔记属性中，随时可迁移、可备份。
- **实时纸面预览与并排编辑。** 边写边看 A4 / US Letter 分页效果。已保存的简历可双击纸面正文跳到对应源码行，或点「编辑内容」并排编辑。
- **一份经历，快速适配不同岗位。** 内置 5 套主题（也支持仅作用于纸面的自定义 CSS 主题），可拖动调整栏目顺序、把技能列表显示为标签，或临时隐藏用不到的栏目。
- **Obsidian 原生 PDF 导出。** 导出的 PDF 文字可复制、链接可点击；从工作台点导出会自动填好纸张、100% 缩放和无附加边距。

### 安装方式

需要 Obsidian 桌面版 **1.7.2** 或更新版本。插件界面会自动跟随 Obsidian 语言（简体中文 / 英文）。

#### 通过 Obsidian 第三方插件市场安装（推荐）

1. 打开「设置 → 第三方插件 → 浏览」。
2. 搜索 **Resume Atelier**，点击「安装」并「启用」。
3. 也可以直接打开[社区插件目录页](https://community.obsidian.md/plugins/resume-atelier)。

<details>
<summary>手动安装（从 GitHub Releases 下载）</summary>

1. 在 [GitHub Releases](https://github.com/chick26/resume-atelier/releases/latest) 的 **Assets** 区下载 `resume-atelier-*.zip` 并解压。
2. 在 Obsidian 库内创建 `.obsidian/plugins/resume-atelier/`，把 `main.js`、`manifest.json` 和 `styles.css` 直接放进去（`.obsidian` 可能是隐藏目录）。
3. 重启或刷新 Obsidian，在「设置 → 第三方插件」启用 **Resume Atelier**。

</details>

### 三步上手

#### 1. 从示例开始，或试排已有笔记

- **从零新建。** 在文件列表或 Notebook Navigator 里右键文件夹，选择「新建简历」，把示例文字替换成自己的内容。也可以点击左侧栏的「打开简历工坊」图标，或从命令面板运行「打开工作台」。空白工作台可以新建示例简历、选择已有笔记，也会提供刚才正在写的笔记供你预览。
- **试排自己的 Markdown。** 右键文件，选择「用简历工坊预览…」。可以切主题、拖动页边距、直接导出 PDF，原笔记保持不变。双击预览文字会提示如何开始编辑。
- **打开 CareerOS 定制稿。** 在文件列表里右键对应岗位的申请卡片 `application.md`，选择「在简历工坊打开关联简历」，即可直接为这份草稿排版。
- **保留这份版式。** 点「版式」底部的「保存为简历」，版式会保存在同一份笔记里。想马上改正文，可以直接点右上角的「保存并编辑」。以后右键这份简历，选「用简历工坊打开」即可。

#### 2. 在原笔记写作，在工坊调整纸面

- **原笔记。** 实时阅览和阅读视图沿用 Obsidian 的配色与正文字号，显示栏目分隔线、日期位置和设好的技能标签。在实时阅览中点击经历标题或技能标签即可编辑原文。纸面隐藏的栏目在笔记里仍然可见。
- **正文编辑。** 打开已保存的简历，双击纸面文字或点「编辑内容」，即可在纸面旁并排编辑。支持 `⌘B` / `Ctrl+B` 加粗、`Enter` 续写列表、`Tab` / `Shift+Tab` 调整缩进。只读简历可点「创建副本并编辑」。
- **纸面版式。** 在「版式」里选主题、密度和纸张，展开「微调」可加头像、换强调色、调字号和页边距。在「栏目与分页」里可以拖动排序、把列表显示为标签或暂时隐藏栏目。内容略超一页时可以点「收紧至一页」。
- **只把一个栏目移到第 2 页。** 在「栏目与分页」点「新增一页」，把「项目经历」拖到第 2 页，或直接点它的名字。也可以一步拖到「新增一页」上。只有这个栏目和它的正文会移动，原本排在后面的「教育经历」留在第 1 页。拖回最后一个栏目，空页会自动消失。修改会自动保存，点「撤销上一步」可恢复原来的顺序和分页。

#### 3. 导出 PDF，按需关闭原笔记排版

- 点右上角「导出 PDF」，按当前工作台预览导出。原生对话框会预填纸张、纵向、100% 缩放、关闭文件名标题和无附加页边距。从原笔记的 `•••` 菜单导出时，请先保存为简历，再选用相同参数。
- 在「版式」底部取消勾选「在原笔记中显示简历排版」，原笔记就会恢复普通样式，纸面和 PDF 保持不变。也可以在简历笔记里运行命令「切换原笔记中的简历排版」。
- 旧简历默认显示排版，之前明确关闭的偏好会保留。首次切换后，也可以在笔记属性里直接勾选或取消。即使隐藏了笔记属性，仍然可以用工坊或命令切换。

### Markdown 写作格式

用最常规的 Markdown 写法即可自动排版：

```markdown
# 林安

> 产品设计师 · 香港 · linan@example.com

## 工作经历

### 高级产品设计师 · 示例工作室 | 2022.06 – 至今

- 重新设计客服工作台，帮助团队快速找到待处理的请求。
- 建立可复用的组件与交互规范，整理常见场景的使用示例。

## 核心技能

- 交互设计
- 原型设计
```

- **经历标题（`###`）：** `·` 和半角 `|` 前后请各留一个空格（如 `### 职位 · 公司 | 时间`；全角 `｜` 可不留空格），这样各套主题才能自动把职位、公司和日期分开排版。
- **个人头像：** 在「微调 → 添加头像」或编辑栏点「头像」选择库内图片，点击纸面照片即可调整比例和圆角。
- **管理分页。** 顶栏显示页数和纸面用量。分页操作都在右侧「栏目与分页」里。点手动分页的页码可以定位，点「并入上一页」可以取消。想让某个栏目和后面的内容一起另起一页，在「编辑内容」的「正文」里把光标放到标题行开头，再点「栏目与分页」→「在光标处分页」。段落开头也可以这样操作。在「正文」里按 Ctrl+Z（Mac 上按 ⌘Z）撤销。拖动栏目会同步调整 Markdown 正文顺序，手动分页写作单独一行 `---`，前后各留一个空行。
- **完整示例：** [中文 · A4 单栏](examples/sample-resume.zh.md) · [English · US Letter 时间轴](examples/sample-resume.en.md)

### 进阶设置

- **只读保护目录：** 在「设置 → Resume Atelier → 高级选项」里添加目录路径后，该目录内的简历会以只读模式打开，防止误改母版原件；需要修改时点「创建副本并编辑」即可。
- **自定义 CSS 主题：** 点主题下拉框旁的齿轮图标进入设置，可新建、复制、导入或导出自定义主题。CSS 仅作用于简历纸面，不影响 Obsidian 界面。

---

## Development

For source layout, build commands, and release steps, see the [Maintainer guide](docs/maintenance.md).

## License

Resume Atelier is available under the [MIT License](LICENSE). The Classic Serif theme and bundled icons are adapted from [LapisCV v2.0.1](https://github.com/BingyanStudio/LapisCV/releases/tag/v2.0.1) by YiNN and BingyanStudio.
