import type { Item } from '../atlas/types.ts';

/**
 * One path of one item. `convex/schema.ts#users` means only the definition of
 * `users` inside that file, for files that several items share.
 */
export interface Rule {
  item: string;
  path: string;
  symbol?: string;
  test: RegExp;
  weight: number;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `*` stays within a folder, except at the end, where it takes everything below. A plain folder does too. */
export function ruleOf(item: string, text: string): Rule {
  const [path = '', symbol] = text.split('#');
  const body = path.replace(/\/$/, '').split('*').map(escape);
  const last = path.endsWith('*') ? body.splice(-2).join('.*') : body.pop()!;
  const test = new RegExp(`^${[...body, last].join('[^/]*')}(/.*)?$`);
  return { item, path, ...(symbol && { symbol }), test, weight: path.replaceAll('*', '').length };
}

export const rulesOf = (items: Item[]): Rule[] =>
  items.flatMap(({ key, paths }) => paths.map((p) => ruleOf(key, p))).sort((a, b) => b.weight - a.weight);

/** The item a file belongs to: the most specific path wins, then the first in the atlas. */
export const ownerOf = (rules: Rule[], path: string): string | undefined => rules.find((r) => !r.symbol && r.test.test(path))?.item;

/** The lines that define a symbol: from its name to the bracket that closes it. */
export function definition(text: string, symbol: string): string[] | undefined {
  const start = new RegExp(`(?<![\\w"'.])${escape(symbol)}["'\`]?\\s*[:=({]`).exec(text);
  if (!start) return undefined;
  let depth = 0;
  let end = start.index;
  for (; end < text.length; end++) {
    const c = text[end]!;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && --depth <= 0) break;
    else if (c === '\n' && depth === 0) break;
  }
  return text.slice(start.index, end + 1).split('\n').map((l) => l.trim()).filter(Boolean);
}

/** What a test uses says little about how the system hangs together. */
export const isTest = (path: string): boolean => /(^|\/)(tests?|e2e|__tests__)\/|\.(test|spec)\.|_test\.(go|py)$/.test(path);

/** Whether people would call the file code, rather than a document, a setting or a picture. */
export const isCode = (path: string): boolean =>
  /\.([cm]?[jt]sx?|vue|svelte|astro|css|scss|less|html|py|rs|go|java|kt|swift|m|mm|c|h|cc|cpp|hpp|ino|cs|rb|php|lua|gd|dart|ex|exs|zig|sql|sh|zsh|glsl|wgsl|vert|frag)$/.test(path) &&
  !/\.min\.|(^|\/)(vendor|node_modules|dist)\//.test(path);
