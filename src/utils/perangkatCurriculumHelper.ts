/**
 * Perangkat Curriculum Helper (Single Source of Truth)
 * Menyatukan parsing Elemen CP (anti-pecah nama & deskripsi), ekstraksi tabel HTML
 * berbasis kolom, rantai referensi antar-dokumen (Analisis CP -> TP -> ATP -> Prota -> Prosem -> KKTP),
 * serta penyelarasan matematis Total JP <-> Jumlah Pertemuan <-> RME <-> Roster.
 */

import type { RmeMonthItem } from "../types";
import {
  calculateMeetingsFromPattern,
  getDefaultWeeklyPattern,
  inferMenitPerJp,
  parseTotalJpFromWaktu
} from "./rosterHelper";

export interface ParsedCpElemen {
  index: number;
  kodeElemen: string;
  name: string;
  desc: string;
}

export interface ParsedCustomBab {
  nomor: number;
  title: string;
  semester: "1" | "2" | null;
  explicitJp?: number;
}

export interface ExtractedCurriculumUnit {
  kodeTp: string;
  elemenName: string;
  rawElemenName?: string;
  materiPokok: string;
  tujuanPembelajaran: string;
  jp: number;
  semester: "1" | "2" | null;
}

export interface UpstreamPerangkatReference {
  sourceDoc: string;
  elemenList?: ParsedCpElemen[];
  units?: ExtractedCurriculumUnit[];
  jpRebasedToRme?: boolean;
  staleUpstreamJp?: number;
}

export interface StaleDocAlignmentItem {
  docType: string;
  docTotalJp: number;
  docSem1Jp: number;
  docSem2Jp: number;
  expectedTotalJp: number;
  diffJp: number;
  reason: string;
}

export interface PerangkatRmeAlignmentResult {
  hasExplicitRme: boolean;
  hasExplicitCustomJp: boolean;
  expectedTotalJp: number;
  expectedJpGanjil: number;
  expectedJpGenap: number;
  expectedJpPerMinggu: number;
  isAligned: boolean;
  staleDocs: StaleDocAlignmentItem[];
}

export interface PerangkatDocGenerationMeta {
  rmeSig: string;
  totalJp: number;
  jpPerMinggu: number;
  jpGanjil?: number;
  jpGenap?: number;
  pekanGanjil?: number;
  pekanGenap?: number;
  rosterRingkasan?: string;
  generatedAt: string;
}

export interface CurriculumTpUnit {
  index: number;
  kodeTp: string;
  elemenIndex: number;
  elemenName: string;
  materiPokok: string;
  tujuanPembelajaran: string;
  jp: number;
  semester: "1" | "2";
  jumlahPertemuan: number;
  polaJpPerPertemuan: number[];
  hariPertemuanList: string[];
  alokasiWaktu: string;
  jpPerPertemuan: number;
  profilLulusan: string;
  asesmen: string;
}

export interface CanonicalRmePlan {
  jpPerMinggu: number;
  jpPerPertemuan: number;
  menitPerJp: number;
  polaRoster?: number[];
  hariRoster?: string[];
  rosterRingkasan?: string;
  ganjilMonths: RmeMonthItem[];
  genapMonths: RmeMonthItem[];
  pekanGanjil: number;
  pekanGenap: number;
  totalPekan: number;
  jpGanjil: number;
  jpGenap: number;
  totalJp: number;
}

export interface CanonicalCurriculumPlan {
  subject: string;
  singkatanMapel: string;
  elemenList: ParsedCpElemen[];
  hasExplicitElements: boolean;
  units: CurriculumTpUnit[];
  sem1Units: CurriculumTpUnit[];
  sem2Units: CurriculumTpUnit[];
  rme: CanonicalRmePlan;
}

export const DEFAULT_FALLBACK_RME_GANJIL: RmeMonthItem[] = [
  { month: "Juli", totalWeeks: 4, nonEffective: 2, effective: 2, note: "MPLS & Pengenalan Lingkungan Belajar (2 Pekan)" },
  { month: "Agustus", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh (Peringatan HUT RI)" },
  { month: "September", totalWeeks: 4, nonEffective: 1, effective: 3, note: "Penilaian Sumatif Tengah Semester (PTS/STS) Ganjil (1 Pekan)" },
  { month: "Oktober", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh" },
  { month: "November", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Desember", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Sumatif Akhir Semester (SAS), Pembagian Rapor & Libur Semester 1 (3 Pekan)" }
];

export const DEFAULT_FALLBACK_RME_GENAP: RmeMonthItem[] = [
  { month: "Januari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Februari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Maret", totalWeeks: 5, nonEffective: 2, effective: 3, note: "Libur Awal Ramadhan & PTS/STS Genap (2 Pekan)" },
  { month: "April", totalWeeks: 4, nonEffective: 2, effective: 2, note: "Libur Hari Raya Idul Fitri & Ujian Akhir Jenjang (2 Pekan)" },
  { month: "Mei", totalWeeks: 5, nonEffective: 1, effective: 4, note: "Sumatif Akhir Tahun (SAT) Genap (1 Pekan)" },
  { month: "Juni", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Pengolahan Rapor, Wisuda & Libur Kenaikan Kelas (3 Pekan)" }
];

const DESCRIPTION_STARTER_RE =
  /^(?:peserta\s+didik|siswa|murid|students?|(?:di|pada)\s+akhir\b|akhir\s+fase|mereka\s+(?:dapat|mampu|juga|akan)|melalui\s+|dengan\s+|dalam\s+|selain\s+itu|hal\s+ini|kemampuan\s+tersebut|secara\s+mandiri|mampu\s+|dapat\s+)/i;

const DESCRIPTION_LABEL_RE =
  /^(?:[-•*]\s*)?(?:deskripsi(?:\s+(?:elemen|cp|capaian(?:\s+pembelajaran)?|singkat|umum|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?|capaian\s+pembelajaran(?:\s+(?:elemen|fase|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,2}))?|cp\s+(?:elemen|fase|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,2})|uraian(?:\s+(?:elemen|materi|cp|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?|penjelasan(?:\s+(?:elemen|cp|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?)(?:\s+\d+|\s+[A-Z]\d*)?\s*[:\-—–]\s*(.*)$/i;

const BOGUS_ELEMENT_NAME_RE =
  /^(?:[-•*]\s*)?(?:deskripsi(?:\b.*)?|capaian\s+pembelajaran(?:\b.*)?|cp\s+(?:elemen|fase|\b.+)|uraian(?:\b.*)?|penjelasan(?:\b.*)?|keterangan(?:\b.*)?|catatan(?:\b.*)?)$/i;

const TRAILING_DESC_LABEL_RE =
  /(?:—|–|-|\|)\s*(?:deskripsi(?:\s+(?:elemen|cp|capaian))?|capaian\s+pembelajaran|uraian(?:\s+elemen)?|penjelasan)\s*$/i;

const EXPLICIT_ELEMEN_HEADER_RE =
  /^(?:[-•*]\s*)?(?:nama\s+)?elemen(?:\s+\d+|\s+[A-Z](?=\s*[:.\-—–]))?\s*[:.\-—–]*\s*(.*)$/i;

const ELEMEN_SENTENCE_CONT_RE =
  /^(?:[-•*]\s*)?elemen\s+(?:ini|tersebut|yang|dalam|pada|adalah|merupakan|mencakup|berfokus|membahas|terkait|lain|lainnya|di\s+atas|berikut|pertama|kedua|ketiga|keempat)\b|^(?:[-•*]\s*)?elemen-elemen\b/i;

const NON_ELEMENT_COLON_PREFIX_RE =
  /^(?:deskripsi|uraian|penjelasan|capaian\s+pembelajaran|keterangan|catatan|contoh|misalnya|cakupan(?:\s+materi)?|ruang\s+lingkup|lingkup\s+materi|fokus(?:\s+kajian)?|indikator|tujuan|materi(?:\s+pokok)?|konten|kompetensi|meliputi|mencakup|terdiri\s+dari|antara\s+lain|di\s+antaranya|termasuk|seperti|yakni|yaitu|pada\s+elemen\s+ini|selain\s+itu)\b/i;

const COLON_DESC_ENDING_VERB_RE =
  /\b(?:meliputi|mencakup|terdiri\s+dari|antara\s+lain|di\s+antaranya|yaitu|yakni|seperti|berupa|adalah|merupakan|termasuk|contohnya|misalnya|sebagai\s+berikut)$/i;

const OPERATIONAL_VERB_STARTER_RE =
  /^(?:memahami|menganalisis|menerapkan|menyelesaikan|menjelaskan|mengidentifikasi|mengevaluasi|mengkreasi|menghitung|membandingkan|menyusun|merancang|menggunakan|mengomunikasikan|melakukan|menyajikan|menentukan|memecahkan|menunjukkan|mengolah|mengamati|mempertanyakan|mengenal|mengenali|membedakan|mengklasifikasikan|menginterpretasikan|mengembangkan|membuktikan|menyatakan|kemampuan)\b/i;

const PURE_TABLE_HEADER_RE =
  /^(?:no\.?\s*[\t|]\s*)?(?:nama\s+)?elemen(?:\s+cp)?(?:\s*[\t|]\s*(?:deskripsi(?:\s+elemen)?|capaian\s+pembelajaran|uraian|kompetensi|materi).*?)?$|^(?:deskripsi(?:\s+elemen)?|capaian\s+pembelajaran|uraian\s+elemen)\s*:?$/i;

function stripMarkdownDecorators(line: string): string {
  let s = (line || "").trim();
  s = s.replace(/^#{1,6}\s+/, "");
  s = s.replace(/\*\*([^*]+?)\*\*/g, "$1");
  s = s.replace(/__([^_]+?)__/g, "$1");
  s = s.replace(/^\*{2,}\s*/, "").replace(/\s*\*{2,}$/, "");
  return s.trim();
}

function isOperationalVerbDescription(text: string): boolean {
  const t = (text || "").trim();
  if (!t) return false;
  const words = t.split(/\s+/).filter(Boolean);
  return words.length >= 4 && OPERATIONAL_VERB_STARTER_RE.test(t);
}

function isBogusElementLabel(rawText: string): boolean {
  const t = stripMarkdownDecorators(rawText || "")
    .replace(/^[-•*]\s*/, "")
    .replace(/^\d+[\.\)]\s*/, "")
    .trim();
  if (!t) return true;
  if (BOGUS_ELEMENT_NAME_RE.test(t)) return true;
  if (TRAILING_DESC_LABEL_RE.test(t)) return true;
  if (DESCRIPTION_LABEL_RE.test(t)) return true;
  if (DESCRIPTION_STARTER_RE.test(t)) return true;
  if (ELEMEN_SENTENCE_CONT_RE.test(t)) return true;
  if (isLikelyDescriptionSentence(t)) return true;
  return false;
}

function getSubjectDefaultElements(subject: string = ""): Array<{ name: string; desc: string }> {
  const s = (subject || "").toLowerCase();
  if (s.includes("matematika") || s.includes("mtk")) {
    return [
      {
        name: "Bilangan",
        desc: "Peserta didik mampu membaca, menulis, membandingkan bilangan bulat, rasional, dan irasional, serta menggunakannya dalam menyelesaikan masalah kontekstual."
      },
      {
        name: "Aljabar",
        desc: "Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar, menggunakan sifat-sifat operasi untuk menghasilkan bentuk ekuivalen, serta menyelesaikan persamaan dan fungsi."
      },
      {
        name: "Pengukuran & Geometri",
        desc: "Peserta didik mampu menganalisis sifat bangun datar dan ruang, menerapkan teorema Pythagoras, pengukuran besaran geometri, serta transformasi geometri."
      },
      {
        name: "Analisis Data dan Peluang",
        desc: "Peserta didik mampu merumuskan pertanyaan, mengumpulkan, menyajikan, dan menganalisis data serta menentukan peluang empiris dan teoretis."
      }
    ];
  }
  if (s.includes("informatika") || s.includes("komputer") || s.includes("tik")) {
    return [
      {
        name: "Berpikir Komputasional",
        desc: "Peserta didik mampu menerapkan dekomposisi, pengenalan pola, abstraksi, dan perancangan algoritma untuk menyelesaikan persoalan komputasi secara sistematis."
      },
      {
        name: "Teknologi Informasi dan Komunikasi",
        desc: "Peserta didik mampu memanfaatkan aplikasi perkantoran terintegrasi, pengelolaan berkas digital, serta kolaborasi daring secara aman dan efektif."
      },
      {
        name: "Sistem Komputer & Jaringan",
        desc: "Peserta didik mampu menjelaskan komponen perangkat keras, perangkat lunak, mekanisme jaringan lokal dan internet, serta keamanan data pribadi."
      },
      {
        name: "Algoritma Pemrograman & Dampak Sosial",
        desc: "Peserta didik mampu mengembangkan program visual atau tekstual sederhana serta mengevaluasi dampak sosial dan etika penggunaan teknologi digital."
      }
    ];
  }
  if (s.includes("ipa") || s.includes("sains") || s.includes("biologi") || s.includes("fisika") || s.includes("kimia")) {
    return [
      {
        name: "Hakikat Sains & Zat",
        desc: "Peserta didik mampu menerapkan metode ilmiah, pengukuran besaran, serta menganalisis sifat zat, wujud, dan perubahan fisika maupun kimia."
      },
      {
        name: "Energi, Gaya & Gerak",
        desc: "Peserta didik mampu menganalisis konsep suhu, kalor, gaya, gerak, usaha, dan energi serta penerapannya dalam teknologi sederhana."
      },
      {
        name: "Sistem Kehidupan & Ekosistem",
        desc: "Peserta didik mampu menganalisis struktur sel, sistem organ makhluk hidup, interaksi ekosistem, dan upaya pelestarian lingkungan."
      },
      {
        name: "Keterampilan Proses Ilmiah",
        desc: "Peserta didik mampu mengamati, mempertanyakan, merencanakan penyelidikan, memproses data, mengevaluasi, dan mengomunikasikan hasil eksperimen."
      }
    ];
  }
  if (s.includes("inggris") || s.includes("english")) {
    return [
      {
        name: "Menyimak – Berbicara (Listening – Speaking)",
        desc: "Peserta didik mampu memahami ide pokok dan rincian informasi lisan serta berinteraksi secara santun dan percaya diri dalam berbagai konteks komunikasi."
      },
      {
        name: "Membaca – Memirsa (Reading – Viewing)",
        desc: "Peserta didik mampu membaca, memahami, dan mengevaluasi berbagai jenis teks multimodal (deskriptif, prosedur, recount, naratif) secara kritis."
      },
      {
        name: "Menulis – Mempresentasikan (Writing – Presenting)",
        desc: "Peserta didik mampu mengomunikasikan gagasan dan pengalaman melalui paragraf terstruktur serta mempresentasikannya secara lisan dan visual."
      }
    ];
  }
  if (s.includes("indonesia")) {
    return [
      {
        name: "Menyimak",
        desc: "Peserta didik mampu menganalisis, mengevaluasi, dan mengkreasi informasi berupa gagasan dari berbagai tipe teks lisan dan audiovisual."
      },
      {
        name: "Membaca dan Memirsa",
        desc: "Peserta didik mampu memahami, menganalisis, dan mengevaluasi gagasan serta pandangan dalam teks nonsastra dan sastra secara kritis."
      },
      {
        name: "Berbicara dan Mempresentasikan",
        desc: "Peserta didik mampu mengolah, menyajikan, dan mempertahankan gagasan, tanggapan, dan solusi secara santun, runtut, dan persuasif."
      },
      {
        name: "Menulis",
        desc: "Peserta didik mampu menulis gagasan, hasil pengamatan, dan karya kreatif dalam berbagai jenis teks secara logis, kritis, dan terstruktur."
      }
    ];
  }
  const mapelLabel = subject?.trim() || "Mata Pelajaran";
  return [
    {
      name: `Pemahaman Konsep Dasar ${mapelLabel}`,
      desc: `Peserta didik mampu memahami konsep esensial, terminologi, dan prinsip fundamental dalam bidang ${mapelLabel} secara mendalam.`
    },
    {
      name: `Analisis Fenomena & Studi Kasus ${mapelLabel}`,
      desc: `Peserta didik mampu menganalisis fenomena kontekstual, mengolah informasi, dan mengevaluasi argumen berbasis bukti pada ${mapelLabel}.`
    },
    {
      name: `Penerapan & Pemecahan Masalah ${mapelLabel}`,
      desc: `Peserta didik mampu menerapkan pengetahuan ${mapelLabel} untuk merancang solusi aplikatif terhadap permasalahan nyata di lingkungan sekitar.`
    },
    {
      name: `Komunikasi & Kreasi Karya ${mapelLabel}`,
      desc: `Peserta didik mampu menyusun laporan atau karya kreatif serta mempresentasikan gagasan secara efektif, kolaboratif, dan reflektif.`
    }
  ];
}

function makeElemenCode(name: string, index: number, usedCodes: Set<string>): string {
  const stopWords = new Set(["dan", "atau", "yang", "dalam", "untuk", "pada", "di", "ke", "dari", "serta", "the", "and", "of"]);
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !stopWords.has(w.toLowerCase()));

  let candidate = "";
  if (words.length >= 2) {
    candidate = words
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join("");
  } else if (words.length === 1) {
    candidate = words[0].slice(0, 3).toUpperCase();
  }
  if (!candidate || candidate.length < 2) {
    candidate = `E${index}`;
  }
  let unique = candidate;
  let suffix = 2;
  while (usedCodes.has(unique)) {
    unique = `${candidate.slice(0, 2)}${suffix++}`;
  }
  usedCodes.add(unique);
  return unique;
}

function cleanElementName(raw: string): string {
  let s = stripMarkdownDecorators(raw || "");
  s = s.replace(/^[-•*]\s*/, "");
  s = s.replace(/^\d+[\.\)]\s*/, "");
  s = s.replace(/^[A-Z][\.\)]\s+(?=[A-Z])/, "");
  if (!ELEMEN_SENTENCE_CONT_RE.test(s)) {
    const strippedElemen = s
      .replace(/^(?:nama\s+)?elemen(?:\s+\d+|\s+[A-Z](?=\s*[:.\-—–]))?\s*[:.\-—–]*\s*/i, "")
      .trim();
    if (strippedElemen) s = strippedElemen;
  }
  s = s.replace(/^\d+[\.\)]\s*/, "");
  s = s.replace(/\s*(?:—|–|-)\s*(?:deskripsi(?:\s+elemen)?|capaian\s+pembelajaran|uraian)\s*$/i, "");
  s = s.replace(/[:.\-—–]+$/, "").trim();
  if (/^\([^()]+\)$/.test(s)) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/\s+/g, " ");
  return s;
}

function isLikelyDescriptionSentence(text: string): boolean {
  const t = stripMarkdownDecorators(text || "");
  if (!t) return false;
  if (DESCRIPTION_STARTER_RE.test(t)) return true;
  if (isOperationalVerbDescription(t)) return true;
  if (ELEMEN_SENTENCE_CONT_RE.test(t)) return true;
  if (t.length > 78) return true;
  const wordCount = t.split(/\s+/).length;
  if (wordCount > 9) return true;
  if (/[.?!;]$/.test(t) && wordCount >= 6) return true;
  return false;
}

function isLikelyHeadingText(text: string): boolean {
  const t = stripMarkdownDecorators(text || "");
  if (t.length < 2 || t.length > 72) return false;
  if (DESCRIPTION_STARTER_RE.test(t)) return false;
  if (DESCRIPTION_LABEL_RE.test(t)) return false;
  if (ELEMEN_SENTENCE_CONT_RE.test(t)) return false;
  if (isOperationalVerbDescription(t)) return false;
  if (NON_ELEMENT_COLON_PREFIX_RE.test(t)) return false;
  if (COLON_DESC_ENDING_VERB_RE.test(t.replace(/[:.\-—–]+$/, "").trim())) return false;
  // Heading elemen tidak diawali huruf kecil (mencegah potongan sambungan kalimat PDF terbaca sebagai elemen)
  if (/^[a-z]/.test(t.replace(/^[-•*]\s*/, ""))) return false;
  if (/[?!;]$/.test(t)) return false;
  const words = t.replace(/[:.\-—–]+$/, "").split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 9) return false;
  if (t.endsWith(".") && words.length >= 5) return false;
  return true;
}

function splitInlineHeaderAndDesc(
  text: string,
  nextLine: string = ""
): { name: string; desc: string } | null {
  const t = stripMarkdownDecorators(text || "");
  if (!t) return null;

  // 0. Pola gabungan eksplisit "Nama Elemen — Deskripsi: ..." atau "Nama Elemen - Capaian Pembelajaran: ..."
  const explicitDescSep = t.match(
    /^(.{2,65}?)\s*(?:—|–|-|\|)\s*(?:deskripsi(?:\s+(?:elemen|cp))?|capaian\s+pembelajaran(?:\s+elemen)?|uraian(?:\s+elemen)?)\s*[:\-—–]\s*(.*)$/i
  );
  if (explicitDescSep) {
    const left = explicitDescSep[1].trim();
    const right = explicitDescSep[2].trim();
    if (isLikelyHeadingText(left)) {
      return { name: cleanElementName(left), desc: right };
    }
  }

  // 1. Pemisah titik dua ":"
  const colonIdx = t.indexOf(":");
  if (colonIdx > 0) {
    const left = t.slice(0, colonIdx).trim();
    const right = t.slice(colonIdx + 1).trim();
    if (
      isLikelyHeadingText(left) &&
      !NON_ELEMENT_COLON_PREFIX_RE.test(left) &&
      !COLON_DESC_ENDING_VERB_RE.test(left)
    ) {
      return { name: cleanElementName(left), desc: right };
    }
  }

  // 2. Pemisah em-dash / en-dash / strip spasi ("Bilangan — Peserta didik...")
  // Jangan pernah memecah nama elemen resmi majemuk/dwibahasa seperti "Menyimak – Berbicara (Listening – Speaking)"
  const nextLooksLikeDesc = Boolean(
    nextLine &&
      (DESCRIPTION_STARTER_RE.test(nextLine) ||
        DESCRIPTION_LABEL_RE.test(nextLine) ||
        isOperationalVerbDescription(nextLine))
  );
  if (!nextLooksLikeDesc) {
    const dashMatch = t.match(/^([^—–\-]{2,65}?)\s+(?:—|–|-)\s+(.+)$/);
    if (dashMatch) {
      const left = dashMatch[1].trim();
      const right = dashMatch[2].trim();
      const rightLooksBilingualTitle =
        /^[A-ZÀ-ÿ][A-Za-zÀ-ÿ\s,&/-]{1,35}\s*\([^)]{3,40}\)$/.test(right);
      const rightIsClearlyDesc =
        DESCRIPTION_STARTER_RE.test(right) ||
        isOperationalVerbDescription(right) ||
        (isLikelyDescriptionSentence(right) && !rightLooksBilingualTitle);
      if (isLikelyHeadingText(left) && rightIsClearlyDesc) {
        return { name: cleanElementName(left), desc: right };
      }
    }
  }

  return null;
}

