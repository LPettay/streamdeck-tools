// Answers of scripts/state-helper. Node's own test runner, no packages:
//
//     node --test tests/state-helper.test.js
//
// Runs on any OS. State files live in a temp folder and the window lookup is a stub,
// so no Stream Deck, PowerShell or display is needed and nothing real is read.
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { after, before, beforeEach, describe, it } = require('node:test');

const HELPER = path.join(__dirname, '..', 'scripts', 'state-helper');
const { createHelper } = require(path.join(HELPER, 'server.js'));
const { PORT, HOST, ROUTES } = require(path.join(HELPER, 'routes.js'));
const { createProjectorLookup } = require(path.join(HELPER, 'projector.js'));
const buttons = require(path.join(HELPER, 'buttons.js'));

const S = 'C:\\Users\\Lance\\Documents\\Personal\\Projects\\streamdeck-tools';

// What the plugin makes of a terminal poll's output and of a request poll's response
// (plugin.js, classes for "terminal" and "request"), so the two can be compared.
function pluginReadsTerminal(stdoutBytes) {
  const text = stdoutBytes.toString().trim();
  try { return JSON.parse(text ?? '{}'); } catch (_) { return text; }
}
async function pluginReadsRequest(response) {
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  const copy = response.clone();
  try { return await response.json(); } catch (_) { return await copy.text(); }
}

