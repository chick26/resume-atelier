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
| 日常视图的版式和编辑交互 | [版式与源码位置](../src/resume/note-layout.js) · [实时阅览](../src/obsidian/live-preview.js) · [主题适配](../src/styles/note.css) |
| Obsidian 阅读视图和原生 PDF 导出 | [src/obsidian/presentation.js](../src/obsidian/presentation.js) |
| 界面文案、纸张样式和示例 | [本地化](../src/localization.js) · [样式](../src/styles) · [示例](../examples) |

工作台通过简历识别模块取得文件及只读状态，交给版式面板与预览区。正文写入由文件模块检查编辑冲突，并通过 Obsidian 的 Vault API 保存。插件 ID 和工作台视图类型为 `resume-atelier`，打开命令为 `resume-atelier:open`。

## 打开、试排与保存

- Obsidian 的 `file-menu` 和 Notebook Navigator 的单文件菜单共用 `addFileMenuItem`。每个 Markdown 文件只出现一个入口，按识别结果显示「用简历工坊预览…」「用简历工坊打开」或「在简历工坊打开关联简历」。点击仅打开目标。文件夹的「新建简历」会创建示例。非 Markdown 文件和 Navigator 多选不添加入口。
- 从左栏打开时，依次查找当前笔记对应的简历、最近文件、准备中申请的关联简历、库中已有简历。没有结果时，空白工作台可预览打开工坊前的当前笔记，也能新建示例或另选文件。切换笔记、重命名或删除后重新核对候选。打开文件仅在内存更新最近路径，关闭工作台或另有设置保存时由 `SettingsStore` 串行写入 `data.json`。
- 普通笔记只试排。双击纸面展开「版式」并聚焦「保存为简历」，不写文件。「保存为简历」写入纸面版式，「保存并编辑」在保存成功且仍停留在同一份可编辑文件时打开正文编辑器。首次保存立即刷新徽章、编辑按钮、栏目与底部控件。已识别且可编辑的简历在修改版式时自动保存，试排中的普通笔记不会进入自动保存队列。
- 母版、保护目录、显式保护的原件和已冻结的投递稿不提供保存按钮或显示开关。只读试排保存在插件本地，编辑需要创建副本。申请记录本身受保护，菜单优先打开它关联的简历。

## 渲染与笔记属性

`ResumeCatalog.resume(file, true)` 同时返回简历识别结果 `recognized`、原始布尔偏好 `noteLayoutEnabled` 和当前显示状态 `noteLayoutActive`。下表适用于可编辑的 Markdown 笔记。

| 分类 | `resume_layout_enabled` | 原笔记显示排版 | 工坊底部 |
| --- | --- | --- | --- |
| 普通笔记 | 缺失或 `false` | 否 | 保存为简历 |
| 普通笔记 | `true` | 是 | 保存为简历和已勾选的显示开关，关闭后开关隐藏 |
| 已识别简历 | 缺失或 `true` | 是 | 已勾选的显示开关 |
| 已识别简历 | `false` | 否 | 未勾选的显示开关 |

