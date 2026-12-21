export const SHARED_CONSENT_VERSION = "shared-training-v1";
const ALLOWED_TRADITIONS = new Set(["latourou", "classique", "maisons12"]);

export function assertSharePermission({authenticated,collectionEnabled,consented}={}) {
  if(authenticated!==true)throw new Error("Connecte-toi pour partager. Aucune donnée de match n’a été envoyée.");
  if(collectionEnabled!==true)throw new Error("La collecte est désactivée côté serveur. Aucune donnée de match n’a été envoyée.");
  if(consented!==true)throw new Error("Aucun consentement explicite n’est enregistré. Aucune donnée de match n’a été envoyée.");
}
const ALGORITHM_VERSIONS = Object.freeze({latourou:"latourou-v1",geoboard:"geoboard-v1"});

function sourceFigureCode(index) {
  if (!Number.isInteger(index) || index < 0 || index > 15) {
    throw new TypeError("Each source figure must be an index from 0 to 15");
  }
  return Array.from({length:4}, (_, position) => (index & (1 << (3-position))) ? "1" : "2").join("");
}
function apiFootballFixture(record) {
  const fixture=record?.fixture;
  const fixtureId=String(fixture?.id ?? "").trim();
  if (fixture?.provider !== "api-football" || !/^\d{1,12}$/.test(fixtureId)) {
    throw new TypeError("Only a linked API-Football fixture can be shared");
  }
  return fixtureId;
}

export function buildForecastRequest(record) {
  if (!record || typeof record !== "object") throw new TypeError("A saved forecast record is required");
  const fixtureId=apiFootballFixture(record);
  const mode=record.calculationMode;
  if (!(mode in ALGORITHM_VERSIONS)) throw new TypeError("Unsupported calculation mode");
  if (record.algorithmVersion !== ALGORITHM_VERSIONS[mode]) throw new TypeError("Unsupported calculation version");
  if (!ALLOWED_TRADITIONS.has(record.tradition)) throw new TypeError("Unsupported tradition");
  if (!Array.isArray(record.mothers) || record.mothers.length !== 4) throw new TypeError("Exactly four source figures are required");
  const sourceFigures=record.mothers.map(sourceFigureCode);
  const startCode=mode === "geoboard" ? record.startCode : null;
  if (mode === "geoboard" && (!Number.isInteger(startCode) || startCode < 1 || startCode > 16)) {
    throw new TypeError("GEOBOARD requires a valid start code");
  }
  return {
    action:"forecast",
    fixtureSource:"api-football",
    fixtureId,
    forecast:{
      calculation_mode:mode,
      tradition:record.tradition,
      algorithm_version:record.algorithmVersion,
      start_code:startCode,
      source_figures:sourceFigures
    }
  };
}

export function buildResultSyncRequest(record) {
  if (!record || typeof record !== "object") throw new TypeError("A saved forecast record is required");
  return {action:"sync-result", fixtureSource:"api-football", fixtureId:apiFootballFixture(record)};
}
