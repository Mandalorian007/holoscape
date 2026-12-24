import type { Link } from '../atlas/types.ts';
import type { Ground } from './settle.ts';

/** Writes a growing map as an atlas, under some lines of comment. */
export function formatGround(map: Ground[], links: Link[], comments: string[] = []): string {
  const parts = map.flatMap((d) => [d.id, ...d.parts.map((p) => `  ${p.kind.padEnd(6)} ${p.id.padEnd(16)} ${p.paths.join(' ')}`), '']);
  const lines = links.map((l) => `${l.from} ${l.type === 'event' ? '~>' : '->'} ${l.to}${l.label ? ` "${l.label}"` : ''}`);
  return [...comments.map((c) => `# ${c}`), ...parts, ...lines, ''].join('\n');
}
