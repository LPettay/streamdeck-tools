// State helper: answers the Stream Deck buttons' state polls over HTTP on this PC only,
// so a poll starts no program. See README "State helper".
//
//   node server.js [--port 840] [--scripts-dir <path to scripts>]
//
// Exit codes: 0 stopped, 3 the port is already taken (another helper is running).

const fs = require('fs');
const http = require('http');
const path = require('path');
const { PORT, HOST, ROUTES } = require('./routes');
const { answerFromFile, answerFromProjector } = require('./answers');
const { createProjectorLookup } = require('./projector');

const LOG_FILE = path.join(__dirname, 'state-helper.log');

function createHelper({ scriptsDir, isProjectorOpen, readFile }) {
  const byPath = new Map(ROUTES.map((r) => [r.path, r]));
  const started = new Date().toISOString();
  let answered = 0;

  async function answer(method, url) {
    if (method !== 'GET') return { status: 405, body: 'GET only' };
    const pathname = url.split('?')[0];
    if (pathname === '/health') {
      return { status: 200, body: JSON.stringify({ ok: true, started, answered, scriptsDir, routes: ROUTES.map((r) => r.path) }) };
    }
    const route = byPath.get(pathname);
    if (!route) return { status: 404, body: 'no such state' };
    if (route.projector) return answerFromProjector(isProjectorOpen);
    return answerFromFile(path.resolve(scriptsDir, route.file), readFile);
  }

  return http.createServer((req, res) => {
    const failed = (err) => ({ status: 500, body: `helper error: ${err && err.message ? err.message : err}` });
    answer(req.method, req.url).catch(failed).then(({ status, body }) => {
      answered += 1;
      const bytes = Buffer.from(body, 'utf8');
      res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': bytes.length,
        'Cache-Control': 'no-store',
      });
      res.end(bytes);
    });
  });
}

function parseArgs(argv) {
  const args = { port: PORT, scriptsDir: path.resolve(__dirname, '..') };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--port') args.port = Number(argv[i += 1]);
    else if (argv[i] === '--scripts-dir') args.scriptsDir = path.resolve(argv[i += 1]);
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  return args;
}

function log(line) {
  const text = `${new Date().toISOString()} ${line}\n`;
  process.stdout.write(text);
  try { fs.appendFileSync(LOG_FILE, text); } catch (_) { /* a log that cannot be written is not worth stopping for */ }
}

function main() {
  const { port, scriptsDir } = parseArgs(process.argv.slice(2));
  const lookup = createProjectorLookup({ log });
  const server = createHelper({ scriptsDir, isProjectorOpen: lookup.isProjectorOpen });

  server.on('error', (err) => {
    lookup.stop();
    if (err.code === 'EADDRINUSE') {
      log(`port ${port} is already taken; not starting a second helper`);
      process.exit(3);
    }
    log(`server error: ${err.message}`);
    process.exit(1);
  });
  // Only once the port is ours: a second helper must not start a second PowerShell.
  server.listen(port, HOST, () => {
    log(`listening on http://${HOST}:${port}, state files under ${scriptsDir}`);
    lookup.warm();
  });

  const stop = () => {
    log('stopping');
    lookup.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (require.main === module) main();

module.exports = { createHelper, parseArgs };
