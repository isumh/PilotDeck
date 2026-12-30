import { isHiddenBuiltinSkill } from "../../skills/hiddenBuiltinSkills.js";
import { dirname, resolve } from "node:path";
import { isSkillEnabled, readSkillPreferences } from "../../skills/skillPreferences.js";
import { resolvePluginDirectories } from "../discovery/PluginDirectoryResolver.js";
import { discoverPluginPaths, discoverSkillPaths } from "../discovery/discoverLocalPlugins.js";
import { loadPluginFromPath, loadSkillFromPath } from "../loading/PluginLoader.js";
import { loadPluginHooks } from "../loading/PluginHookLoader.js";
import type { LoadedPluginCommand } from "../loading/PluginCommandLoader.js";
import type { EastYunDeskLoadedPlugin } from "../protocol/plugin.js";
import { PluginRegistry } from "./PluginRegistry.js";
import { truncateMcpInstructionString } from "./truncateMcpString.js";
import type { EastYunDeskHooksSettings } from "../../hooks/protocol/settings.js";
import type { EastYunDeskCustomRouter } from "../../../router/customRouter/customRouter.js";
import { renderSkillContent } from "../../skills/renderSkillContent.js";
import type { PluginCommandContribution, PluginSkillContribution, PluginMcpInstruction, PluginPromptContributions } from "../protocol/promptContributions.js";
export type { PluginCommandContribution, PluginSkillContribution, PluginMcpInstruction, PluginPromptContributions } from "../protocol/promptContributions.js";

/**
 * Static MCP server contribution shape callers can rely on. Manifests load
 * `mcpServers` as `Record<string, unknown>` to stay forward-compatible, so
 * this type is *advisory* — the runtime only reads `instructions` and falls
 * back gracefully when missing.
 */
export type EastYunDeskMcpServerStaticSpec = {
  instructions?: string;
  [key: string]: unknown;
};

/**
 * Aggregated B3 instruction entry (always non-empty `instructions`). Exposed
 * as a stricter alias of {@link PluginMcpInstruction} so callers that only
 * care about *populated* entries keep a non-optional `instructions` field.
 */
export type EastYunDeskMcpInstructionEntry = {
  serverName: string;
  instructions: string;
};

export type PluginRuntimeOptions = {
  projectRoot: string;
  pilotHome: string;
  /** Read-only skills shipped with the active EastYunDesk build. */
  builtinSkillsRoot?: string;
  builtinPlugins?: EastYunDeskLoadedPlugin[];
  builtinPluginsEnabled?: Record<string, boolean>;
};

export type PluginRefreshResult = {
  previous: EastYunDeskLoadedPlugin[];
  next: EastYunDeskLoadedPlugin[];
  added: EastYunDeskLoadedPlugin[];
  removed: EastYunDeskLoadedPlugin[];
};

export type PluginContributionSnapshot = {
  plugins: EastYunDeskLoadedPlugin[];
  commands: PluginCommandContribution[];
  skills: PluginSkillContribution[];
  outputStyles: LoadedPluginCommand[];
  hooks: EastYunDeskHooksSettings;
  mcpServers: Record<string, unknown>;
  lspServers: Record<string, unknown>;
  mcpInstructions: PluginMcpInstruction[];
};

export class PluginRuntime {
  private readonly registry = new PluginRegistry();

  constructor(private readonly options: PluginRuntimeOptions) {}

  snapshot(): EastYunDeskLoadedPlugin[] {
    return this.registry.list();
  }

  mcpServers(): Record<string, unknown> {
    return Object.assign({}, ...this.registry.list().map((plugin) => plugin.mcpServers ?? {})) as Record<string, unknown>;
  }

  /**
   * Read-only static instructions aggregator (deferred-feature §5.3 / B3).
   * - Iterates `mcpServers` from every loaded plugin.
   * - Filters entries with a non-empty `instructions: string` field.
   * - Truncates each entry to {@link truncateMcpInstructionString} (2048 chars).
   * - Returns a stable list sorted by `serverName` (avoids prompt-cache thrash).
   *
   * Once C1 (real MCP runtime) lands, the runtime can layer dynamic
   * instructions on top via the same `getAllMcpInstructions` aggregator
   * surface used by `PluginRuntimeExtensionResolver`.
   */
  getAllMcpInstructions(): EastYunDeskMcpInstructionEntry[] {
    const entries: EastYunDeskMcpInstructionEntry[] = [];
    const seen = new Set<string>();
    for (const plugin of this.registry.list()) {
      const servers = plugin.mcpServers;
      if (!servers || typeof servers !== "object") continue;
      for (const [serverName, raw] of Object.entries(servers)) {
        if (seen.has(serverName)) continue;
        if (!raw || typeof raw !== "object") continue;
        const candidate = (raw as EastYunDeskMcpServerStaticSpec).instructions;
        if (typeof candidate !== "string") continue;
        const trimmed = candidate.trim();
        if (trimmed.length === 0) continue;
        seen.add(serverName);
        entries.push({
          serverName,
          instructions: truncateMcpInstructionString(trimmed),
        });
      }
    }
    entries.sort((a, b) => a.serverName.localeCompare(b.serverName));
    return entries;
  }

