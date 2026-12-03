#!/usr/bin/env bash
# Scratch-only rollout checks. Requires Linux, Pi, Git, and Node.js >=22.18.
set -euo pipefail
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }

usage() {
    printf '%s\n' \
        'Usage: bash scripts/pi-mem-scratch.sh install OWNER/REPO FULL_SHA  # goes online' \
        '       bash scripts/pi-mem-scratch.sh verify CHECKOUT FULL_SHA ARROW_VERSION' \
        '       bash scripts/pi-mem-scratch.sh seed SCRATCH_ROOT CHECKOUT' \
        '       bash scripts/pi-mem-scratch.sh pi SCRATCH_ROOT' \
        'After seeding, check /mem and open the fixture via /mem-browse → 4 → Enter.' \
        'The script leaves the scratch profile and checkout in place; it never switches a live profile.'
}

scratch_env() {
    clean=(env -i PATH=/usr/bin:/bin HOME="$root/home" PI_CODING_AGENT_DIR="$root/agent"
        TERM="${TERM:-xterm-256color}"
        XDG_CONFIG_HOME="$root/home/.config" XDG_CACHE_HOME="$root/home/.cache"
        XDG_DATA_HOME="$root/home/.local/share" XDG_STATE_HOME="$root/home/.local/state"
        GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0)
}

use_scratch() {
    root=$(realpath -e -- "$1")
    [[ $root == /tmp/pi-mem-arrow-rollout.* && ${root#/tmp/} != */* && -d $root && -O $root ]] ||
        fail 'Use the scratch root created by install.'
    for dir in home agent work; do
        [[ -d $root/$dir && ! -L $root/$dir && -O $root/$dir ]] || fail "Invalid scratch directory: $dir"
    done
    scratch_env
    cd -- "$root/work"
}

require_sha() {
    [[ $1 =~ ^[0-9a-f]{40}$ ]] || fail 'Expected a full lowercase Git commit SHA.'
}

case ${1-} in
    install)
        [[ $# == 3 ]] || { usage >&2; exit 2; }
        [[ $2 =~ ^[[:alnum:]_-]+/[[:alnum:]_.-]+$ && $2 != */. && $2 != */.. ]] ||
            fail 'Expected a GitHub OWNER/REPO.'
        require_sha "$3"
        pi_bin=$(type -P pi) || fail 'Pi is not installed.'
        root=$(mktemp -d /tmp/pi-mem-arrow-rollout.XXXXXXXX)
        mkdir -- "$root/home" "$root/agent" "$root/work"
        use_scratch "$root"
        printf 'Scratch root: %s\n' "$root"
        if "${clean[@]}" npm_config_globalconfig=/dev/null npm_config_audit=false \
            npm_config_fund=false npm_config_update_notifier=false \
            "$pi_bin" install "git:github.com/$2@$3" >"$root/install.log" 2>&1; then
            printf 'Checkout: %s/agent/git/github.com/%s\n' "$root" "$2"
        else
            status=$?
            printf 'Pi install exited %s; see the private log at %s/install.log\n' "$status" "$root" >&2
            exit "$status"
        fi
        ;;
    verify)
        [[ $# == 4 ]] || { usage >&2; exit 2; }
        require_sha "$3"
        checkout=$(realpath -e -- "$2")
        cd -- "$checkout"
        head=$(env -i PATH=/usr/bin:/bin git rev-parse HEAD)
        [[ $head == "$3" ]] || fail "Checkout has $head; expected $3."
        printf 'Checkout: %s\nSHA: %s\n' "$checkout" "$head"
        env -i PATH=/usr/bin:/bin node --input-type=module - "$4" <<'JS'
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, resolve, sep } from 'node:path';

const dependencies = realpathSync('node_modules');
const fromCheckout = createRequire(resolve('package.json'));
const lance = realpathSync(fromCheckout.resolve('@lancedb/lancedb'));
assert(lance.startsWith(dependencies + sep), 'LanceDB resolved outside the checkout dependencies');
const arrow = realpathSync(createRequire(lance).resolve('apache-arrow'));
assert(arrow.startsWith(dependencies + sep), 'Arrow resolved outside the checkout dependencies');
let dir = dirname(arrow);
while (dir !== dependencies && basename(dir) !== 'apache-arrow') dir = dirname(dir);
assert.notEqual(dir, dependencies, 'Could not locate the Arrow package root');
const { name, version } = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
assert.equal(name, 'apache-arrow');
assert.equal(version, process.argv[2]);
console.log(`LanceDB entry: ${lance}\nArrow entry: ${arrow}\nArrow version: ${version}`);
JS
        ;;
    seed)
        [[ $# == 3 ]] || { usage >&2; exit 2; }
        checkout=$(realpath -e -- "$3")
        use_scratch "$2"
        [[ $checkout == "$root/agent/git/"* ]] || fail 'Checkout is not in this scratch profile.'
        "${clean[@]}" unshare --user --map-current-user --net -- node --input-type=module - "$checkout" <<'JS'
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const checkout = pathToFileURL(process.argv[2] + '/');
const storeUrl = new URL('src/observation-store.ts', checkout).href;
// pi-mem uses .js specifiers in TS source; Node loads the source files directly here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === storeUrl && specifier === './config.js') {
      return nextResolve('./config.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const { PI_MEM_DIR, loadConfig } = await import(new URL('src/config.ts', checkout));
const { getProjectSlug } = await import(new URL('src/project.ts', checkout));
const { initStore, addManualMemory } = await import(storeUrl);
assert.equal(PI_MEM_DIR, join(homedir(), '.pi-mem'));
mkdirSync(PI_MEM_DIR, { mode: 0o700 }); // Refuse any existing store before initStore can drop a legacy table.
const store = await initStore(loadConfig());
assert(store?.available && store.db, 'Scratch pi-mem store unavailable');
assert.equal(store.embed, null, 'Scratch embeddings unexpectedly configured');
const id = randomUUID();
const fixture = {
  session_id: `scratch-arrow-smoke-${id}`,
  project: await getProjectSlug(process.cwd()),
  timestamp: new Date().toISOString(),
  title: `Arrow smoke test ${id}`,
  text: `Synthetic pi-mem readback record ${id}.`,
  concepts: '',
};
await addManualMemory(store, fixture);
// addManualMemory logs some write failures instead of throwing.
assert(store.table, 'Scratch memory table was not created');
const rows = await store.table.query().select(['session_id', 'project', 'type', 'title', 'narrative']).toArray();
assert.equal(rows.length, 1, 'Expected one record in the fresh scratch store');
const [row] = rows;
assert.equal(row.type, 'manual');
assert.equal(row.session_id, fixture.session_id);
assert.equal(row.project, fixture.project);
assert.equal(row.title, fixture.title);
assert.equal(row.narrative, fixture.text);
console.log(JSON.stringify(fixture, null, 2));
JS
        ;;
    pi)
        [[ $# == 2 ]] || { usage >&2; exit 2; }
        pi_bin=$(type -P pi) || fail 'Pi is not installed.'
        use_scratch "$2"
        for dir in .pi-mem .pi-mem/lancedb; do
            [[ -d $root/home/$dir && ! -L $root/home/$dir && -O $root/home/$dir ]] ||
                fail 'Seed a local synthetic store before launching Pi.'
        done
        exec "${clean[@]}" unshare --user --map-current-user --net -- "$pi_bin" --offline --no-session --no-approve
        ;;
    -h|--help) usage ;;
    *) usage >&2; exit 2 ;;
esac
