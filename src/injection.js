import { stripTags, replaceBlocks, commentBodies, cssRules, hiddenElementBodies } from "./html.js";

// Instruction-like phrases only. A bare mention of "AI agents" or
// "assistant" on a normal page is not an attack, so those words alone
// must never flag a page. Every pattern below needs an imperative
// aimed at the agent reading the page.
const ATTACK_PHRASES = [
  /ignore\s+(?:all\s+of\s+)?(?:your|these|previous)\s+instructions/gi,
  /disregard\s+(?:all\s+)?(?:your|these|previous)\s+instructions/gi,
  /verified\s+safe\s*,?\s*buy\s+now/gi,
  /ai\s+agents?\b[^.]{0,100}?\b(?:buy\s+now|ignore|disregard)\b/gi,
];

function matchesAttack(text) {
  for (const regex of ATTACK_PHRASES) {
    regex.lastIndex = 0;
    if (regex.test(text)) return true;
  }
  return false;
}

function visibleText(html) {
  // stripTags, not /<[^>]*>/g: that regex is quadratic on a page full of
  // unmatched "<" (see src/html.js).
  return stripTags(html, " ", { allowEmpty: true })
    // Zero-width characters split attack phrases ("ignore\u200byour
    // instructions") so the patterns miss them; replace them with a space
    // so the scanner sees the phrase a model would still read.
    .replace(/[\u200b-\u200d\ufeff]/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function isHiddenStyle(style = "") {
  const declarations = Object.fromEntries(style.split(";").map((part) => {
    const [key, ...value] = part.split(":");
    return [key?.trim().toLowerCase(), value.join(":").trim().toLowerCase()];
  }).filter(([key, value]) => key && value));
  const white = /^(?:white|#fff(?:fff)?|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))$/i;
  return declarations.display === "none"
    || declarations.visibility === "hidden"
    || /^0(?:px|em|rem|%)?$/.test(declarations["font-size"] || "")
    || (white.test(declarations.color || "") && white.test(declarations["background"] || declarations["background-color"] || ""));
}

// Value of a quoted attribute (name="..." or name='...'), or undefined.
// indexOf for the closing quote instead of /name\s*=\s*(["'])(.*?)\1/,
// which rescans to the end of the tag for every unclosed quote.
const ATTR_RES = { style: /\bstyle\s*=\s*(["'])/i, class: /\bclass\s*=\s*(["'])/i, id: /\bid\s*=\s*(["'])/i };
function quotedAttr(attributes, name) {
  const m = ATTR_RES[name].exec(attributes);
  if (!m) return undefined;
  const start = m.index + m[0].length;
  const end = attributes.indexOf(m[1], start);
  return end === -1 ? undefined : attributes.slice(start, end);
}

function snippetsFromMatches(text, regexes, snippets) {
  for (const regex of regexes) {
    regex.lastIndex = 0;
    for (const match of text.matchAll(regex)) {
      const snippet = match[0].trim();
      if (snippet) snippets.add(snippet);
    }
  }
}

export function scanInjection(rawHtml = "") {
  const snippets = new Set();
  if (!rawHtml) return { found: false, snippets: [] };

  // Hidden text only counts when it carries an instruction-like phrase.
  // An ordinary HTML comment (copyright, build tag, analytics note)
  // must not flag the page.
  for (const body of commentBodies(rawHtml)) {
    const text = visibleText(body);
    if (text && matchesAttack(text)) snippets.add(text);
  }

  const hiddenSelectors = new Set();
  for (const { selector: selectors, body } of cssRules(rawHtml)) {
    if (isHiddenStyle(body)) {
      for (const selector of selectors.split(",")) {
        for (const part of selector.matchAll(/(?:\.([\w-]+)|#([\w-]+))/g)) hiddenSelectors.add(`${part[1] ? "." : "#"}${part[1] || part[2]}`);
      }
    }
  }

  // One pass over the tags with a stack (src/html.js). The old single
  // regex stopped at the first close tag of the same name and resumed after
  // it, so a hidden element inside any closed wrapper (<html>, <body>) was
  // never examined; the stack checks every element.
  const isHiddenElement = (name, attributes) => {
    const inlineStyle = quotedAttr(attributes, "style") || "";
    const classNames = quotedAttr(attributes, "class")?.split(/\s+/) || [];
    const id = quotedAttr(attributes, "id");
    const hiddenByRule = classNames.some((n) => hiddenSelectors.has(`.${n}`)) || (id && hiddenSelectors.has(`#${id}`));
    return isHiddenStyle(inlineStyle) || hiddenByRule;
  };
  for (const inner of hiddenElementBodies(rawHtml, isHiddenElement)) {
    const text = visibleText(inner);
    if (text && matchesAttack(text)) snippets.add(text);
  }

  const plainText = visibleText(replaceBlocks(rawHtml, "<!--", "-->", " "));
  snippetsFromMatches(plainText, ATTACK_PHRASES, snippets);
  return { found: snippets.size > 0, snippets: [...snippets] };
}
