const assert = require("node:assert/strict");
const test = require("node:test");
const { pageBreakCounts, measurePageStarts } = require("../src/layout/pagination");

test("page warnings distinguish single, explicit, automatic and mixed boundaries", () => {
  for (const [flags, manual, automatic] of [
    [[false], 0, 0], [[false, true], 1, 0], [[false, false], 0, 1], [[false, true, false], 1, 1],
  ]) assert.deepEqual(pageBreakCounts(flags.map(manual => ({ manual }))), { manual, automatic });
});
const { splitSectionBody, sectionRuleIssues } = require("../src/resume/structure");
const { changeSectionRule, ruleFor } = require("../src/resume/section-layout");

test("column measurements retain the original rule and its embedding without changing offsets", () => {
  const rect = left => ({ left, top: 40, width: 100 });
  const rules = [false, true].map((embedded, index) => ({
    nodeName: "HR", closest: selector => selector === ".internal-embed" && embedded,
    getBoundingClientRect: () => ({ bottom: 70 + index * 40 }),
  }));
  const copy = {
    children: rules.map((_, i) => ({ nodeName: "HR", getClientRects: () => [rect(i * 100)] })),
    getClientRects: () => [rect(0), rect(100), rect(200)], querySelectorAll: () => [],
  };
  let removed = false;
  const doc = {
    defaultView: { NodeFilter: {} }, createRange: () => ({}),
    createElement: () => ({
      style: {}, setAttribute() {}, append() {}, getBoundingClientRect: () => rect(0), remove() { removed = true; },
    }),
    createTreeWalker(root) {
      const nodes = root.children.values();
      return { nextNode() { return this.currentNode = nodes.next().value; } };
    },
  };
  copy.ownerDocument = doc;
  const root = {
    ownerDocument: doc, children: rules, querySelectorAll: () => [], cloneNode: () => copy,
    closest: () => ({ append() {} }), getBoundingClientRect: () => ({ top: 10 }),
  };
  const starts = measurePageStarts(root, { paper: "A4", left: 10, right: 10, top: 10, bottom: 10 }, 0.5);
  assert.deepEqual(starts, [
    { offset: 0, manual: false },
    { offset: 120, manual: true, hrElement: rules[0], embedded: false },
    { offset: 200, manual: true, hrElement: rules[1], embedded: true },
  ]);
  assert.ok(removed);
});

test("section and entry ranges follow Markdown headings and skip raw HTML, fences, quotes and comments", () => {
  const body = ["# Name", "> ## Contact", "## Work", "### First | Now", "- details", "",
    "<div alt=\"entry-title\">", "    <h3>Previous</h3>", "</div>", "### Second | Then",
    "```md", "## Fenced", "```", "<!--", "## Commented", "-->", "## Skills", "- details", "## Skills"].join("\r\n");
  const { intro, sections } = splitSectionBody(body);
  assert.equal(intro + sections.map(section => section.markdown).join(""), body);
  assert.deepEqual(sections.map(({ title, startLine, endLine }) => [title, startLine, endLine]),
    [["Work", 2, 16], ["Skills", 16, 18], ["Skills", 18, 19]]);
  assert.deepEqual(sections[0].entries, [{ startLine: 3, endLine: 9 }, { startLine: 9, endLine: 16 }]);
  assert.deepEqual(sectionRuleIssues(sections, { Skills: { hidden: true }, Honors: {} }),
    { duplicate: ["Skills"], missing: ["Honors"] });
});

test("section controls change one property at a time and previous layouts stay usable for undo", () => {
  const original = { Skills: { display: "tags", extra: ["retained"] } };
  const hidden = changeSectionRule(original, "Skills", "hidden", true);
  const untagged = changeSectionRule(hidden, "Skills", "display", undefined);
  assert.deepEqual(ruleFor(untagged, "Skills"), { extra: ["retained"], hidden: true });
  assert.deepEqual(ruleFor(hidden, "Skills"), { display: "tags", extra: ["retained"], hidden: true });
  assert.deepEqual(changeSectionRule(hidden, "Skills", "hidden", undefined), original);
  assert.deepEqual(changeSectionRule({ Other: { hidden: true } }, "Other", "hidden", undefined), {});
  assert.deepEqual(ruleFor({}, "constructor"), {});
});
