/**
 * Perangkat Ajar Sync Helper
 * Menghubungkan rantai Generator Perangkat Ajar AI -> Modul Ajar AI -> Generator LKPD AI.
 * Menyimpan dan mengekstrak data Bab, CP, TP/ATP, model pembelajaran, dan format template per akun guru.
 */
import type { ModulFormState } from "../types";
import {
  calculateMeetingsFromPattern,
  getDefaultWeeklyPattern,
  inferMenitPerJp,
  parseTotalJpFromWaktu
} from "./rosterHelper";
import {
  buildCanonicalCurriculumPlan,
  checkPerangkatDocsAlignmentWithRme,
  extractCurriculumUnitsFromHtml,
  parseCustomInstructionsBabs
} from "./perangkatCurriculumHelper";

export interface PerangkatBabItem {
  id: string;
  nomor: number;
  kodeTp?: string;
  judulBab: string;
  elemenName?: string;
  ringkasanMateri: string;
  tujuanPembelajaran: string;
  alokasiWaktu: string;
  jumlahPertemuan: string;
  totalJpBab?: number;
  jpPerPertemuan?: number;
  polaJpPerPertemuan?: number[];
  hariPertemuanList?: string[];
  semester: "1" | "2" | "Ganjil" | "Genap";
}

/**
 * Ekstraksi angka JP per minggu dan JP per pertemuan dari input perangkat ajar
 */
function parseJpMetrics(formData: any): {
  jpPerMinggu: number;
  jpPerPertemuan: number;
  jpGanjil: number;
  jpGenap: number;
  pekanGanjil: number;
  pekanGenap: number;
  menitPerJp: number;
  polaRoster?: number[];
  hariRoster?: string[];
} {
  const summary = formData?.rme?.summary;
  const rawPola: number[] | undefined = Array.isArray(summary?.polaJpPerPertemuan)
    ? summary.polaJpPerPertemuan.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
    : undefined;
  const polaRoster = rawPola && rawPola.length > 0 ? rawPola : undefined;
  const hariRoster: string[] | undefined = Array.isArray(summary?.hariPertemuanList)
    ? summary.hariPertemuanList.map((h: any) => String(h || "").trim()).filter(Boolean)
    : undefined;

  const pekanGanjil = Number(summary?.pekanGanjil) > 0 ? Number(summary.pekanGanjil) : 20;
  const pekanGenap = Number(summary?.pekanGenap) > 0 ? Number(summary.pekanGenap) : 18;
  const totalPekan = pekanGanjil + pekanGenap;
  const summaryTotalJp = Number(summary?.totalJp) > 0 ? Number(summary.totalJp) : 0;

  const jpPerMingguFromPola = polaRoster
    ? polaRoster.reduce((acc, n) => acc + n, 0)
    : 0;
  const jpPerMingguSummary = Number(summary?.jpPerMinggu) > 0 ? Number(summary.jpPerMinggu) : 0;
  const jpPerMingguMatch = String(formData?.jpPerMinggu || "").match(/\d+/);
  const jpPerMingguField = jpPerMingguMatch ? parseInt(jpPerMingguMatch[0], 10) : 0;
  const jpPerMingguFromTotal =
    summaryTotalJp > 0 && totalPekan > 0 ? Math.max(1, Math.round(summaryTotalJp / totalPekan)) : 0;
  const jpPerMinggu = jpPerMingguFromPola > 0
    ? jpPerMingguFromPola
    : jpPerMingguSummary > 0
    ? jpPerMingguSummary
    : jpPerMingguField > 0
    ? jpPerMingguField
    : jpPerMingguFromTotal > 0
    ? jpPerMingguFromTotal
    : 3;

  // Standar pertemuan tatap muka: ikuti slot pertama Roster bila aktif, atau pola mingguan alami
  const defaultPattern = getDefaultWeeklyPattern(jpPerMinggu);
  const jpPerPertemuan = polaRoster && polaRoster.length > 0
    ? Math.max(1, Math.round(polaRoster[0]))
    : defaultPattern[0];

  const menitPerJp = inferMenitPerJp(formData?.level);

  const totalJpMatch = String(formData?.totalJp || "").match(/\d+/);
  const totalJpFallback = summaryTotalJp > 0
    ? summaryTotalJp
    : parseInt(totalJpMatch?.[0] || "", 10) || jpPerMinggu * totalPekan;

  const ganjilRatio = totalPekan > 0 ? pekanGanjil / totalPekan : 0.52;
  const hasSummaryGanjil = Number(summary?.jpGanjil) > 0;
  const hasSummaryGenap = Number(summary?.jpGenap) > 0;
  let jpGanjil = hasSummaryGanjil ? Number(summary.jpGanjil) : 0;
  let jpGenap = hasSummaryGenap ? Number(summary.jpGenap) : 0;

  if (hasSummaryGanjil && hasSummaryGenap) {
    // Gunakan distribusi semester eksplisit dari summary RME
  } else if (summaryTotalJp > 0) {
    if (hasSummaryGanjil && jpGanjil < summaryTotalJp) {
      jpGenap = summaryTotalJp - jpGanjil;
    } else if (hasSummaryGenap && jpGenap < summaryTotalJp) {
      jpGanjil = summaryTotalJp - jpGenap;
    } else {
      jpGanjil = Math.round(summaryTotalJp * ganjilRatio);
      jpGenap = Math.max(jpPerPertemuan, summaryTotalJp - jpGanjil);
    }
  } else {
    jpGanjil = hasSummaryGanjil ? jpGanjil : Math.round(totalJpFallback * ganjilRatio);
    jpGenap = hasSummaryGenap ? jpGenap : Math.max(jpPerPertemuan, totalJpFallback - jpGanjil);
  }

  return { jpPerMinggu, jpPerPertemuan, jpGanjil, jpGenap, pekanGanjil, pekanGenap, menitPerJp, polaRoster, hariRoster };
}

/**
 * Sesuaikan alokasiWaktu dan jumlahPertemuan setiap bab secara proporsional
 * terhadap RME (100% intrakurikuler, tanpa potongan P5) dan dokumen Prota/ATP/Prosem
 * tanpa pernah menjumlahkan ganda tabel kalender bulanan atau tabel rekapitulasi.
 */
