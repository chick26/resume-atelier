const { MarkdownView } = require("obsidian");
const { applyMargins, applyTypography } = require("../layout/geometry");
const { decorateResumeMarkup } = require("../resume/rendered-markup");
const { SectionLayout } = require("../resume/section-layout");
const { sectionTitle, sectionRuleIssues } = require("../resume/structure");
const { noteStyle } = require("../resume/note-layout");
const { livePreview } = require("./live-preview");

class ResumePresentation {
  constructor(app, catalog, layouts, themes, styles, t) {
    this.app = app;
    this.catalog = catalog;
    this.layouts = layouts;
    this.themes = themes;
    this.styles = styles;
    this.t = t;
    this.live = livePreview(file => this.styleFor(file));
    this.readingStyles = new WeakMap();
    this.undoMarkup = new WeakMap();
    this.listLines = new WeakMap();
  }

  styleFor(file) {
    const resume = this.catalog.resume(file, true);
    if (!resume?.noteLayoutActive) return;
    const layout = this.layouts.noteLayout(resume);
    return noteStyle(layout, this.themes.templates.get(layout.template)?.builtInId);
  }

  postProcess(element, context) {
    const root = element.closest(".print > .markdown-preview-view");
    const file = this.app.vault.getAbstractFileByPath(context.sourcePath);
    if (root) {
      if (!element.closest(".internal-embed")) this.styleNativePrint(root, file);
      if (root.dataset.resumeAtelierPrint) decorateResumeMarkup(element);
    } else if (this.catalog.resume(file, true)?.noteLayoutActive || element.closest("[data-resume-note] .markdown-embed")) {
      // Reading view renders one block at a time, sometimes before attachment.
      // Cache the source position so scrolling a section heading out of view
      // does not remove its tags. Never reparent Obsidian's virtual blocks.
      const lists = element.matches("ul") ? [element] : element.querySelectorAll("ul");
      if (lists.length) {
        const info = context.getSectionInfo(element);
        if (info) for (const list of lists) this.listLines.set(list, { file, line: info.lineStart });
      }
      this.scheduleReadingStyles();
    }
  }

  dispose() {
    if (this.readingRefresh !== undefined) window.cancelAnimationFrame(this.readingRefresh);
    this.forEachReadingView(root => this.clearReadingStyle(root));
  }

  async openNativeExport(file, studioLeaf, layout) {
    const { vault, workspace } = this.app;
    if (vault.getAbstractFileByPath(file.path) !== file) throw new Error(this.t("exportNoteMissing"));
    if (typeof vault.getConfig !== "function" || typeof vault.setConfig !== "function") {
      throw new Error(this.t("nativeExportUnavailable"));
    }
    let leaf = workspace.getLeavesOfType("markdown").find(item => item.getViewState().state?.file === file.path);
    const temporary = !leaf;
    try {
      if (!leaf) {
        leaf = workspace.getLeaf("tab");
        await leaf.openFile(file, { active: false, state: { mode: "preview" } });
      }
      await leaf.loadIfDeferred?.();
      // The desktop native exporter captures the file and settings when it opens.
      const noteView = leaf.view;
      if (studioLeaf.view.file !== file || !(noteView instanceof MarkdownView) || noteView.file !== file) {
        throw new Error(this.t("exportNoteOpenFailed"));
      }
      if (typeof noteView.printToPdf !== "function") throw new Error(this.t("nativeExportUnavailable"));
      const previous = vault.getConfig("pdfExportSettings");
      const doc = noteView.containerEl?.ownerDocument;
      const existingModals = new Set(doc?.querySelectorAll(".modal"));
      try {
        vault.setConfig("pdfExportSettings", {
          ...previous, includeName: false, pageSize: layout.paper, landscape: false, margin: "1", downscalePercent: 100,
        });
        const request = this.printRequest = { file, studioLeaf, layout };
        noteView.printToPdf();
        const dialog = Array.from(doc?.querySelectorAll(".modal") ?? []).find(modal => !existingModals.has(modal));
        // Obsidian saves the dialog values again when Export opens the file picker.
        // Keep those values for this PDF while preserving the user's vault defaults.
        dialog?.addEventListener("click", event => {
          if (!event.target.closest("button.mod-cta")) return;
          const beforeClick = vault.getConfig("pdfExportSettings");
          doc.defaultView.setTimeout(() => {
            if (this.printRequest === request && vault.getConfig("pdfExportSettings") !== beforeClick) {
              vault.setConfig("pdfExportSettings", beforeClick);
            }
          }, 0);
        }, true);
      } catch (error) {
        this.printRequest = null;
        throw error;
      } finally {
        vault.setConfig("pdfExportSettings", previous);
      }
    } finally {
      if (temporary) {
        leaf?.detach();
        // Closing the temporary note can activate its neighboring tab.
        if (studioLeaf.view.file === file && workspace.activeLeaf !== studioLeaf) {
          workspace.setActiveLeaf(studioLeaf, { focus: false });
        }
      }
    }
  }