  lspServers(): Record<string, unknown> {
    return Object.assign({}, ...this.registry.list().map((plugin) => plugin.lspServers ?? {})) as Record<string, unknown>;
  }

  snapshotContributions(): PluginContributionSnapshot {
    const plugins = this.enabledPlugins();
    return {
      plugins,
      commands: plugins.flatMap((plugin) => (plugin.commands ?? []).map((command) => toCommandContribution(plugin, command))),
      skills: collectSkillContributions(plugins),
      outputStyles: plugins.flatMap((plugin) => plugin.outputStyles ?? []),
      hooks: loadPluginHooks(plugins),
      mcpServers: this.mcpServers(),
      lspServers: this.lspServers(),
      mcpInstructions: this.getAllMcpInstructions(),
    };
  }

  getAllCommands(): PluginCommandContribution[] {
    return this.enabledPlugins().flatMap(plugin => (plugin.commands ?? []).map(command => toCommandContribution(plugin, command)));
  }

  getAllSkills(): PluginSkillContribution[] {
    return collectSkillContributions(this.enabledPlugins());
  }

  getPromptContributions(): PluginPromptContributions {
    // Read preferences once for a consistent request view. Do not cache across
    // requests: existing sessions must observe skill switches immediately.
    const plugins = this.enabledPlugins();
    return {
      commands: plugins.flatMap(plugin => (plugin.commands ?? []).map(command => toCommandContribution(plugin, command))),
      skills: collectSkillContributions(plugins),
      mcpInstructions: this.getAllMcpInstructions(),
    };
  }

  lookupRouter(extensionId: string): EastYunDeskCustomRouter | undefined {
    for (const plugin of this.registry.list()) {
      for (const contribution of plugin.routerContributions ?? []) {
        if (contribution.id !== extensionId) {
          continue;
        }
        return contribution.createCustomRouter();
      }
    }
    return undefined;
  }

  async loadSkillPrompt(extensionId: string): Promise<string | undefined> {
    const plugins = sortByResolutionPriority(this.enabledPlugins());

    for (const plugin of plugins) {
      const prompt = plugin.promptContributions?.find((contribution) => contribution.name === extensionId);
      if (prompt) {
        return prompt.content;
      }
    }

    for (const plugin of plugins) {
      if (isHiddenBuiltinPlugin(plugin, extensionId)) continue;
      const skill = plugin.skills?.find((entry) => entry.name === extensionId);
      if (skill) {
        return renderSkillContent(skill.content, skill.path);
      }
    }

    // Resolve namespaced plugin skills by their short name only after exact
    // standalone names have had a chance to resolve.
    for (const plugin of plugins) {
      const skill = plugin.skills?.find((entry) => !isHiddenBuiltinPlugin(plugin, entry.name)
        && entry.name.endsWith(`:${extensionId}`));
      if (skill) {
        return renderSkillContent(skill.content, skill.path);
      }
    }

    for (const plugin of plugins) {
      const command = plugin.commands?.find((entry) => entry.name === extensionId || entry.name.endsWith(`:${extensionId}`));
      if (command) {
        return command.content;
      }
    }
    return undefined;
  }

  /** Existing sessions honor switches immediately, without waiting for a watcher. */
  private enabledPlugins(): EastYunDeskLoadedPlugin[] {
    const preferences = readSkillPreferences(this.options.pilotHome);
    const paths = resolvePluginDirectories(this.options);
    return this.registry.list().filter(plugin => {
      const parent = dirname(resolve(plugin.path));
      const scope = this.options.builtinSkillsRoot && parent === resolve(this.options.builtinSkillsRoot) ? "builtin"
        : parent === resolve(paths.globalSkillsDir) ? "user"
          : parent === resolve(paths.projectSkillsDir) ? "project" : null;
      return !scope || isSkillEnabled(preferences, { scope, slug: plugin.name, projectKey: this.options.projectRoot });
    });
  }

  async refresh(): Promise<EastYunDeskLoadedPlugin[]> {
    return (await this.refreshWithReport()).next;
  }

