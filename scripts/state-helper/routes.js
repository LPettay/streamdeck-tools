// What the state helper answers, one entry per kind of button poll.
//
// `file` is relative to the scripts folder. `was` recognises the terminal poll the
// button used before (see buttons.js), so the two lists cannot drift apart.

const PORT = 840; // below 1024: Windows never hands those out as dynamic or reserved ports
const HOST = '127.0.0.1';

const ROUTES = [
  {
    path: '/atem/state',
    file: 'atem/state.json',
    was: /^cmd\.exe \/c type ".*\\scripts\\atem\\state\.json"$/,
  },
  {
    path: '/monitor/mode',
    file: 'current-mode.json',
    was: /^cmd\.exe \/c type ".*\\scripts\\current-mode\.json"$/,
  },
  {
    path: '/game-mode',
    file: 'game-mode.state',
    was: /^cmd\.exe \/c type ".*\\scripts\\game-mode\.state"$/,
  },
  {
    // The audio-follow button still reads the worktree copy of its state file, not
    // scripts/audio-follow.state. The helper serves the file the button reads today;
    // when the button is repointed at the main checkout, change `file` and `was` together.
    path: '/audio-follow',
    file: '../.claude/worktrees/audio-follow-display/scripts/audio-follow.state',
    was: /^cmd\.exe \/c type ".*\\.claude\\worktrees\\audio-follow-display\\scripts\\audio-follow\.state"$/,
  },
  {
    path: '/projector',
    projector: true,
    was: /^powershell\.exe .*-File ".*\\scripts\\atem\\projector-toggle\.ps1" check$/,
  },
];

module.exports = { PORT, HOST, ROUTES };