- `recognized` 由既有简历类型、纸面版式属性、母版或兼容的 CSS 类决定。显示偏好独立于识别结果。旧稿和新建示例缺少开关时自动显示，升级或打开不会补写属性。首次保存或以后修改纸面版式都保留已有开关值及缺失状态。普通笔记已有 `false` 时，预览徽章提示与底部说明会告知保存后仍保留普通样式。删除属性恢复默认规则。
- 「版式」底部的复选框和命令 `resume-atelier:toggle-note-layout` 仅用于可编辑的已识别简历或已有 `true` 偏好的普通笔记。命令只处理当前 Markdown 视图。两者按实际状态切换，通过 `ResumeFiles.updateLayoutProperties` 核对当前文件、只读保护和未保存编辑，再用 `processFrontMatter` 单独写入布尔值。失败时恢复原勾选状态并提示原因。显示开关不参与纸面撤销。
- 支持 `registerPropertyType` 时将开关注册为 `checkbox`，旧版由 Obsidian 根据布尔值识别。原生属性变更通过 `metadataCache.changed` 刷新工坊与笔记。阅读视图和实时阅览使用 `noteLayoutActive`。工坊导出使用当前试排，允许未保存的普通笔记导出。原笔记原生导出仅对 `recognized` 简历应用纸面样式。
- 验收时用普通笔记、只含显示开关的笔记和旧稿分别检查菜单与试排写入。核对预览双击与「保存并编辑」的区别。对旧稿先在工坊取消勾选，再从属性栏勾回和删除属性，检查标题中的 `|` 和 `｜` 恢复、纸面与 PDF 不变、撤销栈保留。隐藏笔记属性后复测工坊开关和命令。窄分屏下滚动到「版式」底部，确认状态栏不遮挡撤销按钮。
- 阅读和实时阅览通过 `data-resume-note` 限定样式，只读取已保存的布局特征。工坊和打印独立使用纸张 CSS。CodeMirror 依赖由 Obsidian 提供，构建时保持外部引用。验收时在「中文单栏」点入标题和标签，再跨行选择、切换源码模式，到「经历样式对照」检查长标题与链接。切换深浅色后对照工坊纸张，在「英文母版」和「素材/经历原稿」间切换检查嵌入与普通笔记。
- `resume_style` 选主题，`resume_density` 选密度。`resume_layout.paper` 支持 `A4` 和 `Letter`，旧稿缺省 A4。`resume_layout.appearance` 可覆盖强调色、栏目与清单间距，以及头像比例、圆角和位置。「微调」中的统一重置可还原版面和外观，保留扩展字段。旧稿的栏目与清单间距仍可读取。主动切换密度、收紧成功或重置时才接管间距，撤销可恢复原值。
- `resume_sections` 以二级标题为键，支持 `display: tags` 和 `hidden: true`。栏目按正文顺序排版，拖动栏目会调整正文顺序。重名栏目会提示消歧，失配的规则可从栏目面板清理。工作台预览和原生打印使用同一份语义归组，阅读视图只在块内增强，保留全部原文。
- 经历标题在渲染时提供 `.entry-main`、`.entry-sub` 和 `.entry-date`，主题 CSS 用这些节点控制排版。现代无衬线的日期从标题下一行左对齐。日期靠右的主题让日期贴齐版心右边缘，空间不足时换行后仍然靠右。轻量时间轴把日期放在标题上方，标记和短线只覆盖标题区。
- 工作台用浏览器分栏排版估算页界。[分页测量](../src/layout/pagination.js) 保留手动页界对应的原始 `<hr>`。[预览区](../src/workbench/preview-pane.js) 仅在可见的非嵌入分隔线与源码数量一致时逐一关联。嵌入内容和无法对应的页界只提供定位。文末分隔线若未生成新页，仍可管理，页数按测量结果显示。
- 顶栏页数和进度条只显示用量、预计页数和溢出情况。手动分页统一在右侧[栏目与分页](../src/workbench/sections-panel.js)操作。快捷编辑时「正文」和「栏目与分页」共用右栏，切换时保留同一个文本框、选区和原生撤销记录。保存冲突时回到正文处理。
- [栏目页卡](../src/workbench/page-organizer.js)支持[拖放](../src/workbench/section-drag.js)或点选。[栏目分页逻辑](../src/resume/section-pages.js)把栏目前或文末的分隔线留在页界，栏目内部的分页随整段移动。自动溢出展示页码范围。无法与原文对应的页界停用拖放。新增的空页只在界面存在，放入栏目后一次性更新正文顺序和页界。移空一页会自动合并。
- 点击页卡上的手动分页页码可定位，点「并入上一页」只移除对应的分页符。栏目内部或没有二级标题的分页另列起始内容。[正文解析与补丁](../src/resume/page-breaks.js)跳过 Setext 标题下划线、围栏和注释，按栏目显隐规则保留页界。「在光标处分页」会将分页对齐到内容块边界，插入前后各空一行的 `---`。排版时通过 `writeSourceBody` 保存并记录工作台撤销。快捷编辑时先回到「正文」聚焦文本框再替换选区，沿用原生撤销和自动保存。只读、预览和保存冲突时禁止插入或取消。
- 验收时把中间栏目拖到「新增一页」，核对后续栏目留在原页。再试点选、跨页拖回、页内排序、合并和撤销。检查另起一页后顺序不变的末尾栏目、带隐藏栏目的文件及快捷编辑时的 ⌘Z。纯自动溢出不得写入分页符。
- 核对顶栏页数不可点击，Tab 跳过该状态。在正文放好光标，切到「栏目与分页」插入、定位、合并分页，分别检查工作台撤销和文本框的撤销、重做，再核对混合分页与纯自动分页的「收紧至一页」入口。以原生 PDF 逐页结果为准。从笔记菜单导出时选与工作台相同的纸张、纵向、100%、无附加边距并关闭文件名标题。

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
