/**
 * Perangkat Ajar Sync Helper
 * Menghubungkan rantai Generator Perangkat Ajar AI -> Modul Ajar AI -> Generator LKPD AI.
 * Menyimpan dan mengekstrak data Bab, CP, TP/ATP, model pembelajaran, dan format template per akun guru.
 */
import type { ModulFormState } from "../types";
import { calculateMeetingsFromPattern, inferMenitPerJp } from "./rosterHelper";

export interface PerangkatBabItem {
  id: string;
  nomor: number;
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

  const jpPerMingguFromPola = polaRoster
    ? polaRoster.reduce((acc, n) => acc + n, 0)
    : 0;
  const jpPerMingguMatch = String(formData?.jpPerMinggu || "3").match(/\d+/);
  const jpPerMinggu = jpPerMingguFromPola > 0
    ? jpPerMingguFromPola
    : Math.max(1, parseInt(jpPerMingguMatch?.[0] || "3", 10) || 3);

  // Standar pertemuan tatap muka: ikuti slot pertama Roster bila aktif, atau heuristik standar
  const jpPerPertemuan = polaRoster && polaRoster.length > 0
    ? Math.max(1, Math.round(polaRoster[0]))
    : jpPerMinggu === 1
    ? 1
    : jpPerMinggu === 2 || jpPerMinggu === 4
    ? 2
    : 3;

  const menitPerJp = inferMenitPerJp(formData?.level);

  const totalJpMatch = String(formData?.totalJp || "").match(/\d+/);
  const totalJpFallback = parseInt(totalJpMatch?.[0] || "", 10) || jpPerMinggu * 36;

  const jpGanjil = Number(summary?.jpGanjil) > 0
    ? Number(summary.jpGanjil)
    : Math.round(totalJpFallback * 0.52);
  const jpGenap = Number(summary?.jpGenap) > 0
    ? Number(summary.jpGenap)
    : Math.max(jpPerPertemuan, totalJpFallback - jpGanjil);

  return { jpPerMinggu, jpPerPertemuan, jpGanjil, jpGenap, menitPerJp, polaRoster, hariRoster };
}

/**
 * Coba ekstrak alokasi JP per baris bab dari dokumen Prota / ATP yang sudah digenerate
 */
function extractJpPerBabFromDocs(
  babList: PerangkatBabItem[],
  generatedDocs?: Record<string, string>
): number[] | null {
  const sourceHtml = generatedDocs?.prota || generatedDocs?.atp || "";
  if (!sourceHtml) return null;

  // Cari baris <tr> yang memuat teks "XX JP" (bukan baris subtotal/total)
  const trMatches = sourceHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const extracted: number[] = [];

  for (const row of trMatches) {
    const plain = row.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (/subtotal|total\s+alokasi|jumlah\s+semester|pekan\s+efektif|alokasi\s+jam\s+mengajar|beban\s+tatap\s+muka|jp\s*\/\s*(minggu|tahun)/i.test(plain)) {
      continue;
    }
    const jpMatch = plain.match(/\b(\d{1,2})\s*JP\b(?!\s*\/)/i);
    if (jpMatch) {
      const val = parseInt(jpMatch[1], 10);
      if (val >= 2 && val <= 40) {
        extracted.push(val);
      }
    }
  }

  if (extracted.length === 0) return null;

  // Jika jumlah baris TP/Prota kelipatan jumlah bab (mis. 2 TP per bab), jumlahkan per kelompok
  if (extracted.length === babList.length) {
    return extracted;
  }
  if (extracted.length > babList.length && babList.length > 0) {
    const perBab = Math.floor(extracted.length / babList.length);
    const grouped: number[] = [];
    for (let i = 0; i < babList.length; i++) {
      const start = i * perBab;
      const end = i === babList.length - 1 ? extracted.length : (i + 1) * perBab;
      const sum = extracted.slice(start, end).reduce((a, b) => a + b, 0);
      grouped.push(sum);
    }
    return grouped;
  }

  return null;
}

