import { parseCSV } from "./gis";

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