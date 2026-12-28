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

async function loadPlugin({ language = "en", data, notes = new Map(), templates = {}, plugins, registerPropertyType } = {}) {
  const notices = [];
  const sandbox = {
    module: {},
    require(name) {
      if (name === "@codemirror/state") return {
        StateField: { define: field => field },
        StateEffect: { define: () => ({ of(value) { return { value, is: type => type === this }; } }) },
      };
      if (name === "@codemirror/view") {
        const range = spec => ({ range: (from, to = from) => ({ ...spec, from, to }) });
        return {
          ViewPlugin: { define: create => create },
          Decoration: { set: ranges => ranges, mark: range, line: range, replace: range, none: [] },
        };
      }
      assert.equal(name, "obsidian");
      return {
        FileView, MarkdownView, TFolder, getFrontMatterInfo: frontMatterInfo,
        setIcon(element, icon) { element.icon = icon; },
        editorInfoField: "info", editorLivePreviewField: "live",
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
  const commands = new Map();
  let ribbon;
  Object.assign(plugin, {
    manifest,
    registerPropertyType,
    app: { workspace, metadataCache, vault, plugins, fileManager: {
      async processFrontMatter(file, update) { update(file.properties); },
    } },
    loadData: async () => data,
    saveData: async value => { persisted.push(structuredClone(value)); },
    registerView(type, factory) {
      assert.equal(type, manifest.id);
      viewFactory = factory;
    },
    addCommand(value) { commands.set(value.id, value); },
    addRibbonIcon(icon, title, callback) { ribbon = { icon, title, callback }; },
    addSettingTab() {},
    register(cleanup) { cleanups.push(cleanup); },
    registerEvent() {},
    registerEditorExtension(extension) { plugin.editorExtension = extension; },
    registerMarkdownPostProcessor() {},
  });
  await plugin.onload();
  return { plugin, viewFactory, command: commands.get("open"), commands, ribbon, listeners, cleanups, writes, persisted, notices, workspace, vault };
}

function note(filePath, properties, contents = "") {
  return { path: filePath, extension: "md", basename: path.basename(filePath, ".md"), properties, contents };
}

function menuItems(render) {
  const items = [];
  render({ addItem: add => add({
    setTitle(title) { this.title = title; return this; },
    setIcon() { return this; },
    onClick(click) { items.push({ title: this.title, click }); return this; },
  }) });
  return items;
}

function control(options = {}) {
  return {
    ...options.attr,
    children: [], textContent: options.text ?? "", classes: new Set(options.cls?.split(" ")),
    events: {}, hidden: false, disabled: false, style: {}, dataset: {}, isConnected: true, offsetHeight: 24,
    createEl(tag, options) {
      const child = control(options);
      child.tag = tag;
      child.ownerDocument = this.ownerDocument;
      Object.defineProperty(child, "parentElement", { value: this });
      this.children.push(child);
      return child;
    },
    createDiv(options) { return this.createEl("div", options); },
    createSpan(options) { return this.createEl("span", options); },
    setText(text) { this.textContent = text; },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
    empty() { this.children = []; },
    remove() { this.parentElement.children = this.parentElement.children.filter(child => child !== this); },
    closest(selectors) {
      if (selectors.split(", ").some(s => s.startsWith(".") ? this.classes.has(s.slice(1))
        : s === "button:not(.resume-layout-section-label)" && this.tag === "button" && !this.classes.has("resume-layout-section-label"))) return this;
      return this.parentElement?.closest(selectors) ?? null;
    },
    getBoundingClientRect() { return { top: 0, height: 32, left: 0, right: 220 }; },
    scrollIntoView() { this.scrolled = true; },
    setPointerCapture(id) { this.captured = id; },
    contains(target) { return target === this || this.children.some(node => node.contains(target)); },
    querySelectorAll(tag) { return this.children.flatMap(child => [...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)]); },
    toggleClass(name, on) { if (on) this.classes.add(name); else this.classes.delete(name); },
    addEventListener(name, fn) { this.events[name] = fn; },
    focus() { this.focused = true; if (this.ownerDocument) this.ownerDocument.activeElement = this; },
  };
}

async function workbench(file, language = "zh") {
  const runtime = await loadPlugin({ language, notes: new Map([[file.path, file]]) });
  const { plugin, viewFactory } = runtime;
  plugin.files.onLayoutChange = () => {};
  const view = viewFactory({ app: plugin.app });
  const { layout, editor } = view;
  Object.assign(view, {
    file, editButton: control(), inspectorButton: control(), body: control(), fileTitle: control(),
    filePath: control(), pickButton: control(), toggleInspector(value) { this.inspectorCollapsed = value; },
    setPanel(mode) { this.panelMode = mode; }, show() {},
  });
  Object.assign(editor, {
    toolbar: { syncAvailability() {} }, sourcePane: control(), sourceStatus: control(),
    sourceField: { ...control(), setSelectionRange() {} }, retrySourceSave: control(),
    sourceConflict: control(), sourceConflictMessage: control(),
  });
  view.preview.staleBanner = control();
  layout.fitButton = control();
  layout.mountLayoutActions(control());
  layout.update = () => layout.updateLayoutActions();
  const refresh = () => {
    const prior = view.selected;
    const note = plugin.catalog.resume(file, true);
    note.protectionReason = plugin.catalog.protectionReason(note);
    note.protected = !!note.protectionReason;
    view.selected = note;
    layout.selectResume(note, prior, !!prior);
    view.updateFileTitle();
    editor.syncSourceControls();
    layout.updateLayoutActions();
  };
  refresh();
  return { ...runtime, view, layout, editor, refresh };
}

test("the native file menu opens exactly one target without writing, even for display-only notes", async () => {
  const plain = note("Note.md", { project: "Example" }, "# Name");
  const daily = note("Daily.md", { resume_layout_enabled: true });
  const draft = note("Draft.md", { resume_style: "日期靠右", resume_layout_enabled: false });
  const application = note("Application.md", { type: "application", resume: "[[Draft]]" });
  const source = note("Original.md", {});
  const master = note("Master.md", { type: "master-resume", source: "[[Original]]" });
  const notes = new Map([plain, daily, draft, application, master, source].map(file => [file.path, file]));
  const registrations = [];
  const { plugin, listeners, persisted, writes } = await loadPlugin({
    language: "zh", notes, registerPropertyType: (...args) => registrations.push(args),
  });
  assert.deepEqual(registrations, [["resume_layout_enabled", "checkbox"]]);
  const original = structuredClone(notes);
  const opened = [];
  plugin.open = path => opened.push(path);
  let updates = 0;
  plugin.app.fileManager.processFrontMatter = () => { updates++; };
  for (const [file, title, target] of [
    [plain, "用简历工坊预览…", plain], [daily, "用简历工坊预览…", daily],
    [draft, "用简历工坊打开", draft], [master, "用简历工坊打开", master],
    [application, "在简历工坊打开关联简历", draft], [source, "在简历工坊打开关联简历", master],
    [{ path: "image.png", extension: "png" }],
  ]) {
    const items = menuItems(menu => listeners.get("file-menu")(menu, file));
    assert.deepEqual(items.map(item => item.title), title ? [title] : []);
    await items[0]?.click();
    assert.deepEqual(opened.splice(0), target ? [target.path] : []);
  }
  assert.deepEqual([updates, notes, writes, persisted], [0, original, [], []]);
});

test("a display-only note uses the default note layout but never queues workbench saves or native print styling", async () => {
  const file = note("Note.md", { tags: ["简历", "resume"] });
  const { plugin, viewFactory } = await loadPlugin({
    notes: new Map([[file.path, file]]), data: { settings: { defaultTemplate: "日期靠右" } },
  });
  for (const value of [undefined, "true", false, null]) {
    file.properties.resume_layout_enabled = value;
    assert.equal(plugin.presentation.styleFor(file), undefined);
  }
  file.properties.resume_layout_enabled = true;
  assert.equal(plugin.catalog.resume(file), null);
  const preview = plugin.catalog.resume(file, true);
  assert.equal(preview.recognized, false);
  assert.equal(preview.noteLayoutActive, true);
  assert.equal(plugin.presentation.styleFor(file).attrs["data-resume-note"], "right-aligned-dates");
  const print = { dataset: {} };
  plugin.presentation.styleNativePrint(print, file);
  assert.deepEqual(print.dataset, {});
  const list = {};
  plugin.presentation.scheduleReadingStyles = () => {};
  plugin.presentation.postProcess({ closest: () => null, matches: () => false, querySelectorAll: () => [list] },
    { sourcePath: file.path, getSectionInfo: () => ({ lineStart: 8 }) });
  assert.equal(plugin.presentation.listLines.get(list).line, 8);
  const view = viewFactory({ app: plugin.app });
  view.selected = preview;
  view.layout.fitButton = {};
  view.layout.update = () => {};
  view.layout.queueLayoutSave = () => assert.fail("preview scheduled an automatic save");
  view.layout.selectResume(preview, null, false);
  view.layout.selectTemplate("light-timeline");
  view.layout.setDensity("compact");
  assert.deepEqual(file.properties, { tags: ["简历", "resume"], resume_layout_enabled: true });
});

test("the note-layout command follows effective display state and never writes to protected files or applications", async () => {
  const plain = note("Regular.md", {});
  const daily = note("Only.md", { resume_layout_enabled: true });
  const draft = note("Draft.md", { resume_style: "时间轴", resume_layout: { paper: "Letter" } });
  const frozen = note("Submitted.md", { type: "tailored-resume" });
  const application = note("Application.md", { type: "application", status: "ready", resume: "[[Submitted]]", resume_layout_enabled: true });
  const locked = [
    frozen, application, note("Master.md", { type: "master-resume" }),
    note("Sources/Input.md", { resume_layout_enabled: true }),
    note("Explicit.md", { resume_protected: true, type: "resume-draft" }),
    note("Archived.md", { status: "source-preserved", resume_style: "modern-sans" }),
  ];
  const notes = new Map([plain, daily, draft, ...locked].map(file => [file.path, file]));
  const { plugin, commands, listeners, workspace, notices } = await loadPlugin({ notes, data: { settings: { protectedFolders: ["Sources"] } } });
  plugin.files.onLayoutChange = () => {};
  const command = commands.get("toggle-note-layout");
  assert.equal(command.name, "Toggle resume layout in note");
  let active;
  workspace.getActiveViewOfType = () => active && { file: active };
  assert.equal(command.checkCallback(true), false);
  for (active of [plain, ...locked]) {
    assert.equal(menuItems(menu => listeners.get("file-menu")(menu, active)).length, 1);
    assert.equal(command.checkCallback(true), false);
    assert.equal(command.checkCallback(false), false);
  }
  for (const file of locked) {
    await assert.rejects(plugin.files.setNoteLayoutEnabled(file, false), /editable note/);
  }
  assert.equal(plugin.catalog.resumeForNote(application).file, frozen);
  assert.equal(plugin.presentation.styleFor(application), undefined);
  active = draft;
  assert.equal(command.checkCallback(true), true);
  assert.equal(Object.hasOwn(draft.properties, "resume_layout_enabled"), false);
  for (const next of [false, true]) {
    assert.equal(command.checkCallback(false), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(draft.properties, { resume_style: "时间轴", resume_layout: { paper: "Letter" }, resume_layout_enabled: next });
    assert.equal(!!plugin.presentation.styleFor(draft), next);
    assert.equal(notices.at(-1), plugin.t(next ? "noteLayoutEnabled" : "noteLayoutDisabled"));
  }
  active = daily;
  assert.equal(command.checkCallback(false), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(daily.properties, { resume_layout_enabled: false });
  assert.equal(command.checkCallback(true), false);
});

test("note layout writes reject pending edits, deleted files and protection added during submission", async () => {
  const file = note("Note.md", { type: "resume-draft" });
  const notes = new Map([[file.path, file]]);
  const { plugin, workspace } = await loadPlugin({ notes });
  plugin.files.onLayoutChange = () => {};
  const write = () => plugin.files.setNoteLayoutEnabled(file, false);
  workspace.getLeavesOfType = () => [{ view: { file, getMode: () => "source", editor: { getValue: () => "pending" } } }];
  await assert.rejects(write(), { message: plugin.t("sourceBusy") });
  workspace.getLeavesOfType = () => [];
  notes.delete(file.path);
  await assert.rejects(write(), { message: plugin.t("editableLayoutRequired") });
  notes.set(file.path, file);
  plugin.app.fileManager.processFrontMatter = async (file, update) => {
    file.properties.resume_protected = true;
    update(file.properties);
  };
  await assert.rejects(write(), { message: plugin.t("editableLayoutRequired") });
  assert.deepEqual(file.properties, { type: "resume-draft", resume_protected: true });
  delete file.properties.resume_protected;
  const replacement = note(file.path, { type: "resume-draft" });
  plugin.app.fileManager.processFrontMatter = async (_, update) => {
    notes.set(file.path, replacement);
    update(replacement.properties);
  };
  await assert.rejects(write(), { message: plugin.t("editableLayoutRequired") });
  assert.deepEqual(replacement.properties, { type: "resume-draft" });
});

test("legacy resumes turn off in one click, follow native property changes and keep paper undo history", async () => {
  const initial = { resume_style: "modern-sans", resume_density: "compact",
    resume_layout: { paper: "Letter", top: 12 }, resume_sections: { Skills: { display: "tags" } } };
  const file = note("Legacy.md", structuredClone(initial), "# Example");
  const { view, layout, plugin, notices, refresh } = await workbench(file);
  assert.equal(view.selected.noteLayoutActive, true);
  assert.equal(layout.applyTemplateButton.hidden, true);
  assert.equal(layout.noteLayoutToggleRow.hidden, false);
  assert.equal(layout.noteLayoutToggle.checked, true);
  assert.deepEqual(file.properties, initial);
  const previous = { kind: "layout", before: { ...layout.current } };
  layout.recordChange(file, previous);
  layout.noteLayoutToggle.checked = false;
  const changing = layout.noteLayoutToggle.events.change();
  assert.equal(layout.noteLayoutToggle.disabled, true);
  await changing;
  assert.equal(layout.noteLayoutToggle.disabled, false);
  assert.equal(layout.noteLayoutToggle.checked, false);
  assert.deepEqual(file.properties, { ...initial, resume_layout_enabled: false });
  assert.equal(plugin.presentation.styleFor(file), undefined);
  assert.equal(notices.at(-1), plugin.t("noteLayoutDisabled"));
  assert.equal(view.selected.recognized, true);
  layout.noteLayoutToggle.checked = true;
  await layout.noteLayoutToggle.events.change();
  assert.equal(plugin.presentation.styleFor(file).attrs["data-resume-note"], "modern-sans");
  assert.deepEqual(file.properties, { ...initial, resume_layout_enabled: true });
  file.properties.resume_layout_enabled = false;
  refresh();
  assert.equal(layout.noteLayoutToggle.checked, false);
  delete file.properties.resume_layout_enabled;
  refresh();
  assert.equal(layout.noteLayoutToggle.checked, true);
  assert.deepEqual([...layout.layoutUndo.get(file)], [previous]);
  assert.equal(file.contents, "# Example");
});

test("the workbench rolls failed toggles back, hides protected controls and lets a display-only note opt out", async () => {
  const file = note("Legacy.md", { resume_layout_enabled: true });
  const { view, layout, notices, plugin, workspace, refresh } = await workbench(file);
  assert.equal(layout.applyTemplateButton.hidden, false);
  assert.equal(layout.noteLayoutToggleRow.hidden, false);
  workspace.getLeavesOfType = () => [{ view: { file, getMode: () => "source", editor: { getValue: () => "editing" } } }];
  layout.noteLayoutToggle.checked = false;
  await layout.noteLayoutToggle.events.change();
  assert.equal(layout.noteLayoutToggle.checked, true);
  assert.equal(layout.noteLayoutToggle.disabled, false);
  assert.equal(notices.at(-1), plugin.t("sourceBusy"));
  workspace.getLeavesOfType = () => [];
  layout.noteLayoutToggle.checked = false;
  await layout.noteLayoutToggle.events.change();
  assert.deepEqual(file.properties, { resume_layout_enabled: false });
  assert.equal(view.selected.recognized, false);
  assert.equal(layout.noteLayoutToggleRow.hidden, true);
  assert.equal(layout.noteLayoutToggleHint.hidden, true);
  assert.match(layout.layoutHint.textContent, /保留普通样式/);
  assert.equal(view.filePath.title, layout.layoutHint.textContent);
  delete file.properties.resume_layout_enabled;
  refresh();
  assert.equal(view.selected.noteLayoutActive, false);
  file.properties.type = "master-resume";
  refresh();
  assert.equal(view.editButton.textContent, "创建副本并编辑");
  assert.equal(layout.applyTemplateButton.hidden, true);
  assert.equal(layout.noteLayoutToggleRow.hidden, true);
  assert.equal(layout.noteLayoutToggleHint.hidden, true);
  assert.equal(layout.layoutHint.textContent, plugin.t("localPreviewHelp"));
});

test("a pending note toggle never changes the next file's checkbox, even if the write fails", async () => {
  for (const fail of [false, true]) {
    const initial = note("First.md", { type: "resume-draft" });
    const other = note("Next.md", { type: "resume-draft", resume_layout_enabled: !fail });
    const { plugin, layout, view, notices } = await workbench(initial);
    let finish;
    plugin.files.setNoteLayoutEnabled = (file, enabled) => new Promise((resolve, reject) => {
      finish = () => {
        if (fail) return reject(new Error("Write failed"));
        file.properties.resume_layout_enabled = enabled;
        resolve();
      };
    });
    layout.noteLayoutToggle.checked = false;
    const pending = layout.noteLayoutToggle.events.change();
    view.file = other;
    view.selected = plugin.catalog.resume(other);
    layout.updateLayoutActions();
    finish();
    await pending;
    assert.equal(view.selected.file, other);
    assert.equal(view.selected.noteLayoutActive, !fail);
    assert.equal(layout.noteLayoutToggle.checked, !fail);
    assert.equal(layout.noteLayoutToggle.disabled, false);
    assert.equal(other.properties.resume_layout_enabled, !fail);
    assert.equal(initial.properties.resume_layout_enabled, fail ? undefined : false);
    if (fail) assert.equal(notices.at(-1), "Write failed");
  }
});

test("Save as resume immediately unlocks the editor and sections while preserving all three display preferences", async () => {
  for (const value of [undefined, false, true]) {
    const file = note("Plain.md", value == null ? {} : { resume_layout_enabled: value }, "# Name");
    const { view, layout, notices, plugin } = await workbench(file);
    let renders = 0;
    view.sections.render = () => { assert.equal(view.selected.recognized, true); renders++; };
    assert.equal(view.filePath.textContent, "预览模式");
    assert.equal(view.editButton.textContent, "保存并编辑");
    assert.ok(layout.applyTemplateButton.classes.has("mod-cta"));
    assert.equal(layout.applyTemplateButton.textContent, "保存为简历");
    assert.equal(layout.noteLayoutToggleRow.hidden, value !== true);
    if (value === false) {
      assert.match(layout.layoutHint.textContent, /保留普通样式/);
      assert.equal(view.filePath.title, layout.layoutHint.textContent);
    } else {
      assert.equal(layout.layoutHint.textContent, plugin.t("previewOnly"));
      assert.equal(view.filePath.title, plugin.t("previewHelp"));
    }
    assert.equal(await layout.saveNoteLayout(), true);
    assert.equal(renders, 1);
    assert.equal(view.filePath.hidden, true);
    assert.equal(view.editButton.textContent, "编辑内容");
    assert.equal(view.selected.recognized, true);
    assert.equal(view.selected.noteLayoutActive, value !== false);
    assert.equal(layout.applyTemplateButton.hidden, true);
    assert.equal(layout.noteLayoutToggleRow.hidden, false);
    assert.equal(layout.noteLayoutToggle.checked, value !== false);
    assert.equal(Object.hasOwn(file.properties, "resume_layout_enabled"), value !== undefined);
    assert.equal(file.properties.resume_layout_enabled, value);
    assert.equal(file.properties.resume_style, layout.current.template);
    assert.equal(file.properties.resume_density, layout.current.density);
    assert.equal(file.properties.resume_layout.paper, "A4");
    assert.equal(!!plugin.presentation.styleFor(file), value !== false);
    assert.equal(notices.at(-1), "已保存为简历");
  }
});

test("preview double-click offers guidance without writing, while Save and edit saves once and opens the body", async () => {
  const file = note("Text.md", {}, "# Example\n\n## Work");
  const { view, editor, layout, plugin, notices } = await workbench(file, "en");
  const target = { closest: () => null };
  const block = { contains: () => true, matches: () => false };
  Object.assign(view.preview, { rendered: block, renderedFile: file, renderedBody: file.contents });
  editor.previewBlocks = [{ element: block, line: 0 }];
  view.inspectorCollapsed = true;
  view.panelMode = "content";
  assert.equal(view.editButton.textContent, "Save and edit");
  assert.equal(view.editButton.title, "Save as a resume to edit the text here");
  await editor.focusSourceFromPreview({ target, preventDefault() {} }, true);
  assert.equal(view.inspectorCollapsed, false);
  assert.equal(view.panelMode, "layout");
  assert.equal(layout.applyTemplateButton.focused, true);
  assert.equal(notices.at(-1), plugin.t("previewDoubleClickHint"));
  assert.equal(editor.edit, null);
  assert.deepEqual(file.properties, {});
  assert.equal(file.contents, "# Example\n\n## Work");
  let writes = 0;
  plugin.app.fileManager.processFrontMatter = async (target, update) => { writes++; update(target.properties); };
  const saving = editor.openEditor();
  assert.equal(view.editButton.disabled, true);
  await editor.openEditor();
  await saving;
  assert.equal(writes, 1);
  assert.ok(file.properties.resume_style);
  assert.equal(editor.edit.file, file);
  assert.equal(editor.edit.text, file.contents);
  assert.deepEqual(notices, [plugin.t("previewDoubleClickHint")]);
  assert.equal(editor.sourceField.focused, true);
  assert.equal(view.editButton.textContent, "Done editing");
  assert.equal(view.editButton.disabled, false);
});

test("Save and edit aborts on failure or a file switch during the save", async () => {
  const file = note("Original.md", {});
  const { view, editor, plugin, notices } = await workbench(file);
  plugin.files.writeNoteLayout = async () => { throw new Error("Save failed"); };
  await editor.openEditor();
  assert.equal(notices.at(-1), "Save failed");
  assert.equal(view.editButton.disabled, false);
  assert.equal(view.selected.recognized, false);
  assert.equal(editor.edit, null);
  const other = note("Other.md", {});
  plugin.files.writeNoteLayout = async () => { view.file = other; view.selected = plugin.catalog.resume(other, true); };
  await editor.openEditor();
  assert.equal(editor.edit, null);
  assert.equal(view.selected.recognized, false);
  assert.equal(view.editButton.disabled, false);
  assert.deepEqual(other.properties, {});
});

test("Save and edit stops if protection changes while the saved text is being read", async () => {
  const file = note("New.md", { resume_layout_enabled: false }, "# Draft");
  const { editor, view, layout, vault, refresh } = await workbench(file, "en");
  assert.match(layout.layoutHint.textContent, /keep the note’s current appearance/);
  const read = vault.read;
  vault.read = async current => {
    if (current.properties.resume_style) {
      current.properties.resume_protected = true;
      refresh();
    }
    return read(current);
  };
  await editor.openEditor();
  assert.equal(view.selected.protected, true);
  assert.equal(editor.edit, null);
  assert.equal(view.editButton.textContent, "Copy and edit");
  assert.equal(view.editButton.disabled, false);
  assert.equal(layout.noteLayoutToggleRow.hidden, true);
  assert.equal(file.contents, "# Draft");
});

test("live preview follows saved layouts, selection, source mode and note switches without writing", async () => {
  const { plugin, writes, persisted } = await loadPlugin();
  const [field, track] = plugin.editorExtension;
  const doc = "---\ntype: resume-draft\n---\n## Work\n### Role · Team | Now\n\n## Skills\n- One\n- Two";
  const resume = note("Draft.md", { type: "resume-draft", resume_style: "日期靠右", resume_sections: { Skills: { display: "tags" } } }, doc);
  const plain = note("Note.md", {}, doc);
  let file = resume, live = true, current;
  const state = {
    doc, selection: { ranges: [{ from: 0, to: 0 }] },
    field(key) { return key === "info" ? { file } : key === "live" ? live : current; },
  };
  const update = (patch = {}) => { current = field.update(current, { state, effects: [], ...patch }); };
  const watch = track({ state, dispatch({ effects }) { update({ effects: [effects] }); } });
  current = field.create(state);
  assert.equal(current.attrs["data-resume-note"], "right-aligned-dates");
  const date = current.marks.find(mark => mark.class === "entry-date");
  assert.equal(doc.slice(date.from, date.to), "Now");
  assert.deepEqual(Array.from(current.hidden, range => doc.slice(range.from, range.to)), ["- ", "\n- "]);
  resume.properties.resume_layout_enabled = false;
  plugin.presentation.live.refresh();
  assert.equal(current.attrs["data-resume-note"], undefined);
  assert.equal(current.marks.length + current.hidden.length, 0);
  resume.properties.resume_layout_enabled = true;
  plugin.presentation.live.refresh();
  assert.equal(current.hidden.length, 2);
  state.selection = { ranges: [{ from: doc.indexOf("Role"), to: doc.indexOf("Two") }] };
  update({ selection: state.selection });
  assert.equal(current.marks.length + current.hidden.length, 0);
  state.selection = { ranges: [{ from: 0, to: 0 }] };
  update({ selection: state.selection });
  assert.equal(current.hidden.length, 2);
  resume.properties.resume_style = "现代无衬线";
  delete resume.properties.resume_sections;
  plugin.presentation.live.refresh();
  assert.equal(current.attrs["data-resume-note"], "modern-sans");
  assert.equal(current.hidden.length, 0);
  live = false;
  update();
  assert.equal(current.marks.length, 0);
  assert.equal(current.attrs["data-resume-note"], undefined);
  live = true;
  file = plain;
  update();
  assert.equal(current.marks.length, 0);
  assert.equal(current.attrs["data-resume-note"], undefined);
  file = resume;
  update();
  assert.ok(current.marks.length);
  watch.destroy();
  assert.deepEqual([writes, persisted, resume.contents], [[], [], doc]);
});

test("reading view uses the source section for embedded tags and clears styles on ordinary notes", async () => {
  const { plugin } = await loadPlugin();
  const master = note("Master.md", {
    type: "master-resume", resume_style: "时间轴",
    resume_layout: { appearance: { accent: "#334455" }, fontSize: 9 },
    resume_sections: { Skills: { display: "tags" }, Awards: { hidden: true } },
  });
  const source = note("Original.md", {});
  const headings = ["Work", "Skills", "Awards"].map((heading, index) =>
    ({ level: 2, heading, position: { start: { line: index * 10 } } }));
  plugin.app.metadataCache.getFileCache = file => ({
    frontmatter: file.properties, headings: file === source ? headings : [],
  });
  const attrs = new Map();
  const classes = new Set();
  const list = {
    closest: () => null, matches: () => false, querySelector: () => null,
    classList: {
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      remove: name => classes.delete(name),
    },
  };
  const root = {
    matches: () => false,
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name),
    querySelectorAll: selector => ["h2[data-heading], ul", ".resume-section-tags"].includes(selector) ? [list] : [],
  };
  const view = plugin.presentation;
  view.listLines.set(list, { file: source, line: 12 });
  view.styleReadingNote(root, master);
  assert.equal(attrs.get("data-resume-note"), "light-timeline");
  assert.deepEqual([...classes], ["resume-section-tags"]);
  master.properties.resume_layout_enabled = false;
  view.styleReadingNote(root, master);
  assert.equal(classes.size + attrs.size, 0);
  delete master.properties.resume_layout_enabled;
  view.styleReadingNote(root, master);
  assert.equal(attrs.get("data-resume-note"), "light-timeline");
  headings.push({ level: 2, heading: "Skills", position: { start: { line: 30 } } });
  view.styleReadingNote(root, master);
  assert.equal(classes.size, 0);
  headings.pop();
  view.styleReadingNote(root, master);
  view.styleReadingNote(root, source);
  assert.equal(classes.size + attrs.size, 0);
});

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
    assert.doesNotMatch(writes[0].contents, /^resume_layout_enabled:/m);
    const type = writes[0].contents.match(/^type: (.+)$/m)?.[1];
    assert.equal(type, "resume-draft");
    const sampleFile = note(writes[0].filePath, { type }, expected);
    assert.equal(plugin.catalog.resume(sampleFile).noteLayoutActive, true);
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
  plugin.files.onLayoutChange = () => {};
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
    const items = menuItems(({ addItem }) => {
      for (const fn of files) fn({ file, selection: { mode }, addItem });
    });
    const expected = action ? [plugin.t(action)] : [];
    assert.deepEqual(items.map(item => item.title), expected);
    await items[0]?.click();
    assert.deepEqual(opened.splice(0), target ? [target.path] : []);
    assert.deepEqual(regular.properties, {});
    assert.deepEqual(draft.properties, { type: "resume-draft" });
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
  view.selected = { file, recognized: true };
  editor.previewBlocks = [{ element: block, line: 3 }];
  let opened = 0;
  let range;
  editor.sourceField = { focus() {}, setSelectionRange(...values) { range = values; } };
  editor.toolbar = { update() {} };
  editor.scrollSourceTo = () => {};
  editor.openEditor = async () => { opened++; editor.edit = { file, text: body }; view.panelMode = "source"; };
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

test("opening a file remembers its path without writing plugin data until close or a settings save", async () => {
  const { plugin, persisted } = await loadPlugin();
  const { state } = plugin;
  state.rememberFile("First.md");
  state.rememberFile("Second.md");
  await state.saveQueue;
  assert.equal(state.lastPath, "Second.md");
  assert.deepEqual(persisted, []);
  await state.flushRecentFile();
  assert.equal(persisted[0].lastPath, "Second.md");
  state.rememberFile("Third.md");
  await state.saveSettings();
  await state.flushRecentFile();
  assert.deepEqual(persisted.map(data => data.lastPath), ["Second.md", "Third.md"]);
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

test("a current resume, recent file, preparing application or saved resume takes priority over the empty workbench", async () => {
  const plain = note("Ordinary.md", {});
  const recent = note("Recent.md", {});
  const target = note("Tailored.md", { type: "tailored-resume" });
  const application = note("Application.md", { type: "application", status: "preparing", resume: "[[Tailored]]" });
  const newest = note("Latest.md", { type: "resume-draft" });
  const notes = new Map([plain, recent, target, application, newest].map((file, mtime) => {
    file.stat = { mtime };
    return [file.path, file];
  }));
  const { plugin, viewFactory, workspace, persisted, writes } = await loadPlugin({ notes, data: { lastPath: recent.path } });
  const view = viewFactory({ app: plugin.app });
  workspace.getLeavesOfType = () => [{ view }];
  workspace.revealLeaf = async leaf => { workspace.activeLeaf = leaf; };
  const openFrom = async (file, expected) => {
    workspace.getActiveViewOfType = () => ({ file });
    const bound = [];
    view.bindFile = async chosen => bound.push(chosen);
    await plugin.open();
    assert.deepEqual(bound, [expected]);
  };
  await openFrom(newest, newest);
  await openFrom(application, target);
  await openFrom(plain, recent);
  notes.delete(recent.path);
  await openFrom(plain, target);
  application.properties.status = "draft";
  await openFrom(plain, newest);
  assert.deepEqual([writes, persisted], [[], []]);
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

test("an empty workbench can preview the active note, tracks renames and discards stale suggestions", async () => {
  const regular = note("Draft.md", {}, "# Notes\n");
  const other = note("Other.md", {}, "# Other\n");
  const notes = new Map([regular, other].map(file => [file.path, file]));
  for (const file of notes.values()) file.stat = { mtime: 1 };
  const { plugin, viewFactory, workspace, vault, listeners, writes, persisted } = await loadPlugin({ notes, language: "zh" });
  const active = Object.assign(new MarkdownView(), { file: regular });
  const events = {};
  vault.on = (name, fn) => { events[name] = fn; };
  const leaf = { app: plugin.app, async setViewState({ state }) { assert.equal(state.file, ""); } };
  const view = leaf.view = viewFactory(leaf);
  view.registerEvent = () => {};
  view.createEmptyState(control());
  view.emptyState.hidden = false;
  view.updateEmptyChoices();
  assert.ok(view.emptyExampleButton.classes.has("mod-cta"));
  assert.equal(view.emptyPickerButton.textContent, "选择已有笔记");
  workspace.getActiveViewOfType = () => active;
  workspace.getLeaf = () => leaf;
  workspace.revealLeaf = async () => { workspace.activeLeaf = leaf; };
  const opened = await plugin.open();
  assert.equal(opened.suggestedNote, regular);
  assert.equal(view.emptyPreviewButton.textContent, "预览当前笔记「Draft」");
  assert.ok(view.emptyPreviewButton.classes.has("mod-cta"));
  assert.ok(!view.emptyExampleButton.classes.has("mod-cta"));
  assert.equal(view.emptyPickerButton.textContent, "选择其他笔记");
  const bound = [];
  view.bindFile = async file => bound.push(file);
  await view.emptyPreviewButton.events.click();
  assert.deepEqual(bound, [regular]);
  assert.equal(plugin.catalog.resume(regular, true).recognized, false);
  notes.delete(regular.path);
  regular.basename = "New";
  regular.path = "New.md";
  notes.set(regular.path, regular);
  events.rename(regular, "Draft.md");
  assert.equal(view.emptyPreviewButton.textContent, "预览当前笔记「New」");
  active.file = other;
  listeners.get("active-leaf-change")({ view: active });
  assert.equal(view.emptyPreviewButton.textContent, "预览当前笔记「Other」");
  notes.delete(other.path);
  events.delete(other);
  assert.ok(!view.suggestedNote);
  assert.equal(view.emptyPreviewButton.hidden, true);
  assert.ok(view.emptyExampleButton.classes.has("mod-cta"));
  assert.equal(view.emptyPickerButton.textContent, "选择已有笔记");
  await view.emptyPreviewButton.events.click();
  assert.deepEqual(bound, [regular]);
  assert.deepEqual([regular.properties, other.properties, writes, persisted], [{}, {}, [], []]);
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
  view.preview.visiblePageBreaks = () => [];
  view.preview.updateLayout = () => {};
  panel.fitToPage();
  assert.deepEqual({ ...panel.current.appearance }, original);
  assert.equal(panel.current.density, "standard");
});

test("page count is a passive status with usage details and no second pagination entry point", async () => {
  const { view, plugin } = await workbench(note("Draft.md", { type: "resume-draft" }, "# Alex\n\n## Work\n"));
  plugin.app.loadLocalStorage = () => null;
  const center = control();
  view.preview.mountToolbar(center);
  const { pageStatus, measurement, fill } = view.preview;
  view.preview.setPageMeasurement("1 页 · 64%", "单页 · 已用 64% · 余 94 mm");
  assert.equal(pageStatus.tag, "div");
  assert.equal(pageStatus.title, "单页 · 已用 64% · 余 94 mm");
  assert.equal(measurement.textContent, "1 页 · 64%");
  assert.equal(measurement.role, "status");
  assert.equal(measurement["aria-live"], "polite");
  assert.equal(measurement["aria-label"], pageStatus.title);
  assert.equal(fill["aria-hidden"], "true");
  assert.equal(pageStatus["aria-haspopup"], undefined);
  assert.equal(pageStatus.tabindex, undefined);
  assert.equal(pageStatus.events.click, undefined);
  assert.deepEqual(pageStatus.children, [measurement, fill]);
  view.preview.setPageMeasurement("预计 2 页", "预计 2 页，含 1 处手动分页。");
  assert.equal(pageStatus.title, "预计 2 页，含 1 处手动分页。");
  assert.equal(view.pagination, undefined);
});

async function paginationWorkbench(file, language = "zh") {
  const runtime = await workbench(file, language);
  const { view, editor, layout, plugin } = runtime;
  const { preview } = view;
  const events = new Map();
  const doc = {
    defaultView: {
      requestAnimationFrame(fn) { return fn; }, cancelAnimationFrame() {},
      setTimeout(fn, delay) { return { fn, delay }; }, clearTimeout() {},
    },
    addEventListener(event, fn, capture) { assert.equal(capture, true); events.set(event, fn); },
    removeEventListener(event, fn, capture) {
      assert.equal(capture, true);
      assert.equal(fn, events.get(event));
      events.delete(event);
    },
  };
  view.contentEl = Object.assign(control(), { ownerDocument: doc });
  view.body = view.contentEl.createDiv();
  view.exportButton = control();
  plugin.app.loadLocalStorage = () => null;
  preview.mountToolbar(view.contentEl);
  layout.mountToolbar(view.contentEl);
  delete view.setPanel;
  delete view.toggleInspector;
  editor.mount = parent => {
    editor.sourcePane = parent.createDiv();
    editor.sourceField = editor.sourcePane.createEl("textarea");
    editor.sourceField.setSelectionRange = function (start, end) {
      this.selectionStart = start;
      this.selectionEnd = end;
    };
  };
  view.mountInspector(view.body);
  const panel = view.contentPanel;
  const open = () => view.contentTab.events.click();
  const jumps = [];
  view.sections.jumpToSection = index => jumps.push(index);
  const all = element => [element, ...element.children.flatMap(all)];
  const text = () => all(panel).map(el => el.textContent).join(" ");
  const buttons = label => panel.querySelectorAll("button").filter(button => button.textContent === label);
  const click = async (label, index = 0) => {
    const button = buttons(label)[index];
    assert.ok(button && !button.disabled, label + " in " + text());
    button.focus();
    await button.events.click();
  };
  function measure(kinds = [], unmeasured = 0) {
    const visible = [];
    const starts = [{ manual: false }, ...kinds.map(kind => {
      if (kind === "auto") return { manual: false };
      const embedded = kind === "embed";
      const hrElement = { closest: selector => selector === ".internal-embed" && embedded, getClientRects: () => [{}] };
      visible.push(hrElement);
      return { manual: true, embedded, hrElement };
    })];
    preview.rendered = { querySelectorAll: () => [...visible, { getClientRects: () => [] }] };
    const manual = visible.length;
    const automatic = kinds.length - manual;
    for (let i = 0; i < unmeasured; i++) visible.push({ closest: () => null, getClientRects: () => [{}] });
    layout.syncFitButton(automatic > 0, visible.length);
    preview.pageBreaksModel = preview.pageBreakModel(starts, preview.visiblePageBreaks());
    preview.setPageMeasurement("64%", "detail");
    view.sections.render();
  }
  view.show = () => {
    view.sourceMarkdown = file.contents;
    preview.renderedFile = file;
    preview.renderedBody = editor.edit?.text ?? file.contents.slice(frontMatterInfo(file.contents).contentStart).replace(/\r\n/g, "\n");
    layout.updateLayoutActions();
    measure();
  };
  const editLog = [];
  const beginEdit = () => {
    const body = preview.renderedBody;
    const field = editor.sourceField;
    editor.edit = { file, text: body, saved: file.contents, previousPanel: view.panelMode };
    editor.syncSourceControls();
    editor.showSource();
    editor.queueCursorFollow = () => {};
    editor.scrollSourceTo = offset => editLog.push(["scroll", offset]);
    Object.assign(field, {
      value: body, ownerDocument: doc, selectionStart: 0, selectionEnd: 0,
      focus(options) { doc.activeElement = field; editLog.push(["focus", options?.preventScroll]); },
    });
    doc.execCommand = (command, _ui, text) => {
      assert.equal(doc.activeElement, field);
      assert.equal(editor.sourcePane.hidden, false);
      assert.equal(panel.hidden, true);
      const { selectionStart, selectionEnd, value } = field;
      editLog.push([command, text]);
      field.value = value.slice(0, selectionStart) + text + value.slice(selectionEnd);
      editor.editedSourceChanged();
      return true;
    };
    return field;
  };
  view.show();
  return { ...runtime, preview, panel, open, text, buttons, click, measure, jumps, beginEdit, editLog, events, doc };
}

test("one right panel switches between layout, text and section cards without replacing the editor", async () => {
  const file = note("Draft.md", { type: "resume-draft" }, "## Work\n\n## Skills");
  const { view, panel, open, events, beginEdit, click, doc, editor, buttons } = await paginationWorkbench(file);
  assert.equal(view.layoutTab.textContent, "版式");
  assert.equal(view.contentTab.textContent, "栏目与分页");
  open();
  assert.equal(panel.hidden, false);
  assert.equal(buttons("新增一页").length, 1);
  assert.equal(buttons("在光标处分页").length, 0);
  const field = beginEdit();
  field.setSelectionRange(3, 5);
  assert.equal(view.layoutTab.textContent, "正文");
  assert.equal(editor.sourcePane.hidden, false);
  assert.equal(panel.hidden, true);
  open();
  assert.equal(view.contentPanel, panel);
  assert.equal(editor.sourcePane.hidden, true);
  assert.equal(buttons("在光标处分页").length, 1);
  assert.equal(buttons("新增栏目").length, 0);
  await click("新增一页");
  view.layoutTab.events.click();
  assert.equal(editor.sourceField, field);
  assert.equal(doc.activeElement, field);
  assert.equal(field.selectionStart, 3);
  assert.equal(field.selectionEnd, 5);
  assert.equal(events.size, 0);
  open();
  assert.equal(buttons("取消新增").length, 0);
  assert.equal(buttons("新增一页").length, 1);
  editor.releaseSourceEdit(editor.edit);
  assert.equal(view.layoutTab.textContent, "版式");
  assert.equal(buttons("新增栏目").length, 1);
  assert.equal(buttons("在光标处分页").length, 0);
});

test("editing temporarily reveals a collapsed sidebar and respects an unfinished theme", async () => {
  const file = note("Draft.md", { type: "resume-draft" }, "## Work\n\n## Education");
  const { view, editor, open, buttons, doc, notices } = await paginationWorkbench(file);
  let onClose;
  view.themeEditor.draft = { requestClose(continuation) { onClose = continuation; } };
  view.setPanel("css");
  await editor.openEditor();
  assert.equal(typeof onClose, "function");
  assert.equal(editor.edit, null);
  assert.equal(view.panelMode, "css");
  view.themeEditor.draft = null;
  view.setPanel("layout");
  view.toggleInspector(true);
  assert.ok(view.inspector.hidden);
  await editor.openEditor();
  assert.equal(view.inspector.hidden, false);
  assert.equal(view.panelMode, "source");
  assert.equal(doc.activeElement, editor.sourceField);
  open();
  assert.equal(buttons("新增一页").length, 1);
  view.layoutTab.events.click();
  await editor.openEditor();
  assert.ok(view.inspector.hidden);
  assert.equal(view.panelMode, "layout");
  assert.deepEqual(notices, []);
});

test("a failed background save reveals recovery instead of leaving it behind the cards", async () => {
  const file = note("Draft.md", { type: "resume-draft" }, "## A\n\n## B");
  const { view, editor, open, beginEdit, plugin } = await paginationWorkbench(file);
  const field = beginEdit();
  field.value += "\nmy edits";
  editor.editedSourceChanged();
  open();
  plugin.files.writeSourceBody = async () => { throw new Error("disk unavailable"); };
  assert.equal(await editor.saveSource(), false);
  assert.equal(view.panelMode, "source");
  assert.equal(editor.retrySourceSave.hidden, false);
  assert.equal(editor.sourceStatus.title, "disk unavailable");
  assert.equal(field.value, file.contents + "\nmy edits");
  open();
  editor.markSourceConflict(editor.edit);
  assert.ok(view.contentTab.disabled);
  await editor.resolveSourceConflict(false);
  assert.equal(view.contentTab.disabled, false);
  assert.equal(field.value, file.contents);
  open();
  assert.equal(view.panelMode, "content");
});

test("breaks inside sections and in plain notes can be found and merged exactly once", async () => {
  for (const intro of ["## 工作\n\n", ""]) {
    const body = intro + "第一段\n\n---\n\n第二段\n\n尾声";
    const file = note("Draft.md", { type: "resume-draft" }, body);
    const { open, preview, measure, click, text, layout, buttons } = await paginationWorkbench(file);
    const located = [];
    preview.scrollToPageBreak = index => located.push(index);
    measure(["source"]);
    open();
    assert.match(text(), /第 2 页.*从「第二段」开始/);
    assert.equal(buttons("并入上一页").length, 1);
    await click("第 2 页");
    assert.deepEqual(located, [1]);
    await click("并入上一页");
    assert.equal(file.contents, body.replace("---\n\n", ""));
    await layout.undoLayoutChange();
    assert.equal(file.contents, body);
  }
});

test("a break within an entry appears before subsequent section pages and merges independently", async () => {
  const body = "## Work\n\nFirst\n\n---\n\nSecond\n\n---\n\n## Education\n\nSchool";
  const file = note("Manual.md", { type: "resume-draft" }, body);
  const { measure, open, text, buttons, click, layout } = await paginationWorkbench(file);
  measure(["source", "source"]);
  open();
  assert.match(text(), /第 1–2 页.*Work.*第 2 页.*从「Second」开始.*第 3 页.*Education/);
  assert.equal(buttons("并入上一页").length, 2);
  await click("并入上一页");
  assert.equal(file.contents, body.replace("---\n\nSecond", "Second"));
  await layout.undoLayoutChange();
  assert.equal(file.contents, body);
});

test("section cards insert and remove using atomic body changes with independent layout undo", async () => {
  const prefix = "---\r\ntype: resume-draft\r\ncustom: preserve-me\r\n---\r\n";
  const original = prefix + "# Alex\r\n## A\r\ntext\r\n\r\n## Hidden\r\nskip\r\n\r\n## Projects\r\nbody\r\n";
  const file = note("Draft.md", { type: "resume-draft" }, original);
  const { view, layout, open, measure, text, click, buttons, notices } = await paginationWorkbench(file);
  layout.current.sections = { Hidden: { hidden: true } };
  measure();
  open();
  await click("新增一页");
  assert.equal(buttons("Hidden").length, 0);
  await click("Projects");
  const inserted = original.replace("## Projects", "---\r\n\r\n## Projects");
  assert.equal(file.contents, inserted);
  assert.equal(notices.at(-1), "已移动栏目");
  assert.equal(layout.layoutUndo.get(file).at(-1).kind, "body");
  assert.equal(layout.undoLayoutButton.disabled, false);
  await layout.undoLayoutChange();
  assert.equal(file.contents, original);
  open();
  await click("新增一页");
  await click("Projects");
  measure(["source"]);
  assert.equal(buttons("新增一页").length, 0);
  assert.equal(buttons("并入上一页").length, 1);
  assert.match(text(), /第 2 页.*Projects/);
  await click("并入上一页");
  assert.equal(file.contents, original);
  assert.equal(notices.at(-1), "已取消手动分页");
  await layout.undoLayoutChange();
  assert.equal(file.contents, inserted);
  assert.equal(view.editor.edit, null);
});

test("cursor insertion and removal use the focused native textarea, debounce saves and locate both sides", async () => {
  const body = "# Alex\n\n- first bullet\n\n## Projects\ntext";
  const file = note("Draft.md", { type: "resume-draft" }, body);
  const { plugin, view, editor, layout, preview, beginEdit, open, click, editLog, measure, notices } = await paginationWorkbench(file);
  const field = beginEdit();
  plugin.files.writeContent = plugin.files.writeSourceBody = () => assert.fail("must use input debounce");
  open();
  await click("在光标处分页");
  assert.match(notices.at(-1), /不能在简历最开头/);
  assert.equal(editor.edit.text, body);
  editLog.length = 0;
  field.setSelectionRange(12, 12);
  open();
  await click("在光标处分页");
  const inserted = body.replace("## Projects", "---\n\n## Projects");
  assert.deepEqual(editLog, [["focus", true], ["insertText", "\n\n---\n\n"]]);
  assert.equal(field.value, inserted);
  assert.equal(editor.edit.text, inserted);
  assert.equal(editor.edit.previewTimer.delay, 160);
  assert.equal(editor.edit.saveTimer.delay, 500);
  assert.equal(field.selectionStart, inserted.indexOf("## Projects"));
  view.show();
  measure(["source"]);
  preview.scrollToPageBreak = index => editLog.push(["guide", index]);
  open();
  await click("第 2 页");
  const offset = inserted.indexOf("---");
  assert.deepEqual(editLog.slice(-3), [["guide", 1], ["focus", true], ["scroll", offset]]);
  assert.equal(field.value.slice(field.selectionStart, field.selectionEnd), "---");
  open();
  await click("在光标处分页");
  assert.equal(notices.at(-1), "该位置附近已有手动分页。");
  open();
  await click("并入上一页");
  assert.deepEqual(editLog.slice(-3), [["focus", true], ["insertText", "\n\n"], ["scroll", body.indexOf("## Projects")]]);
  assert.equal(field.value, body);
  assert.equal(editor.edit.text, body);
  assert.equal(layout.layoutUndo.has(file), false);
  assert.equal(file.contents, body);
});

test("protected and preview notes only locate, and conflicts return to the editor without changing the text", async () => {
  for (const [properties, expected, conflict] of [
    [{ type: "master-resume" }, /只读文件/],
    [{ type: "resume-draft", resume_protected: true }, /只读文件/],
    [{ resume_layout_enabled: true }, /保存为简历/],
    [{ type: "resume-draft" }, /保存冲突/, true],
  ]) {
    const body = "## A\n\n---\n\n## B";
    const file = note("Note.md", properties, body);
    const { view, panel, editor, beginEdit, editLog, preview, layout, open, text, measure, buttons, click } = await paginationWorkbench(file);
    if (conflict) beginEdit();
    measure(["source"]);
    open();
    if (conflict) {
      editor.markSourceConflict(editor.edit);
      assert.equal(view.panelMode, "source");
      assert.ok(view.contentTab.disabled);
      assert.ok(panel.hidden);
      assert.match(editor.sourceStatus.textContent, expected);
      assert.equal(editor.sourceConflict.hidden, false);
    } else {
      assert.match(text(), expected);
      preview.scrollToPageBreak = index => editLog.push(["guide", index]);
      await click("第 2 页");
      assert.deepEqual(editLog, [["guide", 1]]);
    }
    assert.doesNotMatch(text(), /新增一页|在光标处分页/);
    assert.equal(buttons("并入上一页").length, 0);
    assert.equal(await editor.applyBodyPatch({ start: 4, end: 11, text: "\n\n" }, "pageBreakRemoved", body), false);
    assert.equal(await editor.applyBodyPatch({ start: 4, end: 4, text: "\n\n---\n\n" }, "pageBreakInserted", body), false);
    assert.equal(file.contents, body);
    assert.equal(layout.layoutUndo.has(file), false);
    assert.equal(!!editor.edit, !!conflict);
  }
});

test("only a complete live HR sequence binds ranges, with embedded rules kept separate", async () => {
  const body = "## A\n\n---\n\n## B";
  const file = note("Draft.md", { type: "resume-draft" }, body);
  const { open, measure, preview, buttons, text, click, editor } = await paginationWorkbench(file, "en");
  const located = [];
  preview.scrollToPageBreak = index => located.push(index);
  measure(["source", "html"]);
  open();
  assert.equal(buttons("Merge with previous").length, 0);
  assert.equal(buttons("Page 2").length, 1);
  assert.equal(buttons("Page 3").length, 1);
  assert.equal(buttons("Add page").length, 0);
  assert.match(text(), /custom HTML/);
  await click("Page 3");
  assert.deepEqual(located, [2]);
  assert.equal(editor.edit, null);
  measure(["embed", "source"]);
  open();
  assert.equal(buttons("Merge with previous").length, 1);
  assert.equal(preview.pageBreaksModel.starts[1].sourceBreak, null);
  assert.equal(preview.pageBreaksModel.starts[2].sourceBreak.start, body.indexOf("---"));
  assert.match(text(), /Page 3.*Starts at “B”/);
  measure(["embed"]);
  open();
  assert.equal(buttons("Merge with previous").length, 0);
  assert.equal(file.contents, body);
});

test("one visible HR cannot delete a lookalike inside a multiline comment", async () => {
  const body = "## Work\nDetails <!-- draft\n***\nprivate\n-->\n---\n## Projects";
  const file = note("Comment.md", { type: "resume-draft" }, body);
  const { open, measure, text, click, layout } = await paginationWorkbench(file);
  measure(["source"]);
  open();
  assert.match(text(), /第 2 页.*Projects/);
  await click("并入上一页");
  assert.equal(file.contents, body.replace("\n---\n", "\n\n"));
  await layout.undoLayoutChange();
  assert.equal(file.contents, body);
});

test("automatic fitting stays in the toolbar and refreshes the right panel only for automatic overflow", async () => {
  const file = note("Draft.md", { type: "resume-draft" }, "## A\n\n---\n\n## B");
  const { view, open, measure, text, buttons, layout, panel } = await paginationWorkbench(file, "en");
  measure(["source", "auto"]);
  open();
  assert.match(text(), /Pages 2–3/);
  assert.ok(layout.fitButton.hidden);
  assert.equal(buttons("Fit to one page").length, 0);
  file.contents = "## A\n\n## B";
  view.show();
  measure(["auto"]);
  assert.match(text(), /Pages 1–2/);
  assert.equal(layout.fitButton.hidden, false);
  let fitted = 0;
  layout.fitToPage = () => { fitted++; measure(); };
  await layout.fitButton.events.click();
  assert.equal(fitted, 1);
  assert.equal(panel.hidden, false);
  assert.match(text(), /Page 1.*A.*B/);
  assert.ok(layout.fitButton.hidden);
});

test("stale text, changed files, read-only fields and a changed vault cannot apply an old page break", async () => {
  const original = "## A\n\n---\n\n## B";
  const file = note("Draft.md", { type: "resume-draft" }, original);
  const { editor, beginEdit, view, layout, click, open, measure, notices, editLog } = await paginationWorkbench(file);
  measure(["source"]);
  open();
  file.contents = original + "\nnew";
  await click("并入上一页");
  assert.equal(file.contents, original + "\nnew");
  assert.equal(layout.layoutUndo.has(file), false);
  assert.match(notices.at(-1), /正文|冲突/);
  const field = beginEdit();
  open();
  field.value = original + "!";
  await click("并入上一页");
  assert.equal(field.value, original + "!");
  assert.match(notices.at(-1), /文件已更新/);
  field.value = original;
  open();
  field.readOnly = true;
  await click("并入上一页");
  field.readOnly = false;
  open();
  view.selected = { ...view.selected, file: note("Other.md", {}) };
  await click("并入上一页");
  assert.equal(notices.at(-1), view.t("noteChanged"));
  assert.equal(field.value, original);
  assert.equal(editLog.length, 0);
});

test("locating a page guide accounts for scroll and zoom, then clears its timed highlight", async () => {
  const file = note("Draft.md", { type: "resume-draft" }, "## A\n\n---\n\n## B");
  const { preview, doc } = await paginationWorkbench(file);
  const classes = new Set();
  const scrolls = [];
  preview.stage = {
    ownerDocument: doc, scrollTop: 40, clientHeight: 300, getBoundingClientRect: () => ({ top: 50 }),
    scrollTo({ top, behavior }) { scrolls.push([top, behavior]); },
  };
  preview.guides = { children: [null, {
    getBoundingClientRect: () => ({ top: 700 }),
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
  }] };
  preview.scrollToPageBreak(1);
  assert.deepEqual(scrolls, [[590, "smooth"]]);
  assert.ok(classes.has("is-highlighted"));
  assert.equal(preview.highlightTimer.delay, 1200);
  preview.highlightTimer.fn();
  assert.equal(classes.size, 0);
});

test("Chromium may omit a blank last column, but the final separator remains removable without inventing a page", async () => {
  const file = note("Trailing.md", { type: "resume-draft" }, "## Work\nentry\n\n---\n\n");
  const { measure, preview, buttons, open, click, text, layout } = await paginationWorkbench(file);
  measure([], 1);
  open();
  assert.equal(preview.pageBreaksModel.starts.length, 1);
  assert.match(text(), /第 1 页.*文末空页/);
  assert.equal(buttons("文末空页").length, 1);
  assert.equal(buttons("并入上一页").length, 1);
  await click("并入上一页");
  assert.equal(file.contents, "## Work\nentry\n");
  await layout.undoLayoutChange();
  assert.equal(file.contents, "## Work\nentry\n\n---\n\n");
  measure(["source"]);
  open();
  assert.equal(buttons("并入上一页").length, 1);
  measure(["html"], 1);
  assert.equal(buttons("并入上一页").length, 0);
  measure(["auto"], 1);
  assert.ok(layout.fitButton.hidden);
  assert.equal(buttons("并入上一页").length, 1);
});

const pageExample = "# 林安\n\n## 工作\n\n内容\n\n## 项目\n\n### 设计\n\n- 研究\n\n## 教育\n\n大学\n";
const projectOnNewPage = "# 林安\n\n## 工作\n\n内容\n\n## 教育\n\n大学\n\n---\n\n## 项目\n\n### 设计\n\n- 研究\n";

async function organizerWorkbench(body = pageExample, properties = { type: "resume-draft" }) {
  const file = note("Pages.md", properties, body);
  const runtime = await paginationWorkbench(file);
  const { view, doc, measure: render, open } = runtime;
  const inspector = view.contentPanel;
  const find = cls => inspector.querySelectorAll("div").filter(el => el.classes.has("resume-layout-" + cls));
  const button = text => inspector.querySelectorAll("button").find(el => el.textContent === text || el["aria-label"] === text);
  const press = async text => {
    const el = button(text);
    assert.ok(el && !el.disabled, "missing or disabled " + text);
    await el.events.click();
  };
  const startDrag = (name, target, y = 25) => {
    const source = button(name);
    const events = find("section-list")[0].events;
    const point = { target: source, button: 0, pointerId: 5, clientX: 30, clientY: y };
    doc.elementFromPoint = () => target;
    events.pointerdown({ ...point, clientY: 10 });
    events.pointermove(point);
    return () => events.pointerup(point);
  };
  open();
  return { ...runtime, file, inspector, find, button, render, press, startDrag };
}

test("add-page placeholder is transient and the first drop moves only one section in one layout undo", async () => {
  const { file, layout, doc, find, press, button, startDrag, render, jumps, events } = await organizerWorkbench();
  await press("新增一页");
  assert.deepEqual(find("section-page").map(page => page.children[0].children[0].textContent), ["第 1 页", "第 2 页"]);
  assert.equal(file.contents, pageExample);
  assert.equal(layout.layoutUndo.has(file), false);
  assert.equal(button("取消新增"), doc.activeElement);
  await press("取消新增");
  assert.equal(button("新增一页"), doc.activeElement);
  assert.equal(find("section-page").length, 1);
  await press("新增一页");
  const target = find("section-page")[1];
  const drop = startDrag("项目", target);
  assert.ok(target.classes.has("is-drop-page"));
  assert.equal(find("drag-title")[0].textContent, "项目");
  assert.equal(file.contents, pageExample);
  await drop();
  assert.equal(find("drag-title").length, 0);
  assert.equal(events.size, 0);
  assert.equal(file.contents, projectOnNewPage);
  assert.deepEqual(jumps, [2]);
  assert.equal(layout.layoutUndo.get(file).length, 1);
  render(["source"]);
  assert.equal(find("section-page")[1].contains(button("项目")), true);
  await layout.undoLayoutChange();
  assert.equal(file.contents, pageExample);
});

test("direct drop, page-local gaps, cross-page arrows and merge all use the same page boundaries", async () => {
  const { file, layout, startDrag, button, render, press } = await organizerWorkbench();
  await startDrag("项目", button("新增一页"))();
  assert.equal(file.contents, projectOnNewPage);
  render(["source"]);
  const drop = startDrag("项目", button("教育"), 2);
  assert.equal(button("教育").parentElement.classes.has("is-drop-before"), true);
  await drop();
  assert.equal(file.contents, pageExample);
  await layout.undoLayoutChange();
  render(["source"]);
  await press("将「教育」移到第 2 页");
  assert.match(file.contents, /内容\n\n---\n\n## 教育\n\n大学\n\n## 项目/);
  render(["source"]);
  await press("并入上一页");
  assert.equal(file.contents, projectOnNewPage.replace("---\n\n", ""));
  await layout.undoLayoutChange();
  assert.match(file.contents, /---\n\n## 教育/);
});

test("cancelling a drag, clicking tools or switching files never completes a stale move", async () => {
  const { file, layout, startDrag, button, find, events, view, press, notices } = await organizerWorkbench();
  const drop = startDrag("项目", button("新增一页"));
  events.get("keydown")({ key: "Escape", preventDefault() {} });
  await drop();
  assert.equal(find("drag-title").length, 0);
  assert.equal(events.size, 0);
  await startDrag("隐藏「工作」", button("新增一页"))();
  await startDrag("工作", null)();
  await press("新增一页");
  view.selected = { ...view.selected, file: note("Another.md", {}) };
  await press("项目");
  assert.equal(notices.at(-1), view.t("noteChanged"));
  assert.equal(file.contents, pageExample);
  assert.equal(layout.layoutUndo.has(file), false);
});

test("the right panel keeps a pending page across measurements and moves a section via native quick-edit undo", async () => {
  const { file, panel, open, text, click, layout, beginEdit, editLog, editor, measure, doc } = await organizerWorkbench();
  const field = beginEdit();
  open();
  await click("新增一页");
  assert.match(text(), /第 1 页.*工作.*项目.*教育.*第 2 页.*拖动栏目/);
  await click("取消新增");
  assert.match(text(), /在光标处分页/);
  await click("新增一页");
  measure();
  await click("项目");
  assert.equal(panel.hidden, true);
  assert.equal(doc.activeElement, field);
  assert.equal(editor.edit.text, projectOnNewPage);
  assert.equal(field.selectionStart, projectOnNewPage.indexOf("## 项目"));
  assert.equal(editLog.filter(([cmd]) => cmd === "insertText").length, 1);
  assert.deepEqual(editLog.at(-1), ["scroll", field.selectionStart]);
  assert.equal(editor.edit.saveTimer.delay, 500);
  assert.equal(file.contents, pageExample);
  assert.equal(layout.layoutUndo.has(file), false);
});

test("automatic overflow is grouped by its page range and custom separators disable ambiguous page moves", async () => {
  const { file, render, button, find, open, buttons, press } = await organizerWorkbench();
  render(["auto"]);
  assert.equal(find("section-page")[0].children[0].children[0].textContent, "第 1–2 页");
  await press("新增一页");
  assert.equal(find("section-page")[1].children[0].children[0].textContent, "新一页");
  render(["html"]);
  assert.equal(button("新增一页"), undefined);
  assert.equal(find("section-page").length, 0);
  assert.equal(button("下移工作"), undefined);
  open();
  assert.equal(buttons("新增一页").length, 0);
  assert.equal(file.contents, pageExample);
  for (const props of [{ type: "master-resume" }, { resume_layout_enabled: true }]) {
    const draft = await organizerWorkbench(pageExample, props);
    assert.equal(draft.button("新增一页"), undefined);
    assert.equal(draft.button("下移工作"), undefined);
  }
});

test("the gap between two rows inserts there, and a small pointer motion remains a click", async () => {
  const { file, button, find, startDrag, jumps, layout } = await organizerWorkbench();
  const card = find("section-page")[0];
  const label = button("教育");
  await startDrag("教育", card, 12)();
  assert.equal(file.contents, pageExample);
  assert.equal(layout.layoutUndo.has(file), false);
  label.events.click();
  assert.deepEqual(jumps, [2]);
  button("项目").parentElement.getBoundingClientRect = () => ({ top: 44, height: 32 });
  const drop = startDrag("教育", card, 40);
  assert.ok(button("项目").parentElement.classes.has("is-drop-before"));
  await drop();
  assert.equal(file.contents, projectOnNewPage.replace("---\n\n", ""));
});

test("single-section pages cannot split, and switching tabs or a conflict discards a pending page", async () => {
  const { file, layout, editor, button, press, render, open, click, buttons, view, panel, beginEdit } =
    await organizerWorkbench(projectOnNewPage);
  render(["source"]);
  await press("新增一页");
  assert.ok(button("项目").disabled);
  assert.match(button("项目").title, /单独占一页/);
  await press("取消新增");
  const field = beginEdit();
  open();
  await click("新增一页");
  assert.ok(buttons("项目")[0].disabled);
  view.layoutTab.events.click();
  assert.ok(panel.hidden);
  open();
  assert.equal(buttons("取消新增").length, 0);
  await click("新增一页");
  editor.markSourceConflict(editor.edit);
  open();
  assert.equal(view.panelMode, "source");
  assert.match(editor.sourceStatus.textContent, /保存冲突/);
  assert.equal(editor.sourceConflict.hidden, false);
  assert.equal(buttons("新增一页").length + buttons("工作").length, 0);
  assert.equal(field.value, projectOnNewPage);
  assert.equal(file.contents, projectOnNewPage);
  assert.equal(layout.layoutUndo.has(file), false);
});

test("the preview gutter uses only a manual rule with space and keeps automatic and embedded guides on their measured line", async () => {
  const { preview, doc } = await paginationWorkbench(note("Draft.md", { type: "resume-draft" }, pageExample));
  const guides = preview.guides = control();
  preview.paper = { getBoundingClientRect: () => ({ top: 100 }) };
  preview.rendered = { getBoundingClientRect: () => ({ top: 120 }) };
  const hrElement = { ownerDocument: doc, getBoundingClientRect: () => ({ top: 250 }) };
  const starts = [{ offset: 0 }, { offset: 300, manual: true, hrElement }, { offset: 600, manual: false }];
  doc.defaultView.getComputedStyle = () => ({ marginTop: "30px", marginBottom: "30px" });
  preview.showPageGuides(starts, 0.5);
  const [, manual, auto] = guides.children;
  assert.ok(manual.classes.has("is-sheet-gap"));
  assert.equal(manual.style.top, "300px");
  assert.equal(manual.dataset.page, "2/3 · 手动分页");
  assert.equal(auto.style.top, "638px");
  assert.ok(!auto.classes.has("is-sheet-gap"));
  starts[1].embedded = true;
  preview.showPageGuides(starts, 0.5);
  assert.ok(!manual.classes.has("is-sheet-gap"));
  assert.equal(manual.style.top, "338px");
  starts[1].embedded = false;
  doc.defaultView.getComputedStyle = () => ({ marginTop: "30px", marginBottom: "2px" });
  preview.showPageGuides(starts, 0.5);
  assert.ok(!manual.classes.has("is-sheet-gap"));
});

test("an unprinted trailing rule is a drop target without an extra page number", async () => {
  const original = pageExample + "\n---\n\n";
  const { render, button, find, startDrag, file, layout } = await organizerWorkbench(original);
  render([], 1);
  const end = find("section-page")[1];
  assert.equal(end.children[0].children[0].textContent, "文末空页");
  assert.match(find("page-drop-hint")[0].textContent, /计入页数/);
  assert.equal(button("新增一页"), undefined);
  await startDrag("项目", end)();
  assert.equal(file.contents, projectOnNewPage + "\n");
  render(["source"]);
  assert.equal(find("section-page")[1].children[0].children[0].textContent, "第 2 页");
  await layout.undoLayoutChange();
  assert.equal(file.contents, original);
});

test("a single section explains where to split its text, without offering an empty move", async () => {
  const { button, find, inspector } = await organizerWorkbench("## Work\n\n### Example\n");
  assert.equal(button("新增一页"), undefined);
  assert.equal(find("section-row")[0].classes.has("is-sortable"), false);
  assert.match(inspector.children.at(-1).textContent, /编辑内容.*栏目与分页.*在光标处分页/);
});

test("the English right panel preserves CRLF, custom properties and layout undo", async () => {
  const prefix = "---\r\ntype: resume-draft\r\ncustom: keep\r\n---\r\n";
  const original = prefix + "## Work\r\n\r\n- Task\r\n\r\n## Skills\r\n\r\nText\r\n";
  const file = note("English.md", { type: "resume-draft" }, original);
  const { open, click, text, layout, view, notices } = await paginationWorkbench(file, "en");
  view.sections.jumpToSection = () => {};
  open();
  await click("Add page");
  assert.match(text(), /Page 1.*Work.*Skills.*Page 2.*Drag/);
  await click("Skills");
  assert.equal(file.contents, original.replace("## Skills", "---\r\n\r\n## Skills"));
  assert.equal(notices.at(-1), "Section moved");
  assert.equal(layout.layoutUndo.get(file).length, 1);
  await layout.undoLayoutChange();
  assert.equal(file.contents, original);
});