/**
 * Sesuaikan alokasiWaktu dan jumlahPertemuan setiap bab secara proporsional
 * terhadap RME (100% intrakurikuler, tanpa potongan P5) dan dokumen Prota/ATP.
 */
function syncBabAllocationsWithRme(
  babList: PerangkatBabItem[],
  formData: any,
  generatedDocs?: Record<string, string>
): PerangkatBabItem[] {
  if (!babList.length) return babList;
  const { jpPerPertemuan, jpGanjil, jpGenap, menitPerJp, polaRoster, hariRoster } = parseJpMetrics(formData);
  const docJpList = extractJpPerBabFromDocs(babList, generatedDocs);

  const sem1Indices: number[] = [];
  const sem2Indices: number[] = [];
  babList.forEach((b, idx) => {
    const isSem2 = b.semester === "2" || String(b.semester).toLowerCase() === "genap";
    if (isSem2) sem2Indices.push(idx);
    else sem1Indices.push(idx);
  });

  // Distribusikan JP semester secara merata mengikuti pola Roster bila aktif, atau kelipatan jpPerPertemuan
  const distributeSemesterJp = (totalSemJp: number, count: number): number[] => {
    if (count <= 0) return [];
    if (polaRoster && polaRoster.length > 0) {
      const sumCycle = Math.max(1, polaRoster.reduce((a, b) => a + b, 0));
      const approxMeetings = Math.max(count, Math.round((totalSemJp / sumCycle) * polaRoster.length));
      const baseMeetings = Math.floor(approxMeetings / count);
      const remainder = approxMeetings - baseMeetings * count;
      let cursor = 0;
      return Array.from({ length: count }, (_, i) => {
        const meetings = Math.min(16, Math.max(1, baseMeetings + (i < remainder ? 1 : 0)));
        let sumJp = 0;
        for (let k = 0; k < meetings; k++) {
          sumJp += polaRoster[(cursor++) % polaRoster.length];
        }
        return sumJp;
      });
    }
    const totalMeetings = Math.max(count, Math.round(totalSemJp / jpPerPertemuan));
    const baseMeetings = Math.floor(totalMeetings / count);
    const remainder = totalMeetings - baseMeetings * count;
    return Array.from({ length: count }, (_, i) => {
      const meetings = Math.min(12, Math.max(1, baseMeetings + (i < remainder ? 1 : 0)));
      return meetings * jpPerPertemuan;
    });
  };

  const sem1Alloc = distributeSemesterJp(jpGanjil, sem1Indices.length);
  const sem2Alloc = distributeSemesterJp(jpGenap, sem2Indices.length);

  let s1Cursor = 0;
  let s2Cursor = 0;
  let s1SlotCursor = 0;
  let s2SlotCursor = 0;

  return babList.map((bab, idx) => {
    const isSem2 = bab.semester === "2" || String(bab.semester).toLowerCase() === "genap";
    const fallbackJp = isSem2 ? sem2Alloc[s2Cursor++] : sem1Alloc[s1Cursor++];
    const rawJp = bab.totalJpBab && bab.totalJpBab > 0
      ? bab.totalJpBab
      : (docJpList && docJpList[idx] ? docJpList[idx] : fallbackJp);
    const totalJpBab = Math.max(jpPerPertemuan, rawJp || jpPerPertemuan * 2);

    const startSlot = isSem2 ? s2SlotCursor : s1SlotCursor;
    const alloc = calculateMeetingsFromPattern(
      totalJpBab,
      polaRoster,
      hariRoster,
      menitPerJp,
      jpPerPertemuan,
      startSlot
    );
    if (isSem2) s2SlotCursor = alloc.nextSlotIndex;
    else s1SlotCursor = alloc.nextSlotIndex;

    return {
      ...bab,
      totalJpBab,
      jpPerPertemuan: alloc.jpPertemuanUtama,
      polaJpPerPertemuan: polaRoster && polaRoster.length > 0 ? alloc.polaBab : undefined,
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
  rosterRingkasan?: string;
  pertemuanPerMinggu?: number;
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "4 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
        alokasiWaktu: "6 x 45 JP",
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
      alokasiWaktu: "4 x 45 JP",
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
      alokasiWaktu: "6 x 45 JP",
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
      alokasiWaktu: "6 x 45 JP",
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
      alokasiWaktu: "4 x 45 JP",
      jumlahPertemuan: "2",
      semester: "2"
    }
  ];
}

function stripHtmlCellText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function normalizeTopicKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/^(?:bab|chapter|materi(?:\s+pokok)?|elemen)\s*\d*\s*[:.\-—]*\s*/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Strategi 1.5: Ekstraksi daftar Bab & Tujuan Pembelajaran dari tabel HTML hasil generasi AI (ATP / TP / Prota)
 */
export function extractBabFromGeneratedDocs(generatedDocs?: Record<string, string>): PerangkatBabItem[] {
  if (!generatedDocs) return [];
  const docCandidates = [
    generatedDocs.atp,
    generatedDocs.tp,
    generatedDocs.prota,
    generatedDocs.analisis_cp
  ].filter((html): html is string => Boolean(html && html.includes("<tr")));

  for (const sourceHtml of docCandidates) {
    const trMatches = sourceHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const groups: Array<{
      key: string;
      cleanTitle: string;
      elemenName: string;
      tps: string[];
      totalJp: number;
      sem: "1" | "2" | null;
    }> = [];
    const groupIndexByKey = new Map<string, number>();

    for (const row of trMatches) {
      if (/<th\b/i.test(row)) continue;
      const tdMatches = row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) || [];
      if (tdMatches.length < 2) continue;

      const cells = tdMatches.map(stripHtmlCellText).filter(Boolean);
      if (cells.length < 2) continue;

      const rowJoined = cells.join(" ");
      if (
        /subtotal|total\s+alokasi|jumlah\s+(?:semester|jp|pekan)|pekan\s+efektif|cadangan\s+asesmen|alokasi\s+jam\s+mengajar|jam\s+pelajaran\s*\/\s*minggu/i.test(
          rowJoined
        )
      ) {
        continue;
      }

      const isPureHeader = cells.slice(0, 3).every((c) =>
        /^(?:no|nomor|kode|elemen|bab|materi(?:\s+pokok)?|topik|capaian\s+pembelajaran|tujuan\s+pembelajaran|alur\s+tujuan.*|alokasi\s+waktu|jp|semester)$/i.test(
          c
        )
      );
      if (isPureHeader) continue;

      let detectedJp = 0;
      let detectedSem: "1" | "2" | null = null;
      const descriptiveCells: string[] = [];

      for (const cell of cells) {
        if (/^\d{1,2}[\.\)]?$/.test(cell)) continue;
        if (/^[A-Z]{1,5}[-.\s]?\d+(?:\.\d+)*$/i.test(cell)) continue;

        const jpMatch = cell.match(/\b(\d{1,2})\s*(?:JP|Jam(?:\s+Pelajaran)?)\b(?!\s*\/)/i);
        if (jpMatch && detectedJp === 0) {
          const parsed = parseInt(jpMatch[1], 10);
          if (parsed >= 1 && parsed <= 40) detectedJp = parsed;
        }
        if (/^\d{1,2}\s*(?:JP|Jam(?:\s+Pelajaran)?)(?:\s*\(.*\))?$/i.test(cell)) {
          continue;
        }

        if (/^(?:sem(?:ester)?\s*)?(2|II|Genap)$/i.test(cell)) {
          detectedSem = "2";
          continue;
        }
        if (/^(?:sem(?:ester)?\s*)?(1|I|Ganjil)$/i.test(cell)) {
          detectedSem = "1";
          continue;
        }

        if (cell.length >= 4) {
          descriptiveCells.push(cell);
        }
      }

      if (descriptiveCells.length === 0) continue;

      let tpCell = "";
      let topicCell = "";

      const explicitTp = descriptiveCells.find((c) =>
        /(?:peserta didik|siswa|murid)\s+(?:dapat\s+|mampu\s+)/i.test(c)
      );
      if (explicitTp) {
        tpCell = explicitTp;
      }

      const topicCandidates = descriptiveCells.filter(
        (c) =>
          c !== tpCell &&
          c.length <= 120 &&
          !/^(?:pada\s+akhir\s+fase|peserta\s+didik\s+mampu)/i.test(c)
      );
      topicCell = topicCandidates[0] || "";

      if (!topicCell && descriptiveCells[0] !== tpCell) {
        topicCell = descriptiveCells[0].split(/[.\n]/)[0].slice(0, 90);
      }
      if (!topicCell && tpCell) {
        topicCell = tpCell
          .replace(/^(?:peserta\s+didik|siswa)\s+(?:dapat\s+)?(?:mampu\s+)?/i, "")
          .split(/[.,;\n]/)[0]
          .slice(0, 80);
      }

      const cleanTitle = topicCell
        .replace(/^(?:bab|chapter|materi(?:\s+pokok)?|elemen)\s*\d*\s*[:.\-—]*\s*/i, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!cleanTitle || cleanTitle.length < 3) continue;

      if (!tpCell && descriptiveCells.length >= 2) {
        const longestOther = descriptiveCells
          .filter((c) => c !== topicCell)
          .sort((a, b) => b.length - a.length)[0];
        if (longestOther && longestOther.length >= 20) {
          tpCell = longestOther;
        }
      }

      const key = normalizeTopicKey(cleanTitle) || cleanTitle.toLowerCase();
      let gIdx = groupIndexByKey.get(key);
      if (gIdx === undefined) {
        if (groups.length >= 10) continue;
        gIdx = groups.length;
        groupIndexByKey.set(key, gIdx);
        groups.push({
          key,
          cleanTitle,
          elemenName: cleanTitle,
          tps: [],
          totalJp: 0,
          sem: detectedSem
        });
      }

      const target = groups[gIdx];
      if (!target.sem && detectedSem) target.sem = detectedSem;
      target.totalJp += detectedJp;
      if (tpCell) {
        const normalizedTp = tpCell.replace(/^\d+[\.\)]\s*/, "").replace(/\s+/g, " ").trim();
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
          judulBab: `Bab ${babNomor}: ${g.cleanTitle}`,
          elemenName: g.elemenName,
          ringkasanMateri: g.tps[0] ? g.tps[0].slice(0, 180) : `Materi pembelajaran ${g.cleanTitle} sesuai ATP/TP perangkat ajar.`,
          tujuanPembelajaran: tpText,
          alokasiWaktu: g.totalJp > 0 ? `${g.totalJp} JP` : "4 x 45 JP",
          totalJpBab: g.totalJp > 0 ? g.totalJp : undefined,
          jumlahPertemuan: "2",
          semester: sem
        };
      });
    }
  }

  return [];
}

