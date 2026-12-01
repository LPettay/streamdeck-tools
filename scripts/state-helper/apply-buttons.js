// Points the buttons' state polls at the state helper. Quit Stream Deck first.
//   node apply-buttons.js [--dry-run] [--profiles <path to ProfilesV2>]
require('./buttons').cli(require('./buttons').apply);
