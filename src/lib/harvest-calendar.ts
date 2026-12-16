import { bbox, parseCSV } from "./gis";
import { regionIndex } from "./region-filter";

export const HARVEST_SHEET_ID = "1bwY_CkNt4DSdfZJWI4c69uuX6WVyHgm1cwKXPMMy1TU";
export const HARVEST_SHEET_GID = "82570867";

export const HARVEST_MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;

export type HarvestRecord = {
  district: string;
  commodity: string;
  startMonth: number;
  endMonth: number;
  peakMonth: number | null;
  villages: string;
  notes: string;
};

export type HarvestPin = {
  district: string;
  center: [number, number];
  records: HarvestRecord[];
  month: number;
};

const compact = (value: string) => value.trim().toLocaleLowerCase("id").replace(/[\s_-]+/g, "");
const monthNumber = (value: string | undefined) => {
  const parsed = Number((value ?? "").trim());
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : null;
};

export function normalizeDistrict(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
    .replace(/^(kecamatan|kec\.?)[\s-]*/i, "").replace(/\s+/g, " ").toLocaleLowerCase("id");
}

export function parseHarvestCSV(csv: string): HarvestRecord[] {
  const [header, ...rows] = parseCSV(csv);
  if (!header) return [];
  const headers = header.map(compact);
  const column = (name: string) => headers.indexOf(compact(name));
  const districtIndex = column("Kecamatan");
  const commodityIndex = column("Komoditas");
  const startIndex = column("Bulan_Mulai");
  const endIndex = column("Bulan_Selesai");
  const peakIndex = column("Puncak_Panen");
  const villagesIndex = column("Desa_Sentra");
  const notesIndex = column("Keterangan");
  if ([districtIndex, commodityIndex, startIndex, endIndex].some((index) => index < 0)) return [];

  return rows.flatMap((row) => {
    const district = (row[districtIndex] ?? "").trim();
    const commodity = (row[commodityIndex] ?? "").trim();
    const startMonth = monthNumber(row[startIndex]);
    const endMonth = monthNumber(row[endIndex]);
    if (!district || !commodity || startMonth === null || endMonth === null) return [];
    return [{
      district,
      commodity,
      startMonth,
      endMonth,
      peakMonth: monthNumber(peakIndex < 0 ? undefined : row[peakIndex]),
      villages: (row[villagesIndex] ?? "").trim(),
      notes: (row[notesIndex] ?? "").trim(),
    }];
  });
}

export function isHarvesting(record: HarvestRecord, month: number) {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  return record.startMonth <= record.endMonth
    ? month >= record.startMonth && month <= record.endMonth
    : month >= record.startMonth || month <= record.endMonth;
}

export function districtCenters(geo: unknown): Map<string, [number, number]> {
  const grouped = new Map<string, { district: string; features: any[] }>();
  for (const entry of regionIndex(geo).entries) {
    if (!entry.kecamatan) continue;
    const key = normalizeDistrict(entry.kecamatan);
    const group = grouped.get(key) ?? { district: entry.kecamatan, features: [] };
    group.features.push(entry.feature);
    grouped.set(key, group);
  }

  const centers = new Map<string, [number, number]>();
  for (const [key, group] of grouped) {
    const bounds = bbox({ type: "FeatureCollection", features: group.features });
    if (bounds) centers.set(key, [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2]);
  }
  return centers;
}

export function buildHarvestPins(records: HarvestRecord[], month: number, boundaryGeoJSON: unknown): HarvestPin[] {
  const centers = districtCenters(boundaryGeoJSON);
  const grouped = new Map<string, HarvestPin>();
  for (const record of records) {
    if (!isHarvesting(record, month)) continue;
    const key = normalizeDistrict(record.district);
    const center = centers.get(key);
    if (!center) continue;
    const pin = grouped.get(key) ?? { district: record.district, center, records: [], month };
    pin.records.push(record);
    grouped.set(key, pin);
  }
  return [...grouped.values()].sort((a, b) => a.district.localeCompare(b.district, "id"));
}

export function monthRangeLabel(startMonth: number, endMonth: number) {
  const start = HARVEST_MONTHS[startMonth - 1] ?? "";
  const end = HARVEST_MONTHS[endMonth - 1] ?? "";
  return `${start}–${end}`;
}

