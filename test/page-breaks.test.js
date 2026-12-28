const test = require("node:test");
const assert = require("node:assert/strict");
const {
  findPageBreaks, visibleSourcePageBreaks, insertSectionPageBreakPatch,
  insertCursorPageBreakPatch, removePageBreakPatch, pageBreakSummary,
} = require("../src/resume/page-breaks");

function apply(body, patch) {
  assert.equal(patch.selectionStart, patch.start + patch.text.length);
  assert.equal(patch.selectionEnd, patch.selectionStart);
  return body.slice(0, patch.start) + patch.text + body.slice(patch.end);
}

test("thematic breaks retain original line numbers, whitespace and UTF-16 offsets", () => {
  const body = "🍋\r\n\r\n   - - - \t\r\n***\r\n___\r\n---\r\n* *\t*\n    ---\n\t***\n--\n-*-\n_ _ _";
  const breaks = findPageBreaks(body);
  assert.deepEqual(breaks.map(item => item.line), [2, 3, 4, 5, 6, 11]);
  assert.deepEqual(breaks[0], { line: 2, start: 6, end: 16, raw: "   - - - \t" });
  for (const { start, end, raw } of breaks) assert.equal(body.slice(start, end), raw);
});

test("skip Setext underlines, fenced code and comments without losing the next real separator", () => {
  const lines = [
    "标题", "---", "  四级", "  ----  ", "", "普通正文", "- - -", "> 名片", "---", "## 章节", "---",
    "~~~md", "---", "~~~", "---", "#### 更多", "---", "<!--", "***", "-->", "---",
    "####no-heading", "---", "<!-- 独立注释 -->", "---", "````js", "```", "___", "````", "---", "~~~", "---",
  ];
  assert.deepEqual(findPageBreaks(lines.join("\n")).map(item => item.line), [6, 8, 10, 14, 16, 20, 24, 29]);
});

test("inline multiline comments cannot steal the source range of a later real break", () => {
  const body = "## Work\n职责说明 <!-- 仅供草稿\n***\n内部备注\n-->\n---\n## Next";
  assert.deepEqual(findPageBreaks(body).map(item => item.line), [5]);
  assert.deepEqual(insertCursorPageBreakPatch(body, body.indexOf("备注")), { blocked: "duplicate" });
  const withoutRule = body.replace("\n---\n", "\n");
  assert.equal(apply(withoutRule, insertCursorPageBreakPatch(withoutRule, withoutRule.indexOf("备注"))),
    withoutRule.replace("-->\n", "-->\n\n---\n\n"));
  assert.deepEqual(pageBreakSummary("---\n说明 <!-- hidden\n***\n-->\nnext", 0), { kind: "text", text: "说明" });
  assert.deepEqual(pageBreakSummary("---\n说明 <!-- hidden -->", 0), { kind: "text", text: "说明" });
  assert.equal(findPageBreaks("<!-- closed --> <!-- more\n***\n-->").length, 0);
  for (const literal of ["`<!--`", "\\<!--", "inline <!-- closed -->"]) {
    assert.equal(findPageBreaks(literal + "\n\n***\n").length, 1);
  }
});

test("hidden sections retain only the trailing break run before another heading", () => {
  const body = ["# Intro", "---", "## Skip", "---", "hidden", "", "***", "", "- - -", "", "## Next", "___",
    "## Last", "---", "hidden", "", "---", ""].join("\n");
  const breaks = visibleSourcePageBreaks(body, { Skip: { hidden: true }, Last: { hidden: true } });
  assert.deepEqual(breaks.map(item => item.line), [1, 6, 8, 11]);
  assert.deepEqual(breaks[1].summary, { kind: "consecutive" });
  assert.deepEqual(breaks[2].summary, { kind: "section", text: "Next" });
  const repeated = "## A\n---\ntext\n## A\n---\n";
  for (const duplicate of [undefined, new Set(["A"])]) {
    assert.equal(visibleSourcePageBreaks(repeated, { A: { hidden: true } }, duplicate).length, 2);
  }
});

test("section insertion replaces exactly the blank gap, preserving hard breaks and heading indent", () => {
  for (const gap of ["\n", "\n\n", "\n\n \t\n\n"]) {
    const body = "## A\none  " + gap + "  ## B\ntext";
    const patch = insertSectionPageBreakPatch(body, body.split("\n").indexOf("  ## B"));
    assert.equal(apply(body, patch), "## A\none  \n\n---\n\n  ## B\ntext");
    assert.equal(patch.text, "\n\n---\n\n");
  }
  assert.deepEqual(insertSectionPageBreakPatch("## A", 0), { blocked: "atStart" });
  assert.deepEqual(insertSectionPageBreakPatch("\n \n## A", 2), { blocked: "atStart" });
  assert.deepEqual(insertSectionPageBreakPatch("## A\n***\n \n## B", 3), { blocked: "duplicate" });
  assert.equal(apply("A\n---\n## B", insertSectionPageBreakPatch("A\n---\n## B", 2)), "A\n---\n\n---\n\n## B");
});