describe('state helper answers', () => {
  let dir, scriptsDir, server, base, projector;

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-helper-'));
    scriptsDir = path.join(dir, 'scripts');
    projector = { open: false, fail: false };
    server = createHelper({
      scriptsDir,
      isProjectorOpen: async () => {
        if (projector.fail) throw new Error('lookup down');
        return projector.open;
      },
    });
    await new Promise((resolve) => server.listen(0, HOST, resolve));
    base = `http://${HOST}:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    fs.rmSync(scriptsDir, { recursive: true, force: true });
    fs.rmSync(path.join(dir, '.claude'), { recursive: true, force: true });
    fs.mkdirSync(path.join(scriptsDir, 'atem'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.claude', 'worktrees', 'audio-follow-display', 'scripts'), { recursive: true });
    projector.open = false;
    projector.fail = false;
  });

  const fileOf = (route) => path.resolve(scriptsDir, ROUTES.find((r) => r.path === route).file);
  const get = (route) => fetch(base + route);

  // The bytes each state file really holds, as its writer leaves them.
  const cases = [
    ['/monitor/mode', '{\r\n    "mode":  "tv-mode"\r\n}\r\n', { mode: 'tv-mode' }],
    ['/atem/state', '{"program":"1"}  \r\n', { program: '1' }],
    ['/atem/state', '{"program":"3","preview":"1","output":"multiview"}', { program: '3', preview: '1', output: 'multiview' }],
    ['/game-mode', 'on', 'on'],
    ['/game-mode', 'off\n', 'off'],
    ['/audio-follow', 'on', 'on'],
    ['/audio-follow', '', ''],
    ['/monitor/mode', '\ufeff{"mode":"pc-only"}\r\n', { mode: 'pc-only' }],
  ];

  for (const [route, content, expected] of cases) {
    it(`${route} with ${JSON.stringify(content)}: the plugin reads what it read from the command`, async () => {
      fs.writeFileSync(fileOf(route), content);
      const response = await get(route);
      assert.strictEqual(response.status, 200);
      const body = Buffer.from(await response.clone().arrayBuffer());
      assert.deepStrictEqual(body, Buffer.from(Buffer.from(content).toString().trim()), 'body is the command output, trimmed as the plugin trims it');
      const viaRequest = await pluginReadsRequest(response);
      assert.deepStrictEqual(viaRequest, pluginReadsTerminal(Buffer.from(content)));
      assert.deepStrictEqual(viaRequest, expected);
    });
  }

  it('a state file is read on every request, never cached', async () => {
    fs.writeFileSync(fileOf('/monitor/mode'), '{"mode":"tv-mode"}');
    assert.deepStrictEqual(await (await get('/monitor/mode')).json(), { mode: 'tv-mode' });
    fs.writeFileSync(fileOf('/monitor/mode'), '{"mode":"pc-only"}');
    assert.deepStrictEqual(await (await get('/monitor/mode')).json(), { mode: 'pc-only' });
  });

  it('the audio-follow answer comes from the worktree copy the button reads today', () => {
    assert.strictEqual(fileOf('/audio-follow'), path.join(dir, '.claude', 'worktrees', 'audio-follow-display', 'scripts', 'audio-follow.state'));
  });

  for (const route of ['/monitor/mode', '/atem/state', '/game-mode', '/audio-follow']) {
    it(`${route} with the file missing fails the poll, as the type command does`, async () => {
      const response = await get(route);
      assert.strictEqual(response.status, 404);
      await assert.rejects(pluginReadsRequest(response), /Request failed with status 404/);
    });
  }

  it('/projector says on when the window is found', async () => {
    projector.open = true;
    const response = await get('/projector');
    assert.strictEqual(response.status, 200);
    assert.strictEqual(await response.clone().text(), '{"projector":"on"}');
    assert.deepStrictEqual(await pluginReadsRequest(response), pluginReadsTerminal(Buffer.from('{"projector":"on"}\r\n')));
  });

  it('/projector says off when no window is found', async () => {
    const response = await get('/projector');
    assert.strictEqual(response.status, 200);
    assert.strictEqual(await response.text(), '{"projector":"off"}');
  });

  it('/projector fails the poll when the window lookup is down', async () => {
    projector.fail = true;
    assert.strictEqual((await get('/projector')).status, 503);
  });

  it('answers GET only, and only the known states', async () => {
    assert.strictEqual((await fetch(base + '/monitor/mode', { method: 'POST' })).status, 405);
    assert.strictEqual((await get('/nothing')).status, 404);
    assert.strictEqual((await get('/../README.md')).status, 404);
    assert.strictEqual((await get('/health')).status, 200);
  });

  it('listens on this PC only', () => {
    assert.strictEqual(HOST, '127.0.0.1');
    assert.strictEqual(server.address().address, '127.0.0.1');
  });
});

describe('window lookup', () => {
  // A stand-in for the long-lived PowerShell: answers each line it is sent.
  function fakeChild(answer) {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.kill = () => { child.killed = true; };
    child.stdout.write('ready\n');
    child.stdin.on('data', (chunk) => {
      for (let i = 0; i < String(chunk).split('\n').length - 1; i += 1) child.stdout.write(answer() + '\n');
    });
    return child;
  }

  it('starts one program however many times it is asked', async () => {
    let started = 0;
    let open = false;
    const lookup = createProjectorLookup({ start: () => { started += 1; return fakeChild(() => (open ? 'on' : 'off')); } });
    lookup.warm();
    for (let i = 0; i < 50; i += 1) assert.strictEqual(await lookup.isProjectorOpen(), false);
    open = true;
    assert.deepStrictEqual(await Promise.all([lookup.isProjectorOpen(), lookup.isProjectorOpen()]), [true, true]);
    assert.strictEqual(started, 1);
    lookup.stop();
  });

  it('after the program dies, starts it again at most once per waiting time', async () => {
    let started = 0;
    let clock = 0;
    const children = [];
    const lookup = createProjectorLookup({
      start: () => { started += 1; const c = fakeChild(() => 'on'); children.push(c); return c; },
      restartMs: 30000,
      now: () => clock,
    });
    assert.strictEqual(await lookup.isProjectorOpen(), true);
    children[0].emit('exit', 1);
    for (let i = 0; i < 5; i += 1) await assert.rejects(lookup.isProjectorOpen(), /not running/);
    assert.strictEqual(started, 1);
    clock = 30000;
    assert.strictEqual(await lookup.isProjectorOpen(), true);
    assert.strictEqual(started, 2);
    lookup.stop();
  });

  it('a question with no answer fails instead of hanging', async () => {
    const lookup = createProjectorLookup({ start: () => fakeChild(() => 'not an answer'), timeoutMs: 20 });
    await assert.rejects(lookup.isProjectorOpen(), /no answer/);
  });
});

describe('button changes', () => {
  const action = (poll) => ({
    ActionID: `id-${JSON.stringify(poll).length}-${poll.terminalCommand || poll.requestUrl}`,
    LinkedTitle: true,
    Name: 'Execution',
    Settings: { customTitles: { matched: 'A', unmatched: 'B' }, matchers: {}, pollingSettings: poll },
    State: 0,
    UUID: 'com.vlad-gramuzov.stream-deck-stateful-executor.matcher',
  });
  const type = (file, interval) => action({ actionType: 'terminal', enable: true, interval, terminalCommand: `cmd.exe /c type "${file}"` });

  // The twelve polls of today's page, one disabled poll, and one that is already a request.
  const page = () => ({
    Controllers: [{
      Actions: {
        '0,0': type(`${S}\\scripts\\atem\\state.json`, 1),
        '0,1': type(`${S}\\scripts\\atem\\state.json`, 1),
        '0,2': action({ actionType: 'request', enable: true, interval: 5, requestHeaders: '{}', requestMethod: 'GET', requestUrl: 'http://localhost:8401/status' }),
        '0,3': type(`${S}\\scripts\\current-mode.json`, 5),
        '1,1': type(`${S}\\scripts\\atem\\state.json`, 1),
        '1,3': type(`${S}\\scripts\\current-mode.json`, 5),
        '2,1': type(`${S}\\scripts\\atem\\state.json`, 1),
        '2,3': type(`${S}\\scripts\\current-mode.json`, 5),
        '3,1': type(`${S}\\scripts\\atem\\state.json`, 1),
        '3,3': type(`${S}\\scripts\\current-mode.json`, 5),
        '4,1': action({ actionType: 'terminal', enable: true, interval: 1, terminalCommand: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${S}\\scripts\\atem\\projector-toggle.ps1" check` }),
        '5,0': type(`${S}\\scripts\\game-mode.state`, 2),
        '5,1': type(`${S}\\.claude\\worktrees\\audio-follow-display\\scripts\\audio-follow.state`, 2),
        '6,0': action({ actionType: 'terminal', enable: false, interval: 2, terminalCommand: `cmd.exe /c type "${S}\\scripts\\game-mode.state"` }),
      },
      Type: 'Keypad',
    }],
    Icon: '',
    Name: '',
  });

  let root, file;
  const quiet = { log: () => {} };
  const polls = () => Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).Controllers[0].Actions)
    .map(([k, a]) => [k, a.Settings.pollingSettings]));

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'state-helper-profiles-'));
    const pageDir = path.join(root, 'A.sdProfile', 'Profiles', 'PAGE1');
    fs.mkdirSync(pageDir, { recursive: true });
    file = path.join(pageDir, 'manifest.json');
    fs.writeFileSync(file, JSON.stringify(page()));
  });

  it('apply moves the twelve polls to the helper and keeps their intervals', () => {
    assert.strictEqual(buttons.apply(root, quiet), 12);
    const now = polls();
    const url = (p) => `http://127.0.0.1:${PORT}${p}`;
    const request = (interval, p) => ({ actionType: 'request', enable: true, interval, requestHeaders: '{}', requestMethod: 'GET', requestUrl: url(p) });
    for (const k of ['0,0', '0,1', '1,1', '2,1', '3,1']) assert.deepStrictEqual(now[k], request(1, '/atem/state'));
    for (const k of ['0,3', '1,3', '2,3', '3,3']) assert.deepStrictEqual(now[k], request(5, '/monitor/mode'));
    assert.deepStrictEqual(now['4,1'], request(1, '/projector'));
    assert.deepStrictEqual(now['5,0'], request(2, '/game-mode'));
    assert.deepStrictEqual(now['5,1'], request(2, '/audio-follow'));
  });

  it('apply leaves a disabled poll, another request poll and everything else as they were', () => {
    const before = page();
    buttons.apply(root, quiet);
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const k of ['0,2', '6,0']) assert.deepStrictEqual(after.Controllers[0].Actions[k], before.Controllers[0].Actions[k]);
    for (const [k, a] of Object.entries(after.Controllers[0].Actions)) {
      const was = before.Controllers[0].Actions[k];
      assert.deepStrictEqual({ ...a, Settings: { ...a.Settings, pollingSettings: null } }, { ...was, Settings: { ...was.Settings, pollingSettings: null } });
    }
  });

  it('a dry run writes nothing', () => {
    const original = fs.readFileSync(file);
    assert.strictEqual(buttons.apply(root, { ...quiet, dryRun: true }), 12);
    assert.deepStrictEqual(fs.readFileSync(file), original);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['manifest.json']);
  });

  it('restore brings the file back byte for byte and removes the kept copy', () => {
    const original = fs.readFileSync(file);
    buttons.apply(root, quiet);
    assert.deepStrictEqual(fs.readFileSync(path.join(path.dirname(file), buttons.BACKUP_NAME)), original);
    assert.strictEqual(buttons.restore(root, quiet), 12);
    assert.deepStrictEqual(fs.readFileSync(file), original);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['manifest.json']);
  });

  it('restore keeps a change made to another key after apply', () => {
    buttons.apply(root, quiet);
    const edited = JSON.parse(fs.readFileSync(file, 'utf8'));
    edited.Controllers[0].Actions['0,2'].Settings.customTitles.matched = 'changed later';
    fs.writeFileSync(file, JSON.stringify(edited));
    buttons.restore(root, quiet);
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(after.Controllers[0].Actions['0,2'].Settings.customTitles.matched, 'changed later');
    assert.deepStrictEqual(polls()['0,3'], page().Controllers[0].Actions['0,3'].Settings.pollingSettings);
  });

  it('apply refuses to run twice over its own kept copy', () => {
    buttons.apply(root, quiet);
    const edited = JSON.parse(fs.readFileSync(file, 'utf8'));
    edited.Controllers[0].Actions['6,0'].Settings.pollingSettings.enable = true;
    fs.writeFileSync(file, JSON.stringify(edited));
    assert.throws(() => buttons.apply(root, quiet), /already exists/);
  });

  it('a file that is not in the form Stream Deck writes is left alone', () => {
    fs.writeFileSync(file, JSON.stringify(page(), null, 2));
    const original = fs.readFileSync(file);
    assert.throws(() => buttons.apply(root, quiet), /not in the form/);
    assert.deepStrictEqual(fs.readFileSync(file), original);
  });

  it('the install script and the button list name the helper\'s port', () => {
    assert.match(fs.readFileSync(path.join(HELPER, 'install.ps1'), 'utf8'), new RegExp(`http://127\\.0\\.0\\.1:${PORT}/health`));
    const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'state-helper-buttons.md'), 'utf8');
    for (const route of ROUTES) assert.ok(doc.includes(`${buttons.BASE_URL}${route.path}`), `docs list ${route.path}`);
  });
});
