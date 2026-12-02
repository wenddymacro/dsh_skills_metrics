/**
 * matlabagentic -> DSH: MathWorks' MATLAB Agentic Toolkit skills plus a live MATLAB.
 *
 * apply() mounts two plugins that DSH already ships, through `ctx.loader.import()`
 * (a bundle's own node_modules is empty, so a bare import would fail to link):
 *
 * 1. `@deepseek-ai/dsh-skill-filesystem` on this package's `skills/` only;
 * 2. `@deepseek-ai/dsh-mcp-client` on the local MATLAB MCP server, so the model gets
 *    `mcp__matlab__evaluate_matlab_code` and the other tools the skills call.
 *
 * The MCP server binary is not bundled: it is platform-specific and comes from
 * MathWorks' installer. It is looked up at run time (see findServer); when it is
 * missing the skills still load and a warning names the fix.
 *
 * Settings come from this plugin's config (an id-targeted override of
 * `matlabagentic-skill` in the profile's cordis.patch.yml), then environment
 * variables, then defaults:
 *
 *   config key        env var                        default
 *   server            MATLAB_MCP_SERVER              ~/.matlab/agentic-toolkits/bin/matlab-mcp-server, then PATH
 *   matlabRoot        MATLAB_ROOT                    newest MATLAB in the standard install folder
 *   sessionMode       MATLAB_MCP_SESSION_MODE        auto (attach to a shared session, else start one)
 *   displayMode       MATLAB_MCP_DISPLAY_MODE        server default (desktop)
 *   disableTelemetry  MATLAB_MCP_DISABLE_TELEMETRY   false (server default)
 *   toolCallTimeoutMs MATLAB_MCP_TIMEOUT_MS          600000
 *   mcp               -                              true; false turns the MCP server off
 */

import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Cordis plugin name, shown in diagnostics. */
export const name = 'matlabagentic-skill'

/** `loader` imports the shipped plugins; `skills` is the registry the provider registers on. */
export const inject = ['loader', 'skills']

/** DSH's local filesystem skill provider, shipped with the harness. */
export const SKILL_PROVIDER = '@deepseek-ai/dsh-skill-filesystem'

/** DSH's MCP client bridge, shipped with the harness. */
export const MCP_CLIENT = '@deepseek-ai/dsh-mcp-client'

/** Provider name in the `ctx.skills` registry; unique so it cannot collide with the preset's. */
export const PROVIDER_NAME = 'matlabagentic'

/** MCP namespace: tools appear as `mcp__matlab__<tool>`, the names the skills use. */
export const SERVER_NAME = 'matlab'

/** MATLAB can take a minute to start on the first call and long runs are common. */
export const DEFAULT_TIMEOUT_MS = 600_000

const SESSION_MODES = ['auto', 'existing', 'new']
const DISPLAY_MODES = ['desktop', 'nodesktop']

/**
 * The `skills/` directory beside the module at `from`.
 * @param {string} [from] - a `file:` module URL; defaults to this module.
 * @returns {string} the absolute path to `skills/`.
 * @throws {Error} when it is missing, so a broken install fails loudly instead of listing nothing.
 */
export function skillsDir(from = import.meta.url) {
  const dir = join(dirname(fileURLToPath(from)), 'skills')
  if (!existsSync(dir)) {
    throw new Error(`matlabagentic: expected a skills/ directory at ${dir}; the package was installed without it.`)
  }
  return dir
}

/**
 * Locate the MATLAB MCP server executable.
 * @param {object} [opts]
 * @param {string} [opts.configured] - an explicit path from config or MATLAB_MCP_SERVER; used as is.
 * @param {string} [opts.home] - the user's home folder.
 * @param {string} [opts.platform] - `process.platform`.
 * @param {string} [opts.path] - the PATH value to search last.
 * @param {(p: string) => boolean} [opts.exists]
 * @returns {{ command?: string, tried: string[] }} the executable, and every path checked.
 */
export function findServer({
  configured,
  home = homedir(),
  platform = process.platform,
  path = process.env.PATH ?? '',
  exists = existsSync,
} = {}) {
  if (configured) return exists(configured) ? { command: configured, tried: [configured] } : { tried: [configured] }
  const exe = platform === 'win32' ? 'matlab-mcp-server.exe' : 'matlab-mcp-server'
  const candidates = [
    join(home, '.matlab', 'agentic-toolkits', 'bin', exe),
    ...path.split(platform === 'win32' ? ';' : delimiter).filter(Boolean).map((dir) => join(dir, exe)),
  ]
  const command = candidates.find((p) => exists(p))
  return { command, tried: command ? candidates.slice(0, candidates.indexOf(command) + 1) : candidates }
}

/**
 * Order MATLAB release names newest first: R2025b > R2025a > R2024b.
 * @param {string} a
 * @param {string} b
 */
function byReleaseDesc(a, b) {
  const ra = a.match(/R(\d{4})([ab])/)
  const rb = b.match(/R(\d{4})([ab])/)
  if (!ra || !rb) return ra ? -1 : rb ? 1 : 0
  return rb[1] - ra[1] || rb[2].localeCompare(ra[2])
}

/**
 * Find the newest MATLAB installation in the platform's standard folder.
 * The server's own default searches PATH, which a desktop app launched from the Dock
 * or Start menu usually lacks, so new-session mode needs this.
 * @param {object} [opts]
 * @param {string} [opts.platform]
 * @param {(dir: string) => string[]} [opts.list] - directory listing; returns [] when missing.
 * @param {(p: string) => boolean} [opts.exists]
 * @returns {string | undefined} a MATLAB root folder (without /bin).
 */
