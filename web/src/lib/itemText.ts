/**
 * Data Dragon writes item descriptions in its own markup (<stats>, <passive>, <magicDamage>…). This turns it into a
 * small tree of text and styles that the UI renders as React elements: no markup from the network reaches the DOM.
 */

export type ItemTextStyle = "block" | "name" | "value" | "keyword" | "aside";
export type ItemTextNode = string | { br: true } | { style: ItemTextStyle; children: ItemTextNode[] };

const STYLES: Record<string, ItemTextStyle> = {
  stats: "block",
  attention: "value",
  buffedstat: "value",
  nerfedstat: "value",
  b: "value",
  passive: "name",
  active: "name",
  spellpassive: "name",
  spellactive: "name",
  unique: "name",
  jadeunique: "name",
  raritylegendary: "name",
  raritymythic: "name",
  raritygeneric: "name",
  spellname: "name",
  titleleft: "name",
  titleright: "name",
  rules: "aside",
  flavortext: "aside",
  jaderules: "aside",
  jadelimit: "aside",
};
const KEYWORDS = new Set([
  "magicdamage", "physicaldamage", "truedamage", "healing", "shield", "status", "speed", "keyword", "keywordmajor",
  "keywordstealth", "onhit", "lifesteal", "omnivamp", "attackspeed", "gold", "health", "armorpen", "ms", "ornnbonus",
  "prismatic", "danger",
]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function styleOf(tag: string): ItemTextStyle | null {
  const name = tag.toLowerCase();
  return STYLES[name] ?? (KEYWORDS.has(name) || name.startsWith("scale") ? "keyword" : null);
}

const decode = (text: string) => text.replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);

interface Open {
  tag: string;
  children: ItemTextNode[];
}

export function parseItemText(source: string): ItemTextNode[] {
  const root: Open = { tag: "", children: [] };
  const stack: Open[] = [root];
  const top = () => stack[stack.length - 1];
  const pattern = /<\s*(\/)?\s*([a-zA-Z][\w-]*)[^>]*>|([^<]+)|</g;
  for (const match of source.matchAll(pattern)) {
    const [whole, closing, rawTag, text] = match;
    if (text !== undefined || !rawTag) {
      top().children.push(decode(text ?? whole));
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (tag === "br" || tag === "li") {
      if (!closing) top().children.push({ br: true });
      continue;
    }
    if (closing) {
      const at = stack.findLastIndex((o) => o.tag === tag);
      if (at > 0) while (stack.length > at) close(stack);
      continue;
    }
    const open: Open = { tag, children: [] };
    stack.push(open);
  }
  while (stack.length > 1) close(stack);
  return tidy(root.children);
}

/** Closes the innermost tag: styled tags become a node, unknown ones (mainText, font…) leave their content in place. */
function close(stack: Open[]) {
  const open = stack.pop()!;
  const parent = stack[stack.length - 1].children;
  const style = styleOf(open.tag);
  // An active or passive starts its own line, even where Riot's text forgot the break.
  const last = parent[parent.length - 1];
  if ((open.tag === "active" || open.tag === "passive") && last !== undefined && !(typeof last === "object" && "br" in last)) parent.push({ br: true });
  if (style) parent.push({ style, children: open.children });
  else parent.push(...open.children);
}

/** No line breaks at the start or end, none right after a block, at most one empty line in a row, no empty blocks. */
function tidy(nodes: ItemTextNode[]): ItemTextNode[] {
  const out: ItemTextNode[] = [];
  for (const node of nodes) {
    if (typeof node === "object" && "style" in node) {
      const children = node.style === "block" ? tidy(node.children) : node.children;
      if (!children.length || (node.style === "block" && children.every((c) => typeof c === "string" && !c.trim()))) continue;
      out.push({ ...node, children });
      continue;
    }
    if (typeof node === "object") {
      const last = out[out.length - 1];
      const before = out[out.length - 2];
      if (!last || (typeof last === "object" && "style" in last && last.style === "block")) continue;
      if (typeof last === "object" && "br" in last && before && typeof before === "object" && "br" in before) continue;
    }
    out.push(node);
  }
  while (out.length) {
    const last = out[out.length - 1];
    if ((typeof last === "object" && "br" in last) || (typeof last === "string" && !last.trim())) out.pop();
    else break;
  }
  return out;
}
