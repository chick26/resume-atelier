const { scanBody, splitSectionBody, sectionTitle, sectionRuleIssues } = require("./structure");
const { ruleFor } = require("./section-layout");
const { entryParts } = require("./entry");

const THEMATIC_BREAK = /^ {0,3}(?:(-)(?:[ \t]*-){2,}|(\*)(?:[ \t]*\*){2,}|(_)(?:[ \t]*_){2,})[ \t]*$/;
const QUOTE = /^ {0,3}>/;

// Keep physical lines, including the empty line at EOF. A skipped block shares
// one end position across all its lines, even when two blocks are adjacent.
function scan(body) {
  let offset = 0;
  const lines = body.split("\n").map(text => {
    const start = offset;
    offset += text.length + 1;
    const raw = text.replace(/\r$/, "");
    return { raw, start, end: start + raw.length, blank: !raw.trim() };
  });
  const breaks = [];
  let block;
  scanBody(body, (raw, start, line, heading) => {
    if (heading) lines[line].heading = heading;
    if (!THEMATIC_BREAK.test(raw)) return;
    const prev = lines[line - 1];
    if (/^ {0,3}-{3,}[ \t]*$/.test(raw) && prev && !prev.blank && !prev.isBreak && !prev.block
      && !/^ {0,3}#{1,6}(?:[ \t]|$)/.test(prev.raw) && !QUOTE.test(prev.raw)) {
      lines[line].setext = true;
      return;
    }
    lines[line].isBreak = true;
    breaks.push({ line, start, end: start + raw.length, raw });
  }, (line, kind, closed, prefix) => {
    if (!block) block = { kind };
    lines[line].block = block;
    if (prefix) lines[line].prefix = prefix;
    if (closed) {
      block.last = line;
      block = null;
    }
  });
  if (block) lines.at(-1).block = block;
  return { lines, breaks };
}

function findPageBreaks(body) {
  return scan(body).breaks;
}

function cleanText(raw, limit) {
  const text = raw.replace(/^\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
    .replace(/<!--.*?-->/g, "")
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2").trim();
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : text;
}

function summaryAfter(lines, line) {
  for (let i = line + 1; i < lines.length; i++) {
    const { raw, blank, block, prefix, heading, isBreak } = lines[i];
    if (blank || (block?.kind === "comment" && !prefix)) continue;
    if (isBreak) return { kind: "consecutive" };
    if (heading?.[1] === "##") return { kind: "section", text: sectionTitle(heading[2]) };
    if (heading) {
      const label = sectionTitle(heading[2]);
      const pipe = entryParts(label)?.pipe ?? -1;
      return { kind: "entry", text: cleanText(pipe < 0 ? label : label.slice(0, pipe), 16) };
    }
    return { kind: "text", text: cleanText(prefix ?? raw, 14) };
  }
  return { kind: "trailing" };
}

function pageBreakSummary(body, breakLine) {
  return summaryAfter(scan(body).lines, breakLine);
}

function sectionsWithVisibility(body, rules, duplicates) {
  const { sections } = splitSectionBody(body);
  duplicates ??= new Set(sectionRuleIssues(sections, {}).duplicate);
  return sections.map(({ title, startLine, endLine }) => ({
    title, startLine, endLine, hidden: !duplicates.has(title) && ruleFor(rules, title).hidden === true,
  }));
}

function visibleSourcePageBreaks(body, sectionRules = {}, duplicateSections) {
  const { lines, breaks } = scan(body);
  const sections = sectionsWithVisibility(body, sectionRules, duplicateSections);
  for (const [index, { startLine, endLine, hidden }] of sections.entries()) {
    if (!hidden) continue;
    // SectionLayout leaves the trailing run of rules before the next heading visible.
    let end = endLine;
    if (index < sections.length - 1) {
      while (end > startLine && (lines[end - 1].blank || lines[end - 1].isBreak)) end--;
    }
    for (let i = startLine; i < end; i++) lines[i].hidden = true;
  }
  return breaks.filter(item => !lines[item.line].hidden)
    .map(item => ({ ...item, summary: summaryAfter(lines, item.line) }));
}

function previousLine(lines, before) {
  let i = before - 1;
  while (lines[i]?.blank) i--;
  return lines[i];
}

function patch(start, end, text) {
  const cursor = start + text.length;
  return { start, end, text, selectionStart: cursor, selectionEnd: cursor };
}

// Replace whole blank lines only. Preserve the previous line's Markdown hard
// break and the next line's indentation.
function gapPatch(body, lines, at, remove = false) {
  const left = previousLine(lines, at);
  let i = remove ? at + 1 : at;
  while (lines[i]?.blank) i++;
  const right = lines[i];
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  if (remove) {
    const text = !left ? "" : right ? eol + eol : body.endsWith("\n") ? eol : "";
    return patch(left?.end ?? 0, right?.start ?? body.length, text);
  }
  if (!left) return { blocked: "atStart" };
  if (left.isBreak || right?.isBreak) return { blocked: "duplicate" };
  return patch(left.end, right?.start ?? body.length, eol + eol + "---" + eol + eol);
}

function insertSectionPageBreakPatch(body, sectionStartLine) {
  if (sectionStartLine <= 0) return { blocked: "atStart" };
  const { lines } = scan(body);
  if (lines[sectionStartLine]?.heading?.[1] !== "##") return { blocked: "stale" };
  return gapPatch(body, lines, sectionStartLine);
}

function insertCursorPageBreakPatch(body, cursorOffset) {
  const before = body.slice(0, cursorOffset);
  if (!before.trim()) return { blocked: "atStart" };
  const { lines } = scan(body);
  const index = before.split("\n").length - 1;
  const { block, raw, start } = lines[index];
  let at = index;
  if (block) {
    if (block.last === undefined) return { blocked: "unclosed" };
    at = block.last + 1;
  } else if (QUOTE.test(raw)) {
    while (lines[at] && QUOTE.test(lines[at].raw)) at++;
  } else if (body.slice(start, cursorOffset).trim()) {
    at++;
  }
  if (lines[at]?.setext) at++;
  return gapPatch(body, lines, at);
}

function removePageBreakPatch(body, pageBreak) {
  const { lines, breaks } = scan(body);
  const match = breaks.find(item => item.start === pageBreak.start && item.end === pageBreak.end);
  if (!match) return { blocked: "stale" };
  return gapPatch(body, lines, match.line, true);
}

module.exports = {
  findPageBreaks, visibleSourcePageBreaks, insertSectionPageBreakPatch,
  insertCursorPageBreakPatch, removePageBreakPatch, pageBreakSummary,
};
