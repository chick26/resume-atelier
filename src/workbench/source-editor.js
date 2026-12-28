const { Notice, Scope } = require("obsidian");
const { editableBody, withEditedBody } = require("../resume/markdown");
const { insertCursorPageBreakPatch } = require("../resume/page-breaks");
const { changeSourceIndent, continueSourceList, toggleSourceBold, replaceSourceSelection } = require("../editor/formatting");
const { copySourceText, runWithNotice } = require("./dom");
const { SourceRecoveryModal, PhotoPicker } = require("./modals");
const { avatarEdit } = require("../resume/avatar");
const { previewSourceLine } = require("../resume/rendered-markup");
const { mountSourceTools } = require("./source-toolbar");

class SourceEditor {
  constructor(view) {
    this.view = view;
    this.app = view.app;
    this.t = view.t;
    this.edit = null;
  }

  mount(parent) {
    const pane = this.sourcePane = parent.createDiv({ cls: "resume-layout-source" });
    pane.hidden = true;
    const header = pane.createDiv({ cls: "resume-layout-source-header" });
    const tools = header.createDiv({ cls: "resume-layout-source-tools", attr: { role: "group", "aria-label": this.t("editorActions") } });
    const info = header.createDiv({ cls: "resume-layout-source-info" });
    this.sourceStatus = info.createSpan({ cls: "resume-layout-source-status", attr: { role: "status" } });
    this.retrySourceSave = info.createEl("button", { text: this.t("retry"), attr: { "aria-label": this.t("retrySave") } });
    this.retrySourceSave.hidden = true;
    this.retrySourceSave.addEventListener("click", () => void this.saveSource());
    this.sourceConflict = pane.createDiv({ cls: "resume-layout-source-conflict" });
    this.sourceConflict.hidden = true;
    this.sourceConflictMessage = this.sourceConflict.createDiv({ cls: "resume-layout-source-conflict-message" });
    const saveCopy = this.sourceConflict.createEl("button", { text: this.t("saveCopy"), cls: "mod-cta" });
    saveCopy.addEventListener("click", () => void this.resolveSourceConflict(true));
    const copy = this.sourceConflict.createEl("button", { text: this.t("copyMyInput") });
    copy.addEventListener("click", () => void copySourceText(this.sourceField, this.t));
    const loadLatest = this.sourceConflict.createEl("button", { text: this.t("discardAndReload"), cls: "mod-warning" });
    loadLatest.addEventListener("click", () => void this.resolveSourceConflict(false));
    const field = this.sourceField = pane.createEl("textarea", {
      attr: { "aria-label": this.t("sourceLabel"), "aria-keyshortcuts": "Meta+B Control+B", spellcheck: "false", autocapitalize: "off", autocomplete: "off" },
    });
    this.toolbar = mountSourceTools(this, pane, tools, field);
    field.addEventListener("input", event => {
      const photo = this.edit?.lastPhotoChange;
      const undo = event.inputType === "historyUndo";
      if (photo && (undo || event.inputType === "historyRedo")) {
        const from = undo ? photo.after : photo.before;
        const to = undo ? photo.before : photo.after;
        if (this.edit.text === from.text && field.value === to.text) {
          // Chromium restores its selection at the image. Return to the writing position.
          queueMicrotask(() => {
            if (this.edit?.lastPhotoChange === photo && field.value === to.text) field.setSelectionRange(...to.selection);
          });
        }
      }
      this.toolbar.close();
      this.editedSourceChanged();
    });
    for (const event of ["select", "selectionchange", "pointerup", "keyup", "focus"]) {
      field.addEventListener(event, () => this.queueCursorFollow());
    }
    // Handle the editor shortcut before Obsidian's window-level Markdown keymap.
    const scope = new Scope(this.app.scope);
    scope.register(["Mod"], "B", event => {
      if (event.isComposing || field.ownerDocument.activeElement !== field) return;
      if (toggleSourceBold(field)) return false;
    });
    for (const [modifiers, command] of [[["Mod"], "undo"], [["Mod", "Shift"], "redo"]]) {
      scope.register(modifiers, "Z", event => {
        if (event.isComposing || field.ownerDocument.activeElement !== field || field.readOnly) return;
        field.ownerDocument.execCommand(command);
        return false;
      });
    }
    const popScope = () => this.app.keymap.popScope(scope);
    field.addEventListener("focus", () => this.app.keymap.pushScope(scope));
    field.addEventListener("blur", popScope);
    this.view.register(popScope);
    field.addEventListener("keydown", event => {
      if (event.isComposing) return;
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      if (!field.readOnly && event.key === "Tab" && plain) {
        event.preventDefault();
        event.stopPropagation();
        changeSourceIndent(field, event.shiftKey);
        return;
      }
      if (!field.readOnly && event.key === "Enter" && plain && !event.shiftKey && continueSourceList(field)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.toolbar.close();
        field.blur();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        event.stopPropagation();
        void this.saveSource();
      }
    });
  }

