/**
 * Messaging channels exposed in the settings UI. Only WeCom is enabled for
 * this deployment; other channel implementations, routes and i18n keys stay
 * in the codebase but are hidden from the selectable list and dialogs.
 */
export const VISIBLE_IM_CHANNELS: ReadonlySet<string> = new Set(["wecom"]);

export function isVisibleImChannel(channel: string): boolean {
  return VISIBLE_IM_CHANNELS.has(channel);
}
