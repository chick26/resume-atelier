const { entryParts } = require("./entry");
const { scanBody, sectionTitle, sectionRuleIssues } = require("./structure");
const { ruleFor } = require("./section-layout");

// The daily note inherits the host theme. Only structural choices cross over
// from the paper layout, never its CSS, palette, font size or hidden sections.
function noteStyle(layout, builtInId) {
  const { avatarShape, avatarRatio } = layout.appearance;
  return {
    attrs: {
      "data-resume-note": builtInId ?? "default",
      "data-resume-avatar": avatarShape ?? (avatarRatio && avatarRatio !== "1:1" ? "rounded" : "round"),
      "data-resume-ratio": avatarRatio ?? "1:1",
    },
    tags: Object.keys(layout.sections).filter(title => ruleFor(layout.sections, title).display === "tags"),
  };
}

// Positions refer to the original CodeMirror document, including frontmatter.
function noteBlocks(body, start, tags) {
  const blocks = [];
  const headings = [];
  let section, list;
  scanBody(body, (line, offset, index, heading) => {
    const from = start + offset;
    const to = from + line.length;
    if (heading || !line.trim() || list?.last !== index - 1) list = null;
    if (heading?.[1] === "##") {
      section = sectionTitle(heading[2]);
      headings.push({ title: section });
    } else if (heading) {
      const label = heading[2];
      const entry = entryParts(label);
      if (!entry || (!entry.right && !entry.subtitle)) return;
      const begin = from + line.indexOf(label, line.indexOf("###") + 3);
      const end = begin + label.length;
      const mainEnd = entry.right ? begin + label.slice(0, entry.pipe).trimEnd().length : end;
      blocks.push({
        from, to, begin, end, mainEnd,
        subtitle: entry.subtitle ? mainEnd - entry.subtitle.length : null,
        date: entry.right ? end - entry.right.length : null,
      });
    } else if (tags.includes(section)) {
      const bullet = line.match(/^[-*+][ \t]+(\S.*)$/);
      if (bullet) {
        if (!list) {
          list = { from, section, items: [] };
          blocks.push(list);
        }
        list.last = index;
        list.to = to;
        if (/^\[.\](?:\s|$)/.test(bullet[1]) || /^[-*_ ]+$/.test(bullet[1])) list.complex = true;
        list.items.push({ from: to - bullet[1].length, to });
      } else if (list) {
        // Keep nested lists, task lists and continuation lines editable as a unit.
        list.last = index;
        list.complex = true;
      }
    }
  });
  const { duplicate } = sectionRuleIssues(headings, {});
  return blocks.filter(block => !block.complex && !duplicate.includes(block.section));
}

module.exports = { noteStyle, noteBlocks };