  async openEditor() {
    const resume = this.view.selected;
    if (!resume || this.view.editButton.disabled) return;
    if (this.view.themeEditor.draft) {
      this.view.themeEditor.draft.requestClose(() => {
        if (this.view.selected?.file === resume.file) void this.openEditor();
      });
      return;
    }
    this.view.editButton.disabled = true;
    try {
      await runWithNotice(async () => {
        if (this.edit) {
          if (await this.endSourceEdit()) await this.view.show(this.view.file);
          return;
        }
        if (!resume.recognized && !resume.protected) {
          const saved = await this.view.layout.saveNoteLayout(false);
          if (!saved || this.view.selected?.file !== resume.file || this.view.selected.protected) return;
        }
        const file = resume.protected ? await this.view.plugin.files.copyForEditing(resume, { ...this.view.layout.current }) : resume.file;
        if (this.view.selected?.file !== resume.file) return;
        if (resume.protected) await this.view.bindFile(file);
        if (this.view.file !== file) return;

        const saved = await this.app.vault.read(file);
        if (this.view.file !== file || this.view.selected?.file !== file || this.view.selected.protected) return;
        const text = editableBody(saved);
        this.edit = { file, saved, text, previousPanel: this.view.panelMode };
        this.sourceField.value = text;
        this.setSourceStatus("saved");
        this.syncSourceControls();
        this.showSource();
        this.sourceField.focus();
        const offset = Math.max(0, text.search(/\S/));
        this.sourceField.setSelectionRange(offset, offset);
        void this.view.show(file);
      });
    } finally {
      this.view.editButton.disabled = false;
    }
  }

  showSource() {
    if (this.edit && this.view.panelMode !== "source") this.view.setPanel("source");
  }

  insertPageBreak(edit) {
    const field = this.sourceField;
    if (this.edit !== edit || edit.conflicted || field.readOnly) return;
    const offset = field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd;
    const patch = insertCursorPageBreakPatch(edit.text, offset);
    if (patch.blocked) {
      this.showSource();
      field.focus({ preventScroll: true });
    }
    return this.applyBodyPatch(patch, "pageBreakInserted", edit.text);
  }

  async applyBodyPatch(patch, noticeKey, expectedBody) {
    const { selected: resume, sourceMarkdown, plugin, themeEditor } = this.view;
    const { edit, sourceField: field } = this;
    if (!resume?.recognized || resume.protected || themeEditor.draft || edit?.conflicted) return false;
    const { file } = resume;
    if (edit ? edit.file !== file || field.readOnly : sourceMarkdown == null) return false;
    const current = plugin.catalog.resume(file);
    if (!current || plugin.catalog.isProtected(current)) return false;
    const before = edit ? edit.text : editableBody(sourceMarkdown);
    if ((expectedBody !== undefined && before !== expectedBody) || (edit && field.value !== before)) {
      new Notice(this.t("fileUpdated"));
      return false;
    }
    if (patch.blocked) {
      const key = { atStart: "pageBreakBlockedStart", duplicate: "pageBreakBlockedDuplicate", unclosed: "pageBreakBlockedUnclosed" };
      new Notice(this.t(key[patch.blocked] ?? "fileUpdated"));
      return false;
    }
    const { start, end, text, selectionStart, selectionEnd, direction } = patch;
    if (before.slice(start, end) === text) return false;
    if (edit) {
      // Chromium only adds insertText to the native undo stack in the focused field.
      this.showSource();
      field.focus({ preventScroll: true });
      replaceSourceSelection(field, start, end, text, selectionStart, selectionEnd, direction);
    } else {
      const after = before.slice(0, start) + text + before.slice(end);
      await plugin.files.writeSourceBody(file, before, after);
      this.view.layout.recordChange(file, { kind: "body", before, after });
      if (this.view.selected?.file === file) await this.view.show(file);
      if (noticeKey) new Notice(this.t(noticeKey));
    }
    return true;
  }

