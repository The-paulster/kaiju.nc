const { simulatedCycle } = require('./common');
// G74: like G84 with the spindle reversed.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.leftTapping",
  "label": "Left-hand tapping - FANUC",
  "commonCode": 74
}, { dwell: true, dwellAtR: true, exit: 'feed' });
