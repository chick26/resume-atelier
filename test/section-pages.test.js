const test = require("node:test");
const assert = require("node:assert/strict");
const { sectionPages, moveSectionPatch } = require("../src/resume/section-pages");
const { findPageBreaks } = require("../src/resume/page-breaks");

const header = "# 林安\n\n> 产品设计师\n\n";
const work = "## 工作经历\n\n### 设计师 · 示例团队 | 2022\n\n- 交付  \n  第二行";
const skills = "## 技能\n\n- 研究\n- 设计";
const projects = "## 项目经历\n\n### 工作台改版\n\n- [作品](https://example.org/)";
const education = "## 教育经历\n\n大学";
const body = header + [work, skills, projects, education].join("\n\n") + "\n";

function names(plan) {
  return plan.pages.map(page => page.items.map(item => item.title));
}

function moved(plan, ...args) {
  const patch = moveSectionPatch(plan, ...args);
  assert.ok(patch && !patch.blocked);
  const result = plan.body.slice(0, patch.start) + patch.text + plan.body.slice(patch.end);
  assert.equal(patch.selectionStart, patch.selectionEnd);
  assert.equal(result.slice(patch.selectionStart, patch.selectionStart + 2), "##");
  return result;
}

test("a new page takes just the dragged section and keeps the header and remaining sections in order", () => {
  const original = sectionPages(body);
  assert.deepEqual(names(original), [["工作经历", "技能", "项目经历", "教育经历"]]);
  const next = moved(original, 2, 1);
  assert.equal(next, header + [work, skills, education, "---", projects].join("\n\n") + "\n");
  assert.deepEqual(names(sectionPages(next)), [["工作经历", "技能", "教育经历"], ["项目经历"]]);
  assert.equal(original.pages.length, 1);
  assert.equal(original.body, body);
  assert.equal(moved(sectionPages(next), 3, 0, 2), body);
});

test("drop slots are page-local, even if moving the last section leaves its overall index unchanged", () => {
  const next = moved(sectionPages(body), 3, 1);
  assert.equal(next, body.replace(education, "---\n\n" + education));
  const paired = moved(sectionPages(next), 2, 1, 0);
  assert.equal(paired, body.replace(projects, "---\n\n" + projects));
  assert.equal(moved(sectionPages(paired), 2, 0), next);
  assert.equal(moved(sectionPages(next), 3, 0), body);
  assert.equal(moveSectionPatch(sectionPages(paired), 2, 1, 1), null);
});

test("moving a section away from a handwritten page break leaves the break on its page", () => {
  const original = body.replace(projects, " * * *  \n\n" + projects);
  const next = moved(sectionPages(original), 1, 1);
  assert.equal(next, header + [work, " * * *  ", projects, education, skills].join("\n\n") + "\n");
  assert.equal(moved(sectionPages(next), 2, 1, 0), header + [work, " * * *  ", education, projects, skills].join("\n\n") + "\n");
});

test("an emptied middle or first page disappears, with no leading separator or duplicate page", () => {
  const before = header + [work, "***", skills, "___", projects, education].join("\n\n");
  assert.equal(moved(sectionPages(before), 1, 2), header + [work, "___", projects, education, skills].join("\n\n"));
  assert.equal(moved(sectionPages(before), 0, 1), header + [skills, work, "___", projects, education].join("\n\n"));
  const noHeader = "## Work\n\n---\n\n## Skills\n";
  assert.equal(moved(sectionPages(noHeader), 0, 1), "## Skills\n\n## Work\n");
});

test("internal separators travel with the section, while code, comments and Setext are left intact", () => {
  const complex = "## A\n\nTitle\n---\n\n~~~\n## X\n---\n~~~\n\n<!--\n***\n-->\n\n---\n\nPart two";
  const original = header + [complex, skills, projects].join("\n\n");
  const plan = sectionPages(original);
  assert.equal(plan.pages.length, 1);
  const next = moved(plan, 0, 1);
  assert.equal(next, header + [skills, projects, "---", complex].join("\n\n"));
  assert.equal(findPageBreaks(next).length, 2);
});

test("page moves preserve CRLF, unrelated spacing, duplicate titles, links and final newline choice", () => {
  const original = header + [work, skills, "## 技能\n\n另一份", projects].join("\n\n\n");
  const plan = sectionPages(original.replaceAll("\n", "\r\n"), { 技能: { hidden: true } });
  assert.equal(plan.pages[0].items[1].hidden, false);
  const next = moved(plan, 2, 1);
  assert.equal(next, (header + work + "\n\n\n" + skills + "\n\n" + projects + "\n\n---\n\n## 技能\n\n另一份").replaceAll("\n", "\r\n"));
});

test("hidden content stays in the note and cannot create an invisible page", () => {
  const rules = { 技能: { hidden: true } };
  const plan = sectionPages(body.replace(projects, "---\n\n" + projects), rules);
  assert.deepEqual(names(plan), [["工作经历", "技能"], ["项目经历", "教育经历"]]);
  assert.equal(moveSectionPatch(plan, 1, 2), null);
  const next = moved(plan, 0, 1);
  assert.equal(next, header + [skills, projects, education, work].join("\n\n") + "\n");
});

test("existing trailing and consecutive separators can be filled without generating another empty page", () => {
  const trailing = body + "\n___\n\n";
  const next = moved(sectionPages(trailing), 3, 1);
  assert.equal(findPageBreaks(next).length, 1);
  assert.deepEqual(names(sectionPages(next)), [["工作经历", "技能", "项目经历"], ["教育经历"]]);
  const empty = body.replace(projects, "---\n\n***\n\n" + projects);
  assert.equal(moved(sectionPages(empty), 1, 1), header + [work, "---", skills, "***", projects, education].join("\n\n") + "\n");
});

test("moving the last hidden section off a page keeps its note and removes just the empty page", () => {
  const sample = header + [work, "---", skills].join("\n\n") + "\n";
  const plan = sectionPages(sample, { 技能: { hidden: true } });
  assert.equal(moved(plan, 1, 0), header + [work, skills].join("\n\n") + "\n");
  const bothHidden = sectionPages(header + [work, "---", skills, projects].join("\n\n"), {
    技能: { hidden: true }, 项目经历: { hidden: true },
  });
  assert.equal(moved(bothHidden, 1, 0), header + [work, skills, "---", projects].join("\n\n"));
});

test("ignore invalid destinations, one-section empty moves and moves into an unclosed block", () => {
  assert.equal(moveSectionPatch(sectionPages(work), 0, 1), null);
  for (const args of [[10, 0], [0, 2], [0, -1], [0, 0, 10], [0, 0, 0]]) {
    assert.equal(moveSectionPatch(sectionPages(body), ...args), null);
  }
  assert.equal(moveSectionPatch(sectionPages(body + "~~~\ntext"), 0, 1)?.blocked, "structure");
});
