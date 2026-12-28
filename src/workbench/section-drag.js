// One pointer gesture covers sorting within a page, moving between pages and
// dropping directly onto the add-page button. Only release commits a change.
function enableSectionDrag(list, rows, targets, move) {
  const doc = list.ownerDocument;
  const win = doc.defaultView;
  const scroll = list.closest(".resume-layout-inspector");
  let gesture;
  let indicator;
  let frame;
  let suppressClick = false;

  function targetAt(x, y) {
    const element = doc.elementFromPoint(x, y);
    const row = element?.closest(".resume-layout-section-row");
    if (row === gesture.row) return null;
    if (rows.has(row)) {
      if (!targets.has(row.closest(".resume-layout-section-page"))) return null;
      const { top, height } = row.getBoundingClientRect();
      const { page, slot } = rows.get(row);
      const after = y >= top + height / 2;
      return { node: row, cls: after ? "is-drop-after" : "is-drop-before", page, slot: slot + Number(after) };
    }
    const card = element?.closest(".resume-layout-section-page, .resume-layout-add-page");
    if (!targets.has(card)) return null;
    const page = targets.get(card);
    // The space between rows is a natural drop target. Treat it as the
    // preceding gap instead of accidentally appending to the entire page.
    for (const [node, item] of rows) {
      if (item.page === page && node.getBoundingClientRect().top > y) {
        return { node, cls: "is-drop-before", page, slot: item.slot };
      }
    }
    return { node: card, cls: "is-drop-page", page };
  }

  function mark(target) {
    if (target?.node === indicator?.node && target?.cls === indicator?.cls) return;
    indicator?.node.toggleClass(indicator.cls, false);
    indicator = target;
    indicator?.node.toggleClass(indicator.cls, true);
  }

  function track() {
    if (!list.isConnected) return clear();
    const { x, y, ghost } = gesture;
    const bounds = list.getBoundingClientRect();
    ghost.style.top = Math.max(0, Math.min(y - bounds.top - 14, bounds.height - ghost.offsetHeight)) + "px";
    mark(targetAt(x, y));
    if (!scroll || x < bounds.left || x > bounds.right) return;
    const { top, bottom } = scroll.getBoundingClientRect();
    const speed = y < top + 32 ? -8 : y > bottom - 32 ? 8 : 0;
    if (!speed || frame !== undefined) return;
    frame = win.requestAnimationFrame(() => {
      frame = undefined;
      const prior = scroll.scrollTop;
      scroll.scrollTop += speed;
      if (scroll.scrollTop !== prior) track();
    });
  }

  function clear() {
    if (!gesture) return;
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    gesture.row.toggleClass("is-dragging", false);
    gesture.ghost?.remove();
    gesture = null;
    mark(null);
    doc.removeEventListener("keydown", escape, true);
  }

  function escape(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    suppressClick = true;
    clear();
  }

  list.addEventListener("pointerdown", event => {
    suppressClick = false;
    const row = event.target.closest(".resume-layout-section-row");
    if (event.button !== 0 || event.isPrimary === false || !rows.has(row) || event.target.closest("button:not(.resume-layout-section-label)")) return;
    clear();
    gesture = { row, id: event.pointerId, startX: event.clientX, startY: event.clientY };
    event.target.setPointerCapture(event.pointerId);
    doc.addEventListener("keydown", escape, true);
  });
  list.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    const { row, startX, startY } = gesture;
    if (!gesture.ghost) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < 5) return;
      row.toggleClass("is-dragging", true);
      gesture.ghost = list.createDiv({ cls: "resume-layout-drag-title", text: rows.get(row).title });
      suppressClick = true;
    }
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    track();
  });
  list.addEventListener("pointerup", event => {
    if (gesture?.id !== event.pointerId) return;
    const { index } = rows.get(gesture.row);
    const target = gesture.ghost && targetAt(event.clientX, event.clientY);
    clear();
    if (target) return move(index, target.page, target.slot);
  });
  list.addEventListener("click", event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  list.addEventListener("pointercancel", clear);
  list.addEventListener("lostpointercapture", clear);
  return clear;
}

module.exports = { enableSectionDrag };