/**
 * Mem-parse teks CP Per Elemen dari berbagai format input guru (multi-baris, satu baris,
 * pasangan Elemen/Deskripsi, salinan tabel Word/PDF BSKAP, maupun paragraf bebas)
 * tanpa PERNAH memecah nama elemen dan deskripsinya menjadi 2 elemen/kode berbeda.
 */
export function parseCpElemen(
  rawCpElemen?: string,
  subject: string = ""
): { elemenList: ParsedCpElemen[]; hasExplicitElements: boolean } {
  const normalized = String(rawCpElemen || "").replace(/\r\n?/g, "\n").trim();
  const usedCodes = new Set<string>();

  if (!normalized) {
    const defaults = getSubjectDefaultElements(subject);
    return {
      elemenList: defaults.map((d, i) => ({
        index: i + 1,
        kodeElemen: makeElemenCode(d.name, i + 1, usedCodes),
        name: d.name,
        desc: d.desc
      })),
      hasExplicitElements: false
    };
  }

  const rawLines = normalized.split("\n");
  // Simpan pasangan (text, precededByBlankLine) untuk deteksi heading multi-paragraf
  const lines: Array<{ text: string; afterBlank: boolean }> = [];
  let sawBlank = true;
  for (const r of rawLines) {
    const trimmed = stripMarkdownDecorators(r);
    if (!trimmed) {
      sawBlank = true;
      continue;
    }
    if (PURE_TABLE_HEADER_RE.test(trimmed)) {
      sawBlank = true;
      continue;
    }
    lines.push({ text: trimmed, afterBlank: sawBlank });
    sawBlank = false;
  }

  if (lines.length === 0) {
    const defaults = getSubjectDefaultElements(subject);
    return {
      elemenList: defaults.map((d, i) => ({
        index: i + 1,
        kodeElemen: makeElemenCode(d.name, i + 1, usedCodes),
        name: d.name,
        desc: d.desc
      })),
      hasExplicitElements: false
    };
  }

  interface RawEntry {
    name: string;
    descParts: string[];
    isNumbered: boolean;
    entryNumber: number | null;
    hasNestedNumbered: boolean;
    lastNestedNumber: number;
    explicitMarker: boolean;
  }

  const entries: RawEntry[] = [];
  const orphanParts: string[] = [];

  const appendDesc = (entry: RawEntry | undefined, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (entry) {
      entry.descParts.push(clean);
    } else {
      orphanParts.push(clean);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const { text, afterBlank } = lines[i];
    const nextLine = lines[i + 1]?.text || "";
    const current = entries[entries.length - 1];

    // 1. Baris berlabel "Deskripsi:" / "Capaian Pembelajaran:" / "Uraian:" -> WAJIB menempel pada elemen aktif
    const descLabelMatch = text.match(DESCRIPTION_LABEL_RE);
    if (descLabelMatch) {
      const body = (descLabelMatch[1] || "").trim();
      if (body) appendDesc(current, body);
      continue;
    }

    // 2. Format salinan tabel (Tab atau Pipe): "Nama Elemen \t Deskripsi..."
    if (text.includes("\t") || (text.includes("|") && !text.startsWith("http"))) {
      const sep = text.includes("\t") ? /\t+/ : /\s*\|\s*/;
      const cols = text
        .split(sep)
        .map((c) => stripMarkdownDecorators(c))
        .filter((c) => c.length > 0 && !/^\d{1,2}\.?$/.test(c));
      if (cols.length >= 2) {
        const leftClean = cleanElementName(cols[0]);
        const rightClean = cols.slice(1).join(" ").trim();
        if (leftClean && isLikelyHeadingText(leftClean) && !isLikelyDescriptionSentence(leftClean)) {
          const numMatch = text.match(/^(\d+)[\.\)]/);
          entries.push({
            name: leftClean,
            descParts: rightClean ? [rightClean] : [],
            isNumbered: Boolean(numMatch),
            entryNumber: numMatch ? parseInt(numMatch[1], 10) : null,
            hasNestedNumbered: false,
            lastNestedNumber: 0,
            explicitMarker: true
          });
          continue;
        }
      }
    }

    // 3. Baris berawalan eksplisit "Elemen 1 — ..." / "Elemen: ..." / "Nama Elemen: ..."
    //    Jangan pernah menangkap kalimat deskripsi seperti "Elemen ini membahas..."
    const explicitMatch = !ELEMEN_SENTENCE_CONT_RE.test(text)
      ? text.match(EXPLICIT_ELEMEN_HEADER_RE)
      : null;
    if (explicitMatch && /^[-•*]?\s*(?:nama\s+)?elemen\b/i.test(text)) {
      const remainder = (explicitMatch[1] || "").trim();
      if (!remainder) {
        entries.push({
          name: `Elemen ${entries.length + 1}`,
          descParts: [],
          isNumbered: false,
          entryNumber: null,
          hasNestedNumbered: false,
          lastNestedNumber: 0,
          explicitMarker: true
        });
        continue;
      }
      const split = splitInlineHeaderAndDesc(remainder, nextLine);
      if (split && split.name) {
        entries.push({
          name: split.name,
          descParts: split.desc ? [split.desc] : [],
          isNumbered: false,
          entryNumber: null,
          hasNestedNumbered: false,
          lastNestedNumber: 0,
          explicitMarker: true
        });
      } else {
        const cleaned = cleanElementName(remainder);
        entries.push({
          name: cleaned || `Elemen ${entries.length + 1}`,
          descParts: [],
          isNumbered: false,
          entryNumber: null,
          hasNestedNumbered: false,
          lastNestedNumber: 0,
          explicitMarker: true
        });
      }
      continue;
    }

    // 4. Baris kalimat deskripsi ("Peserta didik...", "Di akhir fase...", "Mereka...", atau kalimat KKO >= 4 kata)
    if (
      DESCRIPTION_STARTER_RE.test(text) ||
      ELEMEN_SENTENCE_CONT_RE.test(text) ||
      isOperationalVerbDescription(text)
    ) {
      appendDesc(current, text);
      continue;
    }

    const numPrefixMatch = text.match(/^(\d+)[\.\)]\s+/);
    const lineIsNumbered = Boolean(numPrefixMatch);
    const lineNum = numPrefixMatch ? parseInt(numPrefixMatch[1], 10) : null;

    // 4b. Sub-poin bernomor di dalam deskripsi elemen (baik elemen tak-bernomor maupun elemen bernomor yang punya sub-list 1., 2., 3. seperti Keterampilan Proses IPA)
    if (lineIsNumbered && lineNum !== null && current) {
      const startsNestedInsideUnnumbered =
        !current.isNumbered && (current.descParts.length === 0 || current.hasNestedNumbered);
      const startsNestedRestartAtOne =
        current.isNumbered && current.descParts.length === 0 && lineNum === 1;
      const continuesNestedSequence =
        current.hasNestedNumbered &&
        lineNum === current.lastNestedNumber + 1 &&
        (!afterBlank || text.includes(":"));

      if (startsNestedInsideUnnumbered || startsNestedRestartAtOne || continuesNestedSequence) {
        current.hasNestedNumbered = true;
        current.lastNestedNumber = lineNum;
        appendDesc(current, text);
        continue;
      }
    }

    // 5. Satu baris "Nama Elemen: Deskripsi" atau "Nama Elemen:" atau "Nama Elemen — Deskripsi"
    const inlineSplit = splitInlineHeaderAndDesc(text, nextLine);
    if (inlineSplit && inlineSplit.name && !isLikelyDescriptionSentence(inlineSplit.name)) {
      const hasDescOrNextIsDesc =
        inlineSplit.desc.length > 0 ||
        text.trim().endsWith(":") ||
        Boolean(
          nextLine &&
            (DESCRIPTION_STARTER_RE.test(nextLine) ||
              DESCRIPTION_LABEL_RE.test(nextLine) ||
              isOperationalVerbDescription(nextLine) ||
              nextLine.length > 55)
        );

      if (hasDescOrNextIsDesc) {
        // Jika elemen sebelumnya adalah placeholder "Elemen N" kosong, isi namanya
        if (current && /^Elemen\s+\d+$/i.test(current.name) && current.descParts.length === 0) {
          current.name = inlineSplit.name;
          if (inlineSplit.desc) current.descParts.push(inlineSplit.desc);
        } else {
          entries.push({
            name: inlineSplit.name,
            descParts: inlineSplit.desc ? [inlineSplit.desc] : [],
            isNumbered: lineIsNumbered,
            entryNumber: lineNum,
            hasNestedNumbered: false,
            lastNestedNumber: 0,
            explicitMarker: true
          });
        }
        continue;
      }
    }

    // 6. Baris heading polos (tanpa titik dua, mis. copy-paste PDF Kemendikbud: "Bilangan\nPeserta didik...")
    if (isLikelyHeadingText(text) && nextLine) {
      const nextNumMatch = nextLine.match(/^(\d+)[\.\)]\s+/);
      const nextIsNestedRestart = Boolean(nextNumMatch && parseInt(nextNumMatch[1], 10) === 1);
      const nextIsDesc =
        DESCRIPTION_STARTER_RE.test(nextLine) ||
        DESCRIPTION_LABEL_RE.test(nextLine) ||
        isOperationalVerbDescription(nextLine) ||
        nextLine.length > 65 ||
        (Boolean(nextNumMatch) && (!lineIsNumbered || nextIsNestedRestart)) ||
        (nextLine.endsWith(".") && nextLine.split(/\s+/).length >= 6);

      const prevLineText = lines[i - 1]?.text || "";
      const prevEndedSentence = /[.:;!?]$/.test(prevLineText);
      const prevEndsMidPhrase =
        /[,;:\-—–]$|\b(?:dan|atau|serta|yang|di|ke|dari|pada|untuk|dengan|dalam|secara|melalui|sebagai|oleh|tetapi|namun|karena|bahwa|tentang)$/i.test(
          prevLineText.trim()
        );
      const safeBoundary =
        i === 0 ||
        afterBlank ||
        !current ||
        prevEndedSentence ||
        (current.descParts.length > 0 && !prevEndsMidPhrase && text.split(/\s+/).length <= 5);

      if (nextIsDesc && safeBoundary) {
        const cleaned = cleanElementName(text);
        if (cleaned) {
          if (current && /^Elemen\s+\d+$/i.test(current.name) && current.descParts.length === 0) {
            current.name = cleaned;
          } else {
            entries.push({
              name: cleaned,
              descParts: [],
              isNumbered: lineIsNumbered,
              entryNumber: lineNum,
              hasNestedNumbered: false,
              lastNestedNumber: 0,
              explicitMarker: lineIsNumbered
            });
          }
          continue;
        }
      }
    }

    // 7. Sisanya merupakan lanjutan kalimat deskripsi elemen aktif
    appendDesc(current, text);
  }

  // Konsolidasi & deduplikasi elemen (gabungkan jika nama elemen sama atau jika ada nama tidak valid)
  const merged: Array<{ name: string; desc: string; explicitMarker: boolean }> = [];
  const indexByNormName = new Map<string, number>();

  for (const e of entries) {
    const name = cleanElementName(e.name);
    const desc = e.descParts.join(" ").replace(/\s+/g, " ").trim();
    if (!name) continue;

    // Pengaman akhir: jika nama terlihat seperti kalimat deskripsi, tempelkan ke elemen sebelumnya
    if (isLikelyDescriptionSentence(name) && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.desc = [prev.desc, name, desc].filter(Boolean).join(" ").trim();
      continue;
    }

    const norm = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const existingIdx = indexByNormName.get(norm);
    if (existingIdx !== undefined) {
      if (desc) {
        merged[existingIdx].desc = [merged[existingIdx].desc, desc].filter(Boolean).join(" ").trim();
      }
      continue;
    }

    indexByNormName.set(norm, merged.length);
    merged.push({ name, desc, explicitMarker: e.explicitMarker });
  }

  if (merged.length === 0) {
    // Paragraf bebas tanpa struktur elemen
    const freeText = orphanParts.join(" ").replace(/\s+/g, " ").trim() || normalized;
    const label = subject?.trim() || "Capaian Pembelajaran Utama";
    return {
      elemenList: [
        {
          index: 1,
          kodeElemen: makeElemenCode(label, 1, usedCodes),
          name: label,
          desc: freeText
        }
      ],
      hasExplicitElements: false
    };
  }

  const elemenList: ParsedCpElemen[] = merged.map((m, idx) => ({
    index: idx + 1,
    kodeElemen: makeElemenCode(m.name, idx + 1, usedCodes),
    name: m.name,
    desc:
      m.desc ||
      `Peserta didik mampu memahami, menganalisis, dan menerapkan konsep ${m.name} secara kontekstual sesuai Capaian Pembelajaran ${subject || "mata pelajaran"}.`
  }));

  const hasExplicitElements =
    elemenList.length >= 2 || (elemenList.length === 1 && merged[0].explicitMarker);

  return { elemenList, hasExplicitElements };
}