  changePhoto(pick) {
    const { selected: resume, sourceMarkdown } = this.view;
    const edit = this.edit;
    if (!resume?.recognized || resume.protected || sourceMarkdown == null || edit?.conflicted) return;
    const { file } = resume;
    const field = this.sourceField;
    const original = edit ? field.value : editableBody(sourceMarkdown);
    const selection = edit && [field.selectionStart, field.selectionEnd, field.selectionDirection];
    const apply = async image => {
      if (this.view.selected?.file !== file || this.edit !== edit) return;
      const patch = avatarEdit(original, file.path, image?.path);
      if (!patch) return;
      const { start, end, text } = patch;
      if (edit) {
        const offset = pos => pos < start ? pos : Math.max(start + text.length, pos + text.length - (end - start));
        const nextSelection = [offset(selection[0]), offset(selection[1]), selection[2]];
        const [selectionStart, selectionEnd, direction] = nextSelection;
        if (!await this.applyBodyPatch({ ...patch, selectionStart, selectionEnd, direction }, null, original)) return;
        edit.lastPhotoChange = {
          before: { text: original, selection },
          after: { text: field.value, selection: nextSelection },
        };
      } else {
        await this.applyBodyPatch(patch, null, original);
      }
    };
    const returnFocus = () => {
      if (edit && this.edit === edit && this.view.selected?.file === file) field.focus({ preventScroll: true });
    };
    if (pick) new PhotoPicker(this.app, this.t, image => void runWithNotice(() => apply(image)), returnFocus).open();
    else void runWithNotice(() => apply(null));
  }

  syncSourceControls() {
    const editing = !!this.edit;
    this.toolbar.syncAvailability();
    this.view.body.toggleClass("is-source-editing", editing);
    const action = editing ? "doneEditing" : this.view.selected?.protected ? "copyAndEdit"
      : this.view.selected?.recognized ? "editSource" : "saveAndEdit";
    this.view.editButton.setText(this.t(action));
    this.view.editButton.title = this.t(action + "Help");
    this.view.inspectorButton.hidden = editing || !this.view.selected;
    this.view.toggleInspector(!!this.view.inspectorCollapsed);
  }

  setSourceStatus(status, state = "", detail) {
    if (this.edit && (state || this.view.contentTab?.disabled)) this.view.setPanel("source");
    const label = this.t(state === "conflict" ? "sourceSaveConflict" : status);
    const message = detail || (state === "conflict" ? this.t(status) : label);
    this.sourceStatus.setText(label);
    this.sourceStatus.title = message;
    this.sourceStatus.toggleClass("has-error", !!state);
    this.sourceStatus.toggleClass("is-pending", status === "sourcePending" || status === "sourceSaving");
    this.retrySourceSave.hidden = state !== "retry";
    this.sourceConflict.hidden = state !== "conflict";
    this.sourceConflictMessage.setText(state === "conflict" ? message : "");
  }

  markSourceConflict(edit) {
    edit.conflicted = true;
    this.toolbar.syncAvailability();
    this.sourceField.ownerDocument.defaultView.clearTimeout(edit.saveTimer);
    this.setSourceStatus("sourceConflict", "conflict");
  }

  async resolveSourceConflict(saveCopy) {
    const edit = this.edit;
    const resume = this.view.selected;
    if (!edit?.conflicted || edit.resolving || resume?.file !== edit.file) return;
    const field = this.sourceField;
    edit.resolving = true;
    field.readOnly = true;
    this.toolbar.syncAvailability();
    for (const button of this.sourceConflict.querySelectorAll("button")) button.disabled = true;
    try {
      if (saveCopy) {
        const file = await this.view.plugin.files.copyForEditing(resume, { ...this.view.layout.current }, edit.text);
        if (this.edit !== edit) return;
        this.releaseSourceEdit(edit);
        await this.view.bindFile(file);
        await this.openEditor();
        new Notice(this.t("copySaved"));
      } else {
        const latest = await this.app.vault.read(edit.file);
        if (this.edit !== edit) return;
        edit.saved = latest;
        edit.text = editableBody(latest);
        edit.conflicted = false;
        field.value = edit.text;
        this.setSourceStatus("sourceLoaded");
        field.focus();
        await this.view.show(edit.file);
      }
    } catch (error) {
      new Notice(error.message || this.t("sourceConflictFailed"));
      console.error("Resume Atelier source conflict resolution failed", error);
    } finally {
      edit.resolving = false;
      field.readOnly = false;
      this.toolbar.syncAvailability();
      for (const button of this.sourceConflict.querySelectorAll("button")) button.disabled = false;
    }
  }

