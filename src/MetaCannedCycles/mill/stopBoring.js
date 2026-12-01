const { simulatedCycle } = require('./common');
// G86: feed in, spindle stops, rapid out.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.stopBoring",
  "label": "Boring, spindle stop - FANUC",
  "commonCode": 86
}, { exit: 'rapid' });
