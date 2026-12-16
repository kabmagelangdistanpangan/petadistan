import { describe, expect, it } from "vitest";
import { buildHarvestPins, districtCenters, isHarvesting, parseHarvestCSV } from "./harvest-calendar";

const boundary = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { KECAMATAN: "Candimulyo", DESA: "Giyanti" }, geometry: { type: "Polygon", coordinates: [[[110, -7.5], [110.2, -7.5], [110.2, -7.3], [110, -7.3], [110, -7.5]]] } },
    { type: "Feature", properties: { KECAMATAN: "Candimulyo", DESA: "Trenten" }, geometry: { type: "Polygon", coordinates: [[[110.2, -7.5], [110.4, -7.5], [110.4, -7.3], [110.2, -7.3], [110.2, -7.5]]] } },
    { type: "Feature", properties: { KECAMATAN: "Srumbung", DESA: "Kaliurang" }, geometry: { type: "Polygon", coordinates: [[[110.4, -7.5], [110.6, -7.5], [110.6, -7.3], [110.4, -7.3], [110.4, -7.5]]] } },
  ],
};

describe("harvest calendar", () => {
  it("parses the PANEN_BUAH columns and skips invalid month rows", () => {
    const records = parseHarvestCSV('Kecamatan,Komoditas,Bulan_Mulai,Bulan_Selesai,Puncak_Panen,Desa_Sentra,Keterangan\nCandimulyo,Durian,11,2,1,"Giyanti, Trenten",Panen utama\nGrabag,Alpukat,5,14,7,Cokro,Invalid');
    expect(records).toEqual([{
      district: "Candimulyo", commodity: "Durian", startMonth: 11, endMonth: 2,
      peakMonth: 1, villages: "Giyanti, Trenten", notes: "Panen utama",
    }]);
  });

  it("treats a November-to-February range as crossing the year boundary", () => {
    const durian = parseHarvestCSV('Kecamatan,Komoditas,Bulan_Mulai,Bulan_Selesai,Puncak_Panen\nCandimulyo,Durian,11,2,1')[0];
    expect(durian).toBeDefined();
    expect([11, 12, 1, 2].map((month) => isHarvesting(durian!, month))).toEqual([true, true, true, true]);
    expect(isHarvesting(durian!, 3)).toBe(false);
  });

  it("groups current commodities at the Kecamatan boundary center and omits districts without a matching boundary", () => {
    const records = parseHarvestCSV('Kecamatan,Komoditas,Bulan_Mulai,Bulan_Selesai,Puncak_Panen\nKec. Candimulyo,Durian,11,2,1\nCandimulyo,Rambutan,12,2,1\nGrabag,Alpukat,5,8,7\nSrumbung,Salak,1,12,3');
    const centers = districtCenters(boundary);
    expect(centers.get("candimulyo")).toEqual([110.2, -7.4]);
    const pins = buildHarvestPins(records, 1, boundary);
    expect(pins.map((pin) => [pin.district, pin.records.map((record) => record.commodity)])).toEqual([
      ["Kec. Candimulyo", ["Durian", "Rambutan"]], ["Srumbung", ["Salak"]],
    ]);
  });
});