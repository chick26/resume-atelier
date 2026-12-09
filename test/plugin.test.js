const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const manifest = require("../manifest.json");
const { layoutFor, dimensions, layoutMetadata, noteLayoutKey } = require("../src/layout/geometry");
const root = path.join(__dirname, "..");
const bundle = readFileSync(path.join(root, "main.js"), "utf8");

class FileView {
  constructor(leaf) {
    this.app = leaf.app;
    this.leaf = leaf;
  }

  async setState(state) {
    this.restoredState = state;
  }
}

class MarkdownView {}
class TFolder {
  constructor(path) { this.path = path; }
  isRoot() { return this.path === "/"; }
}

function frontMatterInfo(markdown) {
  const prefix = markdown.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0];
  return { exists: !!prefix, contentStart: prefix?.length ?? 0 };
}

async function loadPlugin({ language = "en", data, notes = new Map(), templates = {}, plugins } = {}) {
  const notices = [];
  const sandbox = {
    module: {},
    require(name) {
      assert.equal(name, "obsidian");
      return {
        FileView, MarkdownView, TFolder, getFrontMatterInfo: frontMatterInfo,
        stringifyYaml: JSON.stringify,
        getLanguage: () => language, normalizePath: value => value,
        Plugin: class {}, PluginSettingTab: class {}, FuzzySuggestModal: class {},
        Modal: class {}, Notice: class { constructor(message) { notices.push(message); } },
      };
    },
  };
  vm.runInNewContext(bundle, sandbox, { filename: "main.js" });
  const Plugin = sandbox.module.exports;
  const plugin = new Plugin();
  const writes = [];
  const persisted = [];
  const listeners = new Map();
  const cleanups = [];
  const workspace = {
    on(name, callback) { listeners.set(name, callback); },
    onLayoutReady() {},
    getLeavesOfType: () => [],
  };
  const metadataCache = {
    on() {},
    getFileCache(file) {
      return { frontmatter: file.properties };
    },
    getFirstLinkpathDest(value) {
      return notes.get(value) ?? notes.get(value + ".md");
    },
  };
  const vault = {
    configDir: ".obsidian",
    adapter: {
      async exists() { return Object.keys(templates).length > 0; },
      async list(folder) { return { files: Object.keys(templates).map(name => `${folder}/${name}.css`) }; },
      async read(file) { return templates[path.basename(file, ".css")]; },
      async write(file, content) { templates[path.basename(file, ".css")] = content; },
    },
    on() {},
    getMarkdownFiles: () => [...notes.values()],
    getAbstractFileByPath: value => notes.get(value),
    getAvailablePath: (name, extension) => name + "." + extension,
    async create(filePath, contents) {
      writes.push({ filePath, contents });
      return { path: filePath };
    },
    async read(file) {
      return file.contents;
    },
    async process(file, transform) {
      file.contents = transform(file.contents);
      return file.contents;
    },
  };
  let viewFactory;
  let command;
  let ribbon;
  Object.assign(plugin, {
    manifest,
    app: { workspace, metadataCache, vault, plugins, fileManager: {
      async processFrontMatter(file, update) { update(file.properties); },
    } },
    loadData: async () => data,
    saveData: async value => { persisted.push(structuredClone(value)); },
    registerView(type, factory) {
      assert.equal(type, manifest.id);
      viewFactory = factory;
    },
    addCommand(value) { command = value; },
    addRibbonIcon(icon, title, callback) { ribbon = { icon, title, callback }; },
    addSettingTab() {},
    register(cleanup) { cleanups.push(cleanup); },
    registerEvent() {},
    registerMarkdownPostProcessor() {},
  });
  await plugin.onload();
  return { plugin, viewFactory, command, ribbon, listeners, cleanups, writes, persisted, notices, workspace, vault };
}

function note(filePath, properties, contents = "") {
  return { path: filePath, extension: "md", basename: path.basename(filePath, ".md"), properties, contents };
}

