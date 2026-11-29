# Resume Atelier 维护指南

在 Node.js 20 或更新版本下执行以下命令。

```sh
npm ci
npm run build
npm run check
```

`npm run build` 将 `src/` 和 `examples/` 打包成带许可证声明的 `main.js`，并按固定顺序合并 `src/styles/` 生成 `styles.css`。`npm run check` 校验安装文件是否和当前源码一致，然后运行测试。提交源码改动时，一并提交重新构建的安装文件。

## 从哪里改

| 想修改 | 源码位置 |
| --- | --- |
| 插件启动、命令、文件菜单和工作台路由 | [src/main.js](../src/main.js) |
| 笔记识别、语言、只读保护和 Markdown 文件读写 | [src/resume/](../src/resume) |
| 工作台布局、预览、正文编辑和栏目排序 | [src/workbench/](../src/workbench) |
| A4／US Letter 尺寸、边距、字号与间距、页界测量 | [src/layout/](../src/layout) |
| 经历头、栏目归组、技能标签和头像链接 | [栏目结构](../src/resume/section-layout.js) · [头像](../src/resume/avatar.js) |
| CSS 主题读取、保存和作用域 | [src/themes/](../src/themes) |
| 设置页、最近文件和本机版式保存 | [src/settings/](../src/settings) |
| Obsidian 阅读视图和原生 PDF 导出 | [src/obsidian/presentation.js](../src/obsidian/presentation.js) |
| 界面文案、纸张样式和示例 | [本地化](../src/localization.js) · [样式](../src/styles) · [示例](../examples) |

工作台通过简历识别模块取得文件及只读状态，交给版式面板和预览区。正文写入由文件模块检查编辑冲突，并通过 Obsidian 的 Vault API 保存。设置、本机试排和最近文件路径由 SettingsStore 串行写入 `data.json`。

插件 ID 和工作台视图类型为 `resume-atelier`，打开命令为 `resume-atelier:open`。

## 渲染与笔记属性

- `resume_style` 选主题，`resume_density` 选密度。`resume_layout.paper` 支持 `A4` 和 `Letter`，旧稿缺省 A4。`resume_layout.appearance` 可覆盖强调色、栏目与清单间距，以及头像比例、圆角和位置。「微调」中的统一重置可还原版面和外观，保留扩展字段。旧稿的栏目与清单间距仍可读取。主动切换密度、收紧成功或重置时才接管间距，撤销可恢复原值。
- `resume_sections` 以二级标题为键，支持 `display: tags` 和 `hidden: true`。栏目按正文顺序排版，拖动栏目会调整正文顺序。重名栏目会提示消歧，失配的规则可从栏目面板清理。工作台预览和原生打印使用同一份语义归组，阅读视图只在块内增强，保留全部原文。
- 经历标题在渲染时提供 `.entry-main`、`.entry-sub` 和 `.entry-date`，主题 CSS 用这些节点控制排版。现代无衬线的日期从标题下一行左对齐。日期靠右的主题让日期贴齐版心右边缘，空间不足时换行后仍然靠右。轻量时间轴把日期放在标题上方，标记和短线只覆盖标题区。
- 工作台按所选纸张的可用宽高，用浏览器的分栏排版估算自动页界并在多页时标出页码与分页类型。手动分页可用前后留空行的 `---`。验收以原生 PDF 逐页结果为准；从笔记菜单导出时选与工作台相同的纸张、纵向、100%、无附加边距并关闭文件名标题。

## 验证和打包

在同一个测试库的 Obsidian 工作台核对安装和样式。

1. 在测试库的 `.obsidian/plugins/resume-atelier/` 放入根目录的三个安装文件。启用插件，从母版建立副本，显示技能标签、隐藏荣誉、点击纸面改字。涉及原生导出的改动用两页 PDF 复核页界、栏目和链接。
2. 提交构建产物后，用同一提交生成 ZIP。在独立检出中重新执行构建和检查，比对三个安装文件的 SHA-256，并核对 ZIP 解压后只有这三个文件。提交相同时，以下命令生成的压缩包可逐字节比对。

```sh
mkdir -p dist
release_version=$(node -p 'require("./manifest.json").version')
release_zip="dist/resume-atelier-${release_version}.zip"
git archive --format=zip --output="$release_zip" HEAD main.js manifest.json styles.css
unzip -l "$release_zip"
```

## 发布新版本

1. 更新 `manifest.json` 的版本号，在 `versions.json` 为该版本记录相同的 `minAppVersion`。运行构建和检查，将版本文件和构建产物一起提交到 `main`。
2. 从发布提交创建并推送与 `manifest.json` 一致的数字标签，例如 `0.8.4`。标签使用 `x.y.z` 格式。
3. 查看 [GitHub Release 工作流](../.github/workflows/release.yml) 的运行结果。它校验版本和构建产物，运行测试，再用 Obsidian 官方 Action 扫描、为 `main.js` 和 `styles.css` 生成构建证明并创建发布草稿。草稿附有三份独立安装文件和手动安装 ZIP。重跑会补传草稿缺少的附件。现有附件的校验值与构建产物不一致时，工作流会报错。
4. 在 GitHub 核对草稿和安装附件，填写更新说明后发布。Obsidian 社区目录会定期检查已发布的 Release，也可以在插件管理页点 **Check for new releases** 提前检查。[官方更新说明](https://docs.obsidian.md/community-directory/faq)

当前最低桌面版本为 1.7.2，工作台使用这一版本公开的 `Workspace.revealLeaf()`。[中文 A4 单栏示例](../examples/sample-resume.zh.md) · [英文 Letter 时间轴示例](../examples/sample-resume.en.md)
