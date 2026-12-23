const { test } = require('node:test');
const assert = require('node:assert');
const { Readable } = require('node:stream');
const { createIrveCollector } = require('../src');

const silentLogger = { info() {}, warn() {}, error() {} };

const header =
  'id_station_itinerance,id_pdc_itinerance,nom_station,nom_enseigne,nom_operateur,adresse_station,puissance_nominale,prise_type_ef,prise_type_2,prise_type_combo_ccs,prise_type_chademo,prise_type_autre,condition_acces,horaires,date_maj,consolidated_longitude,consolidated_latitude,consolidated_code_postal,consolidated_commune';
const csv = [
  header,
  'FRABCP1,FRABCE1,Parking Mairie,Asia,ChargePoint,"3 Rue Lavoisier, 80330 Longueau",22,false,true,false,false,false,Accès libre,24/7,2026-12-01,2.367618,49.877237,80330,Longueau',
  'FRABCP1,FRABCE2,Parking Mairie,Asia,ChargePoint,"3 Rue Lavoisier, 80330 Longueau",150,false,false,true,true,false,Accès libre,24/7,2026-12-10,2.367618,49.877237,80330,Longueau',
  'FRXYZP2,FRXYZE1,Zone privée,Acme,Acme,Calle 1,7,true,false,false,false,false,Accès réservé,,2026-11-01,5.2,46.2,01000,Bourg',
  'FRNOGEO,FRNOGEE1,Sin coordenadas,Acme,Acme,Calle 2,7,false,true,false,false,false,Accès libre,,2026-11-01,,,,',
].join('\n');

function createClient() {
  const calls = [];
  return {
    calls,
    get: async (url, config) => {
      calls.push(url);
      if (config.responseType === 'json') {
        return {
          data: {
            resources: [
              { datagouv_id: 'other', original_url: 'https://example.test/other.csv' },
              { datagouv_id: 'eb76d20a-8501-400e-b336-d85724de5435', original_url: 'https://example.test/irve.csv' },
            ],
          },
        };
      }
      return { data: Readable.from([csv]), headers: { 'content-length': String(csv.length) } };
    },
  };
}

test('groups charge points into stations with connectors', async () => {
  const httpClient = createClient();
  const stations = await createIrveCollector({ httpClient, logger: silentLogger }).fetch();

  assert.equal(stations.length, 2);
  assert.equal(httpClient.calls.at(-1), 'https://example.test/irve.csv');

  const first = stations.find((station) => station.sourceStationId === 'FRABCP1');
  assert.equal(first.source, 'irve');
  assert.equal(first.country, 'FR');
  assert.equal(first.name, 'Parking Mairie');
  assert.equal(first.evseCount, 2);
  assert.equal(first.schedule, '24/7');
  assert.equal(first.usageRestrictions, undefined);
  assert.deepEqual(first.location.coordinates, [2.367618, 49.877237]);
  assert.deepEqual(
    first.connectors.map((connector) => [connector.type, connector.maxPowerKw]),
    [
      ['iec62196T2', 22],
      ['iec62196T2COMBO', 150],
      ['chademo', 150],
    ],
  );
  assert.equal(first.lastUpdated.toISOString(), '2026-12-10T00:00:00.000Z');

  const restricted = stations.find((station) => station.sourceStationId === 'FRXYZP2');
  assert.deepEqual(restricted.usageRestrictions, { access: 'private' });
  assert.equal(restricted.connectors[0].type, 'domesticE');
});

test('uses an explicit url without resolving the dataset', async () => {
  const httpClient = createClient();
  await createIrveCollector({ httpClient, logger: silentLogger, url: 'https://example.test/direct.csv' }).fetch();
  assert.deepEqual(httpClient.calls, ['https://example.test/direct.csv']);
});

test('fails when the dataset has no consolidated file', async () => {
  const httpClient = { get: async () => ({ data: { resources: [] } }) };
  await assert.rejects(createIrveCollector({ httpClient, logger: silentLogger, retries: 1 }).fetch());
});

test('exposes the collector contract and reports progress', async () => {
  const progress = [];
  const collector = createIrveCollector({ httpClient: createClient(), logger: silentLogger });
  assert.equal(collector.name, 'irve');
  assert.equal(collector.country, 'FR');
  await collector.fetch({ reportProgress: (percent) => progress.push(percent) });
  assert.equal(progress.at(-1), 100);
});
