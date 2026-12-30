/**
 * Built-in skills that ship in `skills/` but stay hidden from discovery,
 * the system prompt's `<available-skills>` list and `read_skill`.
 *
 * Only the `builtin` scope is filtered so user/project overrides keep
 * working. Restoring a skill is a one-line removal from this set.
 */
export const HIDDEN_BUILTIN_SKILLS: ReadonlySet<string> = new Set([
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

export function isHiddenBuiltinSkill(name: string): boolean {
  return HIDDEN_BUILTIN_SKILLS.has(name);
}
