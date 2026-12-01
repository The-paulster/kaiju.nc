const { simulatedCycle } = require('./common');
// G82: feed to depth, dwell P, rapid out.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.spotDrilling",
  "label": "Counterboring / dwell drilling - FANUC",
  "commonCode": 82
}, { dwell: true, exit: 'rapid' });
