const { simulatedCycle } = require('./common');
// G89: feed in, dwell P, feed out to R.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.dwellBoring",
  "label": "Boring, dwell and feed out - FANUC",
  "commonCode": 89
}, { dwell: true, exit: 'feed' });
