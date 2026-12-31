// A village of a thousand, checked for slowness. Grows one (a few seconds), counts what is drawn on every tier against the budgets for big villages,
// then flies round it and times the main thread. Fails when anything is over: see BUDGET in perf.mjs and MOST below.
// Usage: npm run crowd -- [--save village.json]      (your own big village, instead of a freshly grown one)
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const at = process.argv.indexOf('--save'), save = at > 0 ? process.argv[at + 1] : join(tmpdir(), 'hearthvale-crowd.json');
const run = (cmd, args, env = {}) => spawnSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } }).status === 0;
if (at < 0 && spawnSync('npx', ['vitest', 'run', '--config', 'vitest.balance.config.ts'], { stdio: 'ignore', env: { ...process.env, SAVE: save, DAYS: '16', LOAD: '' } }).status !== 0) throw new Error('the village did not grow: try npm run balance');
// (one after the other: the second is timed, and wants the machine to itself)
const drawn = run('node', ['scripts/perf.mjs', '--save', save]), timed = run('node', ['scripts/hitches.mjs', '--save', save, '--frames', '600', '--check']);
console.log(drawn && timed ? 'crowd ok' : 'CROWD FAILED: ' + [!drawn && 'too much is drawn', !timed && 'frames run long'].filter(Boolean).join(', '));
process.exit(drawn && timed ? 0 : 1);
