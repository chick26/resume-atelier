const { normalizePath, stringifyYaml } = require("obsidian");
const { RESUME_CLASS, NOTE_LAYOUT_PROPERTY } = require("../identity");
const { BASE_TEMPLATE, geometryForSave, layoutMetadata, noteLayoutKey } = require("../layout/geometry");
const { DRAFT_FOLDER } = require("../settings/store");
const { sourceText, sourceParts, editableBody, withEditedBody } = require("./markdown");
const { rebaseAvatar } = require("./avatar");

function vaultFolder(value, t) {
  const trimmed = value.trim().replace(/^[/\\]+|[/\\]+$/g, "");
  if (!trimmed) return "";
  if (trimmed.split(/[/\\]/).includes("..")) throw new Error(t("vaultFolderRequired"));
  return normalizePath(trimmed);
}


class ResumeFiles {
  constructor(app, catalog, state, t, exampleMarkdown, onLayoutChange, themes) {
    this.app = app;
    this.catalog = catalog;
    this.state = state;
    this.t = t;
    this.exampleMarkdown = exampleMarkdown;
    this.onLayoutChange = onLayoutChange;
    this.themes = themes;
  }

  async draftPath(file, name) {
    const { vault } = this.app;
    const folder = this.state.settings.draftLocationMode === "folder"
      ? vaultFolder(this.state.settings.draftFolder || DRAFT_FOLDER, this.t)
      : file?.parent?.path;
    if (!folder || folder === "/") return vault.getAvailablePath(name, "md");
    if (!vault.getAbstractFileByPath(folder)) {
      try {
        await vault.createFolder(folder);
      } catch (error) {
        if (!vault.getAbstractFileByPath(folder)) throw error;
      }
    }
    return vault.getAvailablePath(`${folder}/${name}`, "md");
  }

  exampleContents() {
    const { prefix, body } = sourceParts(this.exampleMarkdown);
    if (!prefix) return this.exampleMarkdown;
    const template = this.themes.templateId(this.state.settings.defaultTemplate) ?? BASE_TEMPLATE;
    const density = this.state.settings.defaultDensity;
    const yamlTemplate = this.themes.templates.get(template)?.builtIn ? template : JSON.stringify(template);
    return prefix
      .replace(/^resume_style:.*$/m, () => `resume_style: ${yamlTemplate}`)
      .replace(/^resume_density:.*$/m, () => `resume_density: ${density}`) + body;
  }

  async createExampleResume(folder) {
    const { vault } = this.app;
    const title = this.t("sampleResume");
    const name = folder && !folder.isRoot() ? `${folder.path}/${title}` : title;
    const nextPath = () => folder ? vault.getAvailablePath(name, "md") : this.draftPath(null, title);
    const contents = this.exampleContents();
    let path = await nextPath();
    for (;;) {
      try {
        return await vault.create(path, contents);
      } catch (error) {
        if (!vault.getAbstractFileByPath(path)) throw error;
        const available = await nextPath();
        if (available === path) throw error;
        path = available;
      }
    }
  }

  async copyForEditing(resume, layout, body) {
    const source = body === undefined ? resume.source ?? resume.file : resume.file;
    if (body === undefined) {
      if (resume.sourceLink && !resume.source) throw new Error(this.t("missingMasterSource"));
      body = sourceParts(await this.app.vault.read(source)).body;
    }
    const title = resume.label.replace(/[\\/:*?"<>|]/g, " ").trim().slice(0, 90) || this.t("resume");
    const path = await this.draftPath(resume.file, this.t("draftName", { name: title }));
    body = rebaseAvatar(body, source.path, path, (link, origin) => this.app.metadataCache.getFirstLinkpathDest(link, origin));
    const zh = resume.classes.includes("lapis-cv-zh");
    const properties = {
      type: "resume-draft", language: zh ? "zh" : "en",
      resume_style: layout.template, resume_density: layout.density,
      resume_layout: geometryForSave(layout, resume.geometry),
      ...(Object.keys(layout.sections).length ? { resume_sections: layout.sections } : {}),
      draft_source: `[[${resume.file.path}]]`,
      cssclasses: ["lapis-cv", RESUME_CLASS, ...(zh ? ["lapis-cv-zh"] : [])],
    };
    return this.app.vault.create(path, `---\n${stringifyYaml(properties).trimEnd()}\n---\n${body}`);
  }

  async updateLayoutProperties(file, update) {
    const assertEditable = properties => {
      const resume = this.catalog.resume(file, true, properties);
      if (!resume || this.app.vault.getAbstractFileByPath(file.path) !== file || this.catalog.isProtected(resume)) {
        throw new Error(this.t("editableLayoutRequired"));
      }
    };
    assertEditable();
    this.assertEditorInSync(file, await this.app.vault.read(file));
    await this.app.fileManager.processFrontMatter(file, properties => {
      // The note can be replaced or protected while waiting for the vault.
      assertEditable(properties);
      update(properties);
    });
  }

  async setNoteLayoutEnabled(file, enabled) {
    await this.updateLayoutProperties(file, properties => {
      properties[NOTE_LAYOUT_PROPERTY] = enabled;
    });
    this.onLayoutChange();
  }

  async writeNoteLayout(file, expected, layout) {
    await this.updateLayoutProperties(file, properties => {
      if (noteLayoutKey(layoutMetadata(properties)) !== expected) {
        throw new Error(this.t("noteLayoutChanged"));
      }
      properties.resume_style = layout.template;
      properties.resume_density = layout.density;
      properties.resume_layout = geometryForSave(layout, properties.resume_layout);
      if (Object.keys(layout.sections).length) properties.resume_sections = layout.sections;
      else delete properties.resume_sections;
    });
    if (this.state.layouts.delete(file.path)) this.state.saveSettings();
    this.onLayoutChange();
  }

  async processResumeContent(file, transform) {
    const resume = this.catalog.resume(file, true);
    if (!resume || this.catalog.isProtected(resume) || this.app.vault.getAbstractFileByPath(file.path) !== file) {
      throw new Error(this.t("editableResumeRequired"));
    }
    return this.app.vault.process(file, current => {
      this.assertEditorInSync(file, current);
      return transform(current);
    });
  }

  async writeContent(file, before, after) {
    return this.processResumeContent(file, current => {
      if (current !== before) throw new Error(this.t("fileUpdated"));
      return after;
    });
  }

  async writeSourceBody(file, before, after) {
    return this.processResumeContent(file, current => {
      const body = editableBody(current);
      if (body === after) return current;
      if (body !== before) {
        const error = new Error(this.t("sourceConflict"));
        error.code = "CONFLICT";
        throw error;
      }
      const next = withEditedBody(current, after);
      if (!sourceParts(current).hasYaml && sourceParts(next).hasYaml) {
        throw new Error(this.t("yamlRequired"));
      }
      return next;
    });
  }

  assertEditorInSync(file, source) {
    const expected = sourceText(source);
    const hasPendingEdit = this.app.workspace.getLeavesOfType("markdown").some(({ view }) =>
      view.file === file && view.getMode() === "source" && sourceText(view.editor.getValue()) !== expected,
    );
    if (hasPendingEdit) throw new Error(this.t("sourceBusy"));
  }
}

module.exports = { ResumeFiles, vaultFolder };
