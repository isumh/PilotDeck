/**
 * §3: Built-in skills hidden from the UI and agent system prompt.
 *
 * These skills remain on disk under `skills/` (so they can be restored by
 * simply removing a name from this set), but are filtered out of:
 *  - `SkillManager.list()` (the settings UI and `/skills` API),
 *  - `SkillManager.read()` (direct reads return `not_found`),
 *  - `PluginRuntime` skill discovery (system prompt `available-skills`
 *    injection and `read_skill` command loading).
 *
 * Matching is by slug (case-sensitive, exact match on `plugin.name` /
 * `skill.slug`).
 */
export const HIDDEN_BUILTIN_SKILLS: ReadonlySet<string> = new Set<string>([
  "1password",
  "apple-notes",
  "apple-reminders",
  "bear-notes",
  "blogwatcher",
  "github",
  "gog",
  "himalaya",
  "notion",
  "obsidian",
  "tmux",
  "trello",
]);

/** Returns `true` when the given built-in skill slug must be hidden. */
export function isHiddenBuiltinSkill(name: string): boolean {
  return HIDDEN_BUILTIN_SKILLS.has(name);
}
