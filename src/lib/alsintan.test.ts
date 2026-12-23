import { describe, expect, it } from "vitest";
import { alsintanRegionGeoJSON, alsintanTypes, filterAlsintanRecords, parseAlsintanCSV, type AlsintanRecord } from "./alsintan";
import { regionOptions } from "./region-filter";

describe("ALSINTAN sheet parsing", () => {
  it("maps the sheet's X/Y and requested popup fields, including decimal commas", () => {
    const records = parseAlsintanCSV('TAHUN ANGGARAN,SUMBER DANA,KECAMATAN,DESA,DUSUN,NAMA POKTAN/GAPOKTAN/ UPJA,X,Y,NAMA KETUA,JENIS BANTUAN,NO.HP\n2024,APBN,Tegalrejo,Klopo,,Usaha Maju,"110,275775","-7,439836",Mustofa,Pompa Air,08123456789');
    expect(records).toEqual([{
      year: "2024", type: "Pompa Air", village: "Klopo", district: "Tegalrejo", group: "Usaha Maju",
      longitude: 110.275775, latitude: -7.439836,
    }]);
    expect(records[0]).not.toHaveProperty("phone");
  });

  it("omits missing and misplaced coordinates instead of drawing false locations", () => {
    const csv = "TAHUN ANGGARAN,KECAMATAN,DESA,NAMA POKTAN/GAPOKTAN/ UPJA,X,Y,JENIS BANTUAN\n"
      + "2024,Dukun,Sewukan,Ngudi Lestari,, -7.53105,Pompa Air\n"
      + "2024,Salaman,Sidomulyo,Tunas Mulya,19.59833333,-15.722,Hand Sprayer\n"
      + "2024,Grabag,Klegen,Tunggal Jaya,110.296626,-7.400461,Pompa Air";
    expect(parseAlsintanCSV(csv)).toHaveLength(1);
    expect(parseAlsintanCSV(csv)[0]?.group).toBe("Tunggal Jaya");
  });

  it("discovers distinct types from the sheet and filters by type, Kecamatan, and Desa", () => {
    const csv = "TAHUN ANGGARAN,NAMA POKTAN,KECAMATAN,DESA,JENIS BANTUAN,X,Y\n"
      + "2024,Tani Maju,Dukun,Sewukan,Pompa Air,110.3,-7.5\n"
      + "2024,Tani Maju,Dukun,Sewukan,Traktor Roda 2,110.31,-7.51\n"
      + "2024,Tani Makmur,Dukun,Banyudono,Pompa Air,110.32,-7.52\n"
      + "2024,Tani Jaya,Salam,Sewukan,Hand Sprayer,110.33,-7.53";
    const records = parseAlsintanCSV(csv);

    expect(alsintanTypes(records)).toEqual(["Hand Sprayer", "Pompa Air", "Traktor Roda 2"]);
    expect(filterAlsintanRecords(records, { kecamatan: "dukun", desa: "SEWUKAN" }, ["traktor roda 2"]).map((record) => record.type)).toEqual(["Pompa Air"]);
    expect(filterAlsintanRecords(records, { kecamatan: "Dukun", desa: "" }).map((record) => record.village)).toEqual(["Sewukan", "Sewukan", "Banyudono"]);
  });

  it("provides ALSINTAN Kecamatan and dependent Desa options to the shared map filter", () => {
    const records: AlsintanRecord[] = [{
      year: "2024", type: "Traktor", village: "Sewukan", district: "Dukun", group: "Tani Maju", longitude: 110.3, latitude: -7.5,
    }];

    expect(regionOptions([alsintanRegionGeoJSON(records)], "Dukun")).toEqual({ kecamatan: ["Dukun"], desa: ["Sewukan"] });
  });
});