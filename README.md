# @gasolinaradar/irve-collector

French EV charging stations from the national IRVE registry (consolidated static file on data.gouv.fr), grouped from charge points into stations with connectors, power, opening hours and access restrictions. The collector resolves the current file through the transport.data.gouv.fr API, so it follows the daily republication.

```js
const { createIrveCollector } = require('@gasolinaradar/irve-collector');
const stations = await createIrveCollector({ logger }).fetch({ reportProgress });
```

Options: `url` (direct CSV), `timeoutMs`, `retries`, `userAgent`, `httpClient`, `logger`.

Open data, Licence Ouverte. See LEGAL.md.
