// Moves the Stream Deck buttons' state polls from terminal commands to the state helper,
// and back, by editing the profile page manifests. Used by apply-buttons.js and
// restore-buttons.js; Stream Deck must be closed while either runs, because it keeps
// the profile in memory and writes the manifest again while it is open.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { PORT, HOST, ROUTES } = require('./routes');

const BASE_URL = `http://${HOST}:${PORT}`;
const BACKUP_NAME = 'manifest.json.before-state-helper';
const MATCHER = 'com.vlad-gramuzov.stream-deck-stateful-executor.matcher';

function defaultProfilesRoot() {
  if (!process.env.APPDATA) throw new Error('APPDATA is not set; pass --profiles <path to ProfilesV2>');
  return path.join(process.env.APPDATA, 'Elgato', 'StreamDeck', 'ProfilesV2');
}

function streamDeckIsRunning() {
  const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq StreamDeck.exe', '/NH'], { encoding: 'utf8' });
  return /StreamDeck\.exe/i.test(out);
}

function pageManifests(profilesRoot) {
  const found = [];
  for (const profile of fs.readdirSync(profilesRoot)) {
    const pages = path.join(profilesRoot, profile, 'Profiles');
    if (!fs.existsSync(pages)) continue;
    for (const page of fs.readdirSync(pages)) {
      const file = path.join(pages, page, 'manifest.json');
      if (fs.existsSync(file)) found.push(file);
    }
  }
  return found.sort();
}

// Every key on the page, as { position, action }.
function actionsOf(manifest) {
  const out = [];
  for (const controller of manifest.Controllers || []) {
    for (const [position, action] of Object.entries(controller.Actions || {})) {
      out.push({ position, action });
    }
  }
  return out;
}

function titleOf(action) {
  const titles = (action.Settings && action.Settings.customTitles) || {};
  const names = [...new Set([titles.matched, titles.unmatched].filter(Boolean))];
  return names.length ? names.join(' / ') : '(no title)';
}

// The helper route for a key whose poll is one of the terminal commands, else null.
function routeFor(action) {
  if (action.UUID !== MATCHER) return null;
  const poll = action.Settings && action.Settings.pollingSettings;
  if (!poll || poll.actionType !== 'terminal' || !poll.enable || typeof poll.terminalCommand !== 'string') return null;
  return ROUTES.find((r) => r.was.test(poll.terminalCommand)) || null;
}

// The same shape the plugin's own settings panel saves for a request poll.
function requestPoll(interval, route) {
  return {
    actionType: 'request',
    enable: true,
    interval,
    requestHeaders: '{}',
    requestMethod: 'GET',
    requestUrl: BASE_URL + route.path,
  };
}

function pointsAtHelper(action) {
  const poll = action.Settings && action.Settings.pollingSettings;
  return !!poll && poll.actionType === 'request' && typeof poll.requestUrl === 'string' && poll.requestUrl.startsWith(BASE_URL + '/');
}

// Stream Deck writes these files as compact JSON with no byte-order mark. Reading one
// that does not come back identical from parse + stringify means it is not the format
// this script understands, and it is left alone.
function readManifest(file) {
  const text = fs.readFileSync(file, 'utf8');
  const manifest = JSON.parse(text);
  if (JSON.stringify(manifest) !== text) throw new Error(`${file} is not in the form Stream Deck writes; not touching it`);
  return { text, manifest };
}

function writeManifest(file, manifest) {
  const tmp = file + '.state-helper-tmp';
  fs.writeFileSync(tmp, JSON.stringify(manifest));
  fs.renameSync(tmp, file);
}

function apply(profilesRoot, { dryRun = false, log = console.log } = {}) {
  let changed = 0;
  for (const file of pageManifests(profilesRoot)) {
    const { text, manifest } = readManifest(file);
    const edits = actionsOf(manifest).map((a) => ({ ...a, route: routeFor(a.action) })).filter((a) => a.route);
    if (!edits.length) continue;
    const backup = path.join(path.dirname(file), BACKUP_NAME);
    if (fs.existsSync(backup) && !dryRun) {
      throw new Error(`${backup} already exists; run restore-buttons.js first, or remove it if it is stale`);
    }
    log(file);
    for (const { position, action, route } of edits) {
      const poll = action.Settings.pollingSettings;
      log(`  key ${position} "${titleOf(action)}": every ${poll.interval} s, ${poll.terminalCommand}`);
      log(`      -> every ${poll.interval} s, GET ${BASE_URL}${route.path}`);
      action.Settings.pollingSettings = requestPoll(poll.interval, route);
      changed += 1;
    }
    if (!dryRun) {
      fs.writeFileSync(backup, text);
      writeManifest(file, manifest);
      log(`  saved; the file as it was is kept at ${backup}`);
    }
  }
  log(`${dryRun ? 'would change' : 'changed'} ${changed} keys`);
  return changed;
}

// Puts back only the polls this script moved, from the copy kept by apply, so any
// other change made to the page since then stays.
function restore(profilesRoot, { dryRun = false, log = console.log } = {}) {
  let restored = 0;
  for (const file of pageManifests(profilesRoot)) {
    const backup = path.join(path.dirname(file), BACKUP_NAME);
    if (!fs.existsSync(backup)) continue;
    const { manifest } = readManifest(file);
    const before = new Map(actionsOf(JSON.parse(fs.readFileSync(backup, 'utf8'))).map((a) => [a.position, a.action]));
    log(file);
    let left = 0;
    for (const { position, action } of actionsOf(manifest)) {
      if (!pointsAtHelper(action)) continue;
      const old = before.get(position);
      const oldPoll = old && old.ActionID === action.ActionID && old.Settings && old.Settings.pollingSettings;
      if (!oldPoll || !routeFor(old)) {
        log(`  key ${position} "${titleOf(action)}": no earlier poll kept for this key; left as it is`);
        left += 1;
        continue;
      }
      log(`  key ${position} "${titleOf(action)}": back to every ${oldPoll.interval} s, ${oldPoll.terminalCommand}`);
      action.Settings.pollingSettings = oldPoll;
      restored += 1;
    }
    if (!dryRun) {
      writeManifest(file, manifest);
      if (left === 0) fs.unlinkSync(backup);
      log(left === 0 ? '  saved; the kept copy is removed' : `  saved; the kept copy stays at ${backup}`);
    }
  }
  log(`${dryRun ? 'would restore' : 'restored'} ${restored} keys`);
  return restored;
}

// Shared command line for apply-buttons.js and restore-buttons.js.
function run(action, argv) {
  let profilesRoot = null;
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') dryRun = true;
    else if (argv[i] === '--profiles') profilesRoot = argv[i += 1];
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  // A dry run writes nothing, so it may run while Stream Deck is open.
  if (!dryRun && !profilesRoot) {
    if (process.platform !== 'win32') throw new Error('run this with Windows Node, or pass --profiles <path>');
    if (streamDeckIsRunning()) throw new Error('Stream Deck is running. Quit it first (tray icon, Quit Stream Deck), then run this again.');
  }
  return action(profilesRoot || defaultProfilesRoot(), { dryRun });
}

function cli(action) {
  try {
    run(action, process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { apply, restore, run, cli, routeFor, requestPoll, pointsAtHelper, BASE_URL, BACKUP_NAME };
