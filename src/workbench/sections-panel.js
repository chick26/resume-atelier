const { Notice, setIcon } = require("obsidian");
const { editableBody, sourceParts, splitSectionBody } = require("../resume/markdown");
const { sectionRuleIssues } = require("../resume/structure");
const { changeSectionRule, ruleFor } = require("../resume/section-layout");
const { PageOrganizer } = require("./page-organizer");
const { runWithNotice } = require("./dom");

class SectionsPanel {
  constructor(view) {
    this.view = view;
    this.t = view.t;
  }

  clearPages() {
    this.organizer?.stopDrag?.();
    this.organizer = null;
  }

  render() {
    const previous = this.organizer;
    this.clearPages();
    const panel = this.view.contentPanel;
    if (!panel || this.view.panelMode !== "content" || this.view.inspector?.hidden) return;
    panel.empty();
    const resume = this.view.selected;
    if (!resume || this.view.sourceMarkdown === null || this.view.sourceMarkdown === undefined) return;

    const source = this.view.sourceMarkdown;
    const { editor, preview } = this.view;
    const { edit } = editor;
    if (edit && edit.file !== resume.file) return;
    const editable = resume.recognized && !resume.protected && !this.view.themeEditor.draft
      && (!edit || !edit.conflicted && !editor.sourceField.readOnly);
    const body = edit?.text ?? editableBody(source);
    const sections = splitSectionBody(body).sections;
    const issues = sectionRuleIssues(sections, this.view.layout.current.sections);
    const actions = panel.createDiv({ cls: "resume-layout-content-actions" });
    if (editable && edit) {
      actions.createEl("button", {
        text: this.t("insertBreakAtCursor"), attr: { type: "button", title: this.t("insertBreakCursorHelp") },
      }).addEventListener("click", () => runWithNotice(() => editor.insertPageBreak(edit)));
    } else if (editable) this.renderSectionActions(actions, resume, source, sections);
    if (!edit && this.view.layout.layoutUndo.get(resume.file)?.length) {
      actions.createEl("button", { text: this.t("undoLast") })
        .addEventListener("click", () => void this.view.layout.undoLayoutChange());
    }
    for (const title of issues.duplicate) panel.createDiv({ cls: "resume-layout-hint", text: this.t("duplicateSectionRule", { title }) });
    for (const title of edit ? [] : issues.missing) {
      const row = panel.createDiv({ cls: "resume-layout-rule-warning" });
      row.createSpan({ text: this.t("missingSectionRule", { title }) });
      row.createEl("button", { text: this.t("clearRule") }).addEventListener("click", () => {
        const layout = this.view.layout;
        const sections = { ...layout.current.sections };
        delete sections[title];
        layout.current.sections = sections;
        layout.commit();
        this.render();
      });
    }
    const model = preview.pageBreaksModel;
    if (sections.length || model?.trailing || model?.starts.some(item => item.manual)) {
      const organizer = this.organizer = new PageOrganizer(this.view, body);
      organizer.mount(panel, {
        pending: previous?.pending && previous.file === resume.file && previous.edit === edit
          && previous.plan.body === body && previous.plan.rules === organizer.plan.rules,
        tools: (row, { title, index }) => {
          if (!edit && title && !issues.duplicate.includes(title)) this.renderTools(row, title, index);
        },
      });
      let help;
      if (resume.protected) help = "pageBreakReadOnlyHelp";
      else if (!resume.recognized) help = "pageBreakPreviewHelp";
      else if (!organizer.aligned) help = "sectionPageMismatch";
      else if (organizer.canAdd) help = "sectionsHelpPages";
      else if (sections.length && organizer.plan.pages.length > 1) help = "sectionsHelpEditable";
      else if (!edit && sections.length) help = "singleSectionHelp";
      if (help) panel.createDiv({ cls: "resume-layout-hint", text: this.t(help) });
    } else if (!edit) {
      panel.createDiv({
        cls: "resume-layout-modal-hint",
        text: editable ? this.t("createSectionsHelp") : this.t("emptySections"),
      });
    }
  }