export function findMatlabRoot({ platform = process.platform, list = listDir, exists = existsSync } = {}) {
  const [base, pattern] =
    platform === 'darwin' ? ['/Applications', /^MATLAB_R\d{4}[ab]\.app$/]
    : platform === 'win32' ? ['C:\\Program Files\\MATLAB', /^R\d{4}[ab]$/]
    : ['/usr/local/MATLAB', /^R\d{4}[ab]$/]
  const exe = platform === 'win32' ? join('bin', 'matlab.exe') : join('bin', 'matlab')
  return list(base)
    .filter((entry) => pattern.test(entry))
    .sort(byReleaseDesc)
    .map((entry) => join(base, entry))
    .find((root) => exists(join(root, exe)))
}

function listDir(dir) {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

function truthy(value) {
  return value === true || /^(1|true|yes|on)$/i.test(String(value ?? '').trim())
}

/**
 * Merge plugin config over environment variables over defaults.
 * @param {Record<string, unknown>} [config] - this plugin's config from the profile patch.
 * @param {Record<string, string | undefined>} [env]
 */
export function resolveSettings(config = {}, env = process.env) {
  const pick = (key, envKey) => config[key] ?? (env[envKey] || undefined)
  const sessionMode = pick('sessionMode', 'MATLAB_MCP_SESSION_MODE') ?? 'auto'
  if (!SESSION_MODES.includes(sessionMode)) {
    throw new Error(`matlabagentic: sessionMode must be one of ${SESSION_MODES.join(', ')} (got ${sessionMode}).`)
  }
  const displayMode = pick('displayMode', 'MATLAB_MCP_DISPLAY_MODE')
  if (displayMode !== undefined && !DISPLAY_MODES.includes(displayMode)) {
    throw new Error(`matlabagentic: displayMode must be one of ${DISPLAY_MODES.join(', ')} (got ${displayMode}).`)
  }
  const timeout = Number(pick('toolCallTimeoutMs', 'MATLAB_MCP_TIMEOUT_MS') ?? DEFAULT_TIMEOUT_MS)
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new Error(`matlabagentic: toolCallTimeoutMs must be a positive number of milliseconds.`)
  }
  return {
    mcp: config.mcp === undefined ? true : truthy(config.mcp),
    server: pick('server', 'MATLAB_MCP_SERVER'),
    matlabRoot: pick('matlabRoot', 'MATLAB_ROOT'),
    sessionMode,
    displayMode,
    disableTelemetry: truthy(pick('disableTelemetry', 'MATLAB_MCP_DISABLE_TELEMETRY')),
    toolCallTimeoutMs: timeout,
  }
}

/**
 * The `@deepseek-ai/dsh-mcp-client` config for the MATLAB MCP server.
 * @param {object} opts
 * @param {string} opts.command - the server executable.
 * @param {string} [opts.matlabRoot]
 * @param {ReturnType<typeof resolveSettings>} opts.settings
 */
export function mcpConfig({ command, matlabRoot, settings }) {
  const args = [`--matlab-session-mode=${settings.sessionMode}`]
  if (matlabRoot) args.push(`--matlab-root=${matlabRoot}`)
  if (settings.displayMode) args.push(`--matlab-display-mode=${settings.displayMode}`)
  if (settings.disableTelemetry) args.push('--disable-telemetry=true')
  return {
    serverName: SERVER_NAME,
    transport: 'stdio',
    command,
    args,
    toolCallTimeoutMs: settings.toolCallTimeoutMs,
    // A missing or broken MATLAB must not take the skills down with it.
    failOnStartupError: false,
  }
}

/** Import a shipped DSH plugin through the loader and return its plugin object. */
async function importPlugin(ctx, spec) {
  let module
  try {
    module = await ctx.loader.import(spec)
  } catch (error) {
    throw new Error(`matlabagentic: could not load ${spec} from the DSH loader: ${error}`)
  }
  const plugin = typeof module?.apply === 'function' ? module : module?.default
  if (typeof plugin?.apply !== 'function') {
    throw new Error(`matlabagentic: ${spec} did not resolve to a plugin (got ${typeof module}).`)
  }
  return plugin
}

function warn(ctx, message) {
  const logger = typeof ctx.logger === 'function' ? ctx.logger('matlabagentic') : console
  logger.warn(message)
}

/**
 * Mount the skills, then the MATLAB MCP server when it can be found.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context with `loader` and `skills` injected.
 * @param {Record<string, unknown>} [config] - optional overrides from the profile patch.
 * @param {object} [deps] - lookups, replaceable in tests.
 */
export async function apply(ctx, config = {}, deps = {}) {
  const dir = skillsDir()
  const provider = await importPlugin(ctx, SKILL_PROVIDER)

  // includeDefaultRoots: false scans only this directory, so the preset's own provider
  // keeps the project/user/bundled roots. Child fibers are owned by this plugin's scope
  // and disposed with it; returning one would be read as an (invalid) effect.
  ctx.plugin(provider, {
    providerName: PROVIDER_NAME,
    includeDefaultRoots: false,
    customSkillDirs: [dir],
  })

  const settings = resolveSettings(config ?? {}, deps.env ?? process.env)
  if (!settings.mcp) return

  const { command, tried } = (deps.findServer ?? findServer)({ configured: settings.server })
  if (!command) {
    warn(ctx, 'matlabagentic: MATLAB MCP server not found, so the mcp__matlab__* tools are unavailable '
      + `(checked ${tried.join(', ')}). Install it with MathWorks' Agentic Toolkit installer `
      + '(setupAgenticToolkit("install") in MATLAB), or set MATLAB_MCP_SERVER to its path.')
    return
  }
  const matlabRoot = settings.matlabRoot ?? (deps.findMatlabRoot ?? findMatlabRoot)()

  const client = await importPlugin(ctx, MCP_CLIENT)
  ctx.plugin(client, mcpConfig({ command, matlabRoot, settings }))
}
