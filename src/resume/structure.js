const MARKDOWN_FENCE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/;

function sectionTitle(text) {
  return text.replace(/[ \t]+#+$/, "").replace(/<[^>]+>|&#(?:x[\da-f]+|\d+);/gi, "").trim();
}

// A multiline comment can start after visible prose. Escaped markers and
// inline code are literal text, so they must not swallow subsequent headings.
function openInlineComment(line) {
  if (!line.includes("<!--")) return -1;
  let ticks = 0;
  let start = -1;
  for (const token of line.matchAll(/\\.|`+|<!--|-->/g)) {
    const mark = token[0];
    if (start >= 0) {
      if (mark === "-->") start = -1;
    } else if (mark[0] === "`") {
      ticks = ticks === mark.length ? 0 : ticks || mark.length;
    } else if (!ticks && mark === "<!--") start = token.index;
  }
  return start;
}

function scanBody(body, visit, skipped) {
  let fence = "";
  let inComment = false;
  let offset = 0;
  let lineNumber = 0;
  for (const line of body.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const marker = line.match(MARKDOWN_FENCE);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      skipped?.(lineNumber, "fence", !fence);
    } else if (inComment || /^\s*<!--/.test(line)) {
      const close = line.indexOf("-->");
      inComment = close < 0 || openInlineComment(line.slice(close + 3)) >= 0;
      skipped?.(lineNumber, "comment", !inComment);
    } else if (marker) {
      fence = marker[1];
      skipped?.(lineNumber, "fence", false);
    } else {
      const comment = openInlineComment(line);
      const visible = comment < 0 ? line : line.slice(0, comment);
      const heading = visible.match(/^ {0,3}(#{2,3})[ \t]+(.+?)[ \t]*(?:\r?\n)?$/);
      visit(line.replace(/\r?\n$/, ""), offset, lineNumber, heading);
      if (comment >= 0) {
        inComment = true;
        skipped?.(lineNumber, "comment", false, visible);
      }
    }
    offset += line.length;
    lineNumber++;
  }
  return lineNumber;
}

// Zero-based body lines. The end of a section or entry is exclusive.
function splitSectionBody(body) {
  const headings = [];
  const lineNumber = scanBody(body, (_, offset, index, heading) => {
    if (heading?.[1] === "##") {
      const title = sectionTitle(heading[2]);
      headings.push({ title, offset, startLine: index, entries: [] });
    } else if (headings.length && heading) {
      headings.at(-1).entries.push(index);
    }
  });
  return {
    intro: body.slice(0, headings[0]?.offset ?? body.length),
    sections: headings.map((heading, index) => {
      const next = headings[index + 1];
      const endLine = next?.startLine ?? lineNumber;
      return {
        title: heading.title, markdown: body.slice(heading.offset, next?.offset ?? body.length),
        startLine: heading.startLine, endLine,
        entries: heading.entries.map((startLine, at) => ({ startLine, endLine: heading.entries[at + 1] ?? endLine })),
      };
    }),
  };
}

function sectionRuleIssues(sections, rules) {
  const counts = new Map();
  for (const { title } of sections) counts.set(title, (counts.get(title) ?? 0) + 1);
  return {
    duplicate: [...counts.keys()].filter(title => counts.get(title) > 1),
    missing: Object.keys(rules).filter(title => !counts.has(title)),
  };
}

module.exports = { MARKDOWN_FENCE, scanBody, splitSectionBody, sectionTitle, sectionRuleIssues };
