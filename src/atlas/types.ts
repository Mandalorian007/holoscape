export const KINDS = ['page', 'api', 'db', 'cache', 'job', 'live', 'auth', 'rules', 'engine', 'asset', 'tool'] as const;
export type Kind = (typeof KINDS)[number];

/** `outside` is a service the repo does not own; `unknown` is a kind we do not recognise. */
export type ItemKind = Kind | 'outside' | 'unknown';

export interface Item {
  /** `domain.id`. This is the item's identity across edits. */
  key: string;
  domain: string;
  id: string;
  kind: ItemKind;
  paths: string[];
}

export interface Domain {
  id: string;
  items: Item[];
}

export interface Link {
  /** `from->to` or `from~>to`. Unique within an atlas. */
  key: string;
  from: string;
  to: string;
  type: 'call' | 'event';
  label?: string;
}

export interface Atlas {
  domains: Domain[];
  /** Services named by links as `outside.x`, in order of first mention. */
  outside: Item[];
  links: Link[];
}

export interface Problem {
  /** 1-based line number. */
  line: number;
  message: string;
}

export interface ParseResult {
  atlas: Atlas;
  problems: Problem[];
}