  renderSectionActions(actions, resume, source, sections) {
    const panel = this.view.contentPanel;
    const draft = this.sectionDraft?.file === resume.file ? this.sectionDraft : null;
    const add = actions.createEl("button", { text: draft ? this.t("cancelNewSection") : this.t("newSection"), cls: draft ? "" : "mod-cta" });
    add.setAttribute("aria-expanded", String(!!draft));
    add.addEventListener("click", () => {
      this.sectionDraft = draft ? null : { file: resume.file, title: "" };
      this.render();
      if (!draft) this.view.contentPanel.querySelector("input")?.focus();
    });
    if (!draft) return;

    const form = panel.createEl("form", { cls: "resume-layout-modal-form" });
    const label = form.createEl("label", { text: this.t("sectionName") });
    const name = label.createEl("input", { type: "text", value: draft.title, attr: { required: true } });
    name.addEventListener("input", () => { draft.title = name.value; });
    const suggestions = resume.classes.includes("lapis-cv-zh")
      ? ["个人简介", "核心技能", "工作经历", "项目经历", "教育背景", "专业证书"]
      : ["Profile", "Skills", "Work Experience", "Projects", "Education", "Certifications"];
    const chosen = new Set(sections.map(section => section.title.toLowerCase()));
    const pills = form.createDiv({ cls: "resume-layout-section-suggestions" });
    const feedback = form.createDiv({ cls: "resume-layout-hint", attr: { role: "status" } });
    const submit = async title => {
      if (draft.submitting) return;
      draft.submitting = true;
      this.sectionDraft = null;
      try {
        await this.addSection(title, source);
        this.jumpToSection(sections.length);
      } catch (error) {
        this.sectionDraft = draft;
        feedback.setText(error.message);
      } finally {
        draft.submitting = false;
      }
    };
    for (const title of suggestions) {
      if (chosen.has(title.toLowerCase())) continue;
      pills.createEl("button", { text: title, attr: { type: "button" } }).addEventListener("click", () => void submit(title));
    }
    form.createEl("button", { text: this.t("addSection"), attr: { type: "submit" } });
    form.addEventListener("submit", event => {
      event.preventDefault();
      void submit(name.value.trim());
    });
  }

  previewHeadings() {
    if (this.view.selected?.protected) return [...(this.view.preview.rendered?.querySelectorAll("h2") ?? [])];
    return this.view.preview.sourceHeadings ?? [];
  }

  jumpToSection(index) {
    const reducedMotion = this.view.preview.paper.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.previewHeadings()[index]?.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
  }

  renderTools(row, title, index) {
    const rule = ruleFor(this.view.layout.current.sections, title);
    const flow = this.view.preview.sectionLayout;
    if (flow?.sections[index]?.lists.length || rule.display === "tags") {
      const tags = rule.display === "tags";
      this.ruleButton(row, title, tags ? "sectionAsList" : "sectionAsTags", "tags", "display", tags ? undefined : "tags");
    }
    const hidden = rule.hidden === true;
    this.ruleButton(row, title, hidden ? "showSection" : "hideSection", hidden ? "eye-off" : "eye", "hidden", hidden ? undefined : true);
  }

  ruleButton(row, title, message, icon, key, value) {
    const label = this.t(message, { title });
    const button = row.createEl("button", { attr: { "aria-label": label, title: label, "aria-pressed": String(value === undefined) } });
    setIcon(button, icon);
    button.addEventListener("click", () => {
      const layout = this.view.layout;
      layout.current.sections = changeSectionRule(layout.current.sections, title, key, value);
      layout.commit();
      this.render();
    });
  }

  addSection(title, source) {
    return this.changeContent(source, body => {
      if (!title || /[\r\n]/.test(title)) throw new Error(this.t("sectionNameRequired"));
      if (splitSectionBody(body).sections.some(section => section.title.toLowerCase() === title.toLowerCase())) {
        throw new Error(this.t("sectionNameDuplicate"));
      }
      const newline = body.includes("\r\n") ? "\r\n" : "\n";
      const separator = body.endsWith(newline.repeat(2)) || !body ? "" : body.endsWith(newline) ? newline : newline.repeat(2);
      return body + separator + `## ${title}` + newline;
    }, this.t("sectionAdded"));
  }

  async changeContent(source, transform, message) {
    const resume = this.view.selected;
    if (!resume?.recognized || source == null || source !== this.view.sourceMarkdown || this.view.plugin.catalog.isProtected(resume)) {
      throw new Error(this.t("noteChanged"));
    }
    const { prefix, body } = sourceParts(source);
    const next = prefix + transform(body);
    await this.view.plugin.files.writeContent(resume.file, source, next);
    const before = editableBody(source);
    this.view.layout.recordChange(resume.file, { kind: "body", before, after: editableBody(next) });
    if (this.view.selected?.file === resume.file) await this.view.show(resume.file);
    new Notice(message);
  }
}

module.exports = { SectionsPanel };
