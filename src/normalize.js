const CONNECTOR_COLUMNS = [
  ['prise_type_ef', 'domesticE'],
  ['prise_type_2', 'iec62196T2'],
  ['prise_type_combo_ccs', 'iec62196T2COMBO'],
  ['prise_type_chademo', 'chademo'],
  ['prise_type_autre', 'UNKNOWN'],
];

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isTrue(value) {
  return ['true', '1'].includes(text(value).toLowerCase());
}

function parsePower(value) {
  const parsed = Number.parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeConnectors(row) {
  const maxPowerKw = parsePower(row.puissance_nominale);
  const connectors = [];
  for (const [column, type] of CONNECTOR_COLUMNS) {
    if (isTrue(row[column])) connectors.push({ type, maxPowerKw });
  }
  return connectors.length > 0 ? connectors : [{ type: 'UNKNOWN', maxPowerKw }];
}

function resolveCoordinates(row) {
  const lon = Number.parseFloat(row.consolidated_longitude);
  const lat = Number.parseFloat(row.consolidated_latitude);
  return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
}

function resolveCountry(stationId) {
  const prefix = stationId.slice(0, 2).toUpperCase();
  return /^[A-Z]{2}$/.test(prefix) ? prefix : 'FR';
}

function normalizeStation(rows) {
  const first = rows[0];
  const coordinates = resolveCoordinates(first);
  const stationId = text(first.id_station_itinerance);
  if (!coordinates || !stationId) return null;

  const evseIds = new Set();
  const connectors = [];
  let lastUpdated = null;

  for (const row of rows) {
    const evseId = text(row.id_pdc_itinerance);
    if (evseId) evseIds.add(evseId);
    connectors.push(...normalizeConnectors(row));

    const updatedAt = Date.parse(row.date_maj || row.last_modified);
    if (Number.isFinite(updatedAt) && (!lastUpdated || updatedAt > lastUpdated)) {
      lastUpdated = updatedAt;
    }
  }

  const accessRestricted = /r.{1,2}serv/i.test(text(first.condition_acces));
  const operatorName = text(first.nom_operateur) || text(first.nom_enseigne);
  const address = text(first.adresse_station);

  return {
    source: 'irve',
    country: resolveCountry(stationId),
    sourceStationId: stationId,
    name: text(first.nom_station) || text(first.nom_enseigne) || stationId,
    address,
    municipality: text(first.consolidated_commune),
    postalCode: text(first.consolidated_code_postal) || undefined,
    location: { type: 'Point', coordinates },
    operator: { name: operatorName },
    schedule: text(first.horaires) || undefined,
    usageRestrictions: accessRestricted ? { access: 'private' } : undefined,
    lastUpdated: lastUpdated ? new Date(lastUpdated) : new Date(),
    evseCount: evseIds.size || rows.length,
    connectors,
    services: ['ev_charging'],
  };
}

module.exports = { normalizeStation, normalizeConnectors };