/**
 * Ekstraksi daftar bab secara cerdas dari data form dan dokumen yang digenerate oleh AI
 */
export function extractSyncDataFromPerangkat(
  formData: any,
  generatedDocs?: Record<string, string>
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
  const docExtractedBabs = extractBabFromGeneratedDocs(generatedDocs);

  // Strategi 0: Parse instruksi khusus / urutan materi jika guru menuliskan daftar Bab/Materi
  const customInst = (formData?.customInstructions || formData?.instruksiKhusus || "").trim();
  if (customInst) {
    const rawLines = customInst.split("\n").map((l: string) => l.trim()).filter(Boolean);
    let currentSem: "1" | "2" | null = null;
    const babEntries: Array<{ line: string; sem: "1" | "2" | null }> = [];

    for (const line of rawLines) {
      if (/semester\s*(1|i|ganjil)/i.test(line) && !/^(bab|materi|\d+[\.\)])/i.test(line)) {
        currentSem = "1";
        continue;
      }
      if (/semester\s*(2|ii|genap)/i.test(line) && !/^(bab|materi|\d+[\.\)])/i.test(line)) {
        currentSem = "2";
        continue;
      }
      if (/^(bab\s*\d+|materi\s*\d+|\d+[\.\)])/i.test(line)) {
        babEntries.push({ line, sem: currentSem });
      }
    }

    if (babEntries.length > 0) {
      daftarBab = babEntries.map(({ line, sem: detectedSem }, idx: number) => {
        const babNomor = idx + 1;
        // Ekstrak JP eksplisit jika guru menuliskan misal "(32 JP / 16 Pertemuan @ 2 JP)"
        const explicitJpMatch = line.match(/\(?\b(\d{1,2})\s*JP\b/i);
        const explicitJp = explicitJpMatch ? parseInt(explicitJpMatch[1], 10) : undefined;
        let cleanJudul = line
          .replace(/^(bab\s*\d+[:\.\-]*|materi\s*\d+[:\.\-]*|\d+[\.\)])\s*/i, "")
          .replace(/\(\s*\d+\s*JP[^)]*\)/gi, "")
          .trim();
        if (!cleanJudul) cleanJudul = `Materi Pokok ${babNomor}`;
        const judulBabLengkap = `Bab ${babNomor}: ${cleanJudul}`;
        const sem: "1" | "2" = detectedSem || (babNomor <= Math.ceil(babEntries.length / 2) ? "1" : "2");
        const tpRumusan = `1. Peserta didik mampu memahami dan menguasai konsep esensial ${cleanJudul} secara mendalam dan berkesadaran (Mindful).\n2. Peserta didik mampu menerapkan prinsip ${cleanJudul} dalam pemecahan masalah kontekstual dan unjuk kerja Public Speaking secara kolaboratif (Meaningful & Joyful).`;

        return {
          id: `bab-${babNomor}`,
          nomor: babNomor,
          judulBab: judulBabLengkap,
          elemenName: cleanJudul,
          ringkasanMateri: `Materi pembelajaran ${cleanJudul} sesuai urutan silabus sekolah.`,
          tujuanPembelajaran: tpRumusan,
          alokasiWaktu: explicitJp ? `${explicitJp} JP` : "6 JP",
          totalJpBab: explicitJp,
          jumlahPertemuan: "2",
          semester: sem,
        };
      });
    }
  }

  // Strategi 1: Parse Elemen CP dari formData bila ada penanda Elemen/Bab eksplisit
  const rawCpElemen = (formData?.cpElemen || "").trim();
  const hasExplicitElemenMarkers = /Elemen\s+\d+|Elemen\s+[^\n:]{1,40}:|Bab\s+\d+\s*[:.-]/i.test(rawCpElemen);
  if (daftarBab.length === 0 && rawCpElemen && hasExplicitElemenMarkers) {
    const blocks = rawCpElemen
      .split(/(?=Elemen\s+\d+|Elemen\s+[^\n:]{1,40}:|Bab\s+\d+\s*[:.-])/i)
      .map((b: string) => b.trim())
      .filter((b: string) => b.length > 0);

    if (blocks.length > 0) {
      daftarBab = blocks.map((block: string, idx: number) => {
        const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
        const firstLine = lines[0] || `Elemen ${idx + 1}`;
        const remainingText = lines.slice(1).join(" ") || block;

        // Bersihkan judul
        let judul = firstLine.replace(/^(?:Elemen|Bab)\s+\d+\s*[-—:]*\s*/i, "").trim();
        if (judul.includes(":")) {
          const [beforeColon, afterColon] = judul.split(":");
          judul = /^Elemen\b/i.test(beforeColon) && afterColon?.trim()
            ? afterColon.trim()
            : beforeColon.replace(/^Elemen\s+/i, "").trim();
        }
        if (!judul) {
          judul = `Materi Pokok ${idx + 1}`;
        }

        const babNomor = idx + 1;
        const judulBabLengkap = `Bab ${babNomor}: ${judul}`;
        const sem = babNomor <= Math.ceil(blocks.length / 2) ? "1" : "2";

        const tpRumusan = `1. Peserta didik mampu memahami dan menguasai konsep fundamental ${judul} secara mendalam (Deep Learning Mindful).\n2. Peserta didik mampu menerapkan konsep ${judul} dalam pemecahan masalah kontekstual dan menghasilkan karya nyata dengan bernalar kritis dan mandiri.`;

        return {
          id: `bab-${babNomor}`,
          nomor: babNomor,
          judulBab: judulBabLengkap,
          elemenName: judul,
          ringkasanMateri: remainingText.slice(0, 180) + (remainingText.length > 180 ? "..." : ""),
          tujuanPembelajaran: tpRumusan,
          alokasiWaktu: "4 x 45 JP",
          jumlahPertemuan: "2",
          semester: sem as "1" | "2"
        };
      });
    }
  }

  // Strategi 1.5: Gunakan hasil tabel ATP / TP / Prota dari AI (terutama saat CP berupa paragraf bebas)
  if (daftarBab.length === 0 && docExtractedBabs.length > 0) {
    daftarBab = docExtractedBabs;
  } else if (daftarBab.length > 0 && docExtractedBabs.length > 0) {
    // Perkaya TP generik dari dokumen ATP/TP AI bila topik cocok
    daftarBab = daftarBab.map((bab, idx) => {
      const words = normalizeTopicKey(bab.judulBab).split(" ").filter((w) => w.length >= 4);
      const matchedAi =
        docExtractedBabs.find((aiBab) => {
          const aiKey = normalizeTopicKey(aiBab.judulBab);
          return words.some((w) => aiKey.includes(w));
        }) ||
        (docExtractedBabs.length === daftarBab.length ? docExtractedBabs[idx] : undefined);

      if (matchedAi && matchedAi.tujuanPembelajaran) {
        return {
          ...bab,
          tujuanPembelajaran: matchedAi.tujuanPembelajaran,
          ringkasanMateri: bab.ringkasanMateri.startsWith("Materi pembelajaran")
            ? matchedAi.ringkasanMateri
            : bab.ringkasanMateri
        };
      }
      return bab;
    });
  }

  // Strategi 2: Jika belum ada bab dari cpElemen maupun tabel AI, gunakan default mapel
  if (daftarBab.length === 0) {
    daftarBab = getDefaultBabList(subject, level);
  }

  // Hitung ulang alokasi waktu & jumlah pertemuan setiap bab sesuai RME / Prota / ATP perangkat ajar
  daftarBab = syncBabAllocationsWithRme(daftarBab, formData, generatedDocs);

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
    polaJpPerPertemuan:
      activeBabForDefaults?.polaJpPerPertemuan ||
      (Array.isArray(summaryRoster?.polaJpPerPertemuan) && summaryRoster.polaJpPerPertemuan.length > 0
        ? summaryRoster.polaJpPerPertemuan
        : undefined),
    hariPertemuanList:
      activeBabForDefaults?.hariPertemuanList ||
      (Array.isArray(summaryRoster?.hariPertemuanList) && summaryRoster.hariPertemuanList.length > 0
        ? summaryRoster.hariPertemuanList
        : undefined),
    rosterRingkasan: summaryRoster?.rosterRingkasan || undefined,
    pertemuanPerMinggu: Number(summaryRoster?.pertemuanPerMinggu) || undefined,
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

  const updatedBabs = baseBabs.map((bab) => {
    if (!isManualBab && bab.id === selectedBabId) {
      return {
        ...bab,
        judulBab: form.topik || bab.judulBab,
        tujuanPembelajaran: form.tujuan || bab.tujuanPembelajaran,
        alokasiWaktu: form.waktu || bab.alokasiWaktu,
        jumlahPertemuan: form.jumlahPertemuan || bab.jumlahPertemuan,
        jpPerPertemuan: form.jpPerPertemuan || bab.jpPerPertemuan,
        semester: normalizedSemester
      };
    }
    return bab;
  });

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
    polaJpPerPertemuan: form.polaJpPerPertemuan ?? existing?.polaJpPerPertemuan,
    hariPertemuanList: form.hariPertemuanList ?? existing?.hariPertemuanList,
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

/**
 * Mengambil data sinkronisasi dari localStorage sesuai akun guru aktif
 */
export function getPerangkatSyncData(): PerangkatAjarSyncData | null {
  try {
    const raw = readStorageItem(getPerangkatSyncStorageKey());
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn("Gagal membaca data sinkronisasi perangkat ajar dari localStorage:", err);
    return null;
  }
}