/** Small, distinct vector pictograms so similar emoji glyphs do not misidentify fruit. */
export function fruitIconSvg(commodity: string) {
  const name = commodity.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("id");
  let drawing = '<path d="M12 3c-4.8 0-8 3.7-8 8.3 0 4.4 3.6 8.7 8 8.7s8-4.3 8-8.7C20 6.7 16.8 3 12 3Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.3"/><path d="M12 3c1-1.5 2.4-2 4-2" fill="none" stroke="#166534" stroke-width="1.7" stroke-linecap="round"/>';
  if (name.includes("durian")) drawing = '<path d="m12 2 2 3 3-2 1 4 4 1-2 4 2 3-4 1-1 4-4-2-3 2-2-4-4-1 2-4-2-3 4-2 1-4 3 2Z" fill="#65a30d" stroke="#3f6212" stroke-width="1.2"/><path d="M12 6c-3 0-5 2.3-5 5.2S9.2 17 12 17s5-2.9 5-5.8S15 6 12 6Z" fill="#facc15"/><path d="M12 3V1" stroke="#78350f" stroke-width="1.4"/>';
  else if (name.includes("rambutan")) drawing = '<path d="M12 6c-4.5 0-7.5 3.1-7.5 7s3.2 7 7.5 7 7.5-3.1 7.5-7-3-7-7.5-7Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/><path d="m8 7-2-3m5 2-1-4m5 4 1-4m2 6 3-3M5 11l-3-1m16 4 4 1M7 17l-2 3m10-2 2 3" fill="none" stroke="#16a34a" stroke-width="1.6" stroke-linecap="round"/><path d="M9 10c1.5-1 4-1 5 0" fill="none" stroke="#fecaca" stroke-width="1"/>';
  else if (name.includes("salak")) drawing = '<path d="M12 3C8 3 5 7 5 12.2 5 16.4 8.2 20 12 20s7-3.6 7-7.8C19 7 16 3 12 3Z" fill="#92400e" stroke="#451a03" stroke-width="1.2"/><path d="M7 8c2 .2 3 .8 4 2m4-3c-1 1-1.4 2-1.5 3M6 12c2 .2 3 .8 4 2m8-3c-1.6.1-2.6.7-3.5 1.7M8 16c1.2-.3 2.3-.1 3.4.8m2.8-1c1-.7 2-.9 3-.8" fill="none" stroke="#d6a36a" stroke-width="1.1" stroke-linecap="round"/><path d="M12 3c.4-1 1.2-1.5 2-1.8" fill="none" stroke="#15803d" stroke-width="1.4"/>';
  else if (name.includes("mangga")) drawing = '<path d="M15 3c-4.5-.7-9 2.4-9.5 7.5-.5 4.8 2.4 9 6.7 9 4.5 0 7.3-4.1 7-8.6-.2-3.7-1.5-6.8-4.2-7.9Z" fill="#fbbf24" stroke="#b45309" stroke-width="1.2"/><path d="M14 3c1.3-1.7 3.4-2.2 5.4-1.5-.9 2.2-2.8 3.3-5.4 3.1" fill="#22c55e" stroke="#15803d" stroke-width="1"/>';
  else if (name.includes("alpukat")) drawing = '<path d="M12 2c-2.4 0-3.4 2.3-4.3 4.7C6.5 9.8 4 12.2 4 15.1 4 18.4 7.5 21 12 21s8-2.6 8-5.9c0-2.9-2.5-5.3-3.7-8.4C15.4 4.3 14.4 2 12 2Z" fill="#65a30d" stroke="#3f6212" stroke-width="1.2"/><path d="M12 8c-2.8 0-4.7 2.2-4.7 4.8 0 2.5 1.9 4.4 4.7 4.4s4.7-1.9 4.7-4.4C16.7 10.2 14.8 8 12 8Z" fill="#bef264"/><circle cx="12" cy="13" r="2.2" fill="#92400e"/>';
  else if (name.includes("kopi")) drawing = '<path d="M12 2.5c4.2 0 7 3.6 7 9s-2.8 9-7 9-7-3.6-7-9 2.8-9 7-9Z" fill="#92400e" stroke="#451a03" stroke-width="1.2"/><path d="M14.8 4.5c-4.7 3.6-4.7 10.9 0 14.8" fill="none" stroke="#fcd34d" stroke-width="1.5" stroke-linecap="round"/>';
  else if (name.includes("manggis")) drawing = '<circle cx="12" cy="12" r="8" fill="#7e22ce" stroke="#581c87" stroke-width="1.2"/><path d="M12 5 9 2l3 1 3-1-1 3 3 1-4 1-1-2-1 2-4-1 3-1Z" fill="#16a34a"/><path d="M9 12c1.2-1 2.8-1 4 0" fill="none" stroke="#e9d5ff" stroke-width="1"/>';
  else if (name.includes("pepaya")) drawing = '<path d="M12 2.5c4.2 0 7 3.7 7 9.2s-2.8 9.3-7 9.3-7-3.8-7-9.3 2.8-9.2 7-9.2Z" fill="#fb923c" stroke="#c2410c" stroke-width="1.2"/><path d="M10 4v15" stroke="#fed7aa" stroke-width="1.2"/><path d="M12 8.5c1.5 1.1 1.5 2.8 0 3.5-1.5-.7-1.5-2.4 0-3.5Zm0 4.5c1.5 1.1 1.5 2.8 0 3.5-1.5-.7-1.5-2.4 0-3.5Z" fill="#3f3f46"/>';
  else if (name.includes("pisang")) drawing = '<path d="M4 5c1.7 6.8 6.6 11.6 14.6 12.4l1.2-2.8C13 13.8 9.1 9.7 7.4 4.3L4 5Z" fill="#facc15" stroke="#ca8a04" stroke-width="1.3"/><path d="m4 5-1.4-1m16 13.4 1.2 1.5" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/><path d="M10 10c1.4 1.7 3 2.8 5.3 3.6" fill="none" stroke="#fef08a" stroke-width="1.1"/>';
  else if (name.includes("jeruk")) drawing = '<circle cx="12" cy="12" r="8" fill="#fb923c" stroke="#c2410c" stroke-width="1.2"/><path d="M12 5v14M5 12h14M7 7l10 10M17 7 7 17" stroke="#fed7aa" stroke-width=".9"/><path d="M12 4c.5-2 2.1-2.8 4-2.4-.7 2-2.1 2.8-4 2.4Z" fill="#16a34a"/>';
  else if (name.includes("stroberi")) drawing = '<path d="M4 7c2-1.5 4.5-1.5 8 0 3.5-1.5 6-1.5 8 0-.5 5.7-4.3 12-8 14-3.7-2-7.5-8.3-8-14Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/><path d="M12 7c-1-2.5-3-3.2-5-3m5 3c1-2.5 3-3.2 5-3m-5 3V2" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-linecap="round"/><g fill="#fef3c7"><circle cx="8" cy="10" r=".65"/><circle cx="15" cy="10" r=".65"/><circle cx="10" cy="14" r=".65"/><circle cx="14" cy="16" r=".65"/></g>';
  else if (name.includes("jambu")) drawing = '<path d="M7 5c1.5 1.2 2.5 1.2 5 0 2.5 1.2 3.5 1.2 5 0 .4 2.5 2.4 4.6 2.4 7.2 0 4.2-3.2 7.8-7.4 7.8s-7.4-3.6-7.4-7.8C4.6 9.6 6.6 7.5 7 5Z" fill="#fb7185" stroke="#be123c" stroke-width="1.2"/><path d="M12 5c-1.5-2-3.8-2.4-5.5-1.4M12 5c1.5-2 3.8-2.4 5.5-1.4M12 5V2" fill="none" stroke="#15803d" stroke-width="1.5" stroke-linecap="round"/>';
  else if (name.includes("apel")) drawing = '<path d="M12 6c-2-2-7-1-8 4-1.2 5.3 2.5 10 5.5 10 1.1 0 1.5-.5 2.5-.5s1.4.5 2.5.5c3 0 6.7-4.7 5.5-10-1-5-6-6-8-4Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/><path d="M12 6c-.2-2.5 1.1-4.2 3.5-4.7M12.5 4.4c1.5-2 3.5-2.2 5.2-1.3-.5 2.1-2.2 3.1-4.5 2.9" fill="#22c55e" stroke="#15803d" stroke-width="1"/>';
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${drawing}</svg>`;
}