/**
 * Memformat daftar elemen CP menjadi blok teks terstruktur dan tidak ambigu untuk prompt AI.
 */
export function formatCpElemenForPrompt(rawCpElemen?: string, subject: string = ""): string {
  const { elemenList } = parseCpElemen(rawCpElemen, subject);
  return elemenList
    .map(
      (e) =>
        `${e.index}. [Kode Elemen: ${e.kodeElemen}] Nama Elemen: ${e.name}\n   Deskripsi CP Elemen: ${e.desc}`
    )
    .join("\n");
}

/**
 * Mem-parse daftar urutan Bab/Materi dari kolom Instruksi Khusus guru.
 */
export function parseCustomInstructionsBabs(customInstructions?: string): ParsedCustomBab[] {
  const raw = String(customInstructions || "").trim();
  if (!raw) return [];

  const rawLines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let currentSem: "1" | "2" | null = null;
  const result: ParsedCustomBab[] = [];

  for (const line of rawLines) {
    const isBabLine = /^(?:bab\s*\d+|materi\s*\d+|\d+[\.\)])/i.test(line);
    if (!isBabLine && /semester\s*(1|i\b|ganjil)/i.test(line)) {
      currentSem = "1";
      continue;
    }
    if (!isBabLine && /semester\s*(2|ii\b|genap)/i.test(line)) {
      currentSem = "2";
      continue;
    }
    if (!isBabLine) continue;

    const explicitJpMatch = line.match(/\(?\b(\d{1,2})\s*JP\b/i);
    const explicitJp = explicitJpMatch ? parseInt(explicitJpMatch[1], 10) : undefined;
    let cleanTitle = line
      .replace(/^(?:bab\s*\d+[:.\-—]*|materi\s*\d+[:.\-—]*|\d+[\.\)])\s*/i, "")
      .replace(/\(\s*\d+\s*JP[^)]*\)/gi, "")
      .replace(/\b\d+\s*JP\b/gi, "")
      .replace(/[\-—:]+$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanTitle) cleanTitle = `Materi Pokok ${result.length + 1}`;

    result.push({
      nomor: result.length + 1,
      title: cleanTitle,
      semester: currentSem,
      explicitJp
    });
  }

  return result;
}

function stripHtmlTags(html: string): string {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&times;/gi, "×")
    .replace(/&bull;/gi, "•")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function splitCombinedMateriAndTp(cellHtml: string, plainText: string): { materi: string; tp: string } {
  // Cek pola <strong>Bab X: Judul</strong> — Deskripsi/TP
  const strongMatch = cellHtml.match(/<strong[^>]*>([\s\S]*?)<\/strong>([\s\S]*)/i);
  if (strongMatch) {
    const titlePart = stripHtmlTags(strongMatch[1])
      .replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "")
      .trim();
    const restPart = stripHtmlTags(strongMatch[2])
      .replace(/^[\s\-—–:]+/, "")
      .replace(/\(\s*\d+\s*Pertemuan\s*[•\-—][^)]*\)\s*$/i, "")
      .trim();
    if (titlePart && titlePart.length <= 120 && !DESCRIPTION_STARTER_RE.test(titlePart)) {
      return { materi: titlePart, tp: restPart || titlePart };
    }
  }

  // Cek pola teks biasa "Bab 1: Judul — Peserta didik..."
  const dashSplit = plainText.match(/^([^—–\n]{3,110}?)\s*(?:—|–|\n)\s*(.+)$/s);
  if (dashSplit) {
    const left = dashSplit[1]
      .replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "")
      .trim();
    const right = dashSplit[2].trim();
    if (left && !DESCRIPTION_STARTER_RE.test(left)) {
      return { materi: left, tp: right };
    }
  }

  // Cek pola titik dua "Judul: Peserta didik..."
  const colonSplit = plainText.match(/^([^:\n]{3,90}?)\s*:\s*(.+)$/s);
  if (colonSplit) {
    const left = colonSplit[1]
      .replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "")
      .trim();
    const right = colonSplit[2].trim();
    if (left && !DESCRIPTION_STARTER_RE.test(left) && right.length >= 15) {
      return { materi: left, tp: right };
    }
  }

  // Jika hanya berupa kalimat TP, ambil frasa topik ringkas
  const cleanMateri = plainText
    .replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "")
    .replace(/^(?:peserta\s+didik|siswa|murid)\s+(?:dapat\s+|mampu\s+)?/i, "")
    .split(/[.;\n]/)[0]
    .slice(0, 85)
    .trim();
  return { materi: cleanMateri, tp: plainText };
}

