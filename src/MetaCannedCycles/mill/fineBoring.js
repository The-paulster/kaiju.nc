const { simulatedCycle } = require('./common');
// G76: feed in, dwell P, oriented stop, shift by Q and rapid out. The small shift isn't drawn.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.fineBoring",
  "label": "Fine boring - FANUC",
  "commonCode": 76
}, { dwell: true, exit: 'rapid' });
