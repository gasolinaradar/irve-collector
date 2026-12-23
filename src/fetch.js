const axios = require('axios');
const { parse } = require('csv-parse');
const { normalizeStation } = require('./normalize');
const { retry } = require('./retry');

const DATASET_URL = 'https://transport.data.gouv.fr/api/datasets/5448d3e0c751df01f85d0572';
const RESOURCE_ID = 'eb76d20a-8501-400e-b336-d85724de5435';
const DEFAULT_TIMEOUT_MS = 600000;
const DEFAULT_RETRIES = 2;
const DEFAULT_USER_AGENT =
  'GasolinaRadar-collector (+https://github.com/gasolinaradar/irve-collector)';

function resolveLogger(option) {
  return option && typeof option.info === 'function' ? option : console;
}

function resolveHttpClient(option) {
  return option && typeof option.get === 'function' ? option : axios;
}

function resolvePositiveInt(option, fallback) {
  const parsed = Number.parseInt(typeof option === 'function' ? option() : option, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isRetryable(error) {
  const status = error?.response?.status;
  return !(status >= 400 && status < 500 && status !== 429);
}

async function resolveResourceUrl(httpClient, logger, config) {
  if (config.url) return config.url;

  const response = await retry(
    () => httpClient.get(DATASET_URL, { timeout: 60000, headers: config.headers, responseType: 'json' }),
    { retries: config.retries, logger, shouldRetry: isRetryable },
  );
  const resource = (response?.data?.resources ?? []).find((item) => item?.datagouv_id === RESOURCE_ID);
  const url = resource?.original_url || resource?.url;
  if (!url) {
    throw new Error('IRVE collector could not resolve the current consolidated file');
  }
  return url;
}

async function readStations(stream, reportProgress, totalBytes) {
  const parser = stream.pipe(
    parse({ columns: true, bom: true, relax_quotes: true, relax_column_count: true, skip_empty_lines: true }),
  );
  const groups = new Map();
  let received = 0;

  stream.on('data', (chunk) => {
    received += chunk.length;
    if (totalBytes > 0) {
      reportProgress(Math.min(5 + (85 * received) / totalBytes, 90), { stage: 'downloading' });
    }
  });

  for await (const row of parser) {
    const id = typeof row.id_station_itinerance === 'string' ? row.id_station_itinerance.trim() : '';
    if (!id) continue;
    const rows = groups.get(id);
    if (rows) rows.push(row);
    else groups.set(id, [row]);
  }

  const stations = [];
  for (const rows of groups.values()) {
    const station = normalizeStation(rows);
    if (station) stations.push(station);
  }
  return stations;
}

async function fetchStations(options = {}, { reportProgress = () => {} } = {}) {
  const logger = resolveLogger(options.logger);
  const httpClient = resolveHttpClient(options.httpClient);
  const retries = resolvePositiveInt(options.retries, DEFAULT_RETRIES);
  const timeout = resolvePositiveInt(options.timeoutMs, DEFAULT_TIMEOUT_MS);
  const userAgent =
    typeof options.userAgent === 'string' && options.userAgent ? options.userAgent : DEFAULT_USER_AGENT;
  const headers = { 'User-Agent': userAgent, 'Accept-Encoding': 'identity' };

  reportProgress(2, { stage: 'resolving' });
  const url = await resolveResourceUrl(httpClient, logger, {
    url: typeof options.url === 'string' ? options.url : '',
    headers,
    retries,
  });

  reportProgress(5, { stage: 'downloading' });
  const response = await retry(
    () => httpClient.get(url, { timeout, headers, responseType: 'stream' }),
    { retries, logger, shouldRetry: isRetryable },
  );

  const totalBytes = Number.parseInt(response?.headers?.['content-length'], 10) || 0;
  const stations = await readStations(response.data, reportProgress, totalBytes);

  if (stations.length === 0) {
    throw new Error('IRVE collector found no stations');
  }

  logger.info('Fetched IRVE stations', { stationCount: stations.length });
  reportProgress(100, { stage: 'completed', stationCount: stations.length });
  return stations;
}

module.exports = { fetchStations, DATASET_URL };