function parseJpCellNumber(rawCell: string, isDedicatedJpCol: boolean): number {
  const txt = (rawCell || "").trim();
  if (!txt || txt === "-" || txt === "—") return 0;

  // Prioritaskan hasil akhir jika ditulis sebagai rumus (mis. "3 JP × 4 Pertemuan = 12 JP")
  const eqExplicit = txt.match(/=\s*(\d{1,3})\s*(?:JP|Jam(?:\s+Pelajaran)?)\b(?!\s*\/)/i);
  if (eqExplicit) {
    const v = parseInt(eqExplicit[1], 10);
    if (v >= 1 && v <= 300) return v;
  }

  const jpExplicit = txt.match(/\b(\d{1,3})\s*(?:JP|Jam(?:\s+Pelajaran)?)\b(?!\s*\/)/i);
  if (jpExplicit) {
    const v = parseInt(jpExplicit[1], 10);
    if (v >= 1 && v <= 300) return v;
  }

  if (isDedicatedJpCol) {
    // Hindari menangkap rentang skor/persentase seperti "56 - 70%" atau "100%"
    if (/%/.test(txt) || /^\s*\d+\s*[-–—]\s*\d+/.test(txt)) return 0;
    const bareNum = txt.match(/^\s*(\d{1,3})(?:\s*(?:\(|\/|$))/);
    if (bareNum) {
      const v = parseInt(bareNum[1], 10);
      if (v >= 1 && v <= 300) return v;
    }
  }
  return 0;
}

function parseSemesterValue(raw: string): "1" | "2" | null {
  const s = (raw || "").trim();
  if (!s) return null;
  if (/^(?:sem(?:ester)?\s*)?(2|II|Genap)(?:\s*\(.*\))?$/i.test(s) || /\b(?:semester\s*2|genap)\b/i.test(s)) {
    return "2";
  }
  if (/^(?:sem(?:ester)?\s*)?(1|I|Ganjil)(?:\s*\(.*\))?$/i.test(s) || /\b(?:semester\s*1|ganjil)\b/i.test(s)) {
    return "1";
  }
  return null;
}

interface ParsedTableCell {
  tag: "th" | "td";
  innerHtml: string;
  text: string;
  rowspan: number;
  colspan: number;
}

interface ParsedTableGridRow {
  rawHtml: string;
  rawCells: ParsedTableCell[];
  gridCells: ParsedTableCell[];
  allTh: boolean;
}

/**
 * Mem-parse tabel HTML menjadi matriks 2D yang memperluas atribut `rowspan` & `colspan`
 * secara akurat agar sel yang digabung (seperti Elemen CP / Semester pada tabel AI)
 * tidak menggeser indeks kolom baris berikutnya.
 */
function parseHtmlTableToGrid(tableHtml: string): ParsedTableGridRow[] {
  const trMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const rows: ParsedTableGridRow[] = [];
  const pendingSpans: Array<{ cell: ParsedTableCell; remaining: number } | undefined> = [];

  for (const rowHtml of trMatches) {
    const rawCells: ParsedTableCell[] = [];
    const cellRegex = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const tag = cellMatch[1].toLowerCase() as "th" | "td";
      const attrs = cellMatch[2] || "";
      const innerHtml = cellMatch[3] || "";
      const rsMatch = attrs.match(/\browspan\s*=\s*["']?(\d+)/i);
      const csMatch = attrs.match(/\bcolspan\s*=\s*["']?(\d+)/i);
      const rowspan = Math.max(1, Math.min(50, rsMatch ? parseInt(rsMatch[1], 10) : 1));
      const colspan = Math.max(1, Math.min(50, csMatch ? parseInt(csMatch[1], 10) : 1));
      rawCells.push({
        tag,
        innerHtml,
        text: stripHtmlTags(innerHtml),
        rowspan,
        colspan
      });
    }

    const gridCells: ParsedTableCell[] = [];
    const maxPending = pendingSpans.length;
    for (let c = 0; c < maxPending; c++) {
      const active = pendingSpans[c];
      if (active && active.remaining > 0) {
        gridCells[c] = active.cell;
        active.remaining -= 1;
        if (active.remaining <= 0) pendingSpans[c] = undefined;
      }
    }

    let colIdx = 0;
    for (const cell of rawCells) {
      while (gridCells[colIdx] !== undefined) {
        colIdx += 1;
      }
      for (let span = 0; span < cell.colspan; span++) {
        gridCells[colIdx + span] = cell;
        if (cell.rowspan > 1) {
          pendingSpans[colIdx + span] = { cell, remaining: cell.rowspan - 1 };
        }
      }
      colIdx += cell.colspan;
    }

    // Pastikan tidak ada slot lubang undefined di gridCells
    for (let c = 0; c < gridCells.length; c++) {
      if (!gridCells[c]) {
        gridCells[c] = { tag: "td", innerHtml: "", text: "", rowspan: 1, colspan: 1 };
      }
    }

    rows.push({
      rawHtml: rowHtml,
      rawCells,
      gridCells,
      allTh: rawCells.length > 0 && rawCells.every((c) => c.tag === "th")
    });
  }

  return rows;
}

/**
 * Mengekstrak daftar unit kurikulum (Kode TP, Elemen, Materi Pokok, TP, JP, Semester)
 * dari HTML tabel TP / ATP / PROTA / PROSEM secara sadar-tabel, sadar-kolom, dan sadar-rowspan/colspan:
 * - Melewati tabel Identitas, RME Bulanan (Bagian B Prota), Rekapitulasi Per Elemen (Bagian D ATP/TP), Panduan Kode, dan TTD.
 * - Menggunakan kolom "Materi Pokok / Topik" (bukan menggabungkan semua ke Elemen CP).
 */
export function extractCurriculumUnitsFromHtml(html?: string): ExtractedCurriculumUnit[] {
  if (!html || !html.includes("<table")) return [];

  const units: ExtractedCurriculumUnit[] = [];
  const tableRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let match: RegExpExecArray | null;

  while ((match = tableRegex.exec(html)) !== null) {
    const tableHtml = match[0];
    const tableStart = match.index;

    // Lewati tabel tanda tangan
    if (
      /ttd-table|signature-table|border\s*:\s*(?:none|0)/i.test(tableHtml.slice(0, 220)) &&
      /kepala\s+sekolah|mengetahui/i.test(tableHtml)
    ) {
      continue;
    }

    // Periksa heading/section-title tepat sebelum tabel (mendukung <h1>-<h6>, .section-title, maupun <div>/<p> bergaya heading)
    const beforeSlice = html.slice(Math.max(0, tableStart - 800), tableStart);
    const strictHeadingMatches = beforeSlice.match(
      /<(?:h[1-6]|div[^>]*section-title[^>]*)[^>]*>([\s\S]*?)<\/(?:h[1-6]|div)>/gi
    );
    let prevHeading =
      strictHeadingMatches && strictHeadingMatches.length > 0
        ? stripHtmlTags(strictHeadingMatches[strictHeadingMatches.length - 1])
        : "";
    if (!prevHeading) {
      const looseHeadingMatches = beforeSlice.match(/<(div|p)\b[^>]*>([^<]{3,160}|<strong[^>]*>[\s\S]{3,160}?<\/strong>)<\/\1>/gi);
      if (looseHeadingMatches && looseHeadingMatches.length > 0) {
        const lastCandidate = stripHtmlTags(looseHeadingMatches[looseHeadingMatches.length - 1]);
        if (lastCandidate.length >= 3 && lastCandidate.length <= 160) {
          prevHeading = lastCandidate;
        }
      }
    }

    if (
      /identitas|distribusi\s+minggu\s+efektif|analisis\s+minggu\s+efektif|rekapitulasi\s+(?:alokasi\s+waktu\s+per\s+elemen|rencana\s+pekan|jp\s+per\s+elemen|minggu\s+efektif)|kalender\s+pendidikan|panduan\s+kode|interval\s+predikat|deskripsi\s+level|rasional\s+mata\s+pelajaran|tujuan\s+mata\s+pelajaran|karakteristik\s+mata\s+pelajaran|penjabaran\s+kko|keterkaitan\s+dengan\s+8\s+dimensi|distribusi\s+roster/i.test(
        prevHeading
      )
    ) {
      continue;
    }

    let currentSem: "1" | "2" | null = parseSemesterValue(prevHeading);

    const gridRows = parseHtmlTableToGrid(tableHtml);
    if (gridRows.length < 2) continue;

    // Cari baris-baris header utama (bisa 1 atau 2 baris untuk header bertingkat seperti Prosem;
    // jangan pernah memasukkan baris banner 1-sel full-width seperti <th colspan="7">SEMESTER 1</th> sebagai header!)
    let firstHeaderRow = -1;
    let lastHeaderRow = -1;
    for (let r = 0; r < Math.min(3, gridRows.length); r++) {
      const gr = gridRows[r];
      const isFullWidthBanner =
        gr.rawCells.length === 1 && gr.rawCells[0].colspan >= 3;
      if (isFullWidthBanner) {
        if (firstHeaderRow !== -1) break;
        continue;
      }
      if (gr.allTh && gr.gridCells.length >= 3 && (firstHeaderRow === -1 ? gr.rawCells.length >= 3 : gr.rawCells.length >= 2)) {
        if (firstHeaderRow === -1) firstHeaderRow = r;
        lastHeaderRow = r;
      } else if (firstHeaderRow !== -1) {
        break;
      }
    }

    let headers: string[] = [];
    if (firstHeaderRow !== -1) {
      const colCount = Math.max(
        ...gridRows.slice(firstHeaderRow, lastHeaderRow + 1).map((gr) => gr.gridCells.length)
      );
      headers = Array.from({ length: colCount }, (_, cIdx) => {
        const parts: string[] = [];
        for (let r = firstHeaderRow; r <= lastHeaderRow; r++) {
          const txt = (gridRows[r].gridCells[cIdx]?.text || "").trim().toLowerCase();
          if (txt && !parts.includes(txt)) {
            parts.push(txt);
          }
        }
        return parts.join(" ").trim();
      });
    } else {
      // Tabel tanpa <th> -> cek baris 0
      const firstRow = gridRows[0];
      if (firstRow.gridCells.length < 3) continue;
      const firstCells = firstRow.gridCells.map((c) => c.text.toLowerCase());
      const looksLikeHeader = firstCells.some((c) =>
        /tujuan\s+pembelajaran|materi|topik|kode\s*tp|alokasi|\bjp\b/i.test(c)
      );
      if (!looksLikeHeader) continue;
      firstHeaderRow = 0;
      lastHeaderRow = 0;
      headers = firstCells;
    }

    const headerJoined = headers.join(" | ");
    if (!currentSem) {
      currentSem = parseSemesterValue(headerJoined);
    }
    if (!currentSem) {
      const hasSem1Months = /\b(?:jul(?:i)?|agus(?:tus)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)\b/i.test(
        headerJoined
      );
      const hasSem2Months = /\b(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?)\b/i.test(
        headerJoined
      );
      if (hasSem1Months && !hasSem2Months) currentSem = "1";
      else if (hasSem2Months && !hasSem1Months) currentSem = "2";
    }
    const hasCurriculumCols = headers.some((h) =>
      /tujuan\s+pembelajaran|rumusan\s+tp|materi(?:\s+pokok)?|pokok\s+bahasan|ruang\s+lingkup|kode\s*tp/i.test(h)
    );
    // Lewati tabel non-kurikulum berdasarkan header kolom (jangan tolak tabel Prosem yang punya kolom Tujuan Pembelajaran)
    if (
      /nama\s+bulan|minggu\s+kalender|jumlah\s+minggu|minggu\s+efektif|tdk\s+efektif|jumlah\s+tp|persentase|jp\s+sem\s*1|interval\s+nilai|kategori\s+capaian|nama\s+agenda|kegiatan\s+sekolah|dimensi\s+profil|uraian\s+rasional|format\s+kode|kode\s+elemen|rentang\s+jam|estimasi\s+durasi/i.test(
        headerJoined
      ) ||
      (!hasCurriculumCols && /\bbulan\b/i.test(headerJoined))
    ) {
      continue;
    }

    // Petakan indeks kolom
    let colKode = -1;
    let colElemen = -1;
    let colMateri = -1;
    let colTp = -1;
    let colJp = -1;
    let colSem = -1;

    headers.forEach((h, idx) => {
      if (colKode === -1 && /\bkode\b/i.test(h)) colKode = idx;
      if (colElemen === -1 && /\belemen\b/i.test(h) && !/deskripsi|uraian|kko|kode/i.test(h)) {
        colElemen = idx;
      }
      if (
        colMateri === -1 &&
        /materi(?:\s+pokok)?|topik|pokok\s+bahasan|ruang\s+lingkup|lingkup\s+materi|\bbab\b|\bkonten(?:\s+esensial)?\b/i.test(h)
      ) {
        colMateri = idx;
      }
      if (colTp === -1 && /tujuan\s+pembelajaran|rumusan\s+tp|alur\s+tujuan/i.test(h)) {
        colTp = idx;
      }
      // Prioritaskan kolom yang secara eksplisit menyebut JP / Jam Pelajaran agar tidak tertukar "Alokasi Pertemuan"
      if (colJp === -1 && /(?:\bjp\b|jam\s+pelajaran|jumlah\s+jam)/i.test(h) && !/pertemuan/i.test(h)) {
        colJp = idx;
      }
      if (colSem === -1 && /^(?:sem(?:ester)?|smt)$/i.test(h.trim())) {
        colSem = idx;
      }
    });
    if (colJp === -1) {
      headers.forEach((h, idx) => {
        if (colJp === -1 && /\balokasi\b/i.test(h) && !/pertemuan|pekan|minggu/i.test(h)) {
          colJp = idx;
        }
      });
    }
    if (colSem === -1) {
      headers.forEach((h, idx) => {
        // Jangan pernah menganggap kolom matriks bulan/minggu Prosem ber-header gabungan ("semester 1 (ganjil) jul 1") sebagai kolom Semester!
        const looksLikeCalendarCol =
          /\b(?:jul(?:i)?|agus(?:tus)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?|jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|bulan|minggu|pekan|m\d)\b/i.test(
            h
          ) || /\b[1-5]\b/.test(h);
        if (
          colSem === -1 &&
          !looksLikeCalendarCol &&
          h.length <= 24 &&
          /\b(?:sem(?:ester)?|smt)\b/i.test(h) &&
          !/\bno\b|tujuan|materi|pokok/i.test(h)
        ) {
          colSem = idx;
        }
      });
    }

    // Pastikan ini benar-benar tabel TP / ATP / Prota / Prosem
    if (colTp === -1 && colMateri === -1) continue;

    for (let r = lastHeaderRow + 1; r < gridRows.length; r++) {
      const row = gridRows[r];
      if (row.rawCells.length === 0) continue;

      const rowPlain = stripHtmlTags(row.rawHtml);

      // Deteksi baris banner Semester terlebih dahulu (baik memakai <td> maupun <th colspan="...">)
      const isBannerRow =
        row.rawCells.length === 1 ||
        (row.rawCells[0].colspan >= 4 && row.rawCells.length <= 2);
      if (isBannerRow) {
        const bannerSem = parseSemesterValue(rowPlain);
        if (bannerSem && !/subtotal|total|jumlah/i.test(rowPlain)) {
          currentSem = bannerSem;
        }
        continue;
      }

      // Lewati baris sub-header murni <th>
      if (row.allTh) continue;

      // Lewati baris subtotal, total, asesmen tengah/akhir semester, libur
      if (
        /subtotal|total\s+alokasi|total\s+keseluruhan|jumlah\s+(?:semester|jp|pekan)|pekan\s+efektif|asesmen\s+sumatif\s+tengah|sumatif\s+tengah\s+semester|sumatif\s+akhir\s+(?:semester|tahun)|penilaian\s+tengah\s+semester|penilaian\s+akhir\s+semester|pembagian\s+rapor|libur\s+(?:semester|kenaikan|idul\s+fitri|ramadhan)|cadangan\s+asesmen/i.test(
          rowPlain
        )
      ) {
        continue;
      }

      const cells = row.gridCells;

      const kodeTp = colKode >= 0 && colKode < cells.length ? cells[colKode].text.trim() : "";
      const elemenRaw = colElemen >= 0 && colElemen < cells.length ? cells[colElemen].text.trim() : "";
      const jpRaw = colJp >= 0 && colJp < cells.length ? cells[colJp].text.trim() : "";
      const semRaw = colSem >= 0 && colSem < cells.length ? cells[colSem].text.trim() : "";

      let jp = parseJpCellNumber(jpRaw, colJp >= 0);
      if (jp === 0 && colJp === -1) {
        for (const c of cells) {
          const parsed = parseJpCellNumber(c.text, false);
          if (parsed > 0) {
            jp = parsed;
            break;
          }
        }
      }

      const sem = parseSemesterValue(semRaw) || currentSem;

      let materiPokok = "";
      let tujuanPembelajaran = "";

      if (colMateri >= 0 && colMateri === colTp && colMateri < cells.length) {
        const split = splitCombinedMateriAndTp(cells[colMateri].innerHtml, cells[colMateri].text);
        materiPokok = split.materi;
        tujuanPembelajaran = split.tp;
      } else {
        materiPokok = colMateri >= 0 && colMateri < cells.length ? cells[colMateri].text.trim() : "";
        tujuanPembelajaran = colTp >= 0 && colTp < cells.length ? cells[colTp].text.trim() : "";
      }

      // Bersihkan prefix "Bab N:" pada materiPokok
      materiPokok = materiPokok
        .replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!materiPokok && tujuanPembelajaran) {
        const derived = splitCombinedMateriAndTp("", tujuanPembelajaran);
        materiPokok = derived.materi;
      }
      if (!materiPokok && elemenRaw) {
        materiPokok = cleanElementName(elemenRaw);
      }
      const hasUnitSignals = Boolean(kodeTp || jp > 0 || tujuanPembelajaran.length >= 10);
      if (!materiPokok || (materiPokok.length < 3 && !hasUnitSignals)) continue;

      // Lewati baris non-belajar (mis. STS/SAS/Libur tanpa JP)
      if (jp === 0 && /^(?:sts|asts|sas|asas|sat|asat|pts|pas|mpls|libur|rapor|ujian)\b/i.test(materiPokok)) {
        continue;
      }

      const elemenName = elemenRaw ? cleanElementName(elemenRaw) : materiPokok;

      units.push({
        kodeTp,
        elemenName,
        rawElemenName: colElemen >= 0 && elemenRaw ? elemenRaw : undefined,
        materiPokok,
        tujuanPembelajaran:
          tujuanPembelajaran ||
          `Peserta didik mampu memahami dan menerapkan konsep ${materiPokok} secara mendalam dan kontekstual.`,
        jp,
        semester: sem
      });
    }
  }

  return units;
}

interface RawExtractedElemenRow {
  rawName: string;
  cleanName: string;
  rawKode: string;
  desc: string;
  isBogus: boolean;
}

/**
 * Mengekstrak seluruh baris mentah tabel Elemen CP (termasuk baris yang rusak/terpecah
 * seperti "Deskripsi...", "Peserta didik...", "Pada akhir...") agar validator AI bisa
 * mendeteksi drift parsial tanpa tersembunyi oleh filter pembersih.
 */
function extractRawElemenRowsFromHtml(html?: string): RawExtractedElemenRow[] {
  if (!html || !html.includes("<table")) return [];
  const tableRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let match: RegExpExecArray | null;

  while ((match = tableRegex.exec(html)) !== null) {
    const tableHtml = match[0];
    const gridRows = parseHtmlTableToGrid(tableHtml);
    if (gridRows.length < 2) continue;

    // Cari baris header (utamakan <th> multi-sel agar tidak tertipu baris banner <th colspan="5">)
    let headerIdx = gridRows.findIndex((gr) => gr.allTh && gr.rawCells.length >= 2);
    if (headerIdx === -1) {
      const candidateIdx = gridRows.findIndex(
        (gr) =>
          gr.rawCells.length >= 2 &&
          gr.gridCells.some((c) => /\belemen\b/i.test(c.text))
      );
      if (candidateIdx >= 0 && candidateIdx <= 2) {
        headerIdx = candidateIdx;
      } else {
        continue;
      }
    }

    const headers = gridRows[headerIdx].gridCells.map((c) => c.text.toLowerCase());
    const headerJoined = headers.join(" | ");
    // Lewati tabel KKO, Rasional, Profil Lulusan, Rekapitulasi, dan tabel unit TP/ATP/Prota/Prosem
    // (Catatan: jangan menolak tabel Elemen CP Analisis CP hanya karena kolom ke-5 bernama "Konten / Materi Pokok")
    if (
      /kko|taksonomi|dimensi\s+profil|uraian\s+rasional|rumusan\s+tujuan|tujuan\s+pembelajaran|alokasi\s+jp|kode\s*tp|jumlah\s+tp|persentase|minggu\s+efektif|interval\s+nilai|indikator\s+ketercapaian/i.test(
        headerJoined
      )
    ) {
      continue;
    }

    const colKode = headers.findIndex((h) => /\bkode\b/i.test(h));
    let colElemen = headers.findIndex(
      (h, idx) =>
        idx !== colKode &&
        /\belemen\b/i.test(h) &&
        !/deskripsi|uraian|penjelasan|cakupan|konten|kko/i.test(h)
    );
    if (colElemen === -1) {
      colElemen = headers.findIndex((h, idx) => idx !== colKode && /\belemen\b/i.test(h));
    }

    // WAJIB memilih kolom Deskripsi yang BERBEDA indeksnya dari colElemen dan colKode
    let colDesc = headers.findIndex(
      (h, idx) =>
        idx !== colElemen &&
        idx !== colKode &&
        /deskripsi|uraian|capaian\s+pembelajaran|karakteristik/i.test(h)
    );
    if (colDesc === -1) {
      colDesc = headers.findIndex(
        (h, idx) => idx !== colElemen && idx !== colKode && /capaian/i.test(h)
      );
    }
    if (colDesc === -1 && colKode !== -1) {
      colDesc = headers.findIndex(
        (h, idx) =>
          idx !== colElemen &&
          idx !== colKode &&
          /keterangan|cakupan|ruang\s+lingkup|penjelasan/i.test(h)
      );
    }
    if (colElemen === -1 || colDesc === -1 || colElemen === colDesc) continue;

    const rawRows: RawExtractedElemenRow[] = [];
    for (let r = headerIdx + 1; r < gridRows.length; r++) {
      const row = gridRows[r];
      if (row.allTh || row.gridCells.length <= Math.max(colElemen, colDesc)) continue;
      if (row.rawCells.length === 1 && row.rawCells[0].colspan >= 2) continue;

      const rowPlain = stripHtmlTags(row.rawHtml);
      if (/^(?:total|subtotal|jumlah)\b/i.test(rowPlain)) continue;

      const rawName = row.gridCells[colElemen].text.trim();
      const desc = row.gridCells[colDesc].text.trim();
      if (!rawName && !desc) continue;
      if (/^(?:total|subtotal|jumlah)\b/i.test(rawName)) continue;

      const cleanName = cleanElementName(rawName);
      const rawKode =
        colKode >= 0 && colKode < row.gridCells.length
          ? row.gridCells[colKode].text.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
          : "";

      rawRows.push({
        rawName,
        cleanName,
        rawKode,
        desc,
        isBogus: isBogusElementLabel(rawName) || !cleanName || isBogusElementLabel(cleanName)
      });
    }
    if (rawRows.length > 0) return rawRows;
  }

  return [];
}

/**
 * Mengekstrak daftar elemen CP bersih dari HTML dokumen Analisis CP yang telah dihasilkan.
 * Menjamin kolom Nama Elemen dan kolom Deskripsi Elemen selalu berbeda kolom (tidak pernah menimpa deskripsi dengan nama elemen).
 */
export function extractElemenFromAnalisisCpHtml(html?: string): ParsedCpElemen[] {
  const rawRows = extractRawElemenRowsFromHtml(html);
  if (rawRows.length === 0) return [];

  const usedCodes = new Set<string>();
  const parsed: ParsedCpElemen[] = [];

  for (const row of rawRows) {
    if (row.isBogus || !row.cleanName) continue;

    let kodeElemen = "";
    if (row.rawKode && row.rawKode.length >= 2 && row.rawKode.length <= 5 && !usedCodes.has(row.rawKode)) {
      usedCodes.add(row.rawKode);
      kodeElemen = row.rawKode;
    } else {
      kodeElemen = makeElemenCode(row.cleanName, parsed.length + 1, usedCodes);
    }

    parsed.push({
      index: parsed.length + 1,
      kodeElemen,
      name: row.cleanName,
      desc:
        row.desc && row.desc.toLowerCase() !== row.cleanName.toLowerCase()
          ? row.desc
          : `Kajian konsep ${row.cleanName} sesuai Capaian Pembelajaran.`
    });
  }

  return parsed;
}

function resolveExplicitRmeTargets(formData: any = {}): {
  hasExplicitRme: boolean;
  hasExplicitCustomJp: boolean;
  expectedTotalJp: number;
  expectedJpGanjil: number;
  expectedJpGenap: number;
  expectedJpPerMinggu: number;
  rmePlan: CanonicalRmePlan | null;
} {
  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );
  const hasExplicitCustomJp =
    customBabs.length > 0 && customBabs.every((b) => typeof b.explicitJp === "number" && b.explicitJp > 0);

  const summary = formData?.rme?.summary || {};
  const hasExplicitRme = Boolean(
    Number(summary.totalJp) > 0 ||
      (Number(summary.jpGanjil) > 0 && Number(summary.jpGenap) > 0) ||
      (Array.isArray(formData?.rme?.ganjil) && formData.rme.ganjil.length > 0) ||
      (Array.isArray(formData?.rme?.genap) && formData.rme.genap.length > 0)
  );

  const rmePlan = hasExplicitRme ? normalizeRmePlan(formData) : null;

  if (hasExplicitCustomJp) {
    const customTotal = customBabs.reduce((a, b) => a + (b.explicitJp || 0), 0);
    const half = Math.ceil(customBabs.length / 2);
    const customSem1 = customBabs.reduce(
      (a, b, idx) => a + ((b.semester || (idx < half ? "1" : "2")) === "1" ? b.explicitJp || 0 : 0),
      0
    );
    const customSem2 = Math.max(0, customTotal - customSem1);
    return {
      hasExplicitRme,
      hasExplicitCustomJp: true,
      expectedTotalJp: customTotal,
      expectedJpGanjil: customSem1,
      expectedJpGenap: customSem2,
      expectedJpPerMinggu: rmePlan?.jpPerMinggu || 3,
      rmePlan
    };
  }

  if (rmePlan) {
    return {
      hasExplicitRme: true,
      hasExplicitCustomJp: false,
      expectedTotalJp: rmePlan.totalJp,
      expectedJpGanjil: rmePlan.jpGanjil,
      expectedJpGenap: rmePlan.jpGenap,
      expectedJpPerMinggu: rmePlan.jpPerMinggu,
      rmePlan
    };
  }

  const totalJpFieldMatch = String(formData?.totalJp || "").match(/\b(\d{2,3})\s*JP\b/i);
  const fieldTotalJp = totalJpFieldMatch ? parseInt(totalJpFieldMatch[1], 10) : 0;
  const jpMingguMatch = String(formData?.jpPerMinggu || "").match(/\d+/);
  const fieldJpMinggu = jpMingguMatch ? parseInt(jpMingguMatch[0], 10) : 3;

  return {
    hasExplicitRme: false,
    hasExplicitCustomJp: false,
    expectedTotalJp: fieldTotalJp,
    expectedJpGanjil: fieldTotalJp > 0 ? Math.round(fieldTotalJp * 0.52) : 0,
    expectedJpGenap: fieldTotalJp > 0 ? Math.max(0, fieldTotalJp - Math.round(fieldTotalJp * 0.52)) : 0,
    expectedJpPerMinggu: fieldJpMinggu || 3,
    rmePlan: null
  };
}

/**
 * Memeriksa keselarasan dokumen hilir tersimpan (TP, ATP, PROTA, PROSEM) terhadap konfigurasi
 * RME / JP per Minggu / Roster yang sedang aktif agar cache dokumen usang tidak membocorkan
 * total JP lama ke dokumen baru maupun ke Modul Ajar / LKPD.
 */
export function checkPerangkatDocsAlignmentWithRme(
  generatedDocs: Record<string, string> | undefined,
  formData: any = {}
): PerangkatRmeAlignmentResult {
  const targets = resolveExplicitRmeTargets(formData);
  const staleDocs: StaleDocAlignmentItem[] = [];

  if (!targets.hasExplicitRme || targets.expectedTotalJp <= 0 || !generatedDocs) {
    return {
      hasExplicitRme: targets.hasExplicitRme,
      hasExplicitCustomJp: targets.hasExplicitCustomJp,
      expectedTotalJp: targets.expectedTotalJp,
      expectedJpGanjil: targets.expectedJpGanjil,
      expectedJpGenap: targets.expectedJpGenap,
      expectedJpPerMinggu: targets.expectedJpPerMinggu,
      isAligned: true,
      staleDocs
    };
  }

  const maxTotalDiff = Math.max(3, Math.round(targets.expectedTotalJp * 0.05));
  const checkOrder = ["tp", "atp", "prota", "prosem"] as const;

  for (const docType of checkOrder) {
    const html = generatedDocs[docType];
    if (!html || !html.includes("<table")) continue;

    const units = extractCurriculumUnitsFromHtml(html);
    if (units.length === 0) continue;

    const docTotalJp = units.reduce((acc, u) => acc + (u.jp || 0), 0);
    if (docTotalJp <= 0) continue;

    const docSem1Jp = units
      .filter((u) => u.semester === "1")
      .reduce((acc, u) => acc + (u.jp || 0), 0);
    const docSem2Jp = units
      .filter((u) => u.semester === "2")
      .reduce((acc, u) => acc + (u.jp || 0), 0);
    const diffJp = docTotalJp - targets.expectedTotalJp;

    const totalDrifted = Math.abs(diffJp) > maxTotalDiff;
    const hasAnySemesterTag = docSem1Jp > 0 || docSem2Jp > 0;
    const semDrifted =
      !targets.hasExplicitCustomJp &&
      hasAnySemesterTag &&
      targets.expectedJpGanjil > 0 &&
      targets.expectedJpGenap > 0 &&
      (Math.abs(docSem1Jp - targets.expectedJpGanjil) >
        Math.max(4, Math.round(targets.expectedJpGanjil * 0.10)) ||
        Math.abs(docSem2Jp - targets.expectedJpGenap) >
          Math.max(4, Math.round(targets.expectedJpGenap * 0.10)));

    if (totalDrifted || semDrifted) {
      const reason = totalDrifted
        ? `Total JP ${docType.toUpperCase()} tersimpan (${docTotalJp} JP) tidak selaras dengan RME aktif (${targets.expectedTotalJp} JP).`
        : `Pembagian JP semester pada ${docType.toUpperCase()} (Sem 1: ${docSem1Jp} JP, Sem 2: ${docSem2Jp} JP) tidak selaras dengan RME aktif (Sem 1: ${targets.expectedJpGanjil} JP, Sem 2: ${targets.expectedJpGenap} JP).`;
      staleDocs.push({
        docType,
        docTotalJp,
        docSem1Jp,
        docSem2Jp,
        expectedTotalJp: targets.expectedTotalJp,
        diffJp,
        reason
      });
    }
  }

  return {
    hasExplicitRme: targets.hasExplicitRme,
    hasExplicitCustomJp: targets.hasExplicitCustomJp,
    expectedTotalJp: targets.expectedTotalJp,
    expectedJpGanjil: targets.expectedJpGanjil,
    expectedJpGenap: targets.expectedJpGenap,
    expectedJpPerMinggu: targets.expectedJpPerMinggu,
    isAligned: staleDocs.length === 0,
    staleDocs
  };
}

/**
 * Menggabungkan pemeriksaan isi HTML (`checkPerangkatDocsAlignmentWithRme`) dengan perbandingan
 * sidik jari RME/Roster per dokumen (`docGenerationMeta`) untuk menghasilkan peta alasan dokumen usang
 * yang presisi (termasuk perubahan 1 pekan RME, pergeseran semester dengan total JP sama, maupun perubahan pola Roster).
 */
export function evaluatePerangkatCacheStaleness(options: {
  generatedDocs: Record<string, string>;
  formData: any;
  docGenerationMeta?: Record<string, PerangkatDocGenerationMeta>;
  currentRmeSignature: string;
  activeSummary: {
    totalJp: number;
    jpPerMinggu: number;
    jpGanjil: number;
    jpGenap: number;
    rosterRingkasan?: string;
  };
}): Record<string, string> {
  const { generatedDocs, formData, docGenerationMeta = {}, currentRmeSignature, activeSummary } = options;
  const map: Record<string, string> = {};
  const alignmentReport = checkPerangkatDocsAlignmentWithRme(generatedDocs, formData);

  for (const item of alignmentReport.staleDocs) {
    map[item.docType] = item.reason;
  }

  const rmeSensitiveDocs = ["tp", "atp", "prota", "prosem", "kktp"] as const;
  for (const docId of rmeSensitiveDocs) {
    if (!generatedDocs[docId]) continue;
    const meta = docGenerationMeta[docId];
    if (meta && meta.rmeSig && meta.rmeSig !== currentRmeSignature && !map[docId]) {
      const prevDesc = meta.rosterRingkasan
        ? `${meta.totalJp} JP (${meta.jpPerMinggu} JP/minggu • ${meta.rosterRingkasan})`
        : `${meta.totalJp} JP (${meta.jpPerMinggu} JP/minggu)`;
      const activeDesc = activeSummary.rosterRingkasan
        ? `${activeSummary.totalJp} JP (${activeSummary.jpPerMinggu} JP/minggu • ${activeSummary.rosterRingkasan})`
        : `${activeSummary.totalJp} JP (${activeSummary.jpPerMinggu} JP/minggu)`;

      if (meta.totalJp !== activeSummary.totalJp || meta.jpPerMinggu !== activeSummary.jpPerMinggu) {
        map[docId] = `Dokumen ini disusun pada konfigurasi RME/Roster lama (${prevDesc}), berbeda dari RME aktif (${activeDesc}).`;
      } else if (
        typeof meta.jpGanjil === "number" &&
        typeof meta.jpGenap === "number" &&
        (meta.jpGanjil !== activeSummary.jpGanjil || meta.jpGenap !== activeSummary.jpGenap)
      ) {
        map[docId] = `Pembagian semester saat dokumen dibuat (Sem 1: ${meta.jpGanjil} JP, Sem 2: ${meta.jpGenap} JP) berbeda dari RME aktif (Sem 1: ${activeSummary.jpGanjil} JP, Sem 2: ${activeSummary.jpGenap} JP).`;
      } else {
        map[docId] = `Pola Roster saat dokumen dibuat (${meta.rosterRingkasan || "Mode Standar"}) berbeda dari konfigurasi Roster aktif (${activeSummary.rosterRingkasan || "Mode Standar"}).`;
      }
    }
  }

  if ((map.tp || map.atp) && generatedDocs.kktp && !map.kktp) {
    map.kktp = "KKTP mengacu pada TP/ATP versi RME lama dan disarankan diperbarui.";
  }

  return map;
}

/**
 * Memilih referensi dokumen hulu terbaik untuk memastikan rantai
 * Analisis CP -> TP -> ATP -> Prota -> Prosem -> KKTP tetap 100% konsisten.
 * Bila `formData` dengan RME aktif diberikan dan dokumen hulu terdeteksi memakai JP RME usang,
 * Kode TP, Materi Pokok, TP, dan Semester tetap diwarisi, sementara JP usang di-reset (0)
 * agar dihitung ulang tepat mengikuti RME/Roster terbaru.
 */
export function extractUpstreamReference(
  targetDocType: string,
  generatedDocs: Record<string, string> = {},
  formData?: any,
  options?: { staleDocTypes?: string[] }
): UpstreamPerangkatReference | undefined {
  const priorityByTarget: Record<string, string[]> = {
    tp: ["analisis_cp"],
    atp: ["tp", "analisis_cp"],
    prota: ["atp", "tp"],
    prosem: ["prota", "atp", "tp"],
    kktp: ["atp", "prota", "tp"]
  };

  const alignment = formData
    ? checkPerangkatDocsAlignmentWithRme(generatedDocs, formData)
    : null;
  const staleSet = new Set<string>([
    ...(alignment ? alignment.staleDocs.map((d) => d.docType) : []),
    ...(options?.staleDocTypes || [])
  ]);

  const candidates = priorityByTarget[targetDocType] || [];
  for (const sourceDoc of candidates) {
    const html = generatedDocs[sourceDoc];
    if (!html) continue;

    if (sourceDoc === "analisis_cp") {
      const elemenList = extractElemenFromAnalisisCpHtml(html);
      if (elemenList.length > 0) {
        return { sourceDoc, elemenList };
      }
      continue;
    }

    const units = extractCurriculumUnitsFromHtml(html);
    if (units.length > 0) {
      const elemenList = generatedDocs.analisis_cp
        ? extractElemenFromAnalisisCpHtml(generatedDocs.analisis_cp)
        : undefined;
      const upstreamJpSum = units.reduce((acc, u) => acc + (u.jp || 0), 0);
      const shouldRebaseJp =
        Boolean(formData) &&
        targetDocType !== "kktp" &&
        !alignment?.hasExplicitCustomJp &&
        staleSet.has(sourceDoc) &&
        upstreamJpSum > 0;

      return {
        sourceDoc,
        elemenList: elemenList && elemenList.length > 0 ? elemenList : undefined,
        units: shouldRebaseJp ? units.map((u) => ({ ...u, jp: 0 })) : units,
        jpRebasedToRme: shouldRebaseJp || undefined,
        staleUpstreamJp: shouldRebaseJp ? upstreamJpSum : undefined
      };
    }
  }

  return undefined;
}

/**
 * Memformat referensi perangkat sebelumnya sebagai blok instruksi ketat untuk prompt AI.
 */
export function formatUpstreamReferenceForPrompt(ref?: UpstreamPerangkatReference): string {
  if (!ref) return "";

  const docLabels: Record<string, string> = {
    analisis_cp: "Analisis Capaian Pembelajaran (CP)",
    tp: "Tujuan Pembelajaran (TP)",
    atp: "Alur Tujuan Pembelajaran (ATP)",
    prota: "Program Tahunan (PROTA)",
    prosem: "Program Semester (PROSEM)"
  };
  const label = docLabels[ref.sourceDoc] || ref.sourceDoc.toUpperCase();

  if (ref.units && ref.units.length > 0) {
    const rows = ref.units
      .map((u, idx) => {
        const semStr = u.semester ? `Semester ${u.semester}` : "Sesuai urutan";
        const jpStr = u.jp > 0 ? `${u.jp} JP` : "Sesuaikan proporsional ke RME aktif";
        const kodeStr = u.kodeTp || `TP.${idx + 1}`;
        return `  ${idx + 1}. [${kodeStr}] (${semStr} | ${jpStr}) Elemen: ${u.elemenName} | Materi Pokok: ${u.materiPokok} | TP: ${u.tujuanPembelajaran}`;
      })
      .join("\n");

    const jpRule = ref.jpRebasedToRme
      ? `2. CATATAN PEMBARUAN RME: Dokumen ${label} sebelumnya disusun pada total ${ref.staleUpstreamJp} JP. Pertahankan PERSIS Kode TP, Elemen CP, Materi Pokok, TP, dan pembagian Semester di atas, lalu sesuaikan Alokasi JP tiap unit secara proporsional agar total JP Semester 1 & Semester 2 TEPAT SAMA dengan RME aktif saat ini!`
      : `2. DILARANG mengubah kode TP, menggabungkan ulang materi menjadi blok raksasa, atau mengganti alokasi JP per materi secara sembarangan!`;

    return `
[REFERENSI WAJIB DARI PERANGKAT SEBELUMNYA — ${label}]:
Daftar unit materi, kode TP, tujuan pembelajaran, semester, dan alokasi JP di bawah ini SUDAH DITETAPKAN pada dokumen ${label}:
${rows}
ATURAN SINKRONISASI KETAT (TIDAK BOLEH DILANGGAR):
1. WAJIB menyalin dan menggunakan PERSIS daftar Kode TP, Elemen CP, Materi Pokok, Tujuan Pembelajaran, dan pembagian Semester di atas${ref.jpRebasedToRme ? "" : " beserta Alokasi JP-nya"}!
${jpRule}
3. Pastikan total JP Semester 1 sama persis dengan JP Efektif Ganjil RME dan total JP Semester 2 sama persis dengan JP Efektif Genap RME.
`;
  }

  if (ref.elemenList && ref.elemenList.length > 0) {
    const rows = ref.elemenList
      .map((e) => `  ${e.index}. [${e.kodeElemen}] ${e.name}: ${e.desc}`)
      .join("\n");
    return `
[REFERENSI ELEMEN CP DARI ${label}]:
${rows}
ATURAN KETAT: Gunakan daftar elemen di atas apa adanya. Setiap nama elemen dan deskripsinya adalah SATU elemen dengan SATU kode elemen yang sama.
`;
  }

  return "";
}

function normalizeRmePlan(formData: any): CanonicalRmePlan {
  const summary = formData?.rme?.summary || {};
  const rawPola: number[] | undefined = Array.isArray(summary.polaJpPerPertemuan)
    ? summary.polaJpPerPertemuan.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
    : undefined;
  const polaRoster = rawPola && rawPola.length > 0 ? rawPola : undefined;
  const hariRoster: string[] | undefined = Array.isArray(summary.hariPertemuanList)
    ? summary.hariPertemuanList.map((h: any) => String(h || "").trim()).filter(Boolean)
    : undefined;

  const ganjilMonths: RmeMonthItem[] =
    Array.isArray(formData?.rme?.ganjil) && formData.rme.ganjil.length > 0
      ? formData.rme.ganjil.map((m: any) => {
          const totalWeeks = Math.max(0, Number(m.totalWeeks) || 0);
          const nonEffective = Math.max(0, Math.min(totalWeeks, Number(m.nonEffective) || 0));
          const effective =
            typeof m.effective === "number" && Number.isFinite(m.effective)
              ? Math.max(0, m.effective)
              : Math.max(0, totalWeeks - nonEffective);
          return {
            month: String(m.month || ""),
            totalWeeks,
            nonEffective,
            effective,
            note: String(m.note || "")
          };
        })
      : DEFAULT_FALLBACK_RME_GANJIL;

  const genapMonths: RmeMonthItem[] =
    Array.isArray(formData?.rme?.genap) && formData.rme.genap.length > 0
      ? formData.rme.genap.map((m: any) => {
          const totalWeeks = Math.max(0, Number(m.totalWeeks) || 0);
          const nonEffective = Math.max(0, Math.min(totalWeeks, Number(m.nonEffective) || 0));
          const effective =
            typeof m.effective === "number" && Number.isFinite(m.effective)
              ? Math.max(0, m.effective)
              : Math.max(0, totalWeeks - nonEffective);
          return {
            month: String(m.month || ""),
            totalWeeks,
            nonEffective,
            effective,
            note: String(m.note || "")
          };
        })
      : DEFAULT_FALLBACK_RME_GENAP;

  const sumEffGanjil = ganjilMonths.reduce((a, m) => a + m.effective, 0);
  const sumEffGenap = genapMonths.reduce((a, m) => a + m.effective, 0);

  const pekanGanjil = Number(summary.pekanGanjil) > 0 ? Number(summary.pekanGanjil) : sumEffGanjil;
  const pekanGenap = Number(summary.pekanGenap) > 0 ? Number(summary.pekanGenap) : sumEffGenap;
  const totalPekan = pekanGanjil + pekanGenap;

  const summaryTotalJp = Number(summary.totalJp) > 0 ? Number(summary.totalJp) : 0;
  const jpFromRoster = polaRoster ? polaRoster.reduce((a, b) => a + b, 0) : 0;
  const jpFromSummary = Number(summary.jpPerMinggu) > 0 ? Number(summary.jpPerMinggu) : 0;
  const jpFromField = parseInt(String(formData?.jpPerMinggu || "").match(/\d+/)?.[0] || "", 10) || 0;
  const jpFromSummaryTotal =
    summaryTotalJp > 0 && totalPekan > 0 ? Math.max(1, Math.round(summaryTotalJp / totalPekan)) : 0;
  const jpPerMinggu = jpFromRoster || jpFromSummary || jpFromField || jpFromSummaryTotal || 3;

  const defaultPattern = getDefaultWeeklyPattern(jpPerMinggu);
  const jpPerPertemuan = polaRoster ? polaRoster[0] : defaultPattern[0];
  const menitPerJp = inferMenitPerJp(formData?.level);

  const hasSummaryGanjil = Number(summary.jpGanjil) > 0;
  const hasSummaryGenap = Number(summary.jpGenap) > 0;
  let jpGanjil = hasSummaryGanjil ? Number(summary.jpGanjil) : 0;
  let jpGenap = hasSummaryGenap ? Number(summary.jpGenap) : 0;

  if (hasSummaryGanjil && hasSummaryGenap) {
    // Gunakan nilai semester yang sudah diberikan
  } else if (summaryTotalJp > 0) {
    if (hasSummaryGanjil && jpGanjil < summaryTotalJp) {
      jpGenap = summaryTotalJp - jpGanjil;
    } else if (hasSummaryGenap && jpGenap < summaryTotalJp) {
      jpGanjil = summaryTotalJp - jpGenap;
    } else {
      const ganjilRatio = totalPekan > 0 ? pekanGanjil / totalPekan : 0.52;
      jpGanjil = Math.round(summaryTotalJp * ganjilRatio);
      jpGenap = Math.max(1, summaryTotalJp - jpGanjil);
    }
  } else {
    jpGanjil = hasSummaryGanjil ? jpGanjil : pekanGanjil * jpPerMinggu;
    jpGenap = hasSummaryGenap ? jpGenap : pekanGenap * jpPerMinggu;
  }

  const totalJp =
    summaryTotalJp > 0 && !(hasSummaryGanjil && hasSummaryGenap)
      ? summaryTotalJp
      : jpGanjil + jpGenap;

  return {
    jpPerMinggu,
    jpPerPertemuan,
    menitPerJp,
    polaRoster,
    hariRoster,
    rosterRingkasan: summary.rosterRingkasan || undefined,
    ganjilMonths,
    genapMonths,
    pekanGanjil,
    pekanGenap,
    totalPekan,
    jpGanjil,
    jpGenap,
    totalJp
  };
}

const PROFIL_POOL = [
  "Penalaran Kritis, Kemandirian",
  "Penalaran Kritis, Kolaborasi",
  "Kreativitas, Komunikasi",
  "Kreativitas, Kolaborasi",
  "Keimanan & Ketakwaan, Penalaran Kritis",
  "Kemandirian, Komunikasi"
];

const ASESMEN_POOL = [
  "Formatif (Observasi/LKPD) & Sumatif Tes Tertulis",
  "Penilaian Kinerja, Portofolio & Unjuk Kerja Public Speaking",
  "Formatif (Kuis Kontekstual) & Sumatif Analisis Kasus",
  "Penilaian Proyek Terapan & Presentasi Lisan"
];

/**
 * Mendistribusikan total JP semester ke sejumlah unit secara tepat mengikuti pola pertemuan
 * (polaRoster atau getDefaultWeeklyPattern) sehingga sum(unit.jp) === totalSemJp dan
 * setiap unit memiliki sum(polaJpPerPertemuan) === unit.jp.
 */
function allocateSemesterUnitJps(
  unitCount: number,
  explicitJps: Array<number | undefined>,
  totalSemJp: number,
  pekanSem: number,
  weeklyPattern: number[]
): number[] {
  if (unitCount <= 0) return [];
  const sumWeek = Math.max(1, weeklyPattern.reduce((a, b) => a + b, 0));

  // Jika semua unit sudah memiliki JP eksplisit > 0 (mis. dari customInstructions / dokumen hulu)
  if (explicitJps.every((v) => typeof v === "number" && v > 0)) {
    return explicitJps.map((v) => Math.max(1, Math.round(v!)));
  }

  const fixedIndices: number[] = [];
  const openIndices: number[] = [];
  let fixedSum = 0;

  for (let i = 0; i < unitCount; i++) {
    const val = explicitJps[i];
    if (typeof val === "number" && val > 0) {
      fixedIndices.push(i);
      fixedSum += Math.round(val);
    } else {
      openIndices.push(i);
    }
  }

  const result = new Array<number>(unitCount).fill(0);
  for (const idx of fixedIndices) {
    result[idx] = Math.round(explicitJps[idx]!);
  }

  const remainingJp = Math.max(openIndices.length * weeklyPattern[0], totalSemJp - fixedSum);
  const openCount = openIndices.length;

  // Jika sisa JP merupakan kelipatan exact dari sumWeek (kasus standar RME: pekan * jpPerMinggu),
  // alokasikan dalam satuan pertemuan penuh mengikuti siklus mingguan -> jumlah selalu TEPAT = remainingJp!
  if (fixedIndices.length === 0 && totalSemJp === pekanSem * sumWeek) {
    const totalMeetings = Math.max(openCount, pekanSem * weeklyPattern.length);
    const baseMeetings = Math.floor(totalMeetings / openCount);
    const remMeetings = totalMeetings - baseMeetings * openCount;
    let cursor = 0;
    for (let k = 0; k < openCount; k++) {
      const m = Math.max(1, baseMeetings + (k < remMeetings ? 1 : 0));
      let sumJp = 0;
      for (let s = 0; s < m; s++) {
        sumJp += weeklyPattern[cursor % weeklyPattern.length];
        cursor += 1;
      }
      result[openIndices[k]] = sumJp;
    }
    return result;
  }

  // Kasus umum (sebagian eksplisit atau totalSemJp khusus): bagi berbasis slot lalu serap selisih tepat
  const approxMeetings = Math.max(openCount, Math.round((remainingJp / sumWeek) * weeklyPattern.length));
  const baseM = Math.floor(approxMeetings / openCount);
  const remM = approxMeetings - baseM * openCount;
  let cursor = 0;
  let allocatedSum = 0;

  for (let k = 0; k < openCount; k++) {
    const m = Math.max(1, baseM + (k < remM ? 1 : 0));
    let sumJp = 0;
    for (let s = 0; s < m; s++) {
      sumJp += weeklyPattern[cursor % weeklyPattern.length];
      cursor += 1;
    }
    result[openIndices[k]] = sumJp;
    allocatedSum += sumJp;
  }

  let diff = remainingJp - allocatedSum;
  let guard = 0;
  while (diff !== 0 && guard < 100) {
    const targetPos = openIndices[(openCount - 1 - (guard % openCount) + openCount) % openCount];
    if (diff > 0) {
      result[targetPos] += 1;
      diff -= 1;
    } else if (result[targetPos] > 2) {
      result[targetPos] -= 1;
      diff += 1;
    }
    guard += 1;
  }

  return result;
}

const ELEMEN_GENERIC_DESC_WORDS = new Set([
  "peserta",
  "didik",
  "mampu",
  "dalam",
  "untuk",
  "dengan",
  "serta",
  "secara",
  "masalah",
  "kontekstual",
  "menyelesaikan",
  "menggunakan",
  "menentukan",
  "memahami",
  "menerapkan",
  "menganalisis",
  "melalui",
  "berbagai",
  "situasi",
  "bentuk",
  "konsep"
]);

function matchTopicToElemen(
  topicTitle: string,
  elemenList: ParsedCpElemen[],
  fallbackIdx: number
): ParsedCpElemen {
  if (elemenList.length === 0) {
    return { index: 1, kodeElemen: "01", name: "Materi Utama", desc: "" };
  }
  const topicLower = (topicTitle || "").toLowerCase();
  if (!topicLower.trim()) {
    return elemenList[fallbackIdx % elemenList.length];
  }

  // Frasa multi-kata spesifik agar tidak salah masuk antar-elemen (mis. "persamaan garis lurus" -> Aljabar, "garis dan sudut" -> Geometri)
  if (/persamaan\s+garis|gradien|plsv|ptlsv|spldv|spltv/.test(topicLower)) {
    const aljElem = elemenList.find((e) => /aljabar/i.test(e.name));
    if (aljElem) return aljElem;
  }
  if (/garis\s+dan\s+sudut|segitiga|segiempat|lingkaran|pythagoras|pitagoras|kesebangunan|kekongruenan|transformasi|bangun\s+(datar|ruang)/.test(topicLower)) {
    const geoElem = elemenList.find((e) => /geometri|pengukuran/i.test(e.name));
    if (geoElem) return geoElem;
  }

  const domainBuckets: Array<{ elemenRe: RegExp; keywords: string[] }> = [
    {
      elemenRe: /bilangan/i,
      keywords: [
        "bilangan",
        "perbandingan",
        "rasio",
        "skala",
        "senilai",
        "berbalik",
        "aritmetika",
        "bulat",
        "pecahan",
        "desimal",
        "persen",
        "pangkat",
        "akar",
        "himpunan",
        "notasi ilmiah"
      ]
    },
    {
      elemenRe: /aljabar/i,
      keywords: [
        "aljabar",
        "plsv",
        "ptlsv",
        "spldv",
        "spltv",
        "persamaan",
        "pertidaksamaan",
        "variabel",
        "fungsi",
        "relasi",
        "gradien",
        "pola bilangan",
        "barisan",
        "deret",
        "polinomial",
        "matriks",
        "eksponen",
        "logaritma",
        "linear",
        "linier"
      ]
    },
    {
      elemenRe: /geometri|pengukuran/i,
      keywords: [
        "geometri",
        "pengukuran",
        "garis",
        "sudut",
        "segitiga",
        "segiempat",
        "lingkaran",
        "bangun",
        "pythagoras",
        "pitagoras",
        "transformasi",
        "kesebangunan",
        "kekongruenan",
        "luas",
        "volume",
        "keliling",
        "trigonometri",
        "koordinat",
        "vektor"
      ]
    },
    {
      elemenRe: /analisis\s*data|peluang|statistika/i,
      keywords: [
        "analisis data",
        "statistika",
        "penyajian",
        "data",
        "diagram",
        "grafik",
        "mean",
        "median",
        "modus",
        "kuartil",
        "peluang",
        "probabilitas",
        "kombinatorik",
        "frekuensi",
        "sampel",
        "populasi"
      ]
    }
  ];

  let bestElem: ParsedCpElemen | null = null;
  let bestScore = 0;

  for (const elem of elemenList) {
    let score = 0;
    const elemNameLower = (elem.name || "").toLowerCase();
    const elemWords = elemNameLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    for (const w of elemWords) {
      if (topicLower.includes(w)) score += 5;
    }

    for (const bucket of domainBuckets) {
      if (bucket.elemenRe.test(elemNameLower)) {
        for (const kw of bucket.keywords) {
          if (topicLower.includes(kw)) score += 4;
        }
      }
    }

    const descWords = (elem.desc || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !ELEMEN_GENERIC_DESC_WORDS.has(w));
    const uniqueDescWords = Array.from(new Set(descWords));
    for (const dw of uniqueDescWords) {
      if (topicLower.includes(dw)) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestElem = elem;
    }
  }

  return bestElem && bestScore > 0 ? bestElem : elemenList[fallbackIdx % elemenList.length];
}

/**
 * Menyusun Rencana Kurikulum Kanonik tunggal yang dipakai serempak oleh
 * Analisis CP, TP, ATP, PROTA, PROSEM, KKTP, dan sinkronisasi ke Modul Ajar & LKPD.
 */
export function buildCanonicalCurriculumPlan(formData: any = {}): CanonicalCurriculumPlan {
  const subject = String(formData?.subject || "Bahasa Indonesia").trim();
  const singkatanMapel =
    String(formData?.singkatanMapel || subject.slice(0, 3) || "MP").trim().toUpperCase();
  const rme = normalizeRmePlan(formData);

  const upstreamRef: UpstreamPerangkatReference | undefined = formData?.upstreamReference;
  const parsedCp = parseCpElemen(formData?.cpElemen, subject);
  const elemenList =
    upstreamRef?.elemenList && upstreamRef.elemenList.length > 0
      ? upstreamRef.elemenList.map((uElem) => {
          // Pengaman: bila deskripsi hasil ekstraksi HTML kosong/identik dengan nama elemen, lengkapi dari input CP asli
          const descLooksWeak =
            !uElem.desc ||
            uElem.desc.trim().toLowerCase() === uElem.name.trim().toLowerCase() ||
            uElem.desc.trim().length < 18;
          if (descLooksWeak) {
            const matchedOrig = parsedCp.elemenList.find(
              (pe) =>
                pe.name.toLowerCase() === uElem.name.toLowerCase() ||
                pe.name.toLowerCase().includes(uElem.name.toLowerCase()) ||
                uElem.name.toLowerCase().includes(pe.name.toLowerCase())
            );
            if (matchedOrig && matchedOrig.desc.length > uElem.desc.length) {
              return { ...uElem, desc: matchedOrig.desc };
            }
          }
          return uElem;
        })
      : parsedCp.elemenList;

  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );

  interface DraftUnit {
    kodeTp?: string;
    elemenIndex: number;
    elemenName: string;
    materiPokok: string;
    tujuanPembelajaran: string;
    semester: "1" | "2";
    explicitJp?: number;
  }

  const drafts: DraftUnit[] = [];

  // Prioritas 1: Warisi unit dari dokumen hulu (TP / ATP / PROTA) bila tersedia
  if (upstreamRef?.units && upstreamRef.units.length > 0) {
    const totalUpstream = upstreamRef.units.length;
    upstreamRef.units.forEach((u, idx) => {
      const matchedElem =
        elemenList.find(
          (e) =>
            e.name.toLowerCase() === (u.elemenName || "").toLowerCase() ||
            e.name.toLowerCase().includes((u.elemenName || "").toLowerCase()) ||
            (u.elemenName || "").toLowerCase().includes(e.name.toLowerCase())
        ) || elemenList[idx % elemenList.length];
      const sem: "1" | "2" = u.semester || (idx < Math.ceil(totalUpstream / 2) ? "1" : "2");
      drafts.push({
        kodeTp: u.kodeTp || undefined,
        elemenIndex: matchedElem.index,
        elemenName: u.elemenName || matchedElem.name,
        materiPokok: u.materiPokok,
        tujuanPembelajaran: u.tujuanPembelajaran,
        semester: sem,
        explicitJp: u.jp > 0 ? u.jp : undefined
      });
    });
  }
  // Prioritas 2: Gunakan urutan Bab/Materi dari Instruksi Khusus guru
  else if (customBabs.length > 0) {
    const half = Math.ceil(customBabs.length / 2);
    customBabs.forEach((bab, idx) => {
      const matchedElem = matchTopicToElemen(bab.title, elemenList, idx);
      const sem: "1" | "2" = bab.semester || (idx < half ? "1" : "2");
      drafts.push({
        elemenIndex: matchedElem.index,
        elemenName: matchedElem.name,
        materiPokok: bab.title,
        tujuanPembelajaran: `Peserta didik mampu memahami, menganalisis, dan menerapkan konsep ${bab.title} untuk memecahkan masalah kontekstual serta mempresentasikan hasil kerja melalui praktik Public Speaking.`,
        semester: sem,
        explicitJp: bab.explicitJp
      });
    });
  }
  // Prioritas 3: Turunkan unit operasional proporsional dari Elemen CP bersih
  // (Setiap elemen dipecah menjadi 2-3 unit materi operasional agar alokasi JP per bab realistis,
  //  tidak menumpuk 30-60 JP dalam satu Modul Ajar, sekaligus 100% selaras TP -> ATP -> PROTA -> PROSEM).
  else {
    const elemCount = elemenList.length;
    const minUnitsPerSemester = 3;
    const targetJpPerUnit = Math.max(6, Math.min(18, rme.jpPerMinggu * 4));
    const idealTotalUnits = Math.max(
      minUnitsPerSemester * 2,
      Math.min(12, Math.round(rme.totalJp / targetJpPerUnit))
    );
    const maxPerElemen = elemCount === 1 ? 8 : 4;
    const unitsPerElemen = Math.max(
      2,
      Math.min(maxPerElemen, Math.ceil(idealTotalUnits / Math.max(1, elemCount)))
    );

    const subTemplates = [
      {
        suffix: "Konsep Dasar & Pemodelan",
        tpBuilder: (name: string) =>
          `Peserta didik mampu memahami dan menganalisis konsep dasar ${name} serta mengidentifikasi penerapannya pada fenomena kontekstual secara kritis.`
      },
      {
        suffix: "Analisis Kasus & Penerapan",
        tpBuilder: (name: string) =>
          `Peserta didik mampu mengaplikasikan prinsip ${name} untuk memecahkan studi kasus nyata serta mengomunikasikan argumen melalui praktik Public Speaking.`
      },
      {
        suffix: "Pendalaman & Proyek Terapan",
        tpBuilder: (name: string) =>
          `Peserta didik mampu mengevaluasi alternatif solusi dan mengkreasi karya terapan berbasis konsep ${name} secara kolaboratif dan mandiri.`
      },
      {
        suffix: "Sintesis Lanjutan & Evaluasi",
        tpBuilder: (name: string) =>
          `Peserta didik mampu mengintegrasikan pemahaman komprehensif ${name} dalam pemecahan masalah kompleks dan refleksi metakognitif.`
      },
      {
        suffix: "Eksplorasi Fenomena Kontekstual",
        tpBuilder: (name: string) =>
          `Peserta didik mampu mengeksplorasi keterkaitan konsep ${name} dengan persoalan kehidupan sehari-hari secara sistematis dan berbasis bukti.`
      },
      {
        suffix: "Investigasi & Penalaran Kritis",
        tpBuilder: (name: string) =>
          `Peserta didik mampu merancang investigasi terbimbing dan menarik kesimpulan logis mengenai materi ${name}.`
      },
      {
        suffix: "Kolaborasi & Presentasi Karya",
        tpBuilder: (name: string) =>
          `Peserta didik mampu mengembangkan produk belajar berbasis ${name} secara kolaboratif dan mempresentasikannya melalui Public Speaking.`
      },
      {
        suffix: "Refleksi & Penguatan Kompetensi",
        tpBuilder: (name: string) =>
          `Peserta didik mampu merefleksikan capaian penguasaan ${name} serta menyelesaikan tantangan evaluasi tingkat tinggi secara mandiri.`
      }
    ];

    const expanded: Array<{ elemen: ParsedCpElemen; subIdx: number; materiPokok: string; tp: string }> = [];
    for (const elem of elemenList) {
      for (let s = 0; s < unitsPerElemen; s++) {
        const tpl = subTemplates[s % subTemplates.length];
        expanded.push({
          elemen: elem,
          subIdx: s + 1,
          materiPokok: `${elem.name}: ${tpl.suffix}`,
          tp: tpl.tpBuilder(elem.name)
        });
      }
    }

    const sem1Count = Math.max(1, Math.ceil(expanded.length / 2));
    expanded.forEach((item, idx) => {
      drafts.push({
        kodeTp: `TP.${singkatanMapel}.${String(item.elemen.index).padStart(2, "0")}.${String(item.subIdx).padStart(2, "0")}`,
        elemenIndex: item.elemen.index,
        elemenName: item.elemen.name,
        materiPokok: item.materiPokok,
        tujuanPembelajaran: item.tp,
        semester: idx < sem1Count ? "1" : "2"
      });
    });
  }

  const sem1Drafts = drafts.filter((d) => d.semester === "1");
  const sem2Drafts = drafts.filter((d) => d.semester === "2");

  // Pastikan kedua semester terisi jika total draft >= 2
  if (sem1Drafts.length === 0 && sem2Drafts.length >= 2) {
    const move = sem2Drafts.splice(0, Math.ceil(sem2Drafts.length / 2));
    move.forEach((m) => {
      m.semester = "1";
      sem1Drafts.push(m);
    });
  } else if (sem2Drafts.length === 0 && sem1Drafts.length >= 2) {
    const move = sem1Drafts.splice(Math.ceil(sem1Drafts.length / 2));
    move.forEach((m) => {
      m.semester = "2";
      sem2Drafts.push(m);
    });
  }

  const weeklyPattern =
    rme.polaRoster && rme.polaRoster.length > 0
      ? rme.polaRoster
      : getDefaultWeeklyPattern(rme.jpPerMinggu);
  const patternForCalc =
    rme.polaRoster && rme.polaRoster.length > 0
      ? rme.polaRoster
      : weeklyPattern.length > 1 && !weeklyPattern.every((v) => v === weeklyPattern[0])
      ? weeklyPattern
      : undefined;

  const sem1Jps = allocateSemesterUnitJps(
    sem1Drafts.length,
    sem1Drafts.map((d) => d.explicitJp),
    rme.jpGanjil,
    rme.pekanGanjil,
    weeklyPattern
  );
  const sem2Jps = allocateSemesterUnitJps(
    sem2Drafts.length,
    sem2Drafts.map((d) => d.explicitJp),
    rme.jpGenap,
    rme.pekanGenap,
    weeklyPattern
  );

  // Generate Kode TP konsisten berbasis elemen bila belum ditetapkan
  const seqByElemen = new Map<number, number>();
  const buildFinalUnits = (list: DraftUnit[], jps: number[], startNumber: number): CurriculumTpUnit[] => {
    let slotCursor = 0;
    return list.map((d, idx) => {
      const globalNum = startNumber + idx;
      const elemSeq = (seqByElemen.get(d.elemenIndex) || 0) + 1;
      seqByElemen.set(d.elemenIndex, elemSeq);
      const kodeTp =
        d.kodeTp ||
        `TP.${singkatanMapel}.${String(d.elemenIndex).padStart(2, "0")}.${String(elemSeq).padStart(2, "0")}`;

      const jp = Math.max(1, jps[idx] || rme.jpPerPertemuan * 2);
      const alloc = calculateMeetingsFromPattern(
        jp,
        patternForCalc,
        rme.hariRoster,
        rme.menitPerJp,
        rme.jpPerPertemuan,
        slotCursor
      );
      slotCursor = alloc.nextSlotIndex;

      return {
        index: globalNum,
        kodeTp,
        elemenIndex: d.elemenIndex,
        elemenName: d.elemenName,
        materiPokok: d.materiPokok,
        tujuanPembelajaran: d.tujuanPembelajaran,
        jp,
        semester: d.semester,
        jumlahPertemuan: alloc.jumlahPertemuan,
        polaJpPerPertemuan: alloc.polaBab,
        hariPertemuanList: alloc.hariBab,
        alokasiWaktu: alloc.alokasiWaktu,
        jpPerPertemuan: alloc.jpPertemuanUtama,
        profilLulusan: PROFIL_POOL[(globalNum - 1) % PROFIL_POOL.length],
        asesmen: ASESMEN_POOL[(globalNum - 1) % ASESMEN_POOL.length]
      };
    });
  };

  const sem1Units = buildFinalUnits(sem1Drafts, sem1Jps, 1);
  const sem2Units = buildFinalUnits(sem2Drafts, sem2Jps, sem1Units.length + 1);
  const units = [...sem1Units, ...sem2Units];

  return {
    subject,
    singkatanMapel,
    elemenList,
    hasExplicitElements: parsedCp.hasExplicitElements,
    units,
    sem1Units,
    sem2Units,
    rme
  };
}

function normalizeKodeForCompare(kode: string): string {
  return String(kode || "")
    .toLowerCase()
    .replace(/\b0+(\d+)/g, "$1")
    .replace(/[^a-z0-9]/g, "");
}

function extractMeaningfulTokens(text: string): string[] {
  const stopWords = new Set([
    "peserta",
    "didik",
    "mampu",
    "dapat",
    "dengan",
    "dalam",
    "untuk",
    "pada",
    "yang",
    "secara",
    "serta",
    "dari",
    "tentang",
    "melalui",
    "materi",
    "pokok",
    "konsep",
    "dasar",
    "elemen",
    "semester"
  ]);
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w));
}

