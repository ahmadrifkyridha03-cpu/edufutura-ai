import { DataNilai } from "../types";

// Helper untuk mengklasifikasikan jenis penilaian
export const categorizeJenisPenilaian = (jenis: string): "sumatif" | "uts" | "uas" | "nilai_tambah" => {
  const clean = (jenis || "").toLowerCase().trim();
  if (
    clean.includes("nilai tambah") ||
    clean.includes("nilai_tambah") ||
    clean.includes("poin") ||
    clean.includes("keaktifan") ||
    clean.includes("bonus") ||
    clean.includes("public speaking") ||
    clean.includes("tambahan")
  ) {
    return "nilai_tambah";
  }
  if (clean === "uts" || clean.includes("tengah semester") || clean === "sts") {
    return "uts";
  }
  if (clean === "uas" || clean.includes("akhir semester") || clean === "sas") {
    return "uas";
  }
  return "sumatif";
};

// Hitung Nilai Akhir: (Sumatif 50% + UTS 35% + UAS 15%) + Nilai Tambah (Maks 100)
export const hitungNilaiAkhirSiswa = (
  studentGrades: DataNilai[]
): {
  avgSumatif: number | null;
  valUts: number | null;
  valUas: number | null;
  nilaiTambah: number;
  nilaiMurni: number | null;
  nilaiAkhir: number | null;
  predikat: string;
  keterangan: string;
} => {
  // Ambil nilai sumatif materi
  const sumatifItems = studentGrades.filter(
    (g) => categorizeJenisPenilaian(g.jenis) === "sumatif" && g.nilai !== "" && g.nilai !== undefined && !isNaN(Number(g.nilai))
  );
  const sumatifNums = sumatifItems.map((g) => Number(g.nilai));
  const avgSumatif = sumatifNums.length > 0
    ? Number((sumatifNums.reduce((a, b) => a + b, 0) / sumatifNums.length).toFixed(1))
    : null;

  // Ambil nilai UTS
  const utsItem = studentGrades.find(
    (g) => categorizeJenisPenilaian(g.jenis) === "uts" && g.nilai !== "" && g.nilai !== undefined && !isNaN(Number(g.nilai))
  );
  const valUts = utsItem ? Number(utsItem.nilai) : null;

  // Ambil nilai UAS
  const uasItem = studentGrades.find(
    (g) => categorizeJenisPenilaian(g.jenis) === "uas" && g.nilai !== "" && g.nilai !== undefined && !isNaN(Number(g.nilai))
  );
  const valUas = uasItem ? Number(uasItem.nilai) : null;

  // Ambil seluruh poin Nilai Tambah (Keaktifan, Public Speaking, Tugas Tambahan)
  const tambahItems = studentGrades.filter(
    (g) => categorizeJenisPenilaian(g.jenis) === "nilai_tambah" && g.nilai !== "" && g.nilai !== undefined && !isNaN(Number(g.nilai))
  );
  const nilaiTambah = Number(
    tambahItems.reduce((acc, g) => acc + Number(g.nilai || 0), 0).toFixed(1)
  );

  // Perhitungan Nilai Murni (50% Sumatif, 35% UTS, 15% UAS) & Nilai Akhir (+ Nilai Tambah, maks 100)
  let nilaiMurni: number | null = null;
  let nilaiAkhir: number | null = null;
  if (avgSumatif !== null || valUts !== null || valUas !== null || nilaiTambah > 0) {
    const sPart = (avgSumatif !== null ? avgSumatif : 0) * 0.50;
    const utsPart = (valUts !== null ? valUts : 0) * 0.35;
    const uasPart = (valUas !== null ? valUas : 0) * 0.15;
    nilaiMurni = Number((sPart + utsPart + uasPart).toFixed(1));
    nilaiAkhir = Math.min(100, Number((nilaiMurni + nilaiTambah).toFixed(1)));
  }

  // Tentukan Predikat & Keterangan
  let predikat = "-";
  let keterangan = "Belum Ada Nilai";
  if (nilaiAkhir !== null) {
    if (nilaiAkhir >= 88) {
      predikat = "A";
      keterangan = "Sangat Baik (Tercapai Maksimal)";
    } else if (nilaiAkhir >= 78) {
      predikat = "B";
      keterangan = "Baik (Tercapai)";
    } else if (nilaiAkhir >= 70) {
      predikat = "C";
      keterangan = "Cukup (Perlu Pemantapan)";
    } else {
      predikat = "D";
      keterangan = "Perlu Bimbingan Khusus";
    }
  }

  return {
    avgSumatif,
    valUts,
    valUas,
    nilaiTambah,
    nilaiMurni,
    nilaiAkhir,
    predikat,
    keterangan
  };
};