test("the bundled plugin registers its view and restores the old file state", async () => {
  const data = { lastPath: "Resumes/Draft.md", settings: { defaultDensity: "comfortable" } };
  const { plugin, viewFactory, command } = await loadPlugin({ data });
  assert.equal(command.id, "open");
  assert.equal(plugin.settings.defaultDensity, "comfortable");
  const view = viewFactory({ app: plugin.app });
  assert.equal(view.getViewType(), manifest.id);
  assert.equal(view.getDisplayText(), "Resume Atelier");
  await view.setState({});
  assert.equal(view.restoredState.file, data.lastPath);
});

test("the sample notes used by the UI come from the downloadable Markdown files and respect defaults", async () => {
  for (const [language, title, commandName] of [
    ["en", "Sample Resume", "Open workbench"],
    ["zh", "示例简历", "打开工作台"],
  ]) {
    const { plugin, command, writes } = await loadPlugin({
      language,
      data: { settings: { defaultTemplate: "现代无衬线", defaultDensity: "compact" } },
    });
    assert.equal(command.name, commandName);
    await plugin.files.createExampleResume();
    assert.equal(writes[0].filePath, title + ".md");
    const sample = readFileSync(path.join(root, "examples", `sample-resume.${language}.md`), "utf8");
    const expected = sample
      .replace(/^resume_style:.*$/m, "resume_style: modern-sans")
      .replace(/^resume_density:.*$/m, "resume_density: compact");
    assert.equal(writes[0].contents, expected);
    assert.match(writes[0].contents, /^### .+ · .+ \| .+$/m);
  }
});

test("ribbon and folder menu create and open a localized sample in the chosen folder", async () => {
  for (const [language, title, action] of [["en", "Sample Resume", "New resume"], ["zh", "示例简历", "新建简历"]]) {
    const { plugin, vault, ribbon, listeners, writes } = await loadPlugin({ language });
    const opened = [];
    plugin.open = async path => opened.push(path);
    ribbon.callback();
    assert.equal(ribbon.title, plugin.t("openAtelier"));
    assert.deepEqual(opened, [undefined]);
    let callback;
    const item = {
      setTitle(value) { assert.equal(value, action); return this; },
      setIcon() { return this; },
      onClick(fn) { callback = fn; return this; },
    };
    const existing = new Set([`Jobs/${title}.md`]);
    vault.getAvailablePath = (name, ext) => existing.has(name + "." + ext) ? name + " 1." + ext : name + "." + ext;
    plugin.settings.draftLocationMode = "folder";
    plugin.settings.draftFolder = "Elsewhere";
    for (const path of ["Jobs", "/"]) {
      listeners.get("file-menu")({ addItem: fn => fn(item) }, new TFolder(path));
      await callback();
    }
    assert.deepEqual(opened.slice(1), [`Jobs/${title} 1.md`, title + ".md"]);
    const sample = readFileSync(path.join(root, "examples", `sample-resume.${language}.md`), "utf8");
    assert.equal(
      writes[0].contents,
      sample.replace(/^resume_style:.*$/m, "resume_style: LapisCV").replace(/^resume_density:.*$/m, "resume_density: standard"),
    );
  }
});

test("Notebook Navigator menus follow plugin reloads and act on the right-clicked file or folder", async () => {
  const draft = note("Career/Draft.md", { type: "resume-draft" });
  const application = note("Career/Application.md", { type: "application", resume: "[[Career/Draft]]" });
  const regular = note("Career/Notes.md", {});
  const notes = new Map([draft, application, regular].map(file => [file.path, file]));
  let changed;
  const plugins = { plugins: {}, on(name, fn) { assert.equal(name, "changed"); changed = fn; } };
  const { plugin, cleanups } = await loadPlugin({ notes, plugins });
  const opened = [];
  plugin.open = async path => opened.push(path);
  const files = new Set(), folders = new Set();
  function enableNavigator() {
    const menus = {
      registerFileMenu(fn) { files.add(fn); return () => files.delete(fn); },
      registerFolderMenu(fn) { folders.add(fn); return () => folders.delete(fn); },
    };
    plugins.plugins["notebook-navigator"] = { api: { menus } };
    changed();
    changed();
    assert.equal(files.size, 1);
    assert.equal(folders.size, 1);
  }
  enableNavigator();
  for (const [file, mode, action, target] of [
    [draft, "single", "layoutThisResume", draft],
    [application, "single", "layoutLinkedResume", draft],
    [regular, "single", "previewAsResume", regular],
    [draft, "multiple"], [{ path: "Photo.png", extension: "png" }, "single"],
  ]) {
    const titles = [];
    const addItem = fn => fn({
      setTitle(title) { titles.push(title); return this; }, setIcon() { return this; },
      onClick(click) { click(); },
    });
    for (const fn of files) fn({ file, selection: { mode }, addItem });
    assert.deepEqual(titles, action ? [plugin.t(action)] : []);
    assert.deepEqual(opened.splice(0), target ? [target.path] : []);
  }
  let click;
  for (const fn of folders) fn({ folder: new TFolder("Career"), addItem: add => add({
    setTitle(title) { assert.equal(title, plugin.t("newResumeMenu")); return this; },
    setIcon() { return this; }, onClick(callback) { click = callback; },
  }) });
  await click();
  assert.deepEqual(opened, ["Career/Sample Resume.md"]);
  delete plugins.plugins["notebook-navigator"];
  changed();
  assert.equal(files.size, 0);
  assert.equal(folders.size, 0);
  enableNavigator();
  for (const cleanup of cleanups) cleanup();
  assert.equal(files.size, 0);
  assert.equal(folders.size, 0);
});

test("only the theme save button submits a draft form in Obsidian", async () => {
  const { plugin, viewFactory } = await loadPlugin();
  const view = viewFactory({ app: plugin.app });
  const buttons = [];
  function element(tag, options = {}) {
    const node = {
      value: options.value ?? "", text: options.text, type: options.attr?.type,
      createEl: element, createDiv: () => element("div"), empty() {}, addEventListener() {}, focus() {},
    };
    if (tag === "button") buttons.push(node);
    return node;
  }
  view.cssPanel = element("div");
  view.layout.current = { template: "LapisCV" };
  view.setPanel = view.layout.update = () => {};
  view.themeEditor.open("new");
  for (const button of buttons.filter(b => [plugin.t("cancel"), plugin.t("copySnippet")].includes(b.text))) {
    assert.equal(button.type, "button");
  }
  assert.equal(buttons.find(b => b.text === plugin.t("saveTheme")).type, "submit");
});

test("paper editing selects the second matching line and preserves links, embeds and protected notes", async () => {
  const { plugin, viewFactory, notices } = await loadPlugin();
  const view = viewFactory({ app: plugin.app });
  const editor = view.editor;
  const file = { path: "Draft.md" };
  const body = "## One\n- Shared\n## Two\n- Shared";
  const target = { closest: () => null };
  const block = { contains: () => true, matches: () => false, classList: { add() {}, remove() {} } };
  Object.assign(view.preview, { renderedFile: file, renderedBody: body, rendered: block });
  view.selected = { file };
  editor.previewBlocks = [{ element: block, line: 3 }];
  let opened = 0;
  let range;
  editor.sourceField = { focus() {}, setSelectionRange(...values) { range = values; } };
  editor.toolbar = { update() {} };
  editor.scrollSourceTo = () => {};
  editor.openEditor = async () => { opened++; editor.edit = { file, text: body }; };
  const event = { target, preventDefault() {} };
  for (const name of ["a", ".internal-embed"]) {
    target.closest = selector => selector.includes(name);
    await editor.focusSourceFromPreview(event, true);
  }
  target.closest = () => null;
  view.selected.protected = true;
  view.selected.protectionReason = "master";
  await editor.focusSourceFromPreview(event, true);
  assert.equal(opened, 0);
  assert.equal(notices.at(-1), plugin.t("masterHelp"));
  view.selected.protectionReason = "frozen";
  await editor.focusSourceFromPreview(event, true);
  assert.equal(opened, 0);
  assert.equal(notices.at(-1), plugin.t("frozenHelp"));
  view.selected.protected = false;
  view.selected.protectionReason = null;
  await editor.focusSourceFromPreview(event, true);
  assert.deepEqual(range, [body.lastIndexOf("- Shared"), body.length]);
  assert.equal(opened, 1);
});

test("older settings, local layouts and the recent note survive a folder rename", async () => {
  const data = {
    settings: { autoSaveLayout: false, defaultTemplate: "黑白 ATS", interfaceLanguage: "zh" },
    layouts: { "Resumes/Draft.md": { preview: true, template: "紧凑", top: 15 } },
    lastPath: "Resumes/Draft.md",
  };
  const { plugin, persisted } = await loadPlugin({ data });
  assert.equal(plugin.t("pluginName"), "Resume Atelier");
  plugin.state.moveLayouts("Archive", "Resumes");
  await plugin.state.saveQueue;
  assert.equal(persisted[0].lastPath, "Archive/Draft.md");
  assert.deepEqual(persisted[0].layouts, { "Archive/Draft.md": data.layouts["Resumes/Draft.md"] });
  assert.equal(Object.hasOwn(persisted[0].settings, "autoSaveLayout"), false);
  assert.equal(persisted[0].settings.defaultTemplate, "黑白 ATS");
  assert.equal(Object.hasOwn(persisted[0].settings, "interfaceLanguage"), false);
});

test("saved metadata keeps the layout identity and clamps geometry", async () => {
  const stored = { resume_style: "黑白 ATS", resume_density: "compact",
    resume_layout: { top: 40, bottom: 12, left: 4, right: 11, fontSize: 9, lineHeight: 1.4 } };
  const meta = layoutMetadata(stored);
  const file = note("Resume.md", { type: "resume-draft", ...stored, language: "zh" });
  const { plugin } = await loadPlugin();
  const layout = plugin.layouts.noteLayout(plugin.catalog.resume(file));
  assert.equal(meta.stored, true);
  assert.equal(layout.template, "monochrome");
  assert.equal(layout.density, "compact");
  assert.equal(layout.top, 30);
  assert.equal(layout.left, 5);
  assert.notEqual(noteLayoutKey(meta),
    noteLayoutKey({ template: layout.template, density: layout.density, geometry: dimensions(layout) }));
  assert.notEqual(layoutFor([], {}).lineHeight, layoutFor(["lapis-cv-zh"], {}).lineHeight);
});

test("atomic source edits preserve the YAML and reject concurrent edits", async () => {
  const yaml = "\ufeff---\r\ntype: resume-draft\r\ncustom: keep\r\n---\r\n";
  const before = "## Experience\n- Original\n";
  const after = "## Experience\n- Updated\n";
  const file = note("Resume.md", { type: "resume-draft" }, yaml + before.replaceAll("\n", "\r\n"));
  const { plugin } = await loadPlugin({ notes: new Map([[file.path, file]]) });
  await plugin.files.writeSourceBody(file, before, after);
  assert.equal(file.contents, yaml + after.replaceAll("\n", "\r\n"));
  await assert.rejects(plugin.files.writeSourceBody(file, before, "Lost update"), { code: "CONFLICT" });
  assert.equal(file.contents, yaml + after.replaceAll("\n", "\r\n"));
});

test("layout save, undo and editable copies preserve paper, section rules and geometry extensions", async () => {
  const body = "# Example\n\n## Skills\n- Writing\n";
  const rules = { Skills: { display: "tags", future: ["keep"] }, Honors: { hidden: true } };
  const initial = { type: "resume-draft", custom: "untouched",
    resume_layout: { top: 10, paper: "Letter", future: { spacing: 2 } }, resume_sections: rules };
  const file = note("Source.md", structuredClone(initial), body);
  const { plugin, writes } = await loadPlugin({ notes: new Map([[file.path, file]]) });
  plugin.files.onLayoutChange = () => {};
  const selected = () => plugin.catalog.resume(file);
  const readLayout = () => plugin.layouts.noteLayout(selected());
  const original = readLayout();
  assert.equal(original.paper, "Letter");
  const expected = noteLayoutKey(selected());
  await plugin.files.writeNoteLayout(file, expected, { ...original, left: 17 });
  assert.equal(file.properties.resume_layout.left, 17);
  assert.equal(file.properties.resume_layout.paper, "Letter");
  assert.deepEqual(file.properties.resume_sections, rules);
  assert.deepEqual(file.properties.resume_layout.future, { spacing: 2 });
  await plugin.files.writeNoteLayout(file, noteLayoutKey(selected()), original);
  assert.equal(file.properties.resume_layout.left, original.left);
  assert.equal(file.properties.custom, "untouched");
  const beforeExternal = noteLayoutKey(selected());
  file.properties.resume_sections = { ...rules, Honors: { hidden: false } };
  await assert.rejects(plugin.files.writeNoteLayout(file, beforeExternal, original));
  assert.equal(file.properties.resume_sections.Honors.hidden, false);
  file.properties.resume_protected = true;
  await assert.rejects(plugin.files.writeNoteLayout(file, noteLayoutKey(selected()), original));
  await plugin.files.copyForEditing(selected(), readLayout());
  const contents = writes[0].contents;
  const end = contents.indexOf("\n---\n", 4);
  const copy = JSON.parse(contents.slice(4, end));
  assert.equal(contents.slice(end + 5), body);
  assert.deepEqual(copy.resume_sections, file.properties.resume_sections);
  assert.deepEqual(copy.resume_layout, structuredClone(file.properties.resume_layout));
  assert.equal(copy.type, "resume-draft");
  assert.equal(copy.draft_source, "[[Source.md]]");
  assert.equal(copy.resume_protected, undefined);
  assert.equal(file.contents, body);
});

test("an application with frozen materials protects the linked resume", async () => {
  const resume = note("Draft.md", { type: "resume-draft" }, "# Keep this draft");
  const application = note("Application.md", { type: "application", status: "ready", resume: "[[Draft]]" });
  const { plugin } = await loadPlugin({ notes: new Map([[resume.path, resume], [application.path, application]]) });
  const selected = plugin.catalog.resumeForNote(application);
  assert.equal(selected.file, resume);
  assert.equal(plugin.catalog.protectionReason(selected), "frozen");
  await assert.rejects(plugin.files.writeSourceBody(resume, resume.contents, "Changed"), /editable resume/);
  assert.equal(resume.contents, "# Keep this draft");
});

test("native PDF export uses A4 and restores the vault preferences on error", async () => {
  const file = note("Draft.md", { type: "resume-draft" });
  const { plugin, vault, workspace } = await loadPlugin({ notes: new Map([[file.path, file]]) });
  const original = { includeName: true, pageSize: "Letter", landscape: true };
  let config = original;
  vault.getConfig = () => config;
  vault.setConfig = (_, value) => { config = value; };
  const view = new MarkdownView();
  view.file = file;
  view.printToPdf = () => {
    assert.equal(config.pageSize, "A4");
    assert.equal(config.landscape, false);
    throw new Error("Unavailable exporter");
  };
  workspace.getLeavesOfType = () => [{ view, getViewState: () => ({ state: { file: file.path } }) }];
  const studio = { view: { file } };
  await assert.rejects(plugin.presentation.openNativeExport(file, studio, layoutFor([], {})), /Unavailable exporter/);
  assert.equal(config, original);
  assert.equal(plugin.presentation.printRequest, null);
});

test("a native Letter export keeps dialog changes specific to this PDF when the file picker opens", async () => {
  const file = note("Letter.md", { type: "resume-draft" });
  const { plugin, vault, workspace } = await loadPlugin({ notes: new Map([[file.path, file]]) });
  const original = { includeName: true, pageSize: "A5", landscape: true, downscalePercent: 89 };
  let config = original;
  vault.getConfig = () => config;
  vault.setConfig = (_, next) => { config = next; };
  let capture;
  const dialog = { addEventListener(type, fn, before) { if (type === "click" && before) capture = fn; } };
  const modals = [];
  const view = new MarkdownView();
  view.file = file;
  view.containerEl = { ownerDocument: { querySelectorAll: () => modals, defaultView: { setTimeout } } };
  view.printToPdf = () => { assert.equal(config.pageSize, "Letter"); modals.push(dialog); };
  workspace.getLeavesOfType = () => [{ view, getViewState: () => ({ state: { file: file.path } }) }];
  await plugin.presentation.openNativeExport(file, { view: { file } }, layoutFor([], { paper: "Letter" }));
  assert.equal(config, original);
  capture({ target: { closest: () => dialog } });
  vault.setConfig("pdfExportSettings", { pageSize: "Letter", includeName: false });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(config, original);
});

test("margin handles measure the displayed paper at both zooms and preserve locks, cancellation and undo", async () => {
  const { plugin, viewFactory } = await loadPlugin();
  const file = note("Draft.md", { type: "resume-draft" });
  const view = viewFactory({ app: plugin.app });
  const panel = view.layout;
  view.selected = { file, classes: [], recognized: true };
  panel.update = () => {};
  const saves = [];
  panel.queueLayoutSave = target => saves.push(target);
  const handles = new Map();
  const dragging = new Set();
  let guideDragging = false;
  let width;
  view.preview.paper = { getBoundingClientRect: () => ({ width }) };
  view.preview.guide = {
    addClass(name) { if (name === "is-margin-dragging") guideDragging = true; },
    toggleClass(name, active) { if (name === "is-margin-dragging") guideDragging = active; },
    querySelector: () => dragging.values().next().value,
    createSpan({ cls }) {
      const events = new Map();
      handles.set(cls.split("is-")[1], events);
      return {
        style: { setProperty() {} },
        addClass() { dragging.add(cls); },
        removeClass() { dragging.delete(cls); },
        getBoundingClientRect: () => ({ left: 0, top: 0, width, height: 10 }),
        setPointerCapture() {}, hasPointerCapture: () => false,
        addEventListener: (name, callback) => events.set(name, callback),
      };
    },
  };
  panel.mountMarginHandles();
  for (const zoom of [1, 0.6]) {
    width = 210 * 96 / 25.4 * zoom;
    for (const [side, opposite] of [["top", "bottom"], ["bottom", "top"], ["left", "right"], ["right", "left"]]) {
      panel.current = layoutFor([], {});
      panel.savedLayout = panel.lastCommittedLayout = { ...panel.current };
      panel.alignLocks();
      const before = panel.current[side];
      const delta = (side === "right" || side === "bottom" ? -1 : 1) * 4 * width / 210;
      const fire = (name, offset) => handles.get(side).get(name)({
        button: 0, pointerId: 1, clientX: 80 + offset, clientY: 80 + offset, preventDefault() {},
      });
      fire("pointerdown", 0);
      assert.equal(guideDragging, true);
      fire("pointermove", delta);
      assert.equal(panel.current[side], before + 4, side);
      assert.equal(panel.current[opposite], before + 4, opposite);
      fire("pointercancel", delta);
      assert.equal(guideDragging, false);
      assert.equal(panel.current[side], before);
      assert.equal(saves.length, 0);
      fire("pointerdown", 0);
      fire("pointermove", delta);
      fire("pointerup", delta);
      assert.equal(guideDragging, false);
      assert.equal(saves.pop(), file);
      panel.undoLayoutChange();
      assert.equal(panel.current[side], before);
      assert.equal(saves.pop(), file);
    }
  }
});

test("all trial layouts undo locally and interleaved source changes undo in order", async () => {
  const file = note("Trial.md", {}, "# A\n");
  const { plugin, viewFactory } = await loadPlugin({ notes: new Map([[file.path, file]]) });
  const view = viewFactory({ app: plugin.app });
  const panel = view.layout;
  panel.update = () => {};
  panel.queueLayoutSave = () => {};
  view.show = async () => {};
  for (const protectedNote of [false, true]) {
    view.selected = { file, classes: [], recognized: protectedNote, protected: protectedNote };
    panel.current = layoutFor([], {});
    panel.savedLayout = panel.lastCommittedLayout = { ...panel.current };
    for (const width of [15, 16, 17]) { panel.current.left = width; panel.commit(); }
    for (const width of [16, 15, 13.5]) { await panel.undoLayoutChange(); assert.equal(panel.current.left, width); }
    assert.equal(file.contents, "# A\n");
  }
  view.selected = { file, classes: [], recognized: true, protected: false };
  panel.recordChange(file, { kind: "body", before: "# B\n", after: file.contents });
  panel.current.sections = { Skills: { hidden: true } };
  panel.commit();
  await panel.undoLayoutChange();
  assert.equal(file.contents, "# A\n");
  await panel.undoLayoutChange();
  assert.equal(file.contents, "# B\n");
  panel.recordChange(file, { kind: "body", before: "old", after: "expired" });
  await panel.undoLayoutChange();
  assert.equal(file.contents, "# B\n");
  assert.equal(panel.layoutUndo.get(file).length, 0);
});

test("both date layouts are built in and legacy Chinese or English theme names resolve cleanly", async () => {
  const { plugin } = await loadPlugin({ data: { settings: { defaultTemplate: "简洁蓝" } } });
  const visible = plugin.themes.visibleTemplates();
  assert.deepEqual(Array.from(visible, theme => theme.id), ["LapisCV", "light-timeline", "modern-sans", "right-aligned-dates", "monochrome"]);
  const rightAligned = visible.find(theme => theme.id === "right-aligned-dates");
  assert.equal(rightAligned.builtIn, true);
  assert.equal(plugin.themes.themeName(rightAligned), "Right-aligned dates");
  assert.equal(plugin.themes.visibleTemplates("简洁蓝").length, visible.length + 1);
  assert.equal(plugin.themes.visibleTemplates("minimal-blue").length, visible.length + 1);
  for (const [alias, id] of [
    ["简洁蓝", "minimal-blue"],
    ["Minimal Blue", "minimal-blue"],
    ["时间轴", "light-timeline"],
    ["Light timeline", "light-timeline"],
    ["现代无衬线", "modern-sans"],
    ["Modern Sans", "modern-sans"],
    ["日期靠右", "right-aligned-dates"],
    ["Right-aligned dates", "right-aligned-dates"],
    ["黑白 ATS", "monochrome"],
    ["Monochrome (ATS-friendly)", "monochrome"],
    ["Classic Serif", "LapisCV"],
  ]) {
    assert.equal(plugin.themes.templateId(alias), id);
  }
  assert.equal(plugin.layouts.noteLayout({ classes: [], sections: {} }).template, "minimal-blue");
});

test("built-in aliases preserve custom CSS names and new samples keep string-valued custom IDs", async () => {
  const css = "h2 { color: red; }";
  const { plugin, writes } = await loadPlugin({
    data: { settings: { defaultTemplate: "1e3" } },
    templates: { "modern-sans": css, "Timeline": css, "1e3": css },
  });
  const { themes } = plugin;
  assert.equal(themes.templateId("modern-sans"), "modern-sans");
  assert.equal(themes.templates.get("modern-sans").css, css);
  assert.equal(themes.templateId("Modern Sans"), "builtin/modern-sans");
  assert.equal(themes.themeName(themes.templates.get("builtin/modern-sans")), "Modern Sans");
  assert.equal(themes.templateId("timeline"), "Timeline");
  plugin.presentation.scheduleReadingStyles = () => {};
  const existing = themes.templates.get("modern-sans");
  assert.equal(await themes.saveTemplate(existing.label, "", existing), existing.id);
  assert.equal(themes.templates.get("modern-sans").css, "");
  await assert.rejects(themes.saveTemplate("Modern Sans", ""), /theme name/i);
  assert.equal(themes.templateId("时间轴"), "light-timeline");
  await plugin.files.createExampleResume();
  assert.match(writes[0].contents, /^resume_style: "1e3"$/m);
});

test("opening the workbench with only regular notes stays on the empty state instead of forcing the picker", async () => {
  const regular = note("Daily/2026-11-29.md", {}, "# Notes\n");
  regular.stat = { mtime: 1 };
  const { plugin, viewFactory, workspace } = await loadPlugin({ notes: new Map([[regular.path, regular]]) });
  let pickerOpened = 0;
  let leaf;
  workspace.getActiveViewOfType = () => null;
  workspace.getLeaf = () => {
    const view = viewFactory({ app: plugin.app });
    view.openPicker = () => { pickerOpened++; };
    leaf = {
      view,
      async setViewState() {},
    };
    return leaf;
  };
  workspace.revealLeaf = async () => {};
  workspace.setActiveLeaf = () => {};
  const opened = await plugin.open();
  assert.equal(opened, leaf.view);
  assert.equal(pickerOpened, 0);
});

test("multi-page status tooltips format singular, plural and mixed page breaks naturally", async () => {
  for (const [language, cases] of [
    ["en", [
      [[2, 1, 0], "2 estimated pages · 1 manual page break."],
      [[3, 2, 0], "3 estimated pages · 2 manual page breaks."],
      [[2, 0, 1], "2 estimated pages · 1 automatic page break."],
      [[3, 0, 2], "3 estimated pages · 2 automatic page breaks."],
      [[3, 1, 1], "3 estimated pages · Page breaks: 1 manual, 1 automatic."],
    ]],
    ["zh", [
      [[2, 1, 0], "预计 2 页，含 1 处手动分页。"],
      [[2, 0, 1], "预计 2 页，含 1 处自动分页。"],
      [[3, 1, 1], "预计 3 页，含 1 处手动分页、1 处自动分页。"],
    ]],
  ]) {
    const { plugin, viewFactory } = await loadPlugin({ language });
    const view = viewFactory({ app: plugin.app });
    for (const [args, expected] of cases) {
      assert.equal(view.preview.pageGuideDetail(...args), expected);
    }
  }
});

test("density, reset and failed fitting preserve recoverable legacy appearance values", async () => {
  const { plugin, viewFactory } = await loadPlugin();
  const view = viewFactory({ app: plugin.app });
  const panel = view.layout;
  const file = note("Legacy.md", { type: "resume-draft" });
  view.selected = { file, recognized: true, classes: [] };
  const original = { sectionGap: 8, listGap: 2, accent: "#345678" };
  panel.current = layoutFor([], { appearance: original });
  panel.savedLayout = panel.lastCommittedLayout = { ...panel.current };
  panel.update = panel.queueLayoutSave = () => {};
  panel.setDensity("compact");
  assert.deepEqual({ ...panel.current.appearance }, { accent: "#345678" });
  await panel.undoLayoutChange();
  assert.deepEqual({ ...panel.current.appearance }, original);
  panel.resetLayout();
  assert.deepEqual({ ...panel.current.appearance }, {});
  panel.resetLayout();
  assert.deepEqual({ ...panel.current.appearance }, original);
  view.preview.renderedFile = file;
  view.preview.pageMetrics = () => ({ overflow: true, used: 400, printable: 270 });
  view.preview.visiblePageBreaks = () => 0;
  view.preview.updateLayout = () => {};
  panel.fitToPage();
  assert.deepEqual({ ...panel.current.appearance }, original);
  assert.equal(panel.current.density, "standard");
});