function hasTextKeywordOverlap(a: string, b: string): boolean {
  const aNorm = a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const bNorm = b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm || aNorm.includes(bNorm) || bNorm.includes(aNorm)) return true;
  const aTokens = extractMeaningfulTokens(aNorm);
  const bTokenSet = new Set(extractMeaningfulTokens(bNorm));
  return aTokens.some((tok) => bTokenSet.has(tok));
}

/**
 * Memvalidasi kelengkapan & keselarasan HTML Perangkat Ajar hasil AI (Gemini) terhadap
 * Elemen CP, dokumen hulu (`upstreamReference`), dan RME.
 * Jika AI memecah elemen/deskripsi (termasuk drift parsial 1–2 baris), menghilangkan Semester 2
 * di Prosem, atau melenceng dari total JP/unit perangkat sebelumnya maupun RME aktif, kembalikan
 * `valid: false` agar server mengganti dengan builder Kurikulum Merdeka deterministik.
 */
export function validateGeneratedPerangkatHtml(
  docType: string,
  html: string,
  formData: any = {}
): { valid: boolean; reason?: string } {
  const trimmed = String(html || "").trim();
  if (trimmed.length < 200 || !/<table\b/i.test(trimmed)) {
    return { valid: false, reason: "HTML tidak lengkap atau tidak memiliki tabel dokumen." };
  }

  const subject = String(formData?.subject || "").trim();
  const parsedCp = parseCpElemen(formData?.cpElemen, subject);
  const upstreamElemenList: ParsedCpElemen[] | undefined = formData?.upstreamReference?.elemenList;
  const expectedElemenList =
    Array.isArray(upstreamElemenList) && upstreamElemenList.length > 0
      ? upstreamElemenList
      : parsedCp.elemenList;
  const upstreamUnits: ExtractedCurriculumUnit[] | undefined = formData?.upstreamReference?.units;
  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );
  const rmeTargets = resolveExplicitRmeTargets(formData);

  // 1. Validasi ketat tabel Elemen CP pada Analisis CP (dan Panduan Kode Elemen TP bila ada)
  if (docType === "analisis_cp" || docType === "tp") {
    const rawElemenRows = extractRawElemenRowsFromHtml(trimmed);
    const bogusRow = rawElemenRows.find((r) => r.isBogus);
    if (bogusRow) {
      return {
        valid: false,
        reason: `Tabel elemen ${docType.toUpperCase()} memecah deskripsi/label tidak valid ("${bogusRow.rawName.slice(0, 50)}") menjadi baris elemen terpisah.`
      };
    }

    if (rawElemenRows.length >= 2) {
      const uniqueNormNames = new Set(
        rawElemenRows.map((r) => r.cleanName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())
      );
      if (uniqueNormNames.size < rawElemenRows.length) {
        return {
          valid: false,
          reason: `Tabel elemen ${docType.toUpperCase()} mengandung duplikasi nama elemen.`
        };
      }
    }

    if (docType === "analisis_cp" && parsedCp.hasExplicitElements) {
      if (rawElemenRows.length === 0) {
        return {
          valid: false,
          reason: "Tabel Elemen CP tidak terbaca pada dokumen Analisis CP."
        };
      }
      if (rawElemenRows.length !== parsedCp.elemenList.length) {
        return {
          valid: false,
          reason: `Jumlah baris elemen Analisis CP (${rawElemenRows.length}) tidak tepat sama dengan ${parsedCp.elemenList.length} elemen CP input.`
        };
      }
      const coveredInputElems = parsedCp.elemenList.filter((pe) =>
        rawElemenRows.some((r) => hasTextKeywordOverlap(r.cleanName, pe.name))
      ).length;
      const requiredCoverage =
        parsedCp.elemenList.length <= 2
          ? parsedCp.elemenList.length
          : Math.ceil(parsedCp.elemenList.length * 0.6);
      if (coveredInputElems < requiredCoverage) {
        return {
          valid: false,
          reason: "Nama elemen pada tabel Analisis CP tidak mencakup seluruh Elemen CP input guru."
        };
      }
    } else if (
      docType === "tp" &&
      parsedCp.hasExplicitElements &&
      rawElemenRows.length > 0 &&
      rawElemenRows.length !== expectedElemenList.length
    ) {
      return {
        valid: false,
        reason: `Jumlah baris Panduan Kode Elemen TP (${rawElemenRows.length}) tidak sesuai dengan ${expectedElemenList.length} elemen CP input.`
      };
    }
  }

