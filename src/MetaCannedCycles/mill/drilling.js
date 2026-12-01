const { simulatedCycle } = require('./common');
module.exports = simulatedCycle({
	id: 'cycle.mill.fanuc.drilling', label: 'Drilling - FANUC', commonCode: 81
}, { noun: 'Drilling', exit: 'rapid' });
