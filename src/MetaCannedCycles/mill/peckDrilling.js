const { simulatedCycle } = require('./common');
// G83: pecks of Q, back to R after each peck.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.peckDrilling",
  "label": "Peck drilling - FANUC",
  "commonCode": 83
}, { peck: 'full', exit: 'rapid' });
