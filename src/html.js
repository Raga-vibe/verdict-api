// Linear-time HTML helpers for evidence text and the injection scanner.
//
// The regexes these replace (/<[^>]+>/g, /<!--([\s\S]*?)-->/g,
// /<script[\s\S]*?<\/script>/gi, /([^{}]+)\{([^{}]*)\}/g and the
// hidden-element regex with a backreference) backtrack quadratically on
// hostile input: a fetched page of 200 KB of "<" held the event loop for
// over a minute, and a 1 MB page (the fetch cap) for far longer, stalling
// every other request on the server. Each helper below makes one forward
// pass with indexOf or a literal sticky search, and matches what the old
// regex matched on ordinary pages.

// Remove every `<...>` tag, the same span /<[^>]+>/g (or /<[^>]*>/g when
// allowEmpty is set) would match, replacing each with `replacement`.
export function stripTags(html, replacement = " ", { allowEmpty = false } = {}) {
  const s = String(html);
  let out = "";
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt === -1) break;
    const gt = s.indexOf(">", lt + 1);
    if (gt === -1) break; // no ">" anywhere after: no later tag can close either
    if (gt === lt + 1 && !allowEmpty) {
      out += s.slice(i, lt + 1); // "<>" is not a tag for /<[^>]+>/
      i = lt + 1;
      continue;
    }
    out += s.slice(i, lt) + replacement;
    i = gt + 1;
  }
  return out + s.slice(i);
}

// Replace every block that starts with `open` and ends at the first `close`
// after it (case-insensitive literals), like /open[\s\S]*?close/gi.
// `replace` gets the text between the two markers.
export function replaceBlocks(html, open, close, replace) {
  const s = String(html);
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const openRe = new RegExp(esc(open), "gi");
  const closeRe = new RegExp(esc(close), "gi");
  let out = "";
  let i = 0;
  while (i < s.length) {
    openRe.lastIndex = i;
    const o = openRe.exec(s);
    if (!o) break;
    closeRe.lastIndex = o.index + open.length;
    const c = closeRe.exec(s);
    if (!c) break; // an unclosed block: no later block can close either
    const inner = s.slice(o.index + open.length, c.index);
    out += s.slice(i, o.index) + (typeof replace === "function" ? replace(inner) : replace);
    i = c.index + close.length;
  }
  return out + s.slice(i);
}

// Inner text of every <!-- ... --> comment, in order.
export function commentBodies(html) {
  const bodies = [];
  replaceBlocks(html, "<!--", "-->", (inner) => { bodies.push(inner); return ""; });
  return bodies;
}

// Every CSS-like rule `selector { body }` in the text, as matched by
// /([^{}]+)\{([^{}]*)\}/g: the selector is the run of non-brace text before
// a "{", the body the non-brace text up to the next "}".
export function cssRules(text) {
  const s = String(text);
  const rules = [];
  let prev = -1; // index of the previous brace of either kind
  let openAt = -1; // index of the previous brace when it was a "{"
  let selector = "";
  for (let j = 0; j < s.length; j++) {
    const ch = s.charCodeAt(j);
    if (ch === 123) { // "{"
      selector = s.slice(prev + 1, j);
      openAt = j;
      prev = j;
    } else if (ch === 125) { // "}"
      if (openAt === prev && openAt !== -1 && selector.length) rules.push({ selector, body: s.slice(openAt + 1, j) });
      openAt = -1;
      prev = j;
    }
  }
  return rules;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const MAX_ATTR_CHARS = 8192;
// Deeper nesting than this is not tracked: real pages stay far below it,
// and it bounds the work a hostile page full of unclosed tags can cause.
const MAX_DEPTH = 256;

// Walk the tags once with a stack. `isHidden(name, attrs)` decides whether
// an element hides its content; the raw inner HTML of each outermost hidden
// element that is closed is returned, in document order. A hidden element
// nested in another hidden one is already inside the outer one's text, so
// it is not reported again (and the total text handed out stays <= input).
export function hiddenElementBodies(html, isHidden) {
  const s = String(html);
  const bodies = [];
  const stack = [];
  const onStack = new Map(); // tag name -> how many are open, so a stray close costs O(1)
  let hiddenDepth = 0;
  const nameRe = /[a-z][\w:-]*/iy;
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt === -1) break;
    const gt = s.indexOf(">", lt + 1);
    if (gt === -1) break;
    const closing = s[lt + 1] === "/";
    nameRe.lastIndex = lt + (closing ? 2 : 1);
    const m = nameRe.exec(s);
    if (!m || m.index + m[0].length > gt) { i = lt + 1; continue; }
    const name = m[0].toLowerCase();
    if (closing) {
      // Pop to the nearest open element with this name; ignore a stray close.
      let k = -1;
      if (onStack.get(name)) {
        k = stack.length - 1;
        while (k >= 0 && stack[k].name !== name) k--;
      }
      if (k >= 0) {
        while (stack.length > k) {
          const el = stack.pop();
          onStack.set(el.name, onStack.get(el.name) - 1);
          if (el.hidden) {
            hiddenDepth--;
            if (hiddenDepth === 0 && el.name === name) bodies.push(s.slice(el.start, lt));
          }
        }
      }
    } else {
      const attrs = s.slice(m.index + m[0].length, gt).slice(0, MAX_ATTR_CHARS);
      const selfClosing = attrs.trimEnd().endsWith("/");
      if (!VOID.has(name) && !selfClosing && stack.length < MAX_DEPTH) {
        const hidden = Boolean(isHidden(name, attrs));
        if (hidden) hiddenDepth++;
        stack.push({ name, start: gt + 1, hidden });
        onStack.set(name, (onStack.get(name) || 0) + 1);
      }
    }
    i = gt + 1;
  }
  return bodies;
}
