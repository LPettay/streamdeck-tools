// Turns a state file or a window lookup into the HTTP answer a button poll gets.
//
// The Stateful Executor plugin treats the two poll types differently (plugin.js):
//   terminal: execSync(command).toString().trim(), then JSON.parse, else the text itself;
//             a command that exits non-zero fails the poll (alert on the key).
//   request:  fetch(url); a status outside 200-299 fails the poll; then response.json(),
//             else response.text() exactly as sent, untrimmed.
// So the body sent here is the command's output already trimmed the way the plugin
// trims it. The plugin then ends up with the same value either way.

const fs = require('fs');

function asPluginSeesTerminalOutput(bytes) {
  return bytes.toString('utf8').trim();
}

// `cmd.exe /c type "<file>"`: the file's bytes, or a failed command when it cannot be read.
function answerFromFile(file, readFile = fs.readFileSync) {
  let bytes;
  try {
    bytes = readFile(file);
  } catch (err) {
    const status = err && err.code === 'ENOENT' ? 404 : 500;
    return { status, body: `cannot read state file: ${err && err.code ? err.code : err}` };
  }
  return { status: 200, body: asPluginSeesTerminalOutput(bytes) };
}

// `projector-toggle.ps1 check`: one line of JSON, on when a visible "Projector" window exists.
async function answerFromProjector(isProjectorOpen) {
  let open;
  try {
    open = await isProjectorOpen();
  } catch (err) {
    return { status: 503, body: `window lookup failed: ${err && err.message ? err.message : err}` };
  }
  return { status: 200, body: open ? '{"projector":"on"}' : '{"projector":"off"}' };
}

module.exports = { answerFromFile, answerFromProjector, asPluginSeesTerminalOutput };
