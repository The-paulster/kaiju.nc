const { simulatedCycle } = require('./common');
// G85: feed in, feed out to R.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.feedBoring",
  "label": "Boring, feed out - FANUC",
  "commonCode": 85
}, { exit: 'feed' });
