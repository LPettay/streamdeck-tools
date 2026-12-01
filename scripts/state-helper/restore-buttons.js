// Puts the buttons' state polls back to the terminal commands they had. Quit Stream Deck first.
//   node restore-buttons.js [--dry-run] [--profiles <path to ProfilesV2>]
require('./buttons').cli(require('./buttons').restore);
