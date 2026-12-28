const { splitSectionBody, sectionRuleIssues } = require("./structure");
const { ruleFor } = require("./section-layout");
const { visibleSourcePageBreaks } = require("./page-breaks");

// Only separators immediately before another section or EOF belong to the
// page. An intentional break inside an entry travels with the whole section.
function sectionPages(body, rules = {}) {
  const { intro, sections } = splitSectionBody(body);
  const duplicates = new Set(sectionRuleIssues(sections, {}).duplicate);
  const breaks = visibleSourcePageBreaks(body, rules, duplicates);
  const pages = [{ items: [] }];
  const parts = [];
  let offset = 0;
  let cursor = 0;

  function part(markdown) {
    // Keep whitespace between untouched neighbors, including hard line breaks.
    const gap = markdown.match(/(?:\r?\n[ \t]*)+$/)?.[0] ?? "";
    const block = { text: markdown.slice(0, markdown.length - gap.length), gap, order: parts.length };
    parts.push(block);
    return block;
  }

  function append(markdown, section, index) {
    const end = offset + markdown.length;
    const first = cursor;
    while (breaks[cursor]?.start < end) cursor++;
    let cut = end;
    let boundary = cursor;
    while (boundary > first && !body.slice(breaks[boundary - 1].end, cut).trim()) {
      cut = breaks[--boundary].start;
    }
    const block = part(body.slice(offset, cut));
    if (section) {
      const { title } = section;
      const hidden = !duplicates.has(title) && ruleFor(rules, title).hidden === true;
      pages.at(-1).items.push({ index, title, hidden, block });
    }
    for (let i = boundary; i < cursor; i++) {
      const endOfRule = i + 1 < cursor ? breaks[i + 1].start : end;
      const separator = part(body.slice(breaks[i].start, endOfRule));
      pages.push({ items: [], separator, sourceBreak: breaks[i] });
    }
    offset = end;
  }

  append(intro);
  sections.forEach((section, index) => append(section.markdown, section, index));
  for (const page of pages) page.canSplit = page.items.filter(item => !item.hidden).length > 1;
  return { body, pages, parts, rules, breaks };
}

function pageParts(pages, intro) {
  const result = [intro];
  for (const page of pages) {
    if (page.separator) result.push(page.separator);
    for (const item of page.items) result.push(item.block);
  }
  return result;
}

function serialize(plan, pages, moving) {
  const { body, parts } = plan;
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  let after = "";
  let caret;
  const next = pageParts(pages, parts[0]);
  for (const [index, part] of next.entries()) {
    if (part === moving.block) caret = after.length;
    after += part.text;
    if (index === next.length - 1) after += parts.at(-1).gap;
    else if ((index === 0 && !part.text.trim()) || next[index + 1].order === part.order + 1) after += part.gap;
    else after += eol + eol;
  }
  if (after === body) return null;
  // A moved, unclosed fence or comment must never swallow another heading.
  const check = sectionPages(after, plan.rules);
  const intact = check.pages.length === pages.length && pages.every((page, i) =>
    page.items.length === check.pages[i].items.length &&
    page.items.every((item, j) => item.block.text === check.pages[i].items[j].block.text));
  if (!intact) return { blocked: "structure" };

  // Leave the common prefix and suffix out of the native editor replacement.
  let start = 0;
  while (start < body.length && body[start] === after[start]) start++;
  start = start ? body.lastIndexOf("\n", start - 1) + 1 : 0;
  let suffix = 0;
  while (suffix < Math.min(body.length, after.length) - start && body.at(-1 - suffix) === after.at(-1 - suffix)) suffix++;
  while (suffix && body[body.length - suffix - 1] !== "\n") suffix--;
  return {
    start, end: body.length - suffix, text: after.slice(start, after.length - suffix),
    selectionStart: caret, selectionEnd: caret, sectionIndex: pages.flatMap(page => page.items).indexOf(moving),
  };
}

// slot is the gap in the destination page *before* removing the dragged row.
// A destination one past the final page creates a page in the same undo step.
function moveSectionPatch(plan, index, destination, slot) {
  const pages = plan.pages.map(page => ({ ...page, items: [...page.items] }));
  const from = pages.findIndex(page => page.items.some(item => item.index === index));
  if (from < 0 || !Number.isInteger(destination) || destination < 0 || destination > pages.length) return null;
  if (destination === pages.length) {
    if (!pages.at(-1).items.length || !pages[from].canSplit) return null;
    pages.push({ items: [], separator: { text: "---" } });
  }
  const origin = pages[from].items;
  const target = pages[destination].items;
  const position = origin.findIndex(item => item.index === index);
  slot ??= target.length;
  if (!Number.isInteger(slot) || slot < 0 || slot > target.length) return null;
  if (origin === target && position < slot) slot--;
  if (origin === target && position === slot) return null;
  const [moving] = origin.splice(position, 1);
  if (moving.hidden && !target.some(item => !item.hidden)) return null;
  if (origin !== target && !target.length && !origin.some(item => !item.hidden) && destination === from + 1) return null;
  target.splice(slot, 0, moving);

  if (origin !== target && (!origin.length || !moving.hidden && !origin.some(item => !item.hidden))) {
    // Keep any hidden notes at the same seam. Never strand a blank first page.
    pages.splice(from, 1);
    if (from) pages[from - 1].items.push(...origin);
    else {
      pages[0].items.unshift(...origin);
      delete pages[0].separator;
    }
  }
  return serialize(plan, pages, moving);
}

module.exports = { sectionPages, moveSectionPatch };
