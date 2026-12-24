const { simulatedCycle } = require('./common');
// G84: feed in, dwell P, spindle reverses, feed out to R, dwell P again.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.tapping",
  "label": "Tapping - FANUC",
  "commonCode": 84
}, { dwell: true, dwellAtR: true, exit: 'feed' });