  editedSourceChanged() {
    const edit = this.edit;
    if (!edit) return;
    edit.text = this.sourceField.value;
    const win = this.sourceField.ownerDocument.defaultView;
    win.clearTimeout(edit.previewTimer);
    win.clearTimeout(edit.saveTimer);
    edit.previewTimer = win.setTimeout(() => {
      if (this.edit === edit) void this.view.show(edit.file);
    }, 160);
    if (!edit.conflicted) {
      this.setSourceStatus(edit.text === editableBody(edit.saved) ? "saved" : "sourcePending");
      edit.saveTimer = win.setTimeout(() => { void this.saveSource(); }, 500);
    }
    this.queueCursorFollow();
  }

  refreshEditedSource(contents) {
    const edit = this.edit;
    if (!edit || edit.saving || edit.conflicted || contents === edit.saved) return;
    const text = editableBody(contents);
    const before = editableBody(edit.saved);
    const dirty = edit.text !== before;
    if (dirty && text !== before && text !== edit.text) {
      this.markSourceConflict(edit);
      return;
    }
    edit.saved = contents;
    if (dirty && text !== edit.text) return;
    this.setSourceStatus("saved");
    if (text === edit.text) return;
    edit.text = text;
    const field = this.sourceField;
    const { selectionStart, selectionEnd, scrollTop } = field;
    field.value = text;
    field.setSelectionRange(selectionStart, selectionEnd);
    field.scrollTop = scrollTop;
  }

  async saveSource() {
    const edit = this.edit;
    if (!edit) return true;
    this.sourceField.ownerDocument.defaultView.clearTimeout(edit.saveTimer);
    if (edit.conflicted || edit.recovery) return false;
    if (edit.saving) return edit.saving;
    if (edit.text === editableBody(edit.saved)) return true;
    this.setSourceStatus("sourceSaving");
    edit.saving = (async () => {
      try {
        while (edit.text !== editableBody(edit.saved)) {
          edit.saved = await this.view.plugin.files.writeSourceBody(edit.file, editableBody(edit.saved), edit.text);
        }
        this.setSourceStatus("saved");
        return true;
      } catch (error) {
        if (error.code === "CONFLICT") this.markSourceConflict(edit);
        else this.setSourceStatus("sourceSaveFailed", "retry", error.message);
        return false;
      } finally {
        edit.saving = null;
      }
    })();
    return edit.saving;
  }

  async endSourceEdit(recover = false) {
    const edit = this.edit;
    if (!edit) return true;
    if (!await this.saveSource()) {
      if (!recover || edit.recovery) return false;
      try {
        await this.backupSourceEdit(edit);
      } catch (error) {
        console.error("Resume Atelier resume editor recovery failed", error);
        if (!edit.recovery) {
          edit.recovery = new SourceRecoveryModal(this, edit);
          edit.recovery.open();
        }
        return false;
      }
    }
    this.releaseSourceEdit(edit);
    return true;
  }

  async backupSourceEdit(edit) {
    if (edit.backup) return edit.backup;
    edit.backup = (async () => {
      const path = await this.view.plugin.files.draftPath(edit.file, this.t("backupName", { name: edit.file.basename }));
      await this.app.vault.create(path, withEditedBody(edit.saved, edit.text));
      new Notice(this.t("backupSaved", { path }));
    })();
    try {
      await edit.backup;
    } finally {
      edit.backup = null;
    }
  }

  releaseSourceEdit(edit) {
    if (this.edit !== edit) return;
    const win = this.sourceField.ownerDocument.defaultView;
    win.clearTimeout(edit.previewTimer);
    win.clearTimeout(edit.saveTimer);
    this.edit = null;
    this.highlightedBlock?.classList.remove("resume-layout-current-block");
    this.highlightedBlock = null;
    this.syncSourceControls();
    this.view.setPanel(this.view.panelMode === "content" ? "content" : edit.previousPanel ?? "layout");
  }

