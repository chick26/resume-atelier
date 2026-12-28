const assert = require("node:assert/strict");
const test = require("node:test");
const { layoutFor } = require("../src/layout/geometry");
const { noteStyle, noteBlocks } = require("../src/resume/note-layout");

test("daily note styling contains structural choices only, even with custom paper settings", () => {
  const layout = layoutFor([], {
    template: "custom", fontSize: 8, paper: "Letter", top: 15,
    appearance: { accent: "#abcdef", avatarRatio: "3:4", avatarShape: "square" },
    sections: { Work: { hidden: true }, Skills: { display: "tags" } },
  });
  assert.deepEqual(noteStyle(layout), {
    attrs: { "data-resume-note": "default", "data-resume-avatar": "square", "data-resume-ratio": "3:4" },
    tags: ["Skills"],
  });
});

test("live heading ranges include frontmatter offsets and preserve inline links and literal pipes", () => {
  const prefix = "---\ntype: resume-draft\n---\n";
  const body = [
    "## 经历", "  ###   **研发**  ·  [[公司|事业部]]  |  2022 – 至今  ", "### Lead｜2021", "### UX · [web | link](https://example.org)",
    "### Plain", "### Unfinished | ", "### [[file|label]]", "> ### Quote | body", "~~~", "### Code | example", "~~~",
    "<!--", "### Comment | date", "-->", "- Details | a",
  ].join("\n");
  const text = prefix + body;
  const blocks = noteBlocks(body, prefix.length, []);
  assert.deepEqual(blocks.map(({ begin, mainEnd, subtitle, date, end }) => [
    text.slice(begin, mainEnd), subtitle && text.slice(subtitle, mainEnd), date && text.slice(date, end),
  ]), [
    ["**研发**  ·  [[公司|事业部]]", "[[公司|事业部]]", "2022 – 至今"],
    ["Lead", null, "2021"],
    ["UX · [web | link](https://example.org)", "[web | link](https://example.org)", null],
  ]);
});

test("only unambiguous flat skill lists become live tags", () => {
  const body = [
    "## Work", "- Repeat", "## Skills", "- Repeat", "- **设计**", "", "- [x] Done", "- task sibling",
    "", "- Parent", "  - Child", "- Sibling", "", "~~~", "- Ignore", "~~~", "", "* Last", "## Other", "- Repeat",
  ].join("\n");
  const groups = text => noteBlocks(text, 0, ["Skills"]).map(block => block.items.map(item => text.slice(item.from, item.to)));
  assert.deepEqual(groups(body), [["Repeat", "**设计**"], ["Last"]]);
  assert.deepEqual(groups(body + "\n## Skills\n- Second"), []);
  assert.deepEqual(noteBlocks(body, 0, []), []);
});
