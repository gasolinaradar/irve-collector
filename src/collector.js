const { fetchStations } = require('./fetch');

function createIrveCollector(options = {}) {
  return {
    name: 'irve',
    country: 'FR',
    async fetch(context = {}) {
      const reportProgress =
        typeof context?.reportProgress === 'function' ? context.reportProgress : () => {};
      return fetchStations(options, { reportProgress });
    },
  };
}

module.exports = { createIrveCollector };