function validateProsemWeeklyMatrixSums(html: string): { valid: boolean; reason?: string } {
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];
  const monthNamesRe = /\b(Juli|Agustus|September|Oktober|November|Desember|Januari|Februari|Maret|April|Mei|Juni)\b/gi;
  const nonMaterialPrefixRe =
    /^\s*(total|jumlah|subtotal|sts|pts|sas|sat|pas|pat|libur|keterangan|ujian|asesmen|pekan|semester)\b/i;

  for (const tableHtml of tableMatches) {
    const trMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    if (trMatches.length < 2) continue;

    // Identifikasi header tabel PROSEM mingguan (minimal 2 nama bulan di baris header)
    const headerRows = trMatches.slice(0, 3);
    const headerText = headerRows.map((r) => stripHtmlTags(r)).join(" ");
    const distinctMonths = new Set((headerText.match(monthNamesRe) || []).map((m) => m.toLowerCase()));
    if (distinctMonths.size < 2) continue;

    // Cari indeks kolom JP di baris header pertama
    let jpColIdx = 3;
    const firstHeaderCells = headerRows[0].match(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi) || [];
    for (let cIdx = 0; cIdx < firstHeaderCells.length; cIdx++) {
      const cellTxt = stripHtmlTags(firstHeaderCells[cIdx]);
      if (/^(alokasi\s*)?jp$/i.test(cellTxt)) {
        jpColIdx = cIdx;
        break;
      }
    }

    for (const trHtml of trMatches) {
      if (/<th\b/i.test(trHtml)) continue;
      const tdMatches = trHtml.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || [];
      if (tdMatches.length < 8) continue;

      const cells = tdMatches.map((td) => stripHtmlTags(td));
      const materiCellText = cells.slice(1, jpColIdx).join(" ").trim();
      if (!materiCellText || nonMaterialPrefixRe.test(cells[0]) || nonMaterialPrefixRe.test(materiCellText)) {
        continue;
      }
      if (!/[a-z]{3,}/i.test(materiCellText)) continue;

      const declaredRaw = (cells[jpColIdx] || "").trim();
      const declaredMatch = declaredRaw.match(/^(\d{1,3})(?:\s*JP)?$/i);
      if (!declaredMatch) continue;
      const declaredJp = parseInt(declaredMatch[1], 10);
      if (!declaredJp || declaredJp <= 0 || declaredJp > 120) continue;

      let weeklySum = 0;
      for (let w = jpColIdx + 1; w < cells.length; w++) {
        const valText = cells[w].trim();
        if (/^\d{1,2}$/.test(valText)) {
          const val = parseInt(valText, 10);
          if (val > 0 && val <= 12) weeklySum += val;
        }
      }

      if (weeklySum !== declaredJp) {
        return {
          valid: false,
          reason: `Distribusi sel JP mingguan pada baris PROSEM ("${materiCellText.slice(0, 40)}") berjumlah ${weeklySum} JP, tidak sama dengan kolom Alokasi JP (${declaredJp} JP).`
        };
      }
    }
  }

  return { valid: true };
}