  scheduleReadingStyles() {
    if (this.readingRefresh !== undefined) return;
    this.readingRefresh = window.requestAnimationFrame(() => {
      this.readingRefresh = undefined;
      this.live.refresh();
      this.forEachReadingView((root, file) => this.styleReadingNote(root, file));
    });
  }

  forEachReadingView(callback) {
    for (const { view } of this.app.workspace.getLeavesOfType("markdown")) {
      if (!(view instanceof MarkdownView)) continue;
      const preview = view.previewMode?.containerEl;
      const root = preview?.matches(".markdown-preview-view") ? preview : view.contentEl.querySelector(".markdown-reading-view > .markdown-preview-view");
      if (root) callback(root, view.file);
      // A master can consist entirely of a transclusion. In Live Preview the
      // editor owns the style attributes, but we still need to undo its markup.
      for (const embed of view.contentEl.querySelectorAll(".cm-editor .markdown-embed")) {
        if (embed.closest(".cm-editor[data-resume-note]")) callback(embed, view.file);
        else this.clearReadingStyle(embed);
      }
    }
  }

  styleReadingNote(root, file) {
    const style = this.styleFor(file);
    if (!style) return this.clearReadingStyle(root);
    const attrs = root.matches(".markdown-embed") ? {} : style.attrs;
    for (const [name, value] of Object.entries(attrs)) root.setAttribute(name, value);
    this.readingStyles.set(root, attrs);
    this.styleRenderedContent(root, file, style);
  }

  styleRenderedContent(root, file, style) {
    decorateResumeMarkup(root, this.undoMarkup);
    const sections = new Map();
    let title;
    for (const node of root.querySelectorAll("h2[data-heading], ul")) {
      if (node.closest("blockquote, li")) continue;
      if (node.matches("h2")) {
        title = sectionTitle(node.dataset.heading);
        continue;
      }
      const { file: source = file, line } = this.listLines.get(node) ?? {};
      if (!sections.has(source)) {
        const headings = (this.app.metadataCache.getFileCache(source)?.headings ?? [])
          .filter(heading => heading.level === 2)
          .map(heading => ({ title: sectionTitle(heading.heading), line: heading.position.start.line }));
        sections.set(source, { headings, duplicate: sectionRuleIssues(headings, {}).duplicate });
      }
      const { headings, duplicate } = sections.get(source);
      const section = line == null ? title : headings.filter(item => item.line < line).at(-1)?.title;
      node.classList.toggle("resume-section-tags", style.tags.includes(section)
        && !duplicate.includes(section) && !node.querySelector("ul,ol,.task-list-item"));
    }
  }

  clearReadingStyle(root) {
    const previous = this.readingStyles.get(root);
    if (!previous) return;
    for (const name of Object.keys(previous)) root.removeAttribute(name);
    for (const node of root.querySelectorAll("h3.resume-entry-heading, .resume-layout-icon")) {
      this.undoMarkup.get(node)?.();
      this.undoMarkup.delete(node);
    }
    for (const list of root.querySelectorAll(".resume-section-tags")) list.classList.remove("resume-section-tags");
    this.readingStyles.delete(root);
  }

  styleNativePrint(root, file) {
    if (root.dataset.resumeAtelierPrint) return;
    const request = this.printRequest;
    const fromStudio = request && request.file === file && request.studioLeaf === this.app.workspace.activeLeaf;
    const resume = this.catalog.resume(file, fromStudio);
    if (!resume) return;
    const layout = fromStudio ? request.layout : this.layouts.noteLayout(resume);
    if (fromStudio) this.printRequest = null;

    // The print root is removed by Obsidian when this export finishes.
    root.dataset.resumeAtelierPrint = "true";
    root.classList.add("resume-layout-surface", "resume-layout-styled", ...resume.classes);
    applyMargins(root, layout);
    applyTypography(root, layout);
    this.styles.apply(root, this.themes.templates.get(layout.template)?.css, layout);
    decorateResumeMarkup(root);
    const content = root.querySelector(":scope > .markdown-preview-sizer") ?? root;
    const blocks = [...content.children].filter(node => !node.matches("style, .mod-ui, .mod-frontmatter, .mod-header, .mod-footer"));
    new SectionLayout(content, blocks).apply(layout);
  }
}

module.exports = { ResumePresentation };
