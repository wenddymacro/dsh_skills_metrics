// Tests for the matlabagentic bundle: `node --test test.mjs`.
// The last test starts the real MATLAB MCP server when it is installed on this machine.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import * as plugin from './index.js'
import { GROUPS, transformSkill } from './tools/sync-upstream.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const skillsRoot = join(root, 'skills')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const meta = JSON.parse(readFileSync(join(root, 'skills.json'), 'utf8'))
const skillNames = readdirSync(skillsRoot).filter((n) => statSync(join(skillsRoot, n)).isDirectory()).sort()

function frontmatter(name) {
  const text = readFileSync(join(skillsRoot, name, 'SKILL.md'), 'utf8')
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(m, `${name}/SKILL.md needs YAML frontmatter`)
  return { text, front: m[1] }
}

// --- package shape

test('manifest declares a bundle that ships its runtime files', () => {
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  for (const file of ['index.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'skills', 'skills.json', 'LICENSE', 'NOTICE', 'UPSTREAM-LICENSE.md']) {
    assert.ok(pkg.files.includes(file), `files should include ${file}`)
    assert.ok(file.includes('*') || existsSync(join(root, file)), `${file} should exist`)
  }
  assert.ok(!pkg.files.includes('tools'), 'the sync tool is for maintainers, not the bundle')
  assert.ok(!pkg.dependencies, 'the bundle must not depend on packages DSH ships')
})

test('patch mounts this package and carries no machine-specific path', () => {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, new RegExp(`name: '${pkg.name}'`))
  assert.match(patch, new RegExp(`id: ${plugin.name}`))
  assert.doesNotMatch(patch, /customSkillDirs|command:|\/Users\/|[A-Z]:[\\/]/)
})

test('locale metadata is present in English and Chinese', () => {
  for (const lang of ['en', 'zh']) {
    const { meta: m } = JSON.parse(readFileSync(join(root, 'locale', `${lang}.json`), 'utf8'))
    assert.ok(m.title?.trim(), `${lang} title`)
    assert.ok(m.description?.trim(), `${lang} description`)
  }
})

test('the MathWorks licence and copyright travel with the skills', () => {
  assert.match(readFileSync(join(root, 'UPSTREAM-LICENSE.md'), 'utf8'), /Copyright 2026 The MathWorks, Inc\./)
  assert.match(readFileSync(join(root, 'NOTICE'), 'utf8'), /MathWorks/)
  for (const name of skillNames) {
    assert.match(readFileSync(join(skillsRoot, name, 'manifest.yaml'), 'utf8'), /Copyright 2026 The MathWorks, Inc\./, name)
  }
})

// --- skills

test('skills.json records the upstream commit and the eleven chosen groups', () => {
  assert.match(meta.commit, /^[0-9a-f]{40}$/)
  assert.deepEqual(meta.groups.map((g) => g.group), GROUPS)
  assert.equal(GROUPS.length, 11)
  const listed = meta.groups.flatMap((g) => g.skills).sort()
  assert.deepEqual(listed, skillNames, 'skills/ holds exactly the skills listed in skills.json')
  assert.equal(skillNames.length, 55)
})

test('skills/ is one level deep, as DSH discovers <root>/<name>/SKILL.md only', () => {
  for (const entry of readdirSync(skillsRoot)) {
    assert.ok(statSync(join(skillsRoot, entry)).isDirectory(), `${entry}: a loose file would be read as a flat skill`)
    assert.ok(existsSync(join(skillsRoot, entry, 'SKILL.md')), `${entry} needs SKILL.md`)
  }
})

test('every skill has a kebab-case name matching its folder and a description', () => {
  for (const name of skillNames) {
    const { front } = frontmatter(name)
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.match(front, new RegExp(`^name: ${name}$`, 'm'), name)
    assert.match(front, /^description: /m, name)
  }
})

test('skill text carries no Claude Code-only syntax', () => {
  for (const name of skillNames) {
    const { text, front } = frontmatter(name)
    assert.doesNotMatch(front, /^(allowed-tools|argument-hint|arguments):/m, name)
    assert.doesNotMatch(text, /^\s*\$ARGUMENTS\s*$/m, name)
  }
})

test('every skill a skill requires ships too', () => {
  for (const name of skillNames) {
    const manifest = readFileSync(join(skillsRoot, name, 'manifest.yaml'), 'utf8')
    const block = manifest.match(/^required-skills:\n((?: {2}- .*\n?)*)/m)?.[1] ?? ''
    for (const ref of block.matchAll(/- (?:[\w-]+:)?([\w-]+)/g)) {
      assert.ok(skillNames.includes(ref[1]), `${name} requires ${ref[1]}`)
    }
  }
})

test('transformSkill drops Claude-only keys and $ARGUMENTS but nothing else', () => {
  const input = [
    '---', 'name: x', 'description: >', '  folded', '  text', 'allowed-tools:', '  - Read', '  - Bash',
    'argument-hint: "[p]"', 'arguments: [file]', 'metadata:', '  author: MathWorks', '---', '# X', '', '$ARGUMENTS', 'body $ARGUMENTS inline', '',
  ].join('\n')
  assert.equal(transformSkill(input), [
    '---', 'name: x', 'description: >', '  folded', '  text', 'metadata:', '  author: MathWorks', '---', '# X', '', 'body $ARGUMENTS inline', '',
  ].join('\n'))
  assert.throws(() => transformSkill('# no frontmatter'), /frontmatter/)
})

// --- server lookup and settings

test('findServer prefers the configured path, then the installer location, then PATH', () => {
  const has = (...paths) => (p) => paths.includes(p)
  const installed = join('/h', '.matlab', 'agentic-toolkits', 'bin', 'matlab-mcp-server')
  assert.deepEqual(plugin.findServer({ configured: '/x/srv', exists: has('/x/srv') }), { command: '/x/srv', tried: ['/x/srv'] })
  assert.equal(plugin.findServer({ configured: '/x/srv', exists: has(installed) }).command, undefined, 'a wrong explicit path is not silently replaced')
  assert.equal(plugin.findServer({ home: '/h', path: '/a:/b', platform: 'darwin', exists: has(installed, '/b/matlab-mcp-server') }).command, installed)
  assert.equal(plugin.findServer({ home: '/h', path: '/a:/b', platform: 'darwin', exists: has('/b/matlab-mcp-server') }).command, '/b/matlab-mcp-server')
  const none = plugin.findServer({ home: '/h', path: '/a', platform: 'darwin', exists: () => false })
  assert.equal(none.command, undefined)
  assert.deepEqual(none.tried, [installed, '/a/matlab-mcp-server'])
})

test('findMatlabRoot picks the newest installed release', () => {
  const list = () => ['MATLAB_R2024b.app', 'MATLAB_R2025a.app', 'MATLAB_R2025b.app', 'Other.app', 'MATLAB_R2026a.app']
  const exists = (p) => !p.includes('R2026a')
  assert.equal(plugin.findMatlabRoot({ platform: 'darwin', list, exists }), '/Applications/MATLAB_R2025b.app')
  assert.equal(plugin.findMatlabRoot({ platform: 'darwin', list: () => [], exists }), undefined)
  assert.equal(plugin.findMatlabRoot({ platform: 'linux', list: () => ['R2023a', 'R2025a'], exists: () => true }), '/usr/local/MATLAB/R2025a')
})

test('resolveSettings: config beats env beats defaults, and bad values fail loudly', () => {
  assert.deepEqual(plugin.resolveSettings({}, {}), {
    mcp: true, server: undefined, matlabRoot: undefined, sessionMode: 'auto',
    displayMode: undefined, disableTelemetry: false, toolCallTimeoutMs: plugin.DEFAULT_TIMEOUT_MS,
  })
  const env = { MATLAB_MCP_SESSION_MODE: 'new', MATLAB_ROOT: '/env/root', MATLAB_MCP_DISABLE_TELEMETRY: 'yes', MATLAB_MCP_TIMEOUT_MS: '1000' }
  const s = plugin.resolveSettings({ sessionMode: 'existing' }, env)
  assert.equal(s.sessionMode, 'existing')
  assert.equal(s.matlabRoot, '/env/root')
  assert.equal(s.disableTelemetry, true)
  assert.equal(s.toolCallTimeoutMs, 1000)
  assert.equal(plugin.resolveSettings({ mcp: false }, {}).mcp, false)
  assert.throws(() => plugin.resolveSettings({ sessionMode: 'shared' }, {}), /sessionMode/)
  assert.throws(() => plugin.resolveSettings({ displayMode: 'hidden' }, {}), /displayMode/)
  assert.throws(() => plugin.resolveSettings({ toolCallTimeoutMs: -1 }, {}), /toolCallTimeoutMs/)
})

test('mcpConfig builds a stdio entry named matlab that cannot block startup', () => {
  const settings = plugin.resolveSettings({ displayMode: 'nodesktop', disableTelemetry: true }, {})
  assert.deepEqual(plugin.mcpConfig({ command: '/srv', matlabRoot: '/m', settings }), {
    serverName: 'matlab',
    transport: 'stdio',
    command: '/srv',
    args: ['--matlab-session-mode=auto', '--matlab-root=/m', '--matlab-display-mode=nodesktop', '--disable-telemetry=true'],
    toolCallTimeoutMs: plugin.DEFAULT_TIMEOUT_MS,
    failOnStartupError: false,
  })
})

// --- apply