function validateProtaHeaderTotalJp(
  html: string,
  expectedTotalJp: number
): { valid: boolean; reason?: string } {
  if (!expectedTotalJp || expectedTotalJp <= 0) return { valid: true };
  const maxDiff = Math.max(3, Math.round(expectedTotalJp * 0.05));
  const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const trHtml of trMatches) {
    const rowText = stripHtmlTags(trHtml);
    if (!/Alokasi\s*(Waktu|Jam)/i.test(rowText)) continue;
    const jpMatch = rowText.match(/\b(\d{2,3})\s*JP\s*\/\s*Tahun\b/i);
    if (jpMatch) {
      const headerTotalJp = parseInt(jpMatch[1], 10);
      if (headerTotalJp > 0 && Math.abs(headerTotalJp - expectedTotalJp) > maxDiff) {
        return {
          valid: false,
          reason: `Header Alokasi Waktu PROTA (${headerTotalJp} JP / Tahun) tidak selaras dengan RME aktif (${expectedTotalJp} JP).`
        };
      }
    }
  }
  return { valid: true };
}

// 2. PROSEM wajib memuat Semester 1 (Ganjil) dan Semester 2 (Genap)
  if (docType === "prosem") {
    const hasSem1 = /semester\s*1|\bganjil\b/i.test(trimmed);
    const hasSem2 = /semester\s*2|\bgenap\b/i.test(trimmed);
    if (!hasSem1 || !hasSem2) {
      return { valid: false, reason: "PROSEM tidak mencakup kedua semester (Ganjil & Genap)." };
    }
    const matrixSumCheck = validateProsemWeeklyMatrixSums(trimmed);
    if (!matrixSumCheck.valid) return matrixSumCheck;
  }

  // 2b. Header Identitas PROTA tidak boleh menampilkan total JP usang/bertentangan dengan RME aktif
  if (docType === "prota" && rmeTargets.expectedTotalJp > 0) {
    const protaHeaderCheck = validateProtaHeaderTotalJp(trimmed, rmeTargets.expectedTotalJp);
    if (!protaHeaderCheck.valid) return protaHeaderCheck;
  }

  // Helper validasi RME (total JP ±5%, keseimbangan semester ±10%, anti-bloat per materi)
  const validateAgainstRmeTargets = (
    extracted: ExtractedCurriculumUnit[],
    mode: "rebased_upstream" | "standalone"
  ): { valid: boolean; reason?: string } => {
    const zeroJpUnit = extracted.find((u) => !u.jp || u.jp <= 0);
    if (zeroJpUnit) {
      return {
        valid: false,
        reason: `Ada baris materi ("${zeroJpUnit.materiPokok.slice(0, 40)}") pada ${docType.toUpperCase()} yang tidak memiliki Alokasi JP.`
      };
    }

    const extractedJpSum = extracted.reduce((acc, u) => acc + (u.jp || 0), 0);
    if (extractedJpSum <= 0) {
      return {
        valid: false,
        reason: `Alokasi JP pada ${docType.toUpperCase()} tidak terbaca atau bernilai 0 JP.`
      };
    }

    const maxRmeDiff = Math.max(3, Math.round(rmeTargets.expectedTotalJp * 0.05));
    if (Math.abs(extractedJpSum - rmeTargets.expectedTotalJp) > maxRmeDiff) {
      return {
        valid: false,
        reason: `Total JP ${docType.toUpperCase()} (${extractedJpSum} JP) tidak selaras dengan RME aktif (${rmeTargets.expectedTotalJp} JP).`
      };
    }

    // Keselarasan distribusi Semester 1 & 2 terhadap RME aktif
    const shouldCheckSem =
      (docType === "prota" || docType === "prosem" || mode === "rebased_upstream") &&
      rmeTargets.hasExplicitRme &&
      !rmeTargets.hasExplicitCustomJp &&
      rmeTargets.expectedJpGanjil > 0 &&
      rmeTargets.expectedJpGenap > 0 &&
      extracted.length >= 2;
    if (shouldCheckSem) {
      const exSem1Jp = extracted
        .filter((u) => u.semester === "1")
        .reduce((a, u) => a + (u.jp || 0), 0);
      const exSem2Jp = extracted
        .filter((u) => u.semester === "2")
        .reduce((a, u) => a + (u.jp || 0), 0);
      if (
        exSem1Jp <= 0 ||
        exSem2Jp <= 0 ||
        Math.abs(exSem1Jp - rmeTargets.expectedJpGanjil) >
          Math.max(4, Math.round(rmeTargets.expectedJpGanjil * 0.10)) ||
        Math.abs(exSem2Jp - rmeTargets.expectedJpGenap) >
          Math.max(4, Math.round(rmeTargets.expectedJpGenap * 0.10))
      ) {
        return {
          valid: false,
          reason: `Distribusi JP Semester 1/2 pada ${docType.toUpperCase()} (${exSem1Jp}/${exSem2Jp} JP) tidak selaras dengan RME aktif (${rmeTargets.expectedJpGanjil}/${rmeTargets.expectedJpGenap} JP).`
        };
      }
    }

    // Anti-bloat satuan materi (mencegah 1 materi menumpuk terlalu banyak JP & pertemuan Modul Ajar)
    if (customBabs.length === 0 && rmeTargets.expectedTotalJp >= 60) {
      const maxExJp = Math.max(...extracted.map((u) => u.jp || 0));
      const maxSingleUnitJp =
        mode === "rebased_upstream"
          ? Math.max(24, Math.round((rmeTargets.expectedTotalJp / Math.max(1, extracted.length)) * 1.5))
          : Math.max(24, Math.min(32, Math.round(rmeTargets.expectedTotalJp * 0.28)));
      if (maxExJp > maxSingleUnitJp) {
        return {
          valid: false,
          reason: `Alokasi satu materi pada ${docType.toUpperCase()} terlalu besar (${maxExJp} JP > batas proporsional ${maxSingleUnitJp} JP).`
        };
      }
    }

    return { valid: true };
  };

  // Helper validasi kolom Elemen CP pada tabel unit (TP/ATP/PROTA/PROSEM) agar deskripsi tidak dipecah menjadi elemen baru
  const validateUnitElemenColumn = (
    extracted: ExtractedCurriculumUnit[]
  ): { valid: boolean; reason?: string } => {
    const withElemCol = extracted.filter((u) => Boolean(u.rawElemenName));
    if (withElemCol.length === 0) return { valid: true };

    const bogusUnit = withElemCol.find(
      (u) => isBogusElementLabel(u.rawElemenName!) || isBogusElementLabel(u.elemenName)
    );
    if (bogusUnit) {
      return {
        valid: false,
        reason: `Kolom Elemen CP pada ${docType.toUpperCase()} memecah deskripsi/label tidak valid ("${(bogusUnit.rawElemenName || bogusUnit.elemenName).slice(0, 50)}") menjadi elemen terpisah.`
      };
    }

    if (docType === "tp" && parsedCp.hasExplicitElements && expectedElemenList.length >= 2) {
      const distinctElems = new Set(
        withElemCol.map((u) => u.elemenName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())
      );
      if (distinctElems.size > expectedElemenList.length) {
        return {
          valid: false,
          reason: `Kolom Elemen CP pada TP menghasilkan ${distinctElems.size} elemen berbeda, melebihi ${expectedElemenList.length} elemen CP input.`
        };
      }
    }

    return { valid: true };
  };

  // 3. Validasi keselarasan unit, JP, semester, dan anti-bloat pada TP / ATP / PROTA / PROSEM
  const isUnitScheduleDoc =
    docType === "prota" || docType === "prosem" || docType === "atp" || docType === "tp";

  if (isUnitScheduleDoc) {
    const hasUpstreamUnits = Array.isArray(upstreamUnits) && upstreamUnits.length > 0;
    const shouldValidateStandalone =
      docType === "prota" ||
      docType === "prosem" ||
      docType === "tp" ||
      rmeTargets.expectedTotalJp > 0 ||
      customBabs.length > 0;

    if (hasUpstreamUnits) {
      const extracted = extractCurriculumUnitsFromHtml(trimmed);
      if (extracted.length === 0) {
        return { valid: false, reason: `Tabel unit kurikulum ${docType.toUpperCase()} tidak terbaca.` };
      }

      const elemColCheck = validateUnitElemenColumn(extracted);
      if (!elemColCheck.valid) return elemColCheck;

      if (docType === "prosem") {
        const sem1Rows = extracted.filter((u) => u.semester === "1").length;
        const sem2Rows = extracted.filter((u) => u.semester === "2").length;
        if (sem1Rows === 0 || sem2Rows === 0) {
          return {
            valid: false,
            reason: `Tabel PROSEM wajib memuat baris materi untuk Semester 1 dan Semester 2 (terdeteksi Sem 1: ${sem1Rows}, Sem 2: ${sem2Rows}).`
          };
        }
      }

      // Kecocokan jumlah unit yang ketat terhadap dokumen hulu
      const maxUnitDelta =
        upstreamUnits.length <= 6 ? 0 : Math.max(1, Math.floor(upstreamUnits.length * 0.15));
      if (Math.abs(extracted.length - upstreamUnits.length) > maxUnitDelta) {
        return {
          valid: false,
          reason: `Jumlah unit ${docType.toUpperCase()} (${extracted.length}) tidak selaras dengan dokumen sebelumnya (${upstreamUnits.length}).`
        };
      }

      // Kesinambungan Kode TP / Materi Pokok terhadap dokumen hulu
      if (upstreamUnits.length >= 2) {
        const upKodeSet = new Set(
          upstreamUnits.map((u) => normalizeKodeForCompare(u.kodeTp)).filter(Boolean)
        );
        const matchedUnits = extracted.filter((ex) => {
          const exKode = normalizeKodeForCompare(ex.kodeTp);
          if (exKode && upKodeSet.has(exKode)) return true;
          return upstreamUnits.some(
            (up) =>
              hasTextKeywordOverlap(ex.materiPokok, up.materiPokok) ||
              hasTextKeywordOverlap(ex.materiPokok, up.tujuanPembelajaran)
          );
        }).length;
        if (matchedUnits < Math.ceil(extracted.length * 0.5)) {
          return {
            valid: false,
            reason: `Daftar Kode TP/materi pada ${docType.toUpperCase()} tidak mengikuti dokumen sebelumnya.`
          };
        }
      }

      const upstreamJpSum = upstreamUnits.reduce((acc, u) => acc + (u.jp || 0), 0);
      const extractedJpSum = extracted.reduce((acc, u) => acc + (u.jp || 0), 0);

      if (upstreamJpSum > 0) {
        const zeroJpUnit = extracted.find((u) => !u.jp || u.jp <= 0);
        if (zeroJpUnit) {
          return {
            valid: false,
            reason: `Ada baris materi ("${zeroJpUnit.materiPokok.slice(0, 40)}") pada ${docType.toUpperCase()} yang tidak memiliki Alokasi JP.`
          };
        }
        if (extractedJpSum <= 0) {
          return {
            valid: false,
            reason: `Alokasi JP pada ${docType.toUpperCase()} tidak terbaca atau bernilai 0 JP.`
          };
        }
        // Toleransi ketat ±5% (min ±2 JP) terhadap total JP perangkat sebelumnya
        const maxJpDiff = Math.max(2, Math.round(upstreamJpSum * 0.05));
        if (Math.abs(extractedJpSum - upstreamJpSum) > maxJpDiff) {
          return {
            valid: false,
            reason: `Total JP ${docType.toUpperCase()} (${extractedJpSum} JP) melenceng dari perangkat sebelumnya (${upstreamJpSum} JP).`
          };
        }

        // Keselarasan distribusi JP Semester 1 & Semester 2 terhadap dokumen hulu
        const upSem1Jp = upstreamUnits
          .filter((u) => u.semester === "1")
          .reduce((a, u) => a + (u.jp || 0), 0);
        const upSem2Jp = upstreamUnits
          .filter((u) => u.semester === "2")
          .reduce((a, u) => a + (u.jp || 0), 0);
        if (upSem1Jp > 0 && upSem2Jp > 0) {
          const exSem1Jp = extracted
            .filter((u) => u.semester === "1")
            .reduce((a, u) => a + (u.jp || 0), 0);
          const exSem2Jp = extracted
            .filter((u) => u.semester === "2")
            .reduce((a, u) => a + (u.jp || 0), 0);
          if (
            exSem1Jp <= 0 ||
            exSem2Jp <= 0 ||
            Math.abs(exSem1Jp - upSem1Jp) > Math.max(3, Math.round(upSem1Jp * 0.08)) ||
            Math.abs(exSem2Jp - upSem2Jp) > Math.max(3, Math.round(upSem2Jp * 0.08))
          ) {
            return {
              valid: false,
              reason: `Distribusi JP Semester 1/2 pada ${docType.toUpperCase()} (${exSem1Jp}/${exSem2Jp} JP) tidak selaras dengan dokumen sebelumnya (${upSem1Jp}/${upSem2Jp} JP).`
            };
          }
        }

        // Anti-bloat per unit terhadap unit terbesar di dokumen hulu
        const maxUpJp = Math.max(...upstreamUnits.map((u) => u.jp || 0));
        const maxExJp = Math.max(...extracted.map((u) => u.jp || 0));
        if (maxUpJp > 0 && maxExJp > Math.max(maxUpJp + 6, Math.round(maxUpJp * 1.4))) {
          return {
            valid: false,
            reason: `Ada materi dengan JP terlalu membengkak (${maxExJp} JP) dibanding batas hulu (${maxUpJp} JP).`
          };
        }
      } else if (rmeTargets.expectedTotalJp > 0) {
        // Dokumen hulu di-rebase ke RME baru (jp === 0) -> validasi ketat total JP, semester, & anti-bloat terhadap RME aktif
        const rebasedCheck = validateAgainstRmeTargets(extracted, "rebased_upstream");
        if (!rebasedCheck.valid) return rebasedCheck;
      }
    } else if (shouldValidateStandalone) {
      // Validasi generasi tunggal (tanpa dokumen hulu) terhadap RME aktif & instruksi khusus
      const extracted = extractCurriculumUnitsFromHtml(trimmed);
      if (extracted.length === 0) {
        return { valid: false, reason: `Tabel unit kurikulum ${docType.toUpperCase()} tidak terbaca.` };
      }

      const elemColCheck = validateUnitElemenColumn(extracted);
      if (!elemColCheck.valid) return elemColCheck;

      if (docType === "prosem") {
        const sem1Rows = extracted.filter((u) => u.semester === "1").length;
        const sem2Rows = extracted.filter((u) => u.semester === "2").length;
        if (sem1Rows === 0 || sem2Rows === 0) {
          return {
            valid: false,
            reason: `Tabel PROSEM wajib memuat baris materi untuk Semester 1 dan Semester 2 (terdeteksi Sem 1: ${sem1Rows}, Sem 2: ${sem2Rows}).`
          };
        }
      }

      if (customBabs.length > 0) {
        const maxCustomDelta =
          customBabs.length <= 6 ? 1 : Math.max(1, Math.floor(customBabs.length * 0.2));
        if (Math.abs(extracted.length - customBabs.length) > maxCustomDelta) {
          return {
            valid: false,
            reason: `Jumlah unit ${docType.toUpperCase()} (${extracted.length}) tidak mengikuti urutan ${customBabs.length} bab pada Instruksi Khusus.`
          };
        }
      } else if (rmeTargets.expectedTotalJp >= 48) {
        const minStandaloneUnits = rmeTargets.expectedTotalJp >= 90 ? 4 : 3;
        if (extracted.length < minStandaloneUnits) {
          return {
            valid: false,
            reason: `Jumlah unit ${docType.toUpperCase()} terlalu sedikit (${extracted.length} unit untuk ${rmeTargets.expectedTotalJp} JP RME).`
          };
        }
        if (parsedCp.elemenList.length >= 2 && extracted.length < parsedCp.elemenList.length) {
          return {
            valid: false,
            reason: `Jumlah unit ${docType.toUpperCase()} (${extracted.length}) lebih sedikit dari jumlah elemen CP (${parsedCp.elemenList.length}).`
          };
        }
      }

      if (rmeTargets.expectedTotalJp > 0) {
        const standaloneCheck = validateAgainstRmeTargets(extracted, "standalone");
        if (!standaloneCheck.valid) return standaloneCheck;
      }
    }
  } else if (docType === "kktp" && Array.isArray(upstreamUnits) && upstreamUnits.length > 0) {
    // 4. Validasi kesinambungan jumlah unit & Kode TP KKTP terhadap dokumen hulu
    const extracted = extractCurriculumUnitsFromHtml(trimmed);
    if (extracted.length === 0) {
      return { valid: false, reason: "Tabel rubrik KKTP per Tujuan Pembelajaran tidak terbaca." };
    }
    const maxUnitDelta =
      upstreamUnits.length <= 6 ? 0 : Math.max(1, Math.floor(upstreamUnits.length * 0.15));
    if (Math.abs(extracted.length - upstreamUnits.length) > maxUnitDelta) {
      return {
        valid: false,
        reason: `Jumlah baris TP pada KKTP (${extracted.length}) tidak selaras dengan dokumen sebelumnya (${upstreamUnits.length}).`
      };
    }
    if (upstreamUnits.length >= 2) {
      const upKodeSet = new Set(
        upstreamUnits.map((u) => normalizeKodeForCompare(u.kodeTp)).filter(Boolean)
      );
      const matchedUnits = extracted.filter((ex) => {
        const exKode = normalizeKodeForCompare(ex.kodeTp);
        if (exKode && upKodeSet.has(exKode)) return true;
        return upstreamUnits.some(
          (up) =>
            hasTextKeywordOverlap(ex.materiPokok, up.materiPokok) ||
            hasTextKeywordOverlap(ex.tujuanPembelajaran, up.tujuanPembelajaran)
        );
      }).length;
      if (matchedUnits < Math.ceil(extracted.length * 0.5)) {
        return {
          valid: false,
          reason: "Daftar Kode TP pada KKTP tidak mengikuti dokumen sebelumnya."
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Mengekstrak total JP secara aman dari teks alokasi waktu (re-export helper praktis).
 */
export { parseTotalJpFromWaktu };
