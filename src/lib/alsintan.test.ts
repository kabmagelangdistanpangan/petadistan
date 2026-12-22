import { describe, expect, it } from "vitest";
import { parseAlsintanCSV } from "./alsintan";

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
});