function fakeCtx() {
  const plugins = { [plugin.SKILL_PROVIDER]: { apply() {} }, [plugin.MCP_CLIENT]: { default: { apply() {} } } }
  const mounted = []
  const warnings = []
  const ctx = {
    loader: { async import(spec) { assert.ok(spec in plugins, `unexpected import ${spec}`); return plugins[spec] } },
    plugin(p, config) { mounted.push([p, config]) },
    logger: () => ({ warn: (m) => warnings.push(m) }),
  }
  return { ctx, mounted, warnings, plugins }
}

test('skillsDir resolves beside the module and fails loudly elsewhere', () => {
  assert.equal(plugin.skillsDir(), skillsRoot)
  assert.throws(() => plugin.skillsDir(pathToFileURL('/nonexistent/index.js').href), /expected a skills\/ directory/)
  assert.deepEqual(plugin.inject, ['loader', 'skills'])
})

test('apply mounts the skill provider on skills/ only, then the MATLAB MCP client', async () => {
  const { ctx, mounted, warnings, plugins } = fakeCtx()
  const result = await plugin.apply(ctx, undefined, { env: {}, findServer: () => ({ command: '/srv', tried: ['/srv'] }), findMatlabRoot: () => '/m' })
  assert.equal(result, undefined, 'apply must not return a child fiber')
  assert.deepEqual(warnings, [])
  assert.equal(mounted.length, 2)
  assert.deepEqual(mounted[0], [plugins[plugin.SKILL_PROVIDER], { providerName: 'matlabagentic', includeDefaultRoots: false, customSkillDirs: [skillsRoot] }])
  assert.equal(mounted[1][0], plugins[plugin.MCP_CLIENT].default, 'a default export is unwrapped')
  assert.equal(mounted[1][1].command, '/srv')
  assert.deepEqual(mounted[1][1].args, ['--matlab-session-mode=auto', '--matlab-root=/m'])
})

test('apply keeps the skills and warns when the MCP server is missing', async () => {
  const { ctx, mounted, warnings } = fakeCtx()
  await plugin.apply(ctx, {}, { env: {}, findServer: () => ({ tried: ['/a', '/b'] }) })
  assert.equal(mounted.length, 1, 'only the skill provider is mounted')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /not found[\s\S]*\/a, \/b[\s\S]*setupAgenticToolkit/)
})

test('apply skips the MCP server when config turns it off', async () => {
  const { ctx, mounted } = fakeCtx()
  await plugin.apply(ctx, { mcp: false }, { env: {}, findServer: () => assert.fail('must not look for the server') })
  assert.equal(mounted.length, 1)
})

test('apply rejects a provider module that is not a plugin', async () => {
  const ctx = { loader: { import: async () => ({}) }, plugin() { assert.fail('must not mount') } }
  await assert.rejects(plugin.apply(ctx), /did not resolve to a plugin/)
})

// --- the real server, when installed: an MCP handshake must list the tools the skills call.

const server = plugin.findServer().command

test('the installed MATLAB MCP server lists the tools the skills call', { skip: !server && 'matlab-mcp-server not installed', timeout: 60_000 }, async () => {
  // The handshake and tools/list need no MATLAB, so this never starts one.
  const child = spawn(server, ['--matlab-session-mode=existing'], { stdio: ['pipe', 'pipe', 'ignore'] })
  const messages = []
  const waiters = new Map()
  let buffer = ''
  let exited = false
  const exit = new Promise((resolve) => child.on('exit', () => { exited = true; resolve() }))
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let i
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim()
      buffer = buffer.slice(i + 1)
      let msg
      try { msg = JSON.parse(line) } catch { continue }
      messages.push(msg)
      waiters.get(msg.id)?.(msg)
    }
  })
  const waitFor = (id, ms = 20_000) => new Promise((resolve, reject) => {
    const hit = messages.find((m) => m.id === id)
    if (hit) return resolve(hit)
    const timer = setTimeout(() => reject(new Error(`no reply to request ${id} within ${ms} ms`)), ms)
    waiters.set(id, (msg) => { clearTimeout(timer); resolve(msg) })
  })
  const send = (msg) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  try {
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'matlabagentic-test', version: '0' } } })
    await waitFor(1)
    send({ method: 'notifications/initialized' })
    send({ id: 2, method: 'tools/list' })
    const { result } = await waitFor(2)
    const tools = result.tools.map((t) => t.name)
    for (const t of ['evaluate_matlab_code', 'run_matlab_file', 'run_matlab_test_file', 'check_matlab_code', 'detect_matlab_toolboxes']) {
      assert.ok(tools.includes(t), `server should offer ${t} (got ${tools.join(', ')})`)
    }
  } finally {
    // Closing stdin is the server's own shutdown signal and also stops its watchdog;
    // a bare kill can leave the watchdog holding the pipe open.
    child.stdin.end()
    const timer = setTimeout(() => { if (!exited) child.kill('SIGKILL') }, 5_000)
    await exit
    clearTimeout(timer)
    child.stdout.destroy()
  }
})
