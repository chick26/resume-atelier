const { Notice, setIcon } = require("obsidian");
const { sectionPages, moveSectionPatch } = require("../resume/section-pages");
const { removePageBreakPatch } = require("../resume/page-breaks");
const { enableSectionDrag } = require("./section-drag");
const { runWithNotice } = require("./dom");

// Automatic overflow can span multiple printed pages within one group.
class PageOrganizer {
  constructor(view, body) {
    this.view = view;
    this.t = view.t;
    this.file = view.selected.file;
    this.edit = view.editor.edit;
    this.plan = sectionPages(body, view.layout.current.sections);
    const model = view.preview.pageBreaksModel;
    const numbers = this.numbers = new Map();
    model?.starts.forEach((item, i) => {
      if (item.sourceBreak) numbers.set(item.sourceBreak.line, i + 1);
    });
    if (model?.trailing) numbers.set(model.trailing.sourceBreak.line, model.starts.length + 1);
    const current = model?.file === this.file && model.body === body;
    this.aligned = current && !model.external
      && this.plan.breaks.every(rule => numbers.has(rule.line));
    this.canWrite = current && view.selected.recognized && !view.selected.protected && !view.themeEditor.draft
      && (!this.edit || !this.edit.conflicted && !view.editor.sourceField.readOnly && this.edit.text === body);
    this.editable = this.aligned && this.canWrite;
    const { pages } = this.plan;
    this.canAdd = this.editable && pages.at(-1).items.length > 0 && pages.some(page => page.canSplit);
    this.pageLabels = pages.map((page, i) => {
      const first = i ? numbers.get(page.sourceBreak.line) : 1;
      if (first > model?.starts.length) return this.t("trailingPage");
      const last = i + 1 < pages.length ? numbers.get(pages[i + 1].sourceBreak.line) - 1 : model?.starts.length;
      return last > first ? this.t("sectionPageRange", { first, last }) : this.t("sectionPage", { page: first });
    });
    this.nextLabel = model?.starts.length === pages.length
      ? this.t("sectionPage", { page: pages.length + 1 }) : this.t("newPage");
  }

  async apply(patch, notice, sourceBreak) {
    const { view, file, edit, plan } = this;
    if (!patch || !this.canWrite) return;
    const current = view.preview.pageBreaksModel;
    if (view.selected?.file !== file || view.editor.edit !== edit || current?.file !== file
      || current.body !== plan.body || view.preview.renderedBody !== plan.body) {
      throw new Error(this.t("noteChanged"));
    }
    const aligned = sourceBreak ? current.starts.some(item => item.sourceBreak?.line === sourceBreak.line)
      || current.trailing?.sourceBreak.line === sourceBreak.line : !current.external && this.aligned;
    if (!aligned || view.layout.current.sections !== plan.rules) throw new Error(this.t("sectionsChanged"));
    if (patch.blocked) throw new Error(this.t("sectionStructureChanged"));
    if (!await view.editor.applyBodyPatch(patch, notice, plan.body) || view.selected?.file !== file) return;
    if (edit) view.editor.scrollSourceTo(patch.selectionStart);
    else if (patch.sectionIndex !== undefined) view.sections.jumpToSection(patch.sectionIndex);
  }

  move(index, page, slot) {
    return runWithNotice(() => {
      const patch = moveSectionPatch(this.plan, index, page, slot);
      if (!patch && page === this.plan.pages.length) {
        const hidden = this.plan.pages.some(group => group.items.some(item => item.index === index && item.hidden));
        new Notice(this.t(hidden ? "showBeforeMove" : "sectionAlreadySeparate"));
      }
      return this.apply(patch, "sectionMoved");
    });
  }

  mount(parent, { tools, pending = false } = {}) {
    this.tools = tools;
    this.list = parent.createDiv({ cls: "resume-layout-section-list" });
    this.list.addEventListener("keydown", event => {
      if (event.key === "Escape" && this.pending) {
        event.preventDefault();
        this.cancelPage();
      }
    });
    this.render(pending && this.canAdd);
  }

  cancelPage() {
    this.render(false);
    this.addButton.focus({ preventScroll: true });
  }

  renderHeader(card, label, index, source) {
    const { view, t, plan } = this;
    const heading = card.createDiv({ cls: "resume-layout-section-page-header" });
    if (index === 0 || this.pending) {
      heading.createEl("strong", { text: label });
      return;
    }
    const locate = heading.createEl("button", {
      text: label, cls: "resume-layout-page-number", attr: { type: "button", title: t("locateBreak") },
    });
    locate.addEventListener("click", () => {
      if (view.selected?.file !== this.file || view.preview.renderedBody !== plan.body) return;
      view.preview.scrollToPageBreak(index);
      const { edit, sourceField } = view.editor;
      if (source && edit && edit === this.edit && !edit.conflicted && !sourceField.readOnly && sourceField.value === plan.body) {
        view.editor.locateSourceRange(source.start, source.end);
      }
    });
    if (!source || !this.canWrite) return;
    const merge = heading.createEl("button", { text: t("mergePage"), attr: { type: "button" } });
    merge.addEventListener("click", () => runWithNotice(() =>
      this.apply(removePageBreakPatch(plan.body, source), "pageBreakRemoved", source)));
  }

