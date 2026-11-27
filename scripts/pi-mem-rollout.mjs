#!/usr/bin/env node
// Guard the legacy store and update only the pi-mem package registration.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const original = 'npm:pi-mem';

function checkLegacyTable(home) {
  for (const rel of ['.pi-mem', '.pi-mem/lancedb', '.pi-mem/lancedb/observations.lance']) {
    const path = join(home, rel);
    let stat;
    try {
      stat = lstatSync(path);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    assert(stat.isDirectory(), `Unsafe store path: ${path}`);
  }
  throw new Error('The legacy observations table exists; do not launch the fork.');
}

function replaceRegistration(text, from, to) {
  const before = JSON.parse(text);
  assert(Array.isArray(before.packages), 'Expected a packages array');
  assert.equal(before.packages.filter((p) => p === from).length, 1, 'Expected one exact source entry');
  assert(!before.packages.some((p) => (typeof p === 'string' ? p : p?.source) === to), 'Destination already registered');
  const beforeToken = JSON.stringify(from);
  assert.equal(text.split(beforeToken).length, 2, 'Expected one literal source token');
  const next = text.replace(beforeToken, JSON.stringify(to));
  const expected = { ...before, packages: before.packages.map((p) => p === from ? to : p) };
  assert.deepEqual(JSON.parse(next), expected, 'The edit would change unrelated settings');
  return next;
}

function updateSettings(home, settingsModule, from, to, backup) {
  assert(lstatSync(join(home, '.pi')).isDirectory(), 'Expected a real .pi directory');
  const agent = join(home, '.pi/agent');
  assert(lstatSync(agent).isDirectory(), 'Expected a real Pi agent directory');
  const path = join(agent, 'settings.json');
  // Coordinate with concurrent Pi sessions using the same lock as FileSettingsStorage.
  const { lockSync } = createRequire(resolve(settingsModule))('proper-lockfile');
  const unlock = lockSync(path, { realpath: false });
  const temp = join(dirname(path), `.pi-mem-settings-${randomUUID()}.tmp`);
  try {
    const stat = lstatSync(path);
    assert(stat.isFile(), 'Expected a regular settings file');
    const bytes = readFileSync(path);
    const next = replaceRegistration(bytes.toString('utf8'), from, to);
    if (backup) {
      assert(!backup.startsWith(`${agent}/`), 'Keep the settings backup outside the active agent directory');
      checkLegacyTable(home);
      writeFileSync(backup, bytes, { flag: 'wx', mode: 0o600 });
    }
    writeFileSync(temp, next, { flag: 'wx', mode: stat.mode & 0o777 });
    renameSync(temp, path);
    assert.equal(readFileSync(path, 'utf8'), next);
  } finally {
    try {
      rmSync(temp, { force: true });
    } finally {
      unlock();
    }
  }
}

function main(args) {
  const [action, home, settingsModule, pin, backup] = args;
  if (action === 'guard' && args.length === 2) {
    checkLegacyTable(resolve(home));
    console.log('Legacy observations table absent; no store-path symlinks.');
    return;
  }
  if (!((action === 'switch' && args.length === 5) || (action === 'restore' && args.length === 4))) {
    throw new Error('Usage: pi-mem-rollout.mjs guard HOME | switch HOME PI_SETTINGS_MODULE PIN BACKUP | restore HOME PI_SETTINGS_MODULE PIN');
  }
  assert(/^git:github\.com\/[\w-]+\/[\w.-]+@[0-9a-f]{40}$/.test(pin), 'Expected a GitHub source pinned to a full SHA');
  if (action === 'switch') {
    updateSettings(resolve(home), settingsModule, original, pin, resolve(backup));
  } else {
    // Restore even if the legacy table has appeared. This does not launch Pi or open the store.
    updateSettings(resolve(home), settingsModule, pin, original);
  }
  console.log(`Verified pi-mem registration: ${action === 'switch' ? pin : original}`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
