#!/usr/bin/env node
// Rebuild skills/ from a checkout of matlab/matlab-agentic-toolkit.
//
//   node tools/sync-upstream.mjs /path/to/matlab-agentic-toolkit
//
// DSH's filesystem skill provider only discovers <root>/<name>/SKILL.md, so the
// upstream two-level layout (skills-catalog/<group>/<skill>/) is flattened to
// skills/<skill>/. Every file is copied byte for byte except SKILL.md, where only
// Claude Code-specific syntax is removed (see transformSkill). The selected groups
// and the upstream commit are written to skills.json for the README and tests.

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Skill groups shipped by this plugin, in the order the README lists them. */
export const GROUPS = [
  // MATLAB itself: all six groups.
  'matlab-core',
  'matlab-app-building',
  'matlab-data-import-and-analysis',
  'matlab-external-language-interfaces',
  'matlab-programming',
  'matlab-software-development',
  // Toolbox groups: the five chosen for economics and finance work.
  'computational-finance',
  'ai-and-statistics',
  'math-and-optimization',
  'parallel-computing',
  'reporting-and-database-access',
]

/** Frontmatter keys only Claude Code reads; DSH ignores them, so they are dropped. */
const CLAUDE_ONLY_KEYS = ['allowed-tools', 'argument-hint', 'arguments']

/**
 * Remove Claude Code-only syntax from a SKILL.md, leaving the instructions untouched.
 * - frontmatter keys in CLAUDE_ONLY_KEYS (scalar or indented block values);
 * - a line consisting only of `$ARGUMENTS`, which DSH would show literally.
 * @param {string} text - the upstream SKILL.md.
 * @returns {string} the DSH version.
 */
export function transformSkill(text) {
  const lines = text.split('\n')
  if (lines[0] !== '---') throw new Error('SKILL.md does not start with YAML frontmatter')
  const end = lines.indexOf('---', 1)
  if (end < 0) throw new Error('SKILL.md frontmatter is not closed')

  const front = []
  let dropping = false
  for (const line of lines.slice(1, end)) {
    const key = line.match(/^([A-Za-z][\w-]*):/)?.[1]
    if (key) dropping = CLAUDE_ONLY_KEYS.includes(key)
    else if (!/^\s/.test(line) && line.trim() !== '') dropping = false
    if (!dropping) front.push(line)
  }
  const body = lines.slice(end + 1).filter((line) => line.trim() !== '$ARGUMENTS')
  return ['---', ...front, '---', ...body].join('\n')
}

function main(upstream) {
  const here = dirname(dirname(fileURLToPath(import.meta.url)))
  const catalog = join(upstream, 'skills-catalog')
  if (!existsSync(catalog)) throw new Error(`no skills-catalog/ under ${upstream}`)
  const commit = execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()

  const out = join(here, 'skills')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out)

  const groups = []
  const seen = new Map()
  for (const group of GROUPS) {
    const dir = join(catalog, group)
    if (!existsSync(dir)) throw new Error(`upstream has no group ${group}`)
    const skills = readdirSync(dir)
      .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, 'SKILL.md')))
      .sort()
    for (const skill of skills) {
      if (seen.has(skill)) throw new Error(`skill ${skill} is in both ${seen.get(skill)} and ${group}`)
      seen.set(skill, group)
      cpSync(join(dir, skill), join(out, skill), { recursive: true })
      const file = join(out, skill, 'SKILL.md')
      writeFileSync(file, transformSkill(readFileSync(file, 'utf8')))
    }
    groups.push({ group, skills })
  }

  const meta = {
    upstream: 'https://github.com/matlab/matlab-agentic-toolkit',
    commit,
    groups,
  }
  writeFileSync(join(here, 'skills.json'), JSON.stringify(meta, null, 2) + '\n')
  console.log(`synced ${seen.size} skills in ${groups.length} groups from ${commit}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const upstream = process.argv[2]
  if (!upstream) {
    console.error('usage: node tools/sync-upstream.mjs /path/to/matlab-agentic-toolkit')
    process.exit(2)
  }
  main(upstream)
}
