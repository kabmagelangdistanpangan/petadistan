import { parseCSV } from "./gis";
import type { RegionFilter } from "./region-filter";

export const ALSINTAN_SHEET_ID = "1bwY_CkNt4DSdfZJWI4c69uuX6WVyHgm1cwKXPMMy1TU";
export const ALSINTAN_SHEET_GID = "803983160";

export type AlsintanRecord = {
  year: string;
  type: string;
  village: string;
  district: string;
  group: string;
  longitude: number;
  latitude: number;
};

const normalizeValue = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("id");
const typeLabel = (value: string) => value.trim() || "Tidak diketahui";

export function alsintanTypes(records: AlsintanRecord[]): string[] {
  const types = new Map<string, string>();
  for (const record of records) {
    const label = typeLabel(record.type);
    const key = normalizeValue(label);
    if (!types.has(key)) types.set(key, label);
  }
  return [...types.values()].sort((a, b) => a.localeCompare(b, "id"));
}

export function filterAlsintanRecords(records: AlsintanRecord[], filter: RegionFilter, hiddenTypes: string[] = []): AlsintanRecord[] {
  const hidden = new Set(hiddenTypes.map(normalizeValue));
  return records.filter((record) =>
    (!filter.kecamatan || normalizeValue(record.district) === normalizeValue(filter.kecamatan))
    && (!filter.desa || normalizeValue(record.village) === normalizeValue(filter.desa))
    && !hidden.has(normalizeValue(typeLabel(record.type))),
  );
}

export function alsintanRegionGeoJSON(records: AlsintanRecord[]) {
  return {
    type: "FeatureCollection",
    features: records.map((record) => ({
      type: "Feature",
      properties: { KECAMATAN: record.district, DESA: record.village },
      geometry: { type: "Point", coordinates: [record.longitude, record.latitude] },
    })),
  };
}

const headerKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function parseCoordinate(value: string | undefined) {
  const parsed = Number((value ?? "").trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function isMagelangCoordinate(longitude: number, latitude: number) {
  // Broad Kabupaten Magelang bounds reject missing and misplaced spreadsheet coordinates.
  return longitude >= 109.5 && longitude <= 111 && latitude >= -8 && latitude <= -7;
}

export function parseAlsintanCSV(csv: string): AlsintanRecord[] {
  const [header, ...rows] = parseCSV(csv);
  if (!header) return [];

  const headers = header.map(headerKey);
  const column = (...names: string[]) => headers.findIndex((key) => names.includes(key));
  const yearIndex = column("tahunanggaran");
  const typeIndex = column("jenisbantuan");
  const villageIndex = column("desa");
  const districtIndex = column("kecamatan");
  const groupIndex = column("namapoktangapoktanupja", "namapoktan", "poktan");
  const longitudeIndex = column("x", "longitude", "bujur");
  const latitudeIndex = column("y", "latitude", "lintang");
  if ([yearIndex, typeIndex, villageIndex, districtIndex, groupIndex, longitudeIndex, latitudeIndex].some((index) => index < 0)) return [];

  return rows.flatMap((row) => {
    const longitude = parseCoordinate(row[longitudeIndex]);
    const latitude = parseCoordinate(row[latitudeIndex]);
    if (longitude === null || latitude === null || !isMagelangCoordinate(longitude, latitude)) return [];
    return [{
      year: (row[yearIndex] ?? "").trim(),
      type: (row[typeIndex] ?? "").trim(),
      village: (row[villageIndex] ?? "").trim(),
      district: (row[districtIndex] ?? "").trim(),
      group: (row[groupIndex] ?? "").trim(),
      longitude,
      latitude,
    }];
  });
}