  async refreshWithReport(): Promise<PluginRefreshResult> {
    const previous = this.registry.list();
    const paths = resolvePluginDirectories({
      projectRoot: this.options.projectRoot,
      pilotHome: this.options.pilotHome,
    });
    const [discovered, discoveredSkills, loadedBuiltins] = await Promise.all([
      discoverPluginPaths([
        { path: paths.globalPluginsDir, source: "global" },
        { path: paths.projectPluginsDir, source: "project" },
      ]),
      discoverSkillPaths([
        ...(this.options.builtinSkillsRoot
          ? [{ path: this.options.builtinSkillsRoot, source: "builtin" as const }]
          : []),
        { path: paths.globalSkillsDir, source: "global" },
        { path: paths.projectSkillsDir, source: "project" },
      ]),
      Promise.all(
        (this.options.builtinPlugins ?? []).map((plugin) =>
          loadPluginFromPath(plugin.path, "builtin").catch(() => plugin),
        ),
      ),
    ]);
    const [loaded, loadedSkills] = await Promise.all([
      Promise.all(
        discovered.map((plugin) => loadPluginFromPath(plugin.path, plugin.source).catch(() => undefined)),
      ),
      Promise.all(
        discoveredSkills
          .filter((s) => s.source !== "builtin" || !isHiddenBuiltinSkill(s.path.split(/[\\/]/u).at(-1) ?? ""))
          .map((s) => loadSkillFromPath(s.path, s.source).catch(() => undefined)),
      ),
    ]);
    const plugins = [
      ...enabledBuiltinPlugins(loadedBuiltins, this.options.builtinPluginsEnabled ?? {}),
      ...loaded.filter(isLoadedPlugin),
      ...loadedSkills.filter(isLoadedPlugin),
    ];
    this.registry.replaceAll(plugins);
    return {
      previous,
      next: plugins,
      added: plugins.filter((plugin) => !hasPlugin(previous, plugin)),
      removed: previous.filter((plugin) => !hasPlugin(plugins, plugin)),
    };
  }
}

function isLoadedPlugin(value: EastYunDeskLoadedPlugin | undefined): value is EastYunDeskLoadedPlugin {
  return value !== undefined;
}

function enabledBuiltinPlugins(
  plugins: EastYunDeskLoadedPlugin[],
  enabled: Record<string, boolean>,
): EastYunDeskLoadedPlugin[] {
  return plugins.filter((plugin) => plugin.source !== "builtin" || enabled[plugin.name] !== false);
}

function hasPlugin(plugins: EastYunDeskLoadedPlugin[], plugin: EastYunDeskLoadedPlugin): boolean {
  return plugins.some((candidate) => candidate.name === plugin.name && candidate.source === plugin.source);
}

function toCommandContribution(
  plugin: EastYunDeskLoadedPlugin,
  command: LoadedPluginCommand,
): PluginCommandContribution {
  return {
    name: command.name,
    description: typeof command.frontmatter.description === "string" ? command.frontmatter.description : undefined,
    argumentHint:
      typeof command.frontmatter["argument-hint"] === "string"
        ? command.frontmatter["argument-hint"]
        : undefined,
    namespace: plugin.name,
  };
}

function toSkillContribution(
  plugin: EastYunDeskLoadedPlugin,
  skill: LoadedPluginCommand,
): PluginSkillContribution {
  return {
    name: skill.name,
    description: typeof skill.frontmatter.description === "string" ? skill.frontmatter.description : undefined,
    path: skill.path,
    namespace: plugin.name,
  };
}

function isHiddenBuiltinPlugin(plugin: EastYunDeskLoadedPlugin, skillName: string): boolean {
  if (plugin.source !== "builtin") return false;
  const shortName = skillName.includes(":") ? skillName.slice(skillName.lastIndexOf(":") + 1) : skillName;
  return isHiddenBuiltinSkill(plugin.name) || isHiddenBuiltinSkill(shortName);
}

function sourcePriority(source: EastYunDeskLoadedPlugin["source"]): number {
  switch (source) {
    case "project":
      return 2;
    case "global":
      return 1;
    case "builtin":
    default:
      return 0;
  }
}

function sortByResolutionPriority(plugins: EastYunDeskLoadedPlugin[]): EastYunDeskLoadedPlugin[] {
  return [...plugins].sort((a, b) => sourcePriority(b.source) - sourcePriority(a.source));
}

function collectSkillContributions(plugins: EastYunDeskLoadedPlugin[]): PluginSkillContribution[] {
  const selected = new Map<string, { contribution: PluginSkillContribution; priority: number }>();
  for (const plugin of plugins) {
    const priority = sourcePriority(plugin.source);
    for (const skill of plugin.skills ?? []) {
      if (plugin.source === "builtin" && isHiddenBuiltinSkill(skill.name)) continue;
      const contribution = toSkillContribution(plugin, skill);
      const existing = selected.get(contribution.name);
      if (!existing || priority >= existing.priority) {
        selected.set(contribution.name, { contribution, priority });
      }
    }
  }
  return [...selected.values()].map((entry) => entry.contribution);
}