function syncBabAllocationsWithRme(
  babList: PerangkatBabItem[],
  formData: any,
  generatedDocs?: Record<string, string>,
  options?: { ignoreDocJp?: boolean; docExtractedOverride?: PerangkatBabItem[] }
): PerangkatBabItem[] {
  if (!babList.length) return babList;
  const {
    jpPerMinggu,
    jpPerPertemuan,
    jpGanjil,
    jpGenap,
    pekanGanjil,
    pekanGenap,
    menitPerJp,
    polaRoster,
    hariRoster
  } = parseJpMetrics(formData);

  // Ekstrak JP presisi per materi dari tabel kurikulum (kecuali saat dokumen cache usang terhadap RME aktif)
  const docExtracted = options?.ignoreDocJp
    ? []
    : options?.docExtractedOverride ?? extractBabFromGeneratedDocs(generatedDocs);
  const docJpByKey = new Map<string, number>();
  for (const item of docExtracted) {
    if (item.totalJpBab && item.totalJpBab > 0) {
      const k = normalizeTopicKey(item.judulBab);
      if (k) docJpByKey.set(k, item.totalJpBab);
    }
  }

  const sem1Indices: number[] = [];
  const sem2Indices: number[] = [];
  babList.forEach((b, idx) => {
    const isSem2 = b.semester === "2" || String(b.semester).toLowerCase() === "genap";
    if (isSem2) sem2Indices.push(idx);
    else sem1Indices.push(idx);
  });

  const weeklyPattern = polaRoster && polaRoster.length > 0 ? polaRoster : getDefaultWeeklyPattern(jpPerMinggu);
  const isVariableWeekly = weeklyPattern.length > 1 && !weeklyPattern.every((v) => v === weeklyPattern[0]);
  const patternForCalc = polaRoster && polaRoster.length > 0 ? polaRoster : isVariableWeekly ? weeklyPattern : undefined;

  // Distribusikan JP semester secara merata mengikuti pola Roster / pola mingguan alami (dijamin sum === totalSemJp)
  const distributeSemesterJp = (totalSemJp: number, pekanSem: number, count: number): number[] => {
    if (count <= 0) return [];
    const sumCycle = Math.max(1, weeklyPattern.reduce((a, b) => a + b, 0));
    const exactMeetings =
      totalSemJp === pekanSem * sumCycle
        ? Math.max(count, pekanSem * weeklyPattern.length)
        : Math.max(count, Math.round((totalSemJp / sumCycle) * weeklyPattern.length));
    const baseMeetings = Math.floor(exactMeetings / count);
    const remainder = exactMeetings - baseMeetings * count;
    let cursor = 0;
    const allocs = Array.from({ length: count }, (_, i) => {
      const meetings = Math.max(1, baseMeetings + (i < remainder ? 1 : 0));
      let sumJp = 0;
      for (let k = 0; k < meetings; k++) {
        sumJp += weeklyPattern[cursor % weeklyPattern.length];
        cursor += 1;
      }
      return sumJp;
    });

    // Serap selisih kecil bila totalSemJp bukan kelipatan persis sumCycle agar total tetap tepat = totalSemJp
    let diff = Math.round(totalSemJp) - allocs.reduce((a, b) => a + b, 0);
    let guard = 0;
    while (diff !== 0 && guard < 100) {
      const pos = (count - 1 - (guard % count) + count) % count;
      if (diff > 0) {
        allocs[pos] += 1;
        diff -= 1;
      } else if (allocs[pos] > 2) {
        allocs[pos] -= 1;
        diff += 1;
      }
      guard += 1;
    }

    return allocs;
  };

  // Pisahkan bab yang sudah memiliki JP eksplisit/dokumen selaras vs bab terbuka agar distribusi sisa JP semester tepat = RME
  const resolvedExplicitJpByIdx = babList.map((bab, idx) => {
    if (bab.totalJpBab && bab.totalJpBab > 0) return Math.round(bab.totalJpBab);
    const babKey = normalizeTopicKey(bab.judulBab);
    const matchedDocJp =
      (babKey ? docJpByKey.get(babKey) : undefined) ||
      (docExtracted.length === babList.length && docExtracted[idx]?.totalJpBab
        ? docExtracted[idx].totalJpBab
        : undefined);
    return matchedDocJp && matchedDocJp > 0 ? Math.round(matchedDocJp) : 0;
  });

  const allocateOpenForSemester = (indices: number[], totalSemJp: number, pekanSem: number): Map<number, number> => {
    const allocMap = new Map<number, number>();
    const openIndices: number[] = [];
    let fixedSum = 0;
    for (const idx of indices) {
      const fixed = resolvedExplicitJpByIdx[idx];
      if (fixed > 0) {
        fixedSum += fixed;
      } else {
        openIndices.push(idx);
      }
    }
    if (openIndices.length === 0) return allocMap;
    const remainingSemJp =
      fixedSum > 0
        ? Math.max(openIndices.length * jpPerPertemuan, totalSemJp - fixedSum)
        : totalSemJp;
    const allocs = distributeSemesterJp(remainingSemJp, fixedSum > 0 ? 0 : pekanSem, openIndices.length);
    openIndices.forEach((idx, pos) => allocMap.set(idx, allocs[pos]));
    return allocMap;
  };

  const sem1OpenAlloc = allocateOpenForSemester(sem1Indices, jpGanjil, pekanGanjil);
  const sem2OpenAlloc = allocateOpenForSemester(sem2Indices, jpGenap, pekanGenap);

  let s1SlotCursor = 0;
  let s2SlotCursor = 0;

  return babList.map((bab, idx) => {
    const isSem2 = bab.semester === "2" || String(bab.semester).toLowerCase() === "genap";
    const fallbackJp = isSem2 ? sem2OpenAlloc.get(idx) : sem1OpenAlloc.get(idx);
    const rawJp = resolvedExplicitJpByIdx[idx] > 0 ? resolvedExplicitJpByIdx[idx] : fallbackJp;
    const totalJpBab = Math.max(1, Math.round(rawJp || jpPerPertemuan * 2));

    const startSlot = isSem2 ? s2SlotCursor : s1SlotCursor;
    const alloc = calculateMeetingsFromPattern(
      totalJpBab,
      patternForCalc,
      hariRoster,
      menitPerJp,
      jpPerPertemuan,
      startSlot
    );
    if (isSem2) s2SlotCursor = alloc.nextSlotIndex;
    else s1SlotCursor = alloc.nextSlotIndex;

    const isNonUniformBab = alloc.polaBab.some((v) => v !== alloc.polaBab[0]);

    return {
      ...bab,
      totalJpBab,
      jpPerPertemuan: alloc.jpPertemuanUtama,
      polaJpPerPertemuan:
        (polaRoster && polaRoster.length > 0) || isNonUniformBab ? alloc.polaBab : undefined,
      hariPertemuanList: alloc.hariBab.length > 0 ? alloc.hariBab : undefined,
      alokasiWaktu: alloc.alokasiWaktu,
      jumlahPertemuan: String(alloc.jumlahPertemuan),
    };
  });
}

export interface PerangkatAjarSyncData {
  mataPelajaran: string;
  singkatanMapel?: string;
  fase: string;
  kelas: string;
  jenjang: string;
  tahunAjaran: string;
  namaSekolah: string;
  namaGuru: string;
  nipGuru: string;
  namaKepsek: string;
  nipKepsek: string;
  tempatTtd: string;
  tanggalTtd: string;
  cpRasional?: string;
  daftarBab: PerangkatBabItem[];
  selectedBabId?: string;
  isManualBab?: boolean;
  activeTopik?: string;
  activeTujuan?: string;
  activeWaktu?: string;
  activeJumlahPertemuan?: string;
  activeJpPerPertemuan?: number;
  polaJpPerPertemuan?: number[];
  hariPertemuanList?: string[];
  weeklyPolaRoster?: number[];
  weeklyHariRoster?: string[];
  rosterRingkasan?: string;
  pertemuanPerMinggu?: number;
  rmeTotalJp?: number;
  rmeJpPerMinggu?: number;
  docsAlignedWithRme?: boolean;
  activeSemester?: string;
  model?: string;
  programKhas?: string;
  formatOutput?: ModulFormState["formatOutput"];
  templateCategory?: "bawaan" | "sekolah";
  docNumberIso?: string;
  alamatSekolah?: string;
  pemerintah?: string;
  __source?: "perangkat_ai" | "modul_ajar" | "lkpd_ai";
  terakhirDisinkronkan: string;
}

const STORAGE_KEY = "edufutura_perangkat_ajar_sync";
const ACTIVE_UID_KEY = "edadmin_active_uid";
const memorySyncStore = new Map<string, string>();

function readStorageItem(key: string): string | null {
  try {
    if (typeof localStorage !== "undefined") {
      return localStorage.getItem(key);
    }
  } catch {}
  return memorySyncStore.get(key) ?? null;
}

function writeStorageItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
      return;
    }
  } catch {}
  memorySyncStore.set(key, value);
}

/**
 * Menentukan kunci localStorage yang terisolasi per akun guru aktif (`edadmin_active_uid`).
 */
export function getPerangkatSyncStorageKey(): string {
  const uid = (readStorageItem(ACTIVE_UID_KEY) || "").trim();
  return uid ? `${STORAGE_KEY}_${uid}` : STORAGE_KEY;
}

/**
 * Mendapatkan daftar bab default cerdas sesuai mata pelajaran jika belum ada data generasi
 */
