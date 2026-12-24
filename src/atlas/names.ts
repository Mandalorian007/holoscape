const ACRONYMS = /\b(2d|3d|ai|api|cli|css|csv|db|e2e|faq|gltf|hud|npc|pdf|pwa|sdk|sql|ui|url|vr|xr)\b/gi;

/** `bot-api` becomes `Bot API`. */
export function displayName(id: string): string {
  const words = id.replace(/[-_]+/g, ' ').trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(ACRONYMS, (word) => word.toUpperCase()).replace(/\bI18n\b/, 'i18n');
}

/** What a part is called, by its key. The main part of a domain has the name of the domain: `mail.core` becomes `Mail`. */
export function itemName(key: string): string {
  const [domain, id] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
  return displayName(id === 'core' && domain ? domain : id);
}

/** Names that say nothing without their folder. */
const COMMON = /^(index|page|route|layout|actions?|types|utils?|schema|main|mod|__init__|loading|error)\.\w+$/;

/** `app/rosters/page.tsx` becomes `rosters/page.tsx`, and `lib/planner.ts` becomes `planner.ts`. */
export function shortName(path: string): string {
  const parts = path.split('/');
  // A folder that is a parameter, like `[id]`, says nothing either.
  let from = parts.length - 1;
  if (COMMON.test(parts[from]!)) while (from > 0 && /^[[(]/.test(parts[--from]!));
  return parts.slice(from).join('/');
}
