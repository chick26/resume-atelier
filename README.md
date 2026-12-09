# Resume Atelier · 简历工坊

Write and design resumes in Obsidian using plain Markdown, with a live A4 / US Letter page preview, switchable themes, and native PDF export.

[Install in Obsidian](https://community.obsidian.md/plugins/resume-atelier) · [Quick start](#quick-start) · [Markdown format](#markdown-format) · [简体中文](#简体中文)

![Resume Atelier workbench with an A4 resume preview and layout controls](docs/images/workbench.png)

## Highlights

- **Plain Markdown, no lock-in.** Your resume stays a normal Markdown note. Theme, spacing, paper size, and section rules are stored in note properties, keeping your text clean and portable.
- **Live page preview & side-by-side editing.** See A4 or US Letter page boundaries as you write. Double-click text on the page to jump straight to that line, or click **Edit text** to write beside the preview.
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

### 1. Create or open a resume

- Click the **Resume Atelier** icon in the left ribbon (or run `Resume Atelier: Open workbench` from the command palette), then choose **Create sample resume** or **Choose an existing note**.
- In the file explorer or Notebook Navigator, right-click a resume and choose **Open in Resume Atelier**. For other Markdown notes, choose **Preview as a resume**. Right-click a folder to create a **New resume**.
- **Regular notes stay untouched by default.** Opening an ordinary Markdown note starts in **Preview only** mode; click **Use resume layout** at the bottom of the right panel when you want to save layout properties and edit it in the workbench.

### 2. Edit text & adjust layout

- **Edit directly:** Double-click text on the page or click **Edit text** to edit Markdown beside the preview. Supports `⌘B` / `Ctrl+B` for bold, `Enter` to continue lists, and `Tab` / `Shift+Tab` to indent.
- **Layout:** Choose a theme (**Classic Serif**, **Light timeline**, **Modern Sans**, **Right-aligned dates**, or **Monochrome (ATS-friendly)**), spacing (**Relaxed / Standard / Compact**), and paper size (**A4 / US Letter**). Open **Customize** to pick an accent color, add a photo, adjust margins (or drag them directly on the page), and fine-tune font size or line height.
- **Sections:** Drag to reorder sections, click the tag icon to show a bullet list as tags, or click the eye icon to temporarily hide a section. Hidden section counts stay visible in the top bar so you will not forget before exporting.
- **Fit to one page:** When your resume slightly overflows onto a second page, a **Fit to one page** button appears in the top bar (and can be undone in one click).

### 3. Export to PDF

- Click **Export PDF** in the top right. Resume Atelier opens Obsidian’s native PDF dialog with your chosen paper size, portrait orientation, 100% scale, no filename title, and no extra margins pre-filled—just confirm and save.
- *Tip:* If you ever export from the original note’s own `•••` menu instead of the workbench, choose the same paper size, portrait, 100% scale, turn off filename title, and set margins to **None**.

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
- **Manual page break:** Put `---` on its own line with blank lines above and below.
- **Full examples:** [English · US Letter timeline](examples/sample-resume.en.md) · [中文 · A4 单栏](examples/sample-resume.zh.md)

## Advanced options

- **Read-only folders:** In **Settings → Resume Atelier → Advanced**, list folders whose resumes should open read-only so master copies stay untouched. Click **Copy and edit** whenever you want to spin off an editable draft.
- **Custom CSS themes:** Click the gear icon next to **Theme** to create, duplicate, import, or export CSS themes. Theme CSS is scoped to the resume page and will not alter Obsidian’s interface.

---

## 简体中文

**简历工坊（Resume Atelier）** 让你在 Obsidian 里直接用纯 Markdown 写简历，提供 A4 / US Letter 实时纸面预览、多套内置主题、一键排版微调与 Obsidian 原生 PDF 导出。

[社区插件页](https://community.obsidian.md/plugins/resume-atelier) · [安装方式](#安装方式) · [三步上手](#三步上手) · [Markdown 写作格式](#markdown-写作格式)

### 核心功能

- **纯 Markdown 正文，无格式锁定。** 简历始终是普通 Markdown 笔记，主题、纸张、页边距和栏目设置保存在笔记属性中，随时可迁移、可备份。
- **实时纸面预览 + 双击直达源码。** 边写边看 A4 / US Letter 实际分页效果；双击纸面上的正文可跳到对应源码行，或点「编辑内容」并排编辑。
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

#### 1. 新建或打开一份简历

- 点击左侧栏的简历图标（悬停显示「打开简历工坊」），或在命令面板运行 `Resume Atelier: 打开工作台`，选择「新建示例简历」或「选择已有笔记」。
- 在文件列表或 Notebook Navigator 中，右键简历选「用简历工坊排版」，右键普通 Markdown 笔记选「以简历样式预览」。右键文件夹可选「新建简历」。
- **不会乱改普通笔记：** 打开普通 Markdown 笔记时默认进入「试排预览」，原文件不会被改动；确认要把它设为简历时，点击右侧底部的「应用简历排版」才会保存版式并开启编辑。

#### 2. 改内容、换主题、调栏目

- **改内容：** 双击纸面文字或点右上角「编辑内容」，即可在纸面旁直接改 Markdown。支持 `⌘B` / `Ctrl+B` 加粗、`Enter` 续写列表、`Tab` / `Shift+Tab` 调缩进。
- **调版式：** 在「版式」里切换 5 套内置主题（经典衬线、轻量时间轴、现代无衬线、日期靠右、黑白简约 ATS）、排版密度（舒适 / 标准 / 紧凑）和纸张（A4 / US Letter）。展开「微调」可换强调色、添加头像、调字号行距，也可以直接在纸面四边拖动页边距。
- **管栏目：** 在「栏目」里拖动排序、点标签图标把技能列表变成标签、点眼睛图标临时隐藏栏目。即使收起面板，顶栏也会提醒已隐藏几栏，方便导出前核对。
- **一页略超时：** 顶栏会自动出现「收紧至一页」按钮，一键微调收进单页，不满意可随时「撤销收紧」。

#### 3. 导出 PDF

- 点击右上角「导出 PDF」，工作台会自动填好纸张、纵向、100% 缩放、关闭文件名标题和无附加页边距，直接点导出保存即可。
- *说明：* 如果你从原笔记右上角 `•••` 菜单手动导出，才需要自行勾选上述 5 项参数。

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
- **手动分页：** 单独一行写 `---`（前后各留一个空行）。
- **完整示例：** [中文 · A4 单栏](examples/sample-resume.zh.md) · [English · US Letter 时间轴](examples/sample-resume.en.md)

### 进阶设置

- **只读保护目录：** 在「设置 → Resume Atelier → 高级选项」里添加目录路径后，该目录内的简历会以只读模式打开，防止误改母版原件；需要修改时点「创建副本并编辑」即可。
- **自定义 CSS 主题：** 点主题下拉框旁的齿轮图标进入设置，可新建、复制、导入或导出自定义主题。CSS 仅作用于简历纸面，不影响 Obsidian 界面。

---

## Development

For source layout, build commands, and release steps, see the [Maintainer guide](docs/maintenance.md).

## License

Resume Atelier is available under the [MIT License](LICENSE). The Classic Serif theme and bundled icons are adapted from [LapisCV v2.0.1](https://github.com/BingyanStudio/LapisCV/releases/tag/v2.0.1) by YiNN and BingyanStudio.
