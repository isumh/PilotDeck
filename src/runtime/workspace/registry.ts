import { resolveEastYunHome } from "../../eastyun/paths.js";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import type { RemoteConnectionProfile, RemoteProject } from "./types.js";

const ID = /^[a-zA-Z0-9_-]{1,80}$/;
function validId(id: string): string { if (!ID.test(id)) throw new Error("Invalid remote connection identifier."); return id; }
export function validateConnection(value: RemoteConnectionProfile): RemoteConnectionProfile {
  validId(value.id);
  if (!value.name?.trim() || value.name.length > 120 || !value.host || value.host.startsWith("-") || !/^[a-zA-Z0-9_.:@\[\]-]{1,255}$/.test(value.host)) throw new Error("Enter a valid SSH host or configured host alias.");
  if (value.port !== undefined && (!Number.isInteger(value.port) || value.port < 1 || value.port > 65535)) throw new Error("Invalid SSH port.");
  if (value.identityFile !== undefined && (!isAbsolute(value.identityFile) || /[\0\r\n]/.test(value.identityFile))) throw new Error("Identity file must be an absolute local path.");
  return { id: value.id, name: value.name.trim(), host: value.host, ...(value.port ? { port: value.port } : {}), ...(value.identityFile ? { identityFile: value.identityFile } : {}) };
}
/** Display names do not determine transport or project identity. */
export const connectionTransportKey = (profile: RemoteConnectionProfile) => JSON.stringify([profile.host, profile.port ?? null, profile.identityFile ?? null]);
const mutations = new Map<string, Promise<unknown>>();
export async function withConnectionMutation<T>(eastyunHome: string, id: string, action: () => Promise<T>): Promise<T> {
  const key = join(resolve(eastyunHome), validId(id));
  const previous = mutations.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(action);
  mutations.set(key, next);
  try { return await next; } finally { if (mutations.get(key) === next) mutations.delete(key); }
}
export async function connectionProjects(eastyunHome: string, id: string) {
  validId(id);
  const parent = join(eastyunHome, "remote", "projects");
  const entries = await readdir(parent, { withFileTypes: true }).catch(error => { if (error.code === "ENOENT") return []; throw error; });
  return entries.filter(entry => entry.isDirectory()).map(entry => {
    const projectKey = join(parent, entry.name);
    return { projectKey, project: readRemoteProject(projectKey, eastyunHome)! };
  }).filter(entry => entry.project.location.connectionId === id);
}
export class ConnectionInUseError extends Error {
  readonly code = "CONNECTION_IN_USE";
  constructor(readonly projects: { name: string; rootPath: string }[]) { super("This connection is still used by projects."); }
}
export async function deleteConnection(eastyunHome: string, id: string) {
  return withConnectionMutation(eastyunHome, id, async () => {
    readConnection(eastyunHome, id);
    const refs = await connectionProjects(eastyunHome, id);
    if (refs.length) throw new ConnectionInUseError(refs.map(({ project }) => ({ name: project.name, rootPath: project.location.rootPath })));
    await unlink(join(eastyunHome, "remote", "connections", `${validId(id)}.json`));
  });
}
export async function unregisterRemoteProject(projectKey: string, eastyunHome: string) {
  const project = readRemoteProject(projectKey, eastyunHome);
  if (project) await withConnectionMutation(eastyunHome, project.location.connectionId, () => rm(projectKey, { recursive: true, force: true }));
}
async function atomicJson(path: string, data: unknown) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temporary, path);
}
export async function saveConnection(eastyunHome: string, input: Omit<RemoteConnectionProfile, "id"> & { id?: string }, sessionRevision?: string) {
  const profile = validateConnection({ ...input, id: input.id ?? randomUUID() });
  if (sessionRevision) profile.sessionRevision = sessionRevision;
  const dir = join(eastyunHome, "remote", "connections"); await mkdir(dir, { recursive: true, mode: 0o700 });
  await atomicJson(join(dir, `${profile.id}.json`), profile); return profile;
}
export function readConnection(eastyunHome: string, id: string): RemoteConnectionProfile {
  const stored = JSON.parse(readFileSync(join(eastyunHome, "remote", "connections", `${validId(id)}.json`), "utf8"));
  const profile = validateConnection(stored);
  if (typeof stored.sessionRevision === "string") profile.sessionRevision = stored.sessionRevision;
  return profile;
}
export async function listConnections(eastyunHome: string) {
  const dir = join(eastyunHome, "remote", "connections");
  const names = await readdir(dir).catch(error => { if (error.code === "ENOENT") return []; throw error; });
  return names.filter(name => name.endsWith(".json")).map(name => readConnection(eastyunHome, name.slice(0, -5)));
}
/** This directory holds local metadata only. It must never be a file-tool fallback. */
export async function registerRemoteProject(eastyunHome: string, connectionId: string, rootPath: string, name?: string) {
  return withConnectionMutation(eastyunHome, connectionId, async () => {
  readConnection(eastyunHome, connectionId);
  if (!rootPath.startsWith("/") || /[\0\r\n]/.test(rootPath)) throw new Error("Remote root must be an absolute Linux path.");
  const parent = join(eastyunHome, "remote", "projects"); await mkdir(parent, { recursive: true, mode: 0o700 });
  for (const id of await readdir(parent)) {
    const existing = readRemoteProject(join(parent, id), eastyunHome);
    if (existing?.location.connectionId === connectionId && existing.location.rootPath === rootPath) return { projectKey: join(parent, id), project: existing };
  }
  const id = randomUUID(); const projectKey = join(parent, id);
  const project: RemoteProject = { version: 1, id, name: name?.trim() || basename(rootPath) || rootPath, location: { kind: "ssh", connectionId, rootPath } };
  await mkdir(projectKey, { mode: 0o700 }); await atomicJson(join(projectKey, "remote-project.json"), project);
  return { projectKey, project };
  });
}
export function readRemoteProject(projectKey: string, eastyunHome = resolveEastYunHome(process.env)): RemoteProject | undefined {
  const root = resolve(projectKey), parent = resolve(eastyunHome, "remote", "projects");
  if (resolve(root, "..") !== parent || !ID.test(basename(root))) return undefined;
  const file = join(resolve(projectKey), "remote-project.json");
  if (!existsSync(file)) throw new Error("Remote project registration is missing; refusing local fallback.");
  const value = JSON.parse(readFileSync(file, "utf8")) as RemoteProject;
  if (value.version !== 1 || !ID.test(value.id) || value.location?.kind !== "ssh" || !ID.test(value.location.connectionId) || !value.location.rootPath?.startsWith("/")) throw new Error("Invalid remote project registration; refusing local fallback.");
  return value;
}