  // A break inside an entry has no section card of its own. Show its next
  // line so it can still be found and merged, even in a note without headings.
  renderOtherBreaks(cards) {
    const { t, plan, view } = this;
    const model = view.preview.pageBreaksModel;
    if (model?.file !== this.file || model.body !== plan.body) return;
    let group = cards.get(0) ?? this.list;
    const render = ({ sourceBreak: source }, index) => {
      if (cards.has(index)) {
        group = cards.get(index);
        return;
      }
      const card = group.createDiv({ cls: "resume-layout-inline-break" });
      const label = index === null ? t("trailingPage") : t("sectionPage", { page: index + 1 });
      this.renderHeader(card, label, index, source);
      const summary = source?.summary;
      const text = !summary ? t("pageBreakExternalHelp") : summary.kind === "trailing" ? t("pageBreakTrailing")
        : summary.kind === "consecutive" ? t("pageBreakConsecutive") : t("pageBreakStartsAt", summary);
      card.createDiv({ cls: "resume-layout-hint", text });
    };
    model.starts.forEach((item, index) => { if (item.manual) render(item, index); });
    if (model.trailing) render(model.trailing, null);
  }

  render(pending) {
    this.stopDrag?.();
    const { list, plan, t } = this;
    const { pages } = plan;
    this.pending = pending;
    list.empty();
    list.toggleClass("is-adding-page", pending);
    const cards = new Map();
    const targets = new Map();
    const rows = new Map();
    const grouped = this.aligned && pages.some(page => page.items.length);
    for (const [index, page] of pages.entries()) {
      const card = grouped ? list.createDiv({ cls: "resume-layout-section-page" }) : list;
      if (grouped) {
        const trailing = page.sourceBreak && page.sourceBreak.line === this.view.preview.pageBreaksModel.trailing?.sourceBreak.line;
        const guide = index === 0 ? 0 : trailing ? null : this.numbers.get(page.sourceBreak.line) - 1;
        cards.set(guide, card);
        this.renderHeader(card, this.pageLabels[index], guide, page.sourceBreak);
        if (!pending) targets.set(card, index);
        if (!page.items.length && this.editable && !pending) {
          card.createDiv({ cls: "resume-layout-page-drop-hint", text: t(trailing ? "fillTrailingPage" : "dropSectionHere") });
        }
      }
      for (const [slot, item] of page.items.entries()) {
        if (pending && item.hidden) continue;
        const { row, title, sortable } = this.renderRow(card, item, index, slot);
        if (sortable) rows.set(row, { index: item.index, title, page: index, slot });
      }
    }
    if (!pending) this.renderOtherBreaks(cards);
    if (pending) {
      const card = list.createDiv({ cls: "resume-layout-section-page is-new-page" });
      const heading = card.createDiv({ cls: "resume-layout-section-page-header" });
      heading.createEl("strong", { text: this.nextLabel });
      const cancel = heading.createEl("button", { text: t("cancelNewSection"), attr: { type: "button" } });
      cancel.addEventListener("click", () => this.cancelPage());
      card.createDiv({ cls: "resume-layout-page-drop-hint", text: t("newPageDropHint"), attr: { role: "status" } });
      targets.set(card, pages.length);
      card.scrollIntoView({ block: "nearest" });
      cancel.focus({ preventScroll: true });
    } else if (this.canAdd) {
      const add = this.addButton = list.createEl("button", {
        text: t("addPage"), cls: "resume-layout-add-page", attr: { type: "button" },
      });
      setIcon(add.createSpan({ attr: { "aria-hidden": "true" } }), "plus");
      add.addEventListener("click", () => this.render(true));
      targets.set(add, pages.length);
    }
    if (rows.size) this.stopDrag = enableSectionDrag(list, rows, targets, (index, page, slot) => this.move(index, page, slot));
  }

  renderRow(card, item, page, slot) {
    const { index, hidden } = item;
    const { t, pending, editable, plan } = this;
    const title = item.title || t("untitledSection");
    const row = card.createDiv({ cls: "resume-layout-section-row" });
    const separate = pending && !plan.pages[page].canSplit;
    const sortable = editable && !separate && (plan.pages.length > 1 || plan.pages[0].items.length > 1);
    if (sortable) {
      row.toggleClass("is-sortable", true);
      setIcon(row.createSpan({ cls: "resume-layout-section-grip", attr: { "aria-hidden": "true" } }), "grip-vertical");
    }
    const label = separate ? t("sectionAlreadySeparate") : pending ? t("selectForNewPage", { title }) : t("findSectionOnPage", { title });
    const select = row.createEl("button", { text: title, cls: "resume-layout-section-label", attr: { type: "button", title: label } });
    select.disabled = hidden || separate;
    if (separate) row.createSpan({ cls: "resume-layout-hint", text: t("alreadyOnOwnPage") });
    row.toggleClass("is-muted-section", hidden);
    select.addEventListener("click", () => pending ? this.move(index, plan.pages.length) : this.view.sections.jumpToSection(index));
    if (!pending) {
      this.tools?.(row, item);
      if (editable) this.arrows(row, title, index, page, slot);
    }
    return { row, title, sortable };
  }

  arrows(row, title, index, page, slot) {
    const { pages } = this.plan;
    for (const [delta, key, icon] of [[-1, "moveSectionUp", "arrow-up"], [1, "moveSectionDown", "arrow-down"]]) {
      const local = !!pages[page].items[slot + delta];
      const destination = local ? page : page + delta;
      if (!pages[destination]) continue;
      const gap = local ? (delta < 0 ? slot - 1 : slot + 2) : (delta < 0 ? pages[destination].items.length : 0);
      const label = local ? this.t(key, { title }) : this.t("moveToPage", { title, page: this.pageLabels[destination] });
      const button = row.createEl("button", { attr: { "aria-label": label, title: label, type: "button" } });
      setIcon(button, icon);
      button.addEventListener("click", () => this.move(index, destination, gap));
    }
  }
}

module.exports = { PageOrganizer };
