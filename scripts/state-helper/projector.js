// Asks one long-lived PowerShell whether the OBS projector window is open.
//
// The PowerShell is started once and kept; each question is a line on its stdin and
// each answer a line on its stdout, so a poll starts no program. If it dies it is
// started again, but never more often than once in `restartMs`.

const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const SCRIPT = path.join(__dirname, 'projector-watch.ps1');

function startPowerShell() {
  return spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT],
    { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true },
  );
}

function createProjectorLookup({ start = startPowerShell, timeoutMs = 5000, restartMs = 30000, log = () => {}, now = Date.now } = {}) {
  let child = null;
  let waiting = []; // one entry per question not yet answered, oldest first
  let lastStart = -Infinity;
  let starts = 0;

  function failAll(reason) {
    const failed = waiting;
    waiting = [];
    for (const w of failed) {
      clearTimeout(w.timer);
      w.reject(new Error(reason));
    }
  }

  function drop(reason) {
    if (!child) return;
    const gone = child;
    child = null;
    try { gone.kill(); } catch (_) { /* already gone */ }
    log(`window lookup stopped: ${reason}`);
    failAll(reason);
  }

  function ensure() {
    if (child) return true;
    if (now() - lastStart < restartMs) return false;
    lastStart = now();
    starts += 1;
    const started = start();
    child = started;
    log(`window lookup started (start ${starts})`);
    started.on('error', (err) => { if (child === started) drop(`could not start: ${err.message}`); });
    started.on('exit', (code) => { if (child === started) drop(`exited with ${code}`); });
    started.stdin.on('error', () => {});
    readline.createInterface({ input: started.stdout }).on('line', (line) => {
      const text = line.trim();
      if (text !== 'on' && text !== 'off') return; // "ready" and anything unexpected
      const w = waiting.shift();
      if (!w) return;
      clearTimeout(w.timer);
      w.resolve(text === 'on');
    });
    return true;
  }

  function isProjectorOpen() {
    return new Promise((resolve, reject) => {
      if (!ensure()) {
        reject(new Error('window lookup is not running'));
        return;
      }
      const w = { resolve, reject, timer: null };
      w.timer = setTimeout(() => drop(`no answer in ${timeoutMs} ms`), timeoutMs);
      waiting.push(w);
      child.stdin.write('check\n');
    });
  }

  return {
    isProjectorOpen,
    warm: () => { ensure(); },
    stop: () => drop('helper stopping'),
    starts: () => starts,
  };
}

module.exports = { createProjectorLookup };
