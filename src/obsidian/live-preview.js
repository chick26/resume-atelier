const { editorInfoField, editorLivePreviewField } = require("obsidian");
const { StateField, StateEffect, Prec } = require("@codemirror/state");
const { EditorView, ViewPlugin, Decoration } = require("@codemirror/view");
const { sourceParts } = require("../resume/markdown");
const { noteBlocks } = require("../resume/note-layout");

function previewFile(state) {
  return state.field(editorLivePreviewField, false) ? state.field(editorInfoField, false)?.file : null;
}

function decorations(blocks, selection) {
  const marks = [], hidden = [];
  const mark = (from, to, name) => marks.push(Decoration.mark({ class: name }).range(from, to));
  const hide = (from, to) => hidden.push(Decoration.replace({}).range(from, to));
  for (const block of blocks) {
    if (selection.ranges.some(range => range.from <= block.to && range.to >= block.from)) continue;
    if (block.items) {
      // Join only the list markers and newlines. Text, links and click positions
      // still belong to Obsidian, including the position of each individual tag.
      marks.push(Decoration.line({ class: "resume-note-tags" }).range(block.from));
      let previous = block.from;
      for (const item of block.items) {
        hide(previous, item.from);
        mark(item.from, item.to, "resume-note-tag");
        previous = item.to;
      }
    } else {
      const { begin, end, mainEnd, subtitle, date } = block;
      mark(begin, end, date ? "resume-entry-heading has-entry-date" : "resume-entry-heading");
      mark(begin, mainEnd, "entry-main");
      if (subtitle) mark(subtitle, mainEnd, "entry-sub");
      if (date) {
        mark(mainEnd, date, "resume-note-separator");
        mark(date, end, "entry-date");
      }
    }
  }
  return { marks: Decoration.set(marks, true), hidden: Decoration.set(hidden, true) };
}

function livePreview(styleFor) {
  const views = new Set();
  const refresh = StateEffect.define();
  function build(state, file, style) {
    if (!style) return { file, attrs: {}, marks: Decoration.none, hidden: Decoration.none };
    const { body, prefix } = sourceParts(state.doc.toString());
    const blocks = noteBlocks(body, prefix.length, style.tags);
    return { file, style, attrs: style.attrs, blocks, ...decorations(blocks, state.selection) };
  }
  const field = StateField.define({
    create(state) {
      const file = previewFile(state);
      return build(state, file, file && styleFor(file));
    },
    update(current, transaction) {
      const state = transaction.state;
      const file = previewFile(state);
      if (file !== current.file) return build(state, file, file && styleFor(file));
      const effect = transaction.effects.find(effect => effect.is(refresh));
      if (effect) return build(state, file, effect.value);
      if (!current.style) return current;
      if (transaction.docChanged) return build(state, file, current.style);
      if (!transaction.selection) return current;
      return { ...current, ...decorations(current.blocks, state.selection) };
    },
    provide: field => [
      EditorView.editorAttributes.from(field, value => value.attrs),
      (EditorView.outerDecorations ?? EditorView.decorations).from(field, value => value.marks),
      Prec.highest(EditorView.decorations.from(field, value => value.hidden)),
    ],
  });
  const track = ViewPlugin.define(view => {
    views.add(view);
    return { destroy() { views.delete(view); } };
  });
  return {
    extension: [field, track],
    // Changes saved by the workbench or the metadata cache may arrive
    // without an editor transaction. Only invalidate changed note layouts.
    refresh() {
      for (const view of views) {
        const current = view.state.field(field, false);
        if (!current) continue;
        const file = previewFile(view.state);
        const style = (file && styleFor(file)) || undefined;
        if (file !== current.file || JSON.stringify(style) !== JSON.stringify(current.style)) {
          view.dispatch({ effects: refresh.of(style) });
        }
      }
    },
  };
}

module.exports = { livePreview };