export function getDefaultBabList(subject: string = "Matematika", level: string = "Fase D / Kelas VIII"): PerangkatBabItem[] {
  const menit = inferMenitPerJp(level);
  const w4 = `4 JP (2 Pertemuan × 2 JP @ ${menit} Menit)`;
  const w6 = `6 JP (3 Pertemuan × 2 JP @ ${menit} Menit)`;
  const s = (subject || "").toLowerCase();

  // 1. Matematika
  if (s.includes("matematika") || s.includes("mtk")) {
    return [
      {
        id: "bab-1",
        nomor: 1,
        judulBab: "Bab 1: Bilangan Bulat, Rasional, dan Operasi Hitung",
        elemenName: "Bilangan",
        ringkasanMateri: "Membaca, menulis, membandingkan bilangan bulat & rasional, serta operasi aritmetika kontekstual.",
        tujuanPembelajaran: "1. Peserta didik mampu membaca, menulis, dan membandingkan bilangan bulat serta rasional secara mandiri.\n2. Peserta didik mampu menyelesaikan masalah kontekstual menggunakan operasi hitung campuran bilangan bulat dan rasional dengan nalar kritis.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "1"
      },
      {
        id: "bab-2",
        nomor: 2,
        judulBab: "Bab 2: Aljabar dan Sistem Persamaan Linier",
        elemenName: "Aljabar",
        ringkasanMateri: "Penyederhanaan bentuk aljabar, persamaan linier satu & dua variabel, serta pemodelan matematika.",
        tujuanPembelajaran: "1. Peserta didik mampu menyatakan situasi konkret ke dalam bentuk aljabar dan menggunakan sifat-sifat operasi untuk menghasilkan bentuk ekuivalen.\n2. Peserta didik mampu memodelkan dan menyelesaikan sistem persamaan linier dalam kehidupan sehari-hari.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "1"
      },
      {
        id: "bab-3",
        nomor: 3,
        judulBab: "Bab 3: Teorema Pythagoras dan Transformasi Geometri",
        elemenName: "Geometri",
        ringkasanMateri: "Konsep segitiga siku-siku, pembuktian Pythagoras, refleksi, translasi, rotasi, dan dilatasi.",
        tujuanPembelajaran: "1. Peserta didik mampu membuktikan dan menerapkan teorema Pythagoras untuk menyelesaikan masalah jarak dan bangun datar.\n2. Peserta didik mampu melakukan transformasi geometri (refleksi, translasi, rotasi) pada bidang koordinat Kartesius.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      },
      {
        id: "bab-4",
        nomor: 4,
        judulBab: "Bab 4: Analisis Data, Peluang, dan Statistika Dasar",
        elemenName: "Analisis Data & Peluang",
        ringkasanMateri: "Pengumpulan data, penyajian diagram, mean/median/modus, serta estimasi peluang empiris.",
        tujuanPembelajaran: "1. Peserta didik mampu merumuskan pertanyaan, mengumpulkan, menyajikan, dan menginterpretasikan data dalam diagram batang dan lingkaran.\n2. Peserta didik mampu menentukan dan memprediksi nilai peluang empiris serta teoretis suatu kejadian.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "2"
      }
    ];
  }

  // 2. Informatika
  if (s.includes("informatika") || s.includes("komputer") || s.includes("tik")) {
    return [
      {
        id: "bab-1",
        nomor: 1,
        judulBab: "Bab 1: Berpikir Komputasional dan Algoritma Dasar",
        elemenName: "Berpikir Komputasional (BK)",
        ringkasanMateri: "Dekomposisi, pengenalan pola, abstraksi, flowchart, dan perancangan pseudocode sistematis.",
        tujuanPembelajaran: "1. Peserta didik mampu menerapkan 4 pilar berpikir komputasional (dekomposisi, abstraksi, pengenalan pola, dan algoritma) untuk menyelesaikan masalah logis.\n2. Peserta didik mampu merancang flowchart dan pseudocode untuk memecahkan persoalan komputasi sehari-hari.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "1"
      },
      {
        id: "bab-2",
        nomor: 2,
        judulBab: "Bab 2: Teknologi Informasi dan Komunikasi (TIK) Terapan",
        elemenName: "Teknologi Informasi & Komunikasi (TIK)",
        ringkasanMateri: "Integrasi aplikasi perkantoran, manajemen file awan, kolaborasi daring, dan etika komunikasi digital.",
        tujuanPembelajaran: "1. Peserta didik mampu memanfaatkan aplikasi pengolah kata, angka, dan presentasi terintegrasi untuk menyusun dokumen karya ilmiah.\n2. Peserta didik mampu mengelola berkas digital secara aman dan berkolaborasi dalam tim di cloud storage.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "1"
      },
      {
        id: "bab-3",
        nomor: 3,
        judulBab: "Bab 3: Sistem Komputer dan Jaringan Internet",
        elemenName: "Sistem Komputer & Jaringan (SK/JKI)",
        ringkasanMateri: "Arsitektur perangkat keras/lunak, mekanisme komunikasi data, protokol internet, dan keamanan siber dasar.",
        tujuanPembelajaran: "1. Peserta didik mampu mengidentifikasi komponen perangkat keras dan mekanisme interaksi sistem komputer.\n2. Peserta didik mampu memahami cara kerja jaringan komputer lokal dan internet serta mempraktikkan keamanan data pribadi.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      },
      {
        id: "bab-4",
        nomor: 4,
        judulBab: "Bab 4: Algoritma Pemrograman Blok dan Dampak Sosial Informatika",
        elemenName: "Algoritma Pemrograman & DSI",
        ringkasanMateri: "Coding visual (Scratch/Blockly), logika percabangan/perulangan, etika digital, dan jejak digital.",
        tujuanPembelajaran: "1. Peserta didik mampu membuat program visual interaktif sederhana dengan memanfaatkan variabel, perulangan, dan percabangan.\n2. Peserta didik mampu mengevaluasi dampak positif dan negatif teknologi digital serta menjaga etika di ruang siber.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      }
    ];
  }

  // 3. Bahasa Indonesia
  if (s.includes("indonesia")) {
    return [
      {
        id: "bab-1",
        nomor: 1,
        judulBab: "Bab 1: Menjelajah Nusantara Melalui Teks Deskripsi",
        elemenName: "Menyimak & Membaca",
        ringkasanMateri: "Struktur teks deskripsi, majas personifikasi, serapan kata, dan penyusunan deskripsi objek nyata.",
        tujuanPembelajaran: "1. Peserta didik mampu menganalisis gagasan pokok dan rincian informasi dalam teks deskripsi secara kritis.\n2. Peserta didik mampu memproduksi teks deskripsi tertulis dan lisan tentang keindahan alam atau budaya lokal.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "1"
      },
      {
        id: "bab-2",
        nomor: 2,
        judulBab: "Bab 2: Berkelana di Alam Imajinasi Lewat Cerita Fantasi",
        elemenName: "Menulis & Membaca",
        ringkasanMateri: "Ciri kebahasaan fantasi, alur cerita, penokohan, dan penulisan cerita narasi imajinatif.",
        tujuanPembelajaran: "1. Peserta didik mampu mengidentifikasi unsur intrinsik dan pesan moral dalam teks cerita fantasi.\n2. Peserta didik mampu mengkreasi cerita fantasi orisinal yang memuat nilai-nilai luhur kemanusiaan.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "1"
      },
      {
        id: "bab-3",
        nomor: 3,
        judulBab: "Bab 3: Menyampaikan Ide Positif Melalui Teks Prosedur",
        elemenName: "Membaca & Mempresentasikan",
        ringkasanMateri: "Kaidah teks prosedur, kalimat imperatif, langkah terurut, dan pembuatan panduan kreatif.",
        tujuanPembelajaran: "1. Peserta didik mampu menelaah struktur dan kaidah kebahasaan teks prosedur secara teliti.\n2. Peserta didik mampu merancang dan menyajikan teks prosedur kreatif dalam bentuk panduan visual atau video.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "2"
      },
      {
        id: "bab-4",
        nomor: 4,
        judulBab: "Bab 4: Membuka Gerbang Fakta Melalui Teks Berita dan Eksplanasi",
        elemenName: "Menyimak & Menulis",
        ringkasanMateri: "Unsur 5W+1H, fakta vs opini, etika jurnalistik remaja, dan investigasi fenomena sosial.",
        tujuanPembelajaran: "1. Peserta didik mampu membedakan fakta dan opini serta menganalisis akurasi informasi dalam teks berita.\n2. Peserta didik mampu menyusun teks berita dan eksplanasi singkat mengenai fenomena lingkungan sekitar.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      }
    ];
  }

  // 4. IPA (Ilmu Pengetahuan Alam)
  if (s.includes("ipa") || s.includes("sains") || s.includes("biologi") || s.includes("fisika")) {
    return [
      {
        id: "bab-1",
        nomor: 1,
        judulBab: "Bab 1: Hakikat Sains, Pengukuran, dan Metode Ilmiah",
        elemenName: "Pemahaman IPA & Keterampilan Proses",
        ringkasanMateri: "Pengukuran besaran fisika, keselamatan kerja lab, perumusan hipotesis, dan eksperimen ilmiah.",
        tujuanPembelajaran: "1. Peserta didik mampu merancang penyelidikan ilmiah untuk memecahkan masalah kontekstual dengan metode ilmiah.\n2. Peserta didik mampu melakukan pengukuran besaran turunan dengan alat ukur presisi secara teliti.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "1"
      },
      {
        id: "bab-2",
        nomor: 2,
        judulBab: "Bab 2: Zat, Wujud, dan Perubahan Fisika & Kimia",
        elemenName: "Zat dan Perubahannya",
        ringkasanMateri: "Model partikel zat, kerapatan (massa jenis), perubahan wujud, serta pemisahan campuran.",
        tujuanPembelajaran: "1. Peserta didik mampu menjelaskan model partikel zat padat, cair, dan gas serta fenomena perubahan wujud zat.\n2. Peserta didik mampu menganalisis konsep massa jenis untuk menjelaskan fenomena benda terapung dan tenggelam.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "1"
      },
      {
        id: "bab-3",
        nomor: 3,
        judulBab: "Bab 3: Suhu, Kalor, dan Mekanisme Perpindahan Energi",
        elemenName: "Energi dan Perubahannya",
        ringkasanMateri: "Konversi skala termometer, asas Black, konduksi, konveksi, radiasi, serta isolasi termal ramah lingkungan.",
        tujuanPembelajaran: "1. Peserta didik mampu membedakan konsep suhu dan kalor serta menganalisis pengaruh kalor terhadap perubahan wujud zat.\n2. Peserta didik mampu merancang purwarupa isolator panas sederhana untuk melestarikan energi.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      },
      {
        id: "bab-4",
        nomor: 4,
        judulBab: "Bab 4: Ekosistem, Rantai Makanan, dan Konservasi Keanekaragaman Hayati",
        elemenName: "Makhluk Hidup dan Lingkungannya",
        ringkasanMateri: "Interaksi antar-komponen ekosistem, jaring-jaring makanan, pencemaran lingkungan, dan upaya konservasi.",
        tujuanPembelajaran: "1. Peserta didik mampu menganalisis interaksi biotik dan abiotik dalam ekosistem lokal.\n2. Peserta didik mampu mengajukan gagasan solutif terhadap permasalahan pencemaran lingkungan di sekitar sekolah.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      }
    ];
  }

  // 5. Bahasa Inggris
  if (s.includes("inggris") || s.includes("english")) {
    return [
      {
        id: "bab-1",
        nomor: 1,
        judulBab: "Chapter 1: About Me and People Around Us (Descriptive Text)",
        elemenName: "Listening and Speaking",
        ringkasanMateri: "Self-introduction, greetings, family descriptions, personality adjectives, and simple present tense.",
        tujuanPembelajaran: "1. Students are able to interactively introduce themselves and describe personalities using appropriate expressions.\n2. Students are able to produce short descriptive spoken and written paragraphs about their role models.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "1"
      },
      {
        id: "bab-2",
        nomor: 2,
        judulBab: "Chapter 2: Daily Routines and Time Management",
        elemenName: "Reading and Viewing",
        ringkasanMateri: "Adverbs of frequency, telling the time, daily habits, and healthy lifestyle routines.",
        tujuanPembelajaran: "1. Students are able to comprehend and organize information regarding daily schedules and habits.\n2. Students are able to write a personal weekly planner using correct adverbs of frequency.",
        alokasiWaktu: w4,
        totalJpBab: 4,
        jpPerPertemuan: 2,
        jumlahPertemuan: "2",
        semester: "1"
      },
      {
        id: "bab-3",
        nomor: 3,
        judulBab: "Chapter 3: Delicious Recipes and Procedures (Procedure Text)",
        elemenName: "Writing and Presenting",
        ringkasanMateri: "Imperative sentences, action verbs, cooking connectors (first, then, finally), and traditional culinary steps.",
        tujuanPembelajaran: "1. Students are able to identify generic structure and linguistic features of procedure texts.\n2. Students are able to create and present a step-by-step visual tutorial of local traditional cuisine.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      },
      {
        id: "bab-4",
        nomor: 4,
        judulBab: "Chapter 4: Memorable Journeys and Past Experiences (Recount Text)",
        elemenName: "Listening and Writing",
        ringkasanMateri: "Past tense, chronological connectors, travel journals, and personal reflection.",
        tujuanPembelajaran: "1. Students are able to recount past events chronologically with correct past tense forms.\n2. Students are able to compose an engaging personal diary entry about their school trip experience.",
        alokasiWaktu: w6,
        totalJpBab: 6,
        jpPerPertemuan: 2,
        jumlahPertemuan: "3",
        semester: "2"
      }
    ];
  }

  // 6. Default umum untuk Mapel Lain (IPS, PAI, PJOK, Seni, dll)
  return [
    {
      id: "bab-1",
      nomor: 1,
      judulBab: `Bab 1: Konsep Fundamental & Karakteristik Esensial ${subject}`,
      elemenName: "Elemen 1",
      ringkasanMateri: `Pengenalan dasar, pemetaan konsep materi pokok, dan observasi fenomena faktual dalam bidang ${subject}.`,
      tujuanPembelajaran: `1. Peserta didik mampu menganalisis konsep dasar dan definisi kontekstual materi ${subject} secara komprehensif.\n2. Peserta didik mampu menghubungkan konsep dasar dengan fenomena nyata dalam kehidupan sehari-hari dengan nalar kritis.`,
      alokasiWaktu: w4,
      totalJpBab: 4,
      jpPerPertemuan: 2,
      jumlahPertemuan: "2",
      semester: "1"
    },
    {
      id: "bab-2",
      nomor: 2,
      judulBab: `Bab 2: Analisis Masalah, Investigasi, dan Metode Ilmiah ${subject}`,
      elemenName: "Elemen 2",
      ringkasanMateri: `Identifikasi masalah kontekstual, pengumpulan data terstruktur, diskusi kolaboratif, dan pembuktian hipotesis.`,
      tujuanPembelajaran: `1. Peserta didik mampu merumuskan hipotesis dan melakukan investigasi ilmiah terbimbing dalam topik ${subject}.\n2. Peserta didik mampu mengolah data hasil eksplorasi serta menyajikan argumen berbasis bukti.`,
      alokasiWaktu: w6,
      totalJpBab: 6,
      jpPerPertemuan: 2,
      jumlahPertemuan: "3",
      semester: "1"
    },
    {
      id: "bab-3",
      nomor: 3,
      judulBab: `Bab 3: Pendalaman Konsep Lanjutan dan Studi Kasus Interdisipliner`,
      elemenName: "Elemen 3",
      ringkasanMateri: `Penerapan konsep pada tingkat lanjutan, perbandingan studi kasus nyata, dan integrasi kearifan lokal.`,
      tujuanPembelajaran: `1. Peserta didik mampu mengevaluasi berbagai alternatif solusi atas permasalahan kompleks dalam ${subject}.\n2. Peserta didik mampu mengintegrasikan nilai etika, kepedulian lingkungan, dan kolaborasi dalam pemecahan masalah.`,
      alokasiWaktu: w6,
      totalJpBab: 6,
      jpPerPertemuan: 2,
      jumlahPertemuan: "3",
      semester: "2"
    },
    {
      id: "bab-4",
      nomor: 4,
      judulBab: `Bab 4: Aksi Nyata, Kreasi Produk, dan Refleksi Akhir Bab`,
      elemenName: "Elemen 4",
      ringkasanMateri: `Pembuatan proyek atau karya terapan nyata, gelar karya siswa, dan asesmen sumatif komprehensif.`,
      tujuanPembelajaran: `1. Peserta didik mampu mengkreasi produk, karya inovatif, atau laporan proyek sebagai wujud pemahaman konsep yang bermakna.\n2. Peserta didik mampu mempresentasikan karya dan melakukan refleksi metakognitif terhadap proses belajarnya.`,
      alokasiWaktu: w4,
      totalJpBab: 4,
      jpPerPertemuan: 2,
      jumlahPertemuan: "2",
      semester: "2"
    }
  ];
}

function normalizeTopicKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/^(?:bab|chapter|materi(?:\s+pokok)?|elemen)\s*\d*\s*[:.\-—]*\s*/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Ekstraksi daftar Bab / Materi Pokok & Tujuan Pembelajaran dari tabel HTML dokumen
 * Prota / ATP / Prosem / TP secara sadar-kolom (melewati tabel kalender RME & Rekapitulasi).
 */
export function extractBabFromGeneratedDocs(generatedDocs?: Record<string, string>): PerangkatBabItem[] {
  if (!generatedDocs) return [];
  const docCandidates = [
    generatedDocs.prota,
    generatedDocs.atp,
    generatedDocs.prosem,
    generatedDocs.tp
  ].filter((html): html is string => Boolean(html && html.includes("<table")));

  for (const sourceHtml of docCandidates) {
    const extractedUnits = extractCurriculumUnitsFromHtml(sourceHtml);
    if (extractedUnits.length === 0) continue;

    // Gabungkan hanya baris dengan Materi Pokok yang identik (JANGAN menggabungkan seluruh Elemen menjadi 1 bab raksasa!)
    const groups: Array<{
      key: string;
      kodeTp: string;
      cleanTitle: string;
      elemenName: string;
      tps: string[];
      totalJp: number;
      sem: "1" | "2" | null;
    }> = [];
    const groupIndexByKey = new Map<string, number>();

    for (const u of extractedUnits) {
      const cleanTitle = (u.materiPokok || "").trim();
      const hasUnitSignals = Boolean(u.kodeTp || u.jp > 0 || (u.tujuanPembelajaran || "").length >= 10);
      if (!cleanTitle || (cleanTitle.length < 3 && !hasUnitSignals)) continue;

      const key = normalizeTopicKey(cleanTitle) || cleanTitle.toLowerCase();
      let gIdx = groupIndexByKey.get(key);
      if (gIdx === undefined) {
        if (groups.length >= 30) continue;
        gIdx = groups.length;
        groupIndexByKey.set(key, gIdx);
        groups.push({
          key,
          kodeTp: u.kodeTp || "",
          cleanTitle,
          elemenName: u.elemenName || cleanTitle,
          tps: [],
          totalJp: 0,
          sem: u.semester
        });
      }

      const target = groups[gIdx];
      if (!target.sem && u.semester) target.sem = u.semester;
      if (!target.kodeTp && u.kodeTp) target.kodeTp = u.kodeTp;
      if (u.jp > 0) target.totalJp += u.jp;
      if (u.tujuanPembelajaran) {
        const normalizedTp = u.tujuanPembelajaran.replace(/^\d+[\.\)]\s*/, "").replace(/\s+/g, " ").trim();
        if (normalizedTp.length >= 15 && !target.tps.includes(normalizedTp)) {
          target.tps.push(normalizedTp);
        }
      }
    }

    if (groups.length >= 1) {
      return groups.map((g, idx) => {
        const babNomor = idx + 1;
        const sem: "1" | "2" = g.sem || (babNomor <= Math.ceil(groups.length / 2) ? "1" : "2");
        const tpText =
          g.tps.length > 0
            ? g.tps.map((tp, i) => `${i + 1}. ${tp}`).join("\n")
            : `1. Peserta didik mampu memahami dan menguasai konsep esensial ${g.cleanTitle} secara mendalam (Deep Learning Mindful).\n2. Peserta didik mampu mengaplikasikan konsep ${g.cleanTitle} dalam pemecahan masalah kontekstual serta menyajikan hasil kerja melalui praktik Public Speaking.`;

        return {
          id: `bab-${babNomor}`,
          nomor: babNomor,
          kodeTp: g.kodeTp || undefined,
          judulBab: `Bab ${babNomor}: ${g.cleanTitle}`,
          elemenName: g.elemenName,
          ringkasanMateri: g.tps[0] ? g.tps[0].slice(0, 180) : `Materi pembelajaran ${g.cleanTitle} sesuai Prota/ATP perangkat ajar.`,
          tujuanPembelajaran: tpText,
          alokasiWaktu: g.totalJp > 0 ? `${g.totalJp} JP` : "6 JP",
          totalJpBab: g.totalJp > 0 ? g.totalJp : undefined,
          jumlahPertemuan: "2",
          semester: sem
        };
      });
    }
  }

  return [];
}

function selectBestDocExtractedBabs(
  generatedDocs: Record<string, string> | undefined,
  staleDocSet: Set<string>
): { babs: PerangkatBabItem[]; isStaleJp: boolean; sourceDoc?: string } {
  if (!generatedDocs) return { babs: [], isStaleJp: false };
  const order = ["prota", "atp", "prosem", "tp"] as const;
  let firstFallback: { babs: PerangkatBabItem[]; sourceDoc: string } | null = null;

  for (const docType of order) {
    const html = generatedDocs[docType];
    if (!html || !html.includes("<table")) continue;
    const babs = extractBabFromGeneratedDocs({ [docType]: html });
    if (babs.length === 0) continue;
    if (!firstFallback) {
      firstFallback = { babs, sourceDoc: docType };
    }
    if (!staleDocSet.has(docType)) {
      return { babs, isStaleJp: false, sourceDoc: docType };
    }
  }

  if (firstFallback) {
    return {
      babs: firstFallback.babs,
      isStaleJp: staleDocSet.has(firstFallback.sourceDoc),
      sourceDoc: firstFallback.sourceDoc
    };
  }
  return { babs: [], isStaleJp: false };
}

/**
 * Ekstraksi daftar bab secara cerdas dari data form dan dokumen yang digenerate oleh AI.
 * Mendeteksi ketidakselarasan JP dokumen cache lama terhadap RME/Roster aktif agar alokasi bab
 * tidak pernah tercemar oleh dokumen usang.
 */
export function extractSyncDataFromPerangkat(
  formData: any,
  generatedDocs?: Record<string, string>,
  options?: { staleDocTypes?: string[] }
): PerangkatAjarSyncData {
  const previousSync = getPerangkatSyncData();
  const subject = formData?.subject || "Matematika";
  const singkatanMapel = formData?.singkatanMapel || "MTK";
  const level = formData?.level || "Fase D / Kelas VIII";
  const year = formData?.year || "2026/2027";
  const school = formData?.school || "SMP Islam Athirah Baruga Antang";
  const teacher = formData?.teacher || "Ahmad Rifky Ridha, M.Pd.";
  const nipTeacher = formData?.nipTeacher || "-";
  const principal = formData?.principal || "Dr. Suriana, S.Pd., M.Pd.";
  const nipPrincipal = formData?.nipPrincipal || "-";
  const cityDate = formData?.cityDate || "Makassar, 14 Juli 2026";
  const cpRasional = formData?.cpRasional || "";

  // Ekstrak jenjang, fase, dan kelas dari level string (misal: "Fase D / Kelas VIII")
  let fase = "Fase D (Kelas 7-9)";
  let kelas = "VII";
  let jenjang = "SMP";

  if (level.includes("Fase A")) { fase = "Fase A (Kelas 1-2)"; jenjang = "SD"; }
  else if (level.includes("Fase B")) { fase = "Fase B (Kelas 3-4)"; jenjang = "SD"; }
  else if (level.includes("Fase C")) { fase = "Fase C (Kelas 5-6)"; jenjang = "SD"; }
  else if (level.includes("Fase D")) { fase = "Fase D (Kelas 7-9)"; jenjang = "SMP"; }
  else if (level.includes("Fase E")) { fase = "Fase E (Kelas 10)"; jenjang = "SMA"; }
  else if (level.includes("Fase F")) { fase = "Fase F (Kelas 11-12)"; jenjang = "SMA"; }

  const matchKelas = level.match(/Kelas\s+([A-Za-z0-9]+)/i);
  if (matchKelas && matchKelas[1]) {
    kelas = matchKelas[1].toUpperCase();
  } else if (level.includes("VIII")) {
    kelas = "VIII";
  } else if (level.includes("IX")) {
    kelas = "IX";
  } else if (level.includes("X")) {
    kelas = "X";
  } else if (level.includes("XI")) {
    kelas = "XI";
  } else if (level.includes("XII")) {
    kelas = "XII";
  }

  let daftarBab: PerangkatBabItem[] = [];
  const rmeAlignment = checkPerangkatDocsAlignmentWithRme(generatedDocs, formData);
  const staleDocSet = new Set<string>([
    ...rmeAlignment.staleDocs.map((d) => d.docType),
    ...(options?.staleDocTypes || [])
  ]);
  const selectedDocExtraction = selectBestDocExtractedBabs(generatedDocs, staleDocSet);
  const docExtractedBabs = selectedDocExtraction.babs;
  const ignoreStaleDocJp =
    selectedDocExtraction.isStaleJp && !rmeAlignment.hasExplicitCustomJp;

  // Strategi 0: Parse instruksi khusus / urutan materi jika guru menuliskan daftar Bab/Materi
  const customBabs = parseCustomInstructionsBabs(formData?.customInstructions || formData?.instruksiKhusus);
  if (customBabs.length > 0) {
    daftarBab = customBabs.map((entry, idx: number) => {
      const babNomor = idx + 1;
      const judulBabLengkap = `Bab ${babNomor}: ${entry.title}`;
      const sem: "1" | "2" = entry.semester || (babNomor <= Math.ceil(customBabs.length / 2) ? "1" : "2");
      const tpRumusan = `1. Peserta didik mampu memahami dan menguasai konsep esensial ${entry.title} secara mendalam dan berkesadaran (Mindful).\n2. Peserta didik mampu menerapkan prinsip ${entry.title} dalam pemecahan masalah kontekstual dan unjuk kerja Public Speaking secara kolaboratif (Meaningful & Joyful).`;

      return {
        id: `bab-${babNomor}`,
        nomor: babNomor,
        judulBab: judulBabLengkap,
        elemenName: entry.title,
        ringkasanMateri: `Materi pembelajaran ${entry.title} sesuai urutan silabus sekolah.`,
        tujuanPembelajaran: tpRumusan,
        alokasiWaktu: entry.explicitJp ? `${entry.explicitJp} JP` : "6 JP",
        totalJpBab: entry.explicitJp,
        jumlahPertemuan: "2",
        semester: sem,
      };
    });

    // Perkaya TP & JP dari dokumen Prota/ATP/Prosem yang sudah digenerate (tetap hargai JP eksplisit dari guru;
    // jangan menyalin JP usang dari dokumen cache yang totalnya sudah menyimpang dari RME aktif)
    if (docExtractedBabs.length > 0) {
      daftarBab = daftarBab.map((bab, idx) => {
        const words = normalizeTopicKey(bab.judulBab).split(" ").filter((w) => w.length >= 4);
        const matchedAi =
          docExtractedBabs.find((aiBab) => {
            const aiKey = normalizeTopicKey(aiBab.judulBab);
            return words.some((w) => aiKey.includes(w));
          }) ||
          (docExtractedBabs.length === daftarBab.length ? docExtractedBabs[idx] : undefined);

        if (matchedAi) {
          return {
            ...bab,
            kodeTp: matchedAi.kodeTp || bab.kodeTp,
            elemenName: matchedAi.elemenName || bab.elemenName,
            tujuanPembelajaran: matchedAi.tujuanPembelajaran || bab.tujuanPembelajaran,
            ringkasanMateri: bab.ringkasanMateri.startsWith("Materi pembelajaran")
              ? matchedAi.ringkasanMateri
              : bab.ringkasanMateri,
            totalJpBab:
              bab.totalJpBab && bab.totalJpBab > 0
                ? bab.totalJpBab
                : ignoreStaleDocJp
                ? undefined
                : matchedAi.totalJpBab
          };
        }
        return bab;
      });
    }
  }

  // Strategi 1: Prioritaskan daftar materi/unit aktual dari dokumen Prota / ATP / Prosem / TP yang sudah digenerate!
  // Bila dokumen cache lama menyimpang dari RME/Roster aktif, pertahankan judul bab & TP namun segarkan JP ke RME baru.
  if (daftarBab.length === 0 && docExtractedBabs.length > 0) {
    daftarBab = ignoreStaleDocJp
      ? docExtractedBabs.map((b) => ({ ...b, totalJpBab: undefined }))
      : docExtractedBabs;
  }

  // Strategi 2: Bila belum ada dokumen Prota/ATP/Prosem dan cpElemen terstruktur, gunakan Rencana Kurikulum Kanonik
  // sehingga daftar bab & alokasi JP langsung selaras dengan apa yang akan dihasilkan TP, ATP, Prota, dan Prosem.
  // Strategi 2 & 3: Bila belum ada dokumen Prota/ATP/Prosem maupun customInstructions,
  // gunakan Rencana Kurikulum Kanonik (baik saat cpElemen terisi maupun kosong) agar daftar bab
  // proporsional (8-12 unit, ~10-18 JP per bab — bukan 4 blok raksasa 50 JP) dan 100% selaras TP/ATP/Prota/Prosem.
  if (daftarBab.length === 0) {
    const plan = buildCanonicalCurriculumPlan(formData);
    daftarBab = plan.units.map((u, idx) => {
      const babNomor = idx + 1;
      const isNonUniformUnit = u.polaJpPerPertemuan.some((v) => v !== u.polaJpPerPertemuan[0]);
      return {
        id: `bab-${babNomor}`,
        nomor: babNomor,
        kodeTp: u.kodeTp,
        judulBab: `Bab ${babNomor}: ${u.materiPokok}`,
        elemenName: u.elemenName,
        ringkasanMateri: u.tujuanPembelajaran.slice(0, 180),
        tujuanPembelajaran: `1. ${u.tujuanPembelajaran}`,
        alokasiWaktu: u.alokasiWaktu,
        totalJpBab: u.jp,
        jumlahPertemuan: String(u.jumlahPertemuan),
        jpPerPertemuan: u.jpPerPertemuan,
        polaJpPerPertemuan:
          (plan.rme.polaRoster && plan.rme.polaRoster.length > 0) || isNonUniformUnit
            ? u.polaJpPerPertemuan
            : undefined,
        hariPertemuanList: u.hariPertemuanList.length > 0 ? u.hariPertemuanList : undefined,
        semester: u.semester
      };
    });
  }

  // Hitung ulang alokasi waktu & jumlah pertemuan setiap bab sesuai RME / Prota / ATP perangkat ajar
  daftarBab = syncBabAllocationsWithRme(daftarBab, formData, generatedDocs, {
    ignoreDocJp: ignoreStaleDocJp,
    docExtractedOverride: docExtractedBabs
  });

  const isSameSubject =
    Boolean(previousSync?.mataPelajaran) &&
    previousSync!.mataPelajaran.trim().toLowerCase() === subject.trim().toLowerCase();
  const preservedSelectedBabId =
    isSameSubject &&
    previousSync?.selectedBabId &&
    daftarBab.some((b) => b.id === previousSync.selectedBabId)
      ? previousSync.selectedBabId
      : daftarBab[0]?.id;

  const activeBabForDefaults =
    daftarBab.find((b) => b.id === preservedSelectedBabId) || daftarBab[0];
  const summaryRoster = formData?.rme?.summary;

  return {
    mataPelajaran: subject,
    singkatanMapel,
    fase,
    kelas,
    jenjang,
    tahunAjaran: year,
    namaSekolah: school,
    namaGuru: teacher,
    nipGuru: nipTeacher,
    namaKepsek: principal,
    nipKepsek: nipPrincipal,
    tempatTtd: cityDate.split(",")[0]?.trim() || "Makassar",
    tanggalTtd: cityDate.split(",")[1]?.trim() || new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
    cpRasional,
    daftarBab,
    selectedBabId: preservedSelectedBabId,
    polaJpPerPertemuan: activeBabForDefaults?.polaJpPerPertemuan,
    hariPertemuanList: activeBabForDefaults?.hariPertemuanList,
    weeklyPolaRoster:
      Array.isArray(summaryRoster?.polaJpPerPertemuan) && summaryRoster.polaJpPerPertemuan.length > 0
        ? summaryRoster.polaJpPerPertemuan
        : undefined,
    weeklyHariRoster:
      Array.isArray(summaryRoster?.hariPertemuanList) && summaryRoster.hariPertemuanList.length > 0
        ? summaryRoster.hariPertemuanList
        : undefined,
    rosterRingkasan: summaryRoster?.rosterRingkasan || undefined,
    pertemuanPerMinggu: Number(summaryRoster?.pertemuanPerMinggu) || undefined,
    rmeTotalJp: rmeAlignment.expectedTotalJp > 0 ? rmeAlignment.expectedTotalJp : undefined,
    rmeJpPerMinggu: rmeAlignment.expectedJpPerMinggu > 0 ? rmeAlignment.expectedJpPerMinggu : undefined,
    docsAlignedWithRme: rmeAlignment.isAligned && staleDocSet.size === 0,
    model: isSameSubject ? previousSync?.model : undefined,
    programKhas: (isSameSubject && previousSync?.programKhas) || "Public Speaking",
    formatOutput: isSameSubject ? previousSync?.formatOutput : undefined,
    templateCategory: isSameSubject ? previousSync?.templateCategory : undefined,
    docNumberIso: isSameSubject ? previousSync?.docNumberIso : undefined,
    alamatSekolah: formData?.schoolAddress || (isSameSubject ? previousSync?.alamatSekolah : undefined),
    pemerintah: formData?.pemerintah || (isSameSubject ? previousSync?.pemerintah : undefined),
    __source: "perangkat_ai",
    terakhirDisinkronkan: new Date().toISOString()
  };
}

/**
 * Menyimpan data sinkronisasi ke localStorage (terisolasi per akun guru) dan memicu custom event real-time
 */
export function savePerangkatSyncData(
  data: PerangkatAjarSyncData,
  options?: { silentEvent?: boolean }
): void {
  try {
    const key = getPerangkatSyncStorageKey();
    writeStorageItem(key, JSON.stringify(data));
    if (!options?.silentEvent && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent("edufutura_perangkat_sync_updated", { detail: data }));
    }
  } catch (err) {
    console.warn("Gagal menyimpan data sinkronisasi perangkat ajar ke localStorage:", err);
  }
}

/**
 * Menyinkronkan perubahan state dari Modul Ajar AI atau Generator LKPD AI kembali ke rantai data Perangkat Ajar.
 */
export function syncModulStateToPerangkat(
  form: Partial<ModulFormState>,
  daftarBab: PerangkatBabItem[],
  selectedBabId: string,
  isManualBab: boolean = false,
  source: "modul_ajar" | "lkpd_ai" = "modul_ajar"
): PerangkatAjarSyncData {
  const existing = getPerangkatSyncData();
  const baseBabs =
    daftarBab && daftarBab.length > 0
      ? daftarBab
      : existing?.daftarBab && existing.daftarBab.length > 0
      ? existing.daftarBab
      : getDefaultBabList(form.mataPelajaran || existing?.mataPelajaran, form.fase || existing?.fase);

  const normalizedSemester: "1" | "2" =
    form.semester === "Genap" || form.semester === "2" ? "2" : "1";

  const hasExplicitPolaProp = Object.prototype.hasOwnProperty.call(form, "polaJpPerPertemuan");
  const hasExplicitHariProp = Object.prototype.hasOwnProperty.call(form, "hariPertemuanList");

  const updatedBabs = baseBabs.map((bab) => {
    if (!isManualBab && bab.id === selectedBabId) {
      const parsedJp = parseTotalJpFromWaktu(form.waktu);
      const nextMeetings = Math.max(1, parseInt(String(form.jumlahPertemuan || bab.jumlahPertemuan || "1"), 10) || 1);
      const rawNextPola = hasExplicitPolaProp ? form.polaJpPerPertemuan : bab.polaJpPerPertemuan;
      const validNextPola =
        Array.isArray(rawNextPola) && rawNextPola.length === nextMeetings ? rawNextPola : undefined;
      const rawNextHari = hasExplicitHariProp ? form.hariPertemuanList : bab.hariPertemuanList;
      const validNextHari =
        Array.isArray(rawNextHari) && rawNextHari.length === nextMeetings ? rawNextHari : undefined;
      return {
        ...bab,
        judulBab: form.topik || bab.judulBab,
        tujuanPembelajaran: form.tujuan || bab.tujuanPembelajaran,
        alokasiWaktu: form.waktu || bab.alokasiWaktu,
        totalJpBab: parsedJp ?? bab.totalJpBab,
        jumlahPertemuan: form.jumlahPertemuan || bab.jumlahPertemuan,
        jpPerPertemuan: form.jpPerPertemuan || bab.jpPerPertemuan,
        polaJpPerPertemuan: validNextPola,
        hariPertemuanList: validNextHari,
        semester: normalizedSemester
      };
    }
    return bab;
  });

  const activeMeetings = Math.max(
    1,
    parseInt(String(form.jumlahPertemuan || existing?.activeJumlahPertemuan || "1"), 10) || 1
  );
  const resolvedTopPola = hasExplicitPolaProp ? form.polaJpPerPertemuan : existing?.polaJpPerPertemuan;
  const validTopPola =
    Array.isArray(resolvedTopPola) && resolvedTopPola.length === activeMeetings
      ? resolvedTopPola
      : undefined;
  const resolvedTopHari = hasExplicitHariProp ? form.hariPertemuanList : existing?.hariPertemuanList;
  const validTopHari =
    Array.isArray(resolvedTopHari) && resolvedTopHari.length === activeMeetings
      ? resolvedTopHari
      : undefined;

  const merged: PerangkatAjarSyncData = {
    ...(existing || {
      mataPelajaran: form.mataPelajaran || "Matematika",
      fase: form.fase || "Fase D (Kelas 7-9)",
      kelas: form.kelas || "VII",
      jenjang: form.jenjang || "SMP",
      tahunAjaran: form.tahunAjaran || "2026/2027",
      namaSekolah: form.namaSekolah || "Sekolah Islam Athirah",
      namaGuru: form.namaGuru || "",
      nipGuru: form.nipGuru || "-",
      namaKepsek: form.namaKepsek || "",
      nipKepsek: form.nipKepsek || "-",
      tempatTtd: form.tempatTtd || "Makassar",
      tanggalTtd:
        form.tanggalTtd ||
        new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
      daftarBab: updatedBabs,
      terakhirDisinkronkan: new Date().toISOString()
    }),
    mataPelajaran: form.mataPelajaran || existing?.mataPelajaran || "Matematika",
    fase: form.fase || existing?.fase || "Fase D (Kelas 7-9)",
    kelas: form.kelas || existing?.kelas || "VII",
    jenjang: form.jenjang || existing?.jenjang || "SMP",
    tahunAjaran: form.tahunAjaran || existing?.tahunAjaran || "2026/2027",
    namaSekolah: form.namaSekolah || existing?.namaSekolah || "Sekolah Islam Athirah",
    namaGuru: form.namaGuru ?? existing?.namaGuru ?? "",
    nipGuru: form.nipGuru ?? existing?.nipGuru ?? "-",
    namaKepsek: form.namaKepsek ?? existing?.namaKepsek ?? "",
    nipKepsek: form.nipKepsek ?? existing?.nipKepsek ?? "-",
    tempatTtd: form.tempatTtd || existing?.tempatTtd || "Makassar",
    tanggalTtd: form.tanggalTtd || existing?.tanggalTtd || new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
    daftarBab: updatedBabs,
    selectedBabId: isManualBab ? "custom" : selectedBabId || updatedBabs[0]?.id,
    isManualBab,
    activeTopik: form.topik ?? existing?.activeTopik,
    activeTujuan: form.tujuan ?? existing?.activeTujuan,
    activeWaktu: form.waktu ?? existing?.activeWaktu,
    activeJumlahPertemuan: form.jumlahPertemuan ?? existing?.activeJumlahPertemuan,
    activeJpPerPertemuan: form.jpPerPertemuan ?? existing?.activeJpPerPertemuan,
    polaJpPerPertemuan: validTopPola,
    hariPertemuanList: validTopHari,
    weeklyPolaRoster: existing?.weeklyPolaRoster,
    weeklyHariRoster: existing?.weeklyHariRoster,
    rosterRingkasan: form.rosterRingkasan ?? existing?.rosterRingkasan,
    pertemuanPerMinggu: existing?.pertemuanPerMinggu,
    activeSemester: form.semester ?? existing?.activeSemester,
    model: form.model ?? existing?.model,
    programKhas: (form.programKhas && form.programKhas.trim()) || existing?.programKhas || "Public Speaking",
    formatOutput: form.formatOutput ?? existing?.formatOutput,
    templateCategory: form.templateCategory ?? existing?.templateCategory,
    docNumberIso: form.docNumberIso ?? existing?.docNumberIso,
    alamatSekolah: form.alamatSekolah ?? existing?.alamatSekolah,
    pemerintah: form.pemerintah ?? existing?.pemerintah,
    __source: source,
    terakhirDisinkronkan: new Date().toISOString()
  };

  savePerangkatSyncData(merged);
  return merged;
}

function sanitizeLoadedSyncData(raw: PerangkatAjarSyncData | null): PerangkatAjarSyncData | null {
  if (!raw || typeof raw !== "object") return null;
  const menit = inferMenitPerJp(`${raw.jenjang || ""} ${raw.fase || ""}`);

  const daftarBab = Array.isArray(raw.daftarBab)
    ? raw.daftarBab.map((bab) => {
        const mCount = Math.max(1, parseInt(String(bab.jumlahPertemuan || "2"), 10) || 2);
        const parsedJp = parseTotalJpFromWaktu(bab.alokasiWaktu) ?? bab.totalJpBab;
        const rawPola =
          Array.isArray(bab.polaJpPerPertemuan) && bab.polaJpPerPertemuan.length === mCount
            ? bab.polaJpPerPertemuan
            : undefined;
        const polaSum = rawPola ? rawPola.reduce((a, b) => a + b, 0) : 0;
        const polaConsistent = Boolean(rawPola && (!parsedJp || polaSum === parsedJp));
        const cleanPola = polaConsistent ? rawPola : undefined;
        const cleanHari =
          Array.isArray(bab.hariPertemuanList) && bab.hariPertemuanList.length === mCount
            ? bab.hariPertemuanList
            : undefined;

        // Perbaiki otomatis label kontradiktif peninggalan cache lama (mis. "50 JP (16 Pertemuan × 2 JP)")
        let alokasiWaktu = bab.alokasiWaktu;
        let jumlahPertemuan = String(mCount);
        let jpPerPertemuan = bab.jpPerPertemuan;
        let totalJpBab = parsedJp ?? bab.totalJpBab;

        if (parsedJp && /pertemuan/i.test(alokasiWaktu || "")) {
          const explicitInLabel = alokasiWaktu.match(/(\d+)\s*Pertemuan\s*[×x]\s*(\d+)\s*JP/i);
          if (explicitInLabel) {
            const lm = parseInt(explicitInLabel[1], 10);
            const lj = parseInt(explicitInLabel[2], 10);
            if (lm * lj !== parsedJp || lm !== mCount) {
              const healed = calculateMeetingsFromPattern(
                parsedJp,
                raw.weeklyPolaRoster,
                raw.weeklyHariRoster,
                menit,
                bab.jpPerPertemuan || 2
              );
              alokasiWaktu = healed.alokasiWaktu;
              jumlahPertemuan = String(healed.jumlahPertemuan);
              jpPerPertemuan = healed.jpPertemuanUtama;
              totalJpBab = parsedJp;
              const isNonUni = healed.polaBab.some((v) => v !== healed.polaBab[0]);
              return {
                ...bab,
                alokasiWaktu,
                totalJpBab,
                jumlahPertemuan,
                jpPerPertemuan,
                polaJpPerPertemuan:
                  (raw.weeklyPolaRoster && raw.weeklyPolaRoster.length > 0) || isNonUni
                    ? healed.polaBab
                    : undefined,
                hariPertemuanList: healed.hariBab.length > 0 ? healed.hariBab : undefined
              };
            }
          }
        }

        return {
          ...bab,
          alokasiWaktu,
          totalJpBab,
          jumlahPertemuan,
          jpPerPertemuan,
          polaJpPerPertemuan: cleanPola,
          hariPertemuanList: cleanHari
        };
      })
    : [];

  const activeMCount = Math.max(
    1,
    parseInt(String(raw.activeJumlahPertemuan || daftarBab[0]?.jumlahPertemuan || "2"), 10) || 2
  );
  const topPolaValid =
    Array.isArray(raw.polaJpPerPertemuan) && raw.polaJpPerPertemuan.length === activeMCount
      ? raw.polaJpPerPertemuan
      : undefined;
  const topHariValid =
    Array.isArray(raw.hariPertemuanList) && raw.hariPertemuanList.length === activeMCount
      ? raw.hariPertemuanList
      : undefined;

  return {
    ...raw,
    daftarBab,
    polaJpPerPertemuan: topPolaValid,
    hariPertemuanList: topHariValid
  };
}

/**
 * Mengambil data sinkronisasi dari localStorage sesuai akun guru aktif
 */
export function getPerangkatSyncData(): PerangkatAjarSyncData | null {
  try {
    const raw = readStorageItem(getPerangkatSyncStorageKey());
    if (!raw) return null;
    return sanitizeLoadedSyncData(JSON.parse(raw));
  } catch (err) {
    console.warn("Gagal membaca data sinkronisasi perangkat ajar dari localStorage:", err);
    return null;
  }
}
