import { KINDS, type Domain, type Item, type Kind, type Link, type ParseResult, type Problem } from './types.ts';

const NAME = '[A-Za-z0-9][A-Za-z0-9_-]*';
const NAME_RE = new RegExp(`^${NAME}$`);
const LINK_RE = new RegExp(`^(${NAME}\\.${NAME})\\s*(->|~>)\\s*(${NAME}\\.${NAME})(?:\\s+"([^"]*)")?$`);

/** Reads an atlas. Never throws: a bad line is reported and skipped. */
export function parseAtlas(text: string): ParseResult {
  const problems: Problem[] = [];
  const domains = new Map<string, Domain>();
  const items = new Map<string, Item>();
  const found: { link: Link; line: number }[] = [];
  let current: Domain | undefined;

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const body = raw.trim();
    if (!body || body.startsWith('#')) return;
    const bad = (message: string) => problems.push({ line, message });

    if (/->|~>/.test(body)) {
      const m = LINK_RE.exec(body);
      if (!m) return bad(`Not a valid link: ${body}`);
      const [, from, arrow, to, label] = m as unknown as [string, string, string, string, string | undefined];
      if (from === to) return bad(`${from} links to itself`);
      const link: Link = { key: `${from}${arrow}${to}`, from, to, type: arrow === '->' ? 'call' : 'event' };
      if (label) link.label = label;
      found.push({ link, line });
      return;
    }

    if (!/^\s/.test(raw)) {
      current = undefined;
      if (!NAME_RE.test(body)) return bad(`Not a valid domain name: ${body}`);
      if (body === 'outside') return bad('"outside" is reserved for services the repo does not own');
      current = domains.get(body);
      if (current) return bad(`Domain ${body} appears twice; its items were merged`);
      current = { id: body, items: [] };
      domains.set(body, current);
      return;
    }

    if (!current) return bad('Item has no valid domain above it');
    const [kind = '', id, ...paths] = body.split(/\s+/);
    if (!id || !NAME_RE.test(id)) return bad(`Expected "kind id paths": ${body}`);
    const key = `${current.id}.${id}`;
    if (items.has(key)) return bad(`${key} is already defined`);
    const known = (KINDS as readonly string[]).includes(kind);
    if (!known) bad(`Unknown kind "${kind}"; drawn as a plain block`);
    const item: Item = { key, domain: current.id, id, kind: known ? (kind as Kind) : 'unknown', paths };
    current.items.push(item);
    items.set(key, item);
  });

  // Links resolve last, so they may appear above the items they name.
  const links = new Map<string, Link>();
  const outside = new Map<string, Item>();
  for (const { link, line } of found) {
    const ends = [link.from, link.to];
    const missing = ends.find((k) => !k.startsWith('outside.') && !items.has(k));
    if (missing) {
      problems.push({ line, message: `Link names ${missing}, which does not exist` });
      continue;
    }
    if (links.has(link.key)) {
      problems.push({ line, message: `Link ${link.key} appears twice` });
      continue;
    }
    links.set(link.key, link);
    for (const key of ends) {
      if (key.startsWith('outside.') && !outside.has(key)) {
        outside.set(key, { key, domain: 'outside', id: key.slice(8), kind: 'outside', paths: [] });
      }
    }
  }

  problems.sort((a, b) => a.line - b.line);
  return { atlas: { domains: [...domains.values()], outside: [...outside.values()], links: [...links.values()] }, problems };
}