test("cursor insertion respects line starts, bullet text, blank lines, indentation and EOF", () => {
  const body = "Intro\n\n  - 完整的一行\n  - 下一行";
  for (const cursor of [5, 6, 7, 8, 9]) {
    assert.equal(apply(body, insertCursorPageBreakPatch(body, cursor)), "Intro\n\n---\n\n  - 完整的一行\n  - 下一行");
  }
  for (const cursor of [body.indexOf("完"), body.indexOf("行") + 1]) {
    assert.equal(apply(body, insertCursorPageBreakPatch(body, cursor)), "Intro\n\n  - 完整的一行\n\n---\n\n  - 下一行");
  }
  for (const text of ["文字", "文字\n", "文字\n\n  \n"]) {
    assert.equal(apply(text, insertCursorPageBreakPatch(text, text.length)), "文字\n\n---\n\n");
  }
  const crlf = "a\r\n\r\nb";
  assert.equal(apply(crlf, insertCursorPageBreakPatch(crlf, 1)), "a\r\n\r\n---\r\n\r\nb");
});

test("the cursor snaps past an intact fence, comment, contact card or Setext heading", () => {
  for (const block of [
    "````js\ncode\n```\n````", "~~~\n\n---\n~~~", "<!--\ntext\n-->", "<!-- one -->",
    "> 姓名\n> 电话\n> 邮箱", "标题\n---",
  ]) {
    const body = "Intro\n" + block + "\nNext";
    const offset = body.indexOf(block) + Math.floor(block.length / 2);
    assert.equal(apply(body, insertCursorPageBreakPatch(body, offset)), "Intro\n" + block + "\n\n---\n\nNext");
  }
  const adjacent = "~~~\nA\n~~~\n<!--\nB\n-->";
  assert.equal(apply(adjacent, insertCursorPageBreakPatch(adjacent, 4)), "~~~\nA\n~~~\n\n---\n\n<!--\nB\n-->");
  for (const text of ["~~~\ntext", "abc\n<!--\ntext\n"]) {
    assert.deepEqual(insertCursorPageBreakPatch(text, text.length), { blocked: "unclosed" });
  }
});

test("no insertion before the first content or immediately beside a real separator", () => {
  for (const text of ["", "Intro", "   \n# Name", "> Contact", "~~~\ncode\n~~~"]) {
    assert.deepEqual(insertCursorPageBreakPatch(text, 0), { blocked: "atStart" });
  }
  assert.deepEqual(insertCursorPageBreakPatch("\n   \n# Name", 5), { blocked: "atStart" });
  const body = "Intro\n\n---\n\nMore";
  for (const offset of [2, 6, 7, 8, 10, 11, 12]) {
    assert.deepEqual(insertCursorPageBreakPatch(body, offset), { blocked: "duplicate" });
  }
});

test("remove normalizes only the selected separator and its surrounding blank lines", () => {
  for (const [body, result] of [
    ["a\n\n---\n\nb", "a\n\nb"], ["a  \n\n\n ***\n \n\n  - b", "a  \n\n  - b"],
    ["a\n\n---\n\n", "a\n"], ["a\n\n---", "a"], ["\n---\n\nb", "b"], ["---", ""],
    ["\n___\n", ""], ["a\n\n---\n\n***\n\nb", "a\n\n***\n\nb"], ["a\r\n\r\n---\r\n\r\nb", "a\r\n\r\nb"],
  ]) {
    const { start, end } = findPageBreaks(body)[0];
    assert.equal(apply(body, removePageBreakPatch(body, { start, end })), result);
  }
  assert.deepEqual(removePageBreakPatch("a\n---\nb", { start: 2, end: 5 }), { blocked: "stale" });
});

test("summaries skip comments, clean Markdown and truncate by character", () => {
  for (const [next, summary] of [
    ["<!--\n## hidden\n-->\n\n## 项目经历 ##", { kind: "section", text: "项目经历" }],
    ["### **开发** · 团队 | 2023", { kind: "entry", text: "开发 · 团队" }],
    ["### 1234567890123456多", { kind: "entry", text: "1234567890123456…" }],
    ["- **项目**[网址](https://example.org)", { kind: "text", text: "项目网址" }],
    ["1. 1234567890123🍋5", { kind: "text", text: "1234567890123🍋…" }],
    ["\n<!-- empty -->\n***", { kind: "consecutive" }], ["\n<!-- end -->", { kind: "trailing" }],
  ]) {
    assert.deepEqual(pageBreakSummary("---\n" + next, 0), summary);
  }
});
