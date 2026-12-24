import type { Link } from '../atlas/types.ts';
import type { Ground } from './settle.ts';

/** Writes a growing map as an atlas. */
export function formatGround(map: Ground[], links: Link[], title?: string): string {
  const parts = map.flatMap((d) => [d.id, ...d.parts.map((p) => `  ${p.kind.padEnd(6)} ${p.id.padEnd(16)} ${p.paths.join(' ')}`), '']);
  const lines = links.map((l) => `${l.from} ${l.type === 'event' ? '~>' : '->'} ${l.to}${l.label ? ` "${l.label}"` : ''}`);
  return [...(title ? [`# ${title}`] : []), ...parts, ...lines, ''].join('\n');
}