  queueCursorFollow() {
    const field = this.sourceField;
    if (!this.edit || this.cursorFrame !== undefined || field.ownerDocument.activeElement !== field) return;
    this.cursorFrame = field.ownerDocument.defaultView.requestAnimationFrame(() => {
      this.cursorFrame = undefined;
      if (field.ownerDocument.activeElement === field) this.followCursor();
    });
  }

  followCursor() {
    const edit = this.edit;
    if (!edit || !this.view.preview.rendered || edit.file !== this.view.preview.renderedFile || edit.text !== this.view.preview.renderedBody) return;
    const field = this.sourceField;
    const head = field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd;
    const line = edit.text.slice(0, head).split("\n").length - 1;
    const block = this.previewBlocks?.findLast(location => location.line <= line)?.element;
    if (block === this.highlightedBlock) return;
    this.highlightedBlock?.classList.remove("resume-layout-current-block");
    this.highlightedBlock = block;
    if (!block || block.closest(".resume-layout-section-hidden")) return;
    block.classList.add("resume-layout-current-block");
    const position = block.getBoundingClientRect();
    const viewport = this.view.preview.stage.getBoundingClientRect();
    if (position.top < viewport.top + 24 || position.bottom > viewport.bottom - 24) {
      this.view.preview.stage.scrollTop += position.top - viewport.top - this.view.preview.stage.clientHeight / 3;
    }
  }

  async focusSourceFromPreview(event, open = false) {
    const { preview, selected } = this.view;
    const { target } = event;
    if (!selected || preview.renderedFile !== selected.file || !preview.rendered?.contains(target)
      || target.closest("a, .internal-embed, .markdown-embed, .resume-portrait-block, img, button, input, select, textarea, [contenteditable=true]")) return;
    const location = this.previewBlocks?.findLast(block => block.element.contains(target));
    if (!location) return;
    const body = preview.renderedBody;
    const line = previewSourceLine(location, body, event);
    if (!this.edit) {
      if (!open) return;
      event.preventDefault();
      if (selected.protected) {
        const help = { master: "masterHelp", frozen: "frozenHelp" }[selected.protectionReason] ?? "protectedHelp";
        new Notice(this.t(help));
        return;
      }
      if (!selected.recognized) {
        this.view.toggleInspector(false);
        this.view.setPanel("layout");
        this.view.layout.applyTemplateButton.focus();
        new Notice(this.t("previewDoubleClickHint"));
        return;
      }
      await this.openEditor();
    }
    const edit = this.edit;
    if (edit?.file !== selected.file || edit.text !== body || this.sourceField.readOnly) return;
    event.preventDefault();
    const lines = body.split("\n");
    const start = lines.slice(0, line).reduce((length, text) => length + text.length + 1, 0);
    this.locateSourceRange(start, start + lines[line].length);
    this.highlightedBlock?.classList.remove("resume-layout-current-block");
    this.highlightedBlock = this.previewBlocks?.find(block => block.line === location.line)?.element;
    this.highlightedBlock?.classList.add("resume-layout-current-block");
  }

  locateSourceRange(start, end) {
    this.showSource();
    const field = this.sourceField;
    field.focus({ preventScroll: true });
    field.setSelectionRange(start, end);
    this.scrollSourceTo(start);
    this.cancelCursorFollow();
  }

  scrollSourceTo(offset) {
    const field = this.sourceField;
    const doc = field.ownerDocument;
    const style = doc.defaultView.getComputedStyle(field);
    const measure = doc.createElement("div");
    Object.assign(measure.style, {
      position: "fixed", left: "-10000px", top: "0", visibility: "hidden",
      boxSizing: "border-box", width: `${field.clientWidth}px`, padding: style.padding,
      font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
      whiteSpace: "pre-wrap", overflowWrap: "break-word", tabSize: style.tabSize,
    });
    measure.textContent = field.value.slice(0, offset);
    const marker = doc.createElement("span");
    marker.textContent = "\u200b";
    measure.append(marker);
    doc.body.append(measure);
    field.scrollTop = Math.max(0, marker.offsetTop - field.clientHeight / 3);
    measure.remove();
  }


  clearPreviewSelection() {
    this.previewBlocks = null;
    this.highlightedBlock = null;
  }

  cancelCursorFollow() {
    if (this.cursorFrame === undefined) return;
    this.sourceField.ownerDocument.defaultView.cancelAnimationFrame(this.cursorFrame);
    this.cursorFrame = undefined;
  }
}

module.exports = { SourceEditor };
