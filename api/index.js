// server.ts
import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

// src/utils/rosterHelper.ts
function inferMenitPerJp(levelOrJenjang, explicitMenit) {
  if (typeof explicitMenit === "number" && Number.isFinite(explicitMenit) && explicitMenit >= 25 && explicitMenit <= 60) {
    return Math.round(explicitMenit);
  }
  const s = (levelOrJenjang || "").toLowerCase();
  if (s.includes("fase a") || s.includes("fase b") || s.includes("fase c") || /\bsd\b|\bmi\b|kelas\s*[1-6]\b/i.test(s)) {
    return 35;
  }
  if (s.includes("fase d") || /\bsmp\b|\bmts\b|vii|viii|\bix\b|kelas\s*[7-9]\b/i.test(s)) {
    return 40;
  }
  return 45;
}
var MAX_MEETINGS_PER_BAB = 24;
function getDefaultWeeklyPattern(jpPerMinggu) {
  const safeJp = Math.max(1, Math.round(Number(jpPerMinggu) || 3));
  if (safeJp <= 3) return [safeJp];
  if (safeJp === 4) return [2, 2];
  if (safeJp === 5) return [3, 2];
  if (safeJp === 6) return [3, 3];
  const pattern = [];
  let remaining = safeJp;
  while (remaining > 0) {
    if (remaining === 4) {
      pattern.push(2, 2);
      break;
    }
    if (remaining === 2 || remaining === 1) {
      pattern.push(remaining);
      break;
    }
    pattern.push(3);
    remaining -= 3;
  }
  return pattern;
}
function distributeJpAcrossMeetings(totalJp, meetings) {
  const safeMeetings = Math.max(1, Math.round(meetings));
  const safeTotal = Math.max(safeMeetings, Math.round(totalJp));
  const base = Math.floor(safeTotal / safeMeetings);
  const remainder = safeTotal - base * safeMeetings;
  return Array.from({ length: safeMeetings }, (_, idx) => base + (idx < remainder ? 1 : 0));
}
function parseTotalJpFromWaktu(waktu) {
  const raw = String(waktu || "").trim();
  if (!raw) return null;
  const leadingJp = raw.match(/^\s*(\d{1,3})\s*(?:JP|Jam\s+Pelajaran)\b/i);
  if (leadingJp) {
    const v = parseInt(leadingJp[1], 10);
    if (v >= 1 && v <= 200) return v;
  }
  const meetTimesJp = raw.match(/(\d{1,2})\s*Pertemuan\s*[×x]\s*(\d{1,2})\s*JP\b/i);
  if (meetTimesJp) {
    const m = parseInt(meetTimesJp[1], 10);
    const j = parseInt(meetTimesJp[2], 10);
    if (m >= 1 && j >= 1) return m * j;
  }
  const timesFormat = raw.match(/(\d{1,2})\s*[×x]\s*(\d{1,3})\s*(?:JP|Menit|Mnt)/i);
  if (timesFormat) {
    const a = parseInt(timesFormat[1], 10);
    const b = parseInt(timesFormat[2], 10);
    if (b >= 25) return a;
    if (a >= 1 && b >= 1 && b <= 8) return a * b;
  }
  const anyJp = raw.match(/\b(\d{1,3})\s*JP\b(?!\s*\/)/i);
  if (anyJp) {
    const v = parseInt(anyJp[1], 10);
    if (v >= 1 && v <= 200) return v;
  }
  return null;
}
function formatAlokasiWaktuLabel(totalJp, polaBab, menitPerJp, cyclePattern) {
  const jumlahPertemuan = polaBab.length;
  const isUniform = polaBab.length > 0 && polaBab.every((v) => v === polaBab[0]);
  if (isUniform) {
    return `${totalJp} JP (${jumlahPertemuan} Pertemuan \xD7 ${polaBab[0]} JP @ ${menitPerJp} Menit)`;
  }
  if (cyclePattern && cyclePattern.length > 1) {
    const isExactCycle = cyclePattern.some(
      (_, offset) => polaBab.every((val, k) => val === cyclePattern[(offset + k) % cyclePattern.length])
    );
    if (isExactCycle) {
      return `${totalJp} JP (${jumlahPertemuan} Pertemuan \u2014 Pola ${cyclePattern.join("+")} JP @ ${menitPerJp} Menit)`;
    }
  }
  const patternDisplay = polaBab.length <= 8 ? polaBab.join("+") : `${polaBab.slice(0, 4).join("+")}+\u2026`;
  return `${totalJp} JP (${jumlahPertemuan} Pertemuan: ${patternDisplay} JP @ ${menitPerJp} Menit)`;
}
function calculateMeetingsFromPattern(totalJpBab, polaJp, hariList, menitPerJp = 40, fallbackJpPerPertemuan = 2, startSlotIndex = 0) {
  const safeTotalJp = Math.max(1, Math.round(totalJpBab));
  if (!polaJp || polaJp.length === 0) {
    let jpEach = Math.max(1, Math.round(fallbackJpPerPertemuan));
    if (safeTotalJp % jpEach !== 0) {
      if (jpEach === 3 && safeTotalJp >= 4 && safeTotalJp % 2 === 0 && safeTotalJp / 2 <= 10) {
        jpEach = 2;
      } else if (jpEach === 2 && safeTotalJp >= 3 && safeTotalJp % 3 === 0 && safeTotalJp / 3 <= 10) {
        jpEach = 3;
      }
    }
    const rawMeetings = safeTotalJp % jpEach === 0 ? safeTotalJp / jpEach : Math.max(1, Math.round(safeTotalJp / jpEach));
    const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.min(safeTotalJp, Math.max(1, rawMeetings)));
    const polaBab2 = jumlahPertemuan * jpEach === safeTotalJp ? Array.from({ length: jumlahPertemuan }, () => jpEach) : distributeJpAcrossMeetings(safeTotalJp, jumlahPertemuan);
    return {
      jumlahPertemuan,
      polaBab: polaBab2,
      hariBab: [],
      alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab2, menitPerJp),
      jpPertemuanUtama: polaBab2[0] || jpEach,
      nextSlotIndex: 0
    };
  }
  const cleanPattern = polaJp.map((v) => Math.max(1, Math.round(Number(v) || 2)));
  const isUniform = cleanPattern.every((v) => v === cleanPattern[0]);
  if (isUniform) {
    const jpEach = cleanPattern[0];
    const rawMeetings = safeTotalJp % jpEach === 0 ? safeTotalJp / jpEach : Math.max(1, Math.round(safeTotalJp / jpEach));
    const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.min(safeTotalJp, Math.max(1, rawMeetings)));
    const polaBab2 = jumlahPertemuan * jpEach === safeTotalJp ? Array.from({ length: jumlahPertemuan }, () => jpEach) : distributeJpAcrossMeetings(safeTotalJp, jumlahPertemuan);
    const hariBab2 = hariList && hariList.length > 0 ? Array.from({ length: jumlahPertemuan }, (_, i) => hariList[(startSlotIndex + i) % hariList.length]) : [];
    return {
      jumlahPertemuan,
      polaBab: polaBab2,
      hariBab: hariBab2,
      alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab2, menitPerJp),
      jpPertemuanUtama: polaBab2[0] || jpEach,
      nextSlotIndex: hariList && hariList.length > 0 ? (startSlotIndex + jumlahPertemuan) % hariList.length : 0
    };
  }
  let bestM = 1;
  let bestDiff = Infinity;
  let bestSum = cleanPattern[0];
  let runningSum = 0;
  const maxTry = Math.min(MAX_MEETINGS_PER_BAB, safeTotalJp);
  for (let m = 1; m <= maxTry; m++) {
    runningSum += cleanPattern[(startSlotIndex + m - 1) % cleanPattern.length];
    const diff = Math.abs(runningSum - safeTotalJp);
    if (diff < bestDiff || diff === bestDiff && runningSum >= safeTotalJp && bestSum < safeTotalJp) {
      bestDiff = diff;
      bestM = m;
      bestSum = runningSum;
    }
    if (runningSum >= safeTotalJp && diff > bestDiff) {
      break;
    }
  }
  const polaBab = Array.from(
    { length: bestM },
    (_, i) => cleanPattern[(startSlotIndex + i) % cleanPattern.length]
  );
  let delta = safeTotalJp - polaBab.reduce((acc, v) => acc + v, 0);
  if (delta !== 0) {
    let safety = 0;
    while (delta > 0 && safety < 64) {
      const idx = (bestM - 1 - safety % bestM + bestM) % bestM;
      if (polaBab[idx] < 8) {
        polaBab[idx] += 1;
        delta -= 1;
      }
      safety += 1;
    }
    safety = 0;
    while (delta < 0 && safety < 64) {
      const idx = (bestM - 1 - safety % bestM + bestM) % bestM;
      if (polaBab[idx] > 1) {
        polaBab[idx] -= 1;
        delta += 1;
      }
      safety += 1;
    }
  }
  const hariBab = hariList && hariList.length > 0 ? Array.from({ length: bestM }, (_, i) => hariList[(startSlotIndex + i) % hariList.length]) : [];
  return {
    jumlahPertemuan: bestM,
    polaBab,
    hariBab,
    alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab, menitPerJp, cleanPattern),
    jpPertemuanUtama: polaBab[0] || cleanPattern[0],
    nextSlotIndex: (startSlotIndex + bestM) % cleanPattern.length
  };
}

// src/utils/perangkatCurriculumHelper.ts
var DEFAULT_FALLBACK_RME_GANJIL = [
  { month: "Juli", totalWeeks: 4, nonEffective: 2, effective: 2, note: "MPLS & Pengenalan Lingkungan Belajar (2 Pekan)" },
  { month: "Agustus", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh (Peringatan HUT RI)" },
  { month: "September", totalWeeks: 4, nonEffective: 1, effective: 3, note: "Penilaian Sumatif Tengah Semester (PTS/STS) Ganjil (1 Pekan)" },
  { month: "Oktober", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh" },
  { month: "November", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Desember", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Sumatif Akhir Semester (SAS), Pembagian Rapor & Libur Semester 1 (3 Pekan)" }
];
var DEFAULT_FALLBACK_RME_GENAP = [
  { month: "Januari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Februari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Maret", totalWeeks: 5, nonEffective: 2, effective: 3, note: "Libur Awal Ramadhan & PTS/STS Genap (2 Pekan)" },
  { month: "April", totalWeeks: 4, nonEffective: 2, effective: 2, note: "Libur Hari Raya Idul Fitri & Ujian Akhir Jenjang (2 Pekan)" },
  { month: "Mei", totalWeeks: 5, nonEffective: 1, effective: 4, note: "Sumatif Akhir Tahun (SAT) Genap (1 Pekan)" },
  { month: "Juni", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Pengolahan Rapor, Wisuda & Libur Kenaikan Kelas (3 Pekan)" }
];
var DESCRIPTION_STARTER_RE = /^(?:peserta\s+didik|siswa|murid|students?|(?:di|pada)\s+akhir\b|akhir\s+fase|mereka\s+(?:dapat|mampu|juga|akan)|melalui\s+|dengan\s+|dalam\s+|selain\s+itu|hal\s+ini|kemampuan\s+tersebut|secara\s+mandiri|mampu\s+|dapat\s+)/i;
var DESCRIPTION_LABEL_RE = /^(?:[-•*]\s*)?(?:deskripsi(?:\s+(?:elemen|cp|capaian(?:\s+pembelajaran)?|singkat|umum|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?|capaian\s+pembelajaran(?:\s+(?:elemen|fase|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,2}))?|cp\s+(?:elemen|fase|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,2})|uraian(?:\s+(?:elemen|materi|cp|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?|penjelasan(?:\s+(?:elemen|cp|[a-zA-ZÀ-ÿ0-9&/(),-]+(?:\s+[a-zA-ZÀ-ÿ0-9&/(),-]+){0,3}))?)(?:\s+\d+|\s+[A-Z]\d*)?\s*[:\-—–]\s*(.*)$/i;
var BOGUS_ELEMENT_NAME_RE = /^(?:[-•*]\s*)?(?:deskripsi(?:\b.*)?|capaian\s+pembelajaran(?:\b.*)?|cp\s+(?:elemen|fase|\b.+)|uraian(?:\b.*)?|penjelasan(?:\b.*)?|keterangan(?:\b.*)?|catatan(?:\b.*)?)$/i;
var TRAILING_DESC_LABEL_RE = /(?:—|–|-|\|)\s*(?:deskripsi(?:\s+(?:elemen|cp|capaian))?|capaian\s+pembelajaran|uraian(?:\s+elemen)?|penjelasan)\s*$/i;
var EXPLICIT_ELEMEN_HEADER_RE = /^(?:[-•*]\s*)?(?:nama\s+)?elemen(?:\s+\d+|\s+[A-Z](?=\s*[:.\-—–]))?\s*[:.\-—–]*\s*(.*)$/i;
var ELEMEN_SENTENCE_CONT_RE = /^(?:[-•*]\s*)?elemen\s+(?:ini|tersebut|yang|dalam|pada|adalah|merupakan|mencakup|berfokus|membahas|terkait|lain|lainnya|di\s+atas|berikut|pertama|kedua|ketiga|keempat)\b|^(?:[-•*]\s*)?elemen-elemen\b/i;
var NON_ELEMENT_COLON_PREFIX_RE = /^(?:deskripsi|uraian|penjelasan|capaian\s+pembelajaran|keterangan|catatan|contoh|misalnya|cakupan(?:\s+materi)?|ruang\s+lingkup|lingkup\s+materi|fokus(?:\s+kajian)?|indikator|tujuan|materi(?:\s+pokok)?|konten|kompetensi|meliputi|mencakup|terdiri\s+dari|antara\s+lain|di\s+antaranya|termasuk|seperti|yakni|yaitu|pada\s+elemen\s+ini|selain\s+itu)\b/i;
var COLON_DESC_ENDING_VERB_RE = /\b(?:meliputi|mencakup|terdiri\s+dari|antara\s+lain|di\s+antaranya|yaitu|yakni|seperti|berupa|adalah|merupakan|termasuk|contohnya|misalnya|sebagai\s+berikut)$/i;
var OPERATIONAL_VERB_STARTER_RE = /^(?:memahami|menganalisis|menerapkan|menyelesaikan|menjelaskan|mengidentifikasi|mengevaluasi|mengkreasi|menghitung|membandingkan|menyusun|merancang|menggunakan|mengomunikasikan|melakukan|menyajikan|menentukan|memecahkan|menunjukkan|mengolah|mengamati|mempertanyakan|mengenal|mengenali|membedakan|mengklasifikasikan|menginterpretasikan|mengembangkan|membuktikan|menyatakan|kemampuan)\b/i;
var PURE_TABLE_HEADER_RE = /^(?:no\.?\s*[\t|]\s*)?(?:nama\s+)?elemen(?:\s+cp)?(?:\s*[\t|]\s*(?:deskripsi(?:\s+elemen)?|capaian\s+pembelajaran|uraian|kompetensi|materi).*?)?$|^(?:deskripsi(?:\s+elemen)?|capaian\s+pembelajaran|uraian\s+elemen)\s*:?$/i;
function stripMarkdownDecorators(line) {
  let s = (line || "").trim();
  s = s.replace(/^#{1,6}\s+/, "");
  s = s.replace(/\*\*([^*]+?)\*\*/g, "$1");
  s = s.replace(/__([^_]+?)__/g, "$1");
  s = s.replace(/^\*{2,}\s*/, "").replace(/\s*\*{2,}$/, "");
  return s.trim();
}
function isOperationalVerbDescription(text) {
  const t = (text || "").trim();
  if (!t) return false;
  const words = t.split(/\s+/).filter(Boolean);
  return words.length >= 4 && OPERATIONAL_VERB_STARTER_RE.test(t);
}
function isBogusElementLabel(rawText) {
  const t = stripMarkdownDecorators(rawText || "").replace(/^[-•*]\s*/, "").replace(/^\d+[\.\)]\s*/, "").trim();
  if (!t) return true;
  if (BOGUS_ELEMENT_NAME_RE.test(t)) return true;
  if (TRAILING_DESC_LABEL_RE.test(t)) return true;
  if (DESCRIPTION_LABEL_RE.test(t)) return true;
  if (DESCRIPTION_STARTER_RE.test(t)) return true;
  if (ELEMEN_SENTENCE_CONT_RE.test(t)) return true;
  if (isLikelyDescriptionSentence(t)) return true;
  return false;
}
function getSubjectDefaultElements(subject = "") {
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
        name: "Menyimak \u2013 Berbicara (Listening \u2013 Speaking)",
        desc: "Peserta didik mampu memahami ide pokok dan rincian informasi lisan serta berinteraksi secara santun dan percaya diri dalam berbagai konteks komunikasi."
      },
      {
        name: "Membaca \u2013 Memirsa (Reading \u2013 Viewing)",
        desc: "Peserta didik mampu membaca, memahami, dan mengevaluasi berbagai jenis teks multimodal (deskriptif, prosedur, recount, naratif) secara kritis."
      },
      {
        name: "Menulis \u2013 Mempresentasikan (Writing \u2013 Presenting)",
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
function makeElemenCode(name, index, usedCodes) {
  const stopWords = /* @__PURE__ */ new Set(["dan", "atau", "yang", "dalam", "untuk", "pada", "di", "ke", "dari", "serta", "the", "and", "of"]);
  const words = name.replace(/\([^)]*\)/g, " ").replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).map((w) => w.trim()).filter((w) => w.length > 0 && !stopWords.has(w.toLowerCase()));
  let candidate = "";
  if (words.length >= 2) {
    candidate = words.slice(0, 3).map((w) => w[0].toUpperCase()).join("");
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
function cleanElementName(raw) {
  let s = stripMarkdownDecorators(raw || "");
  s = s.replace(/^[-•*]\s*/, "");
  s = s.replace(/^\d+[\.\)]\s*/, "");
  s = s.replace(/^[A-Z][\.\)]\s+(?=[A-Z])/, "");
  if (!ELEMEN_SENTENCE_CONT_RE.test(s)) {
    const strippedElemen = s.replace(/^(?:nama\s+)?elemen(?:\s+\d+|\s+[A-Z](?=\s*[:.\-—–]))?\s*[:.\-—–]*\s*/i, "").trim();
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
function isLikelyDescriptionSentence(text) {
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
function isLikelyHeadingText(text) {
  const t = stripMarkdownDecorators(text || "");
  if (t.length < 2 || t.length > 72) return false;
  if (DESCRIPTION_STARTER_RE.test(t)) return false;
  if (DESCRIPTION_LABEL_RE.test(t)) return false;
  if (ELEMEN_SENTENCE_CONT_RE.test(t)) return false;
  if (isOperationalVerbDescription(t)) return false;
  if (NON_ELEMENT_COLON_PREFIX_RE.test(t)) return false;
  if (COLON_DESC_ENDING_VERB_RE.test(t.replace(/[:.\-—–]+$/, "").trim())) return false;
  if (/^[a-z]/.test(t.replace(/^[-•*]\s*/, ""))) return false;
  if (/[?!;]$/.test(t)) return false;
  const words = t.replace(/[:.\-—–]+$/, "").split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 9) return false;
  if (t.endsWith(".") && words.length >= 5) return false;
  return true;
}
function splitInlineHeaderAndDesc(text, nextLine = "") {
  const t = stripMarkdownDecorators(text || "");
  if (!t) return null;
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
  const colonIdx = t.indexOf(":");
  if (colonIdx > 0) {
    const left = t.slice(0, colonIdx).trim();
    const right = t.slice(colonIdx + 1).trim();
    if (isLikelyHeadingText(left) && !NON_ELEMENT_COLON_PREFIX_RE.test(left) && !COLON_DESC_ENDING_VERB_RE.test(left)) {
      return { name: cleanElementName(left), desc: right };
    }
  }
  const nextLooksLikeDesc = Boolean(
    nextLine && (DESCRIPTION_STARTER_RE.test(nextLine) || DESCRIPTION_LABEL_RE.test(nextLine) || isOperationalVerbDescription(nextLine))
  );
  if (!nextLooksLikeDesc) {
    const dashMatch = t.match(/^([^—–\-]{2,65}?)\s+(?:—|–|-)\s+(.+)$/);
    if (dashMatch) {
      const left = dashMatch[1].trim();
      const right = dashMatch[2].trim();
      const rightLooksBilingualTitle = /^[A-ZÀ-ÿ][A-Za-zÀ-ÿ\s,&/-]{1,35}\s*\([^)]{3,40}\)$/.test(right);
      const rightIsClearlyDesc = DESCRIPTION_STARTER_RE.test(right) || isOperationalVerbDescription(right) || isLikelyDescriptionSentence(right) && !rightLooksBilingualTitle;
      if (isLikelyHeadingText(left) && rightIsClearlyDesc) {
        return { name: cleanElementName(left), desc: right };
      }
    }
  }
  return null;
}
function parseCpElemen(rawCpElemen, subject = "") {
  const normalized = String(rawCpElemen || "").replace(/\r\n?/g, "\n").trim();
  const usedCodes = /* @__PURE__ */ new Set();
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
  const lines = [];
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
  const entries = [];
  const orphanParts = [];
  const appendDesc = (entry, text) => {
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
    const descLabelMatch = text.match(DESCRIPTION_LABEL_RE);
    if (descLabelMatch) {
      const body = (descLabelMatch[1] || "").trim();
      if (body) appendDesc(current, body);
      continue;
    }
    if (text.includes("	") || text.includes("|") && !text.startsWith("http")) {
      const sep = text.includes("	") ? /\t+/ : /\s*\|\s*/;
      const cols = text.split(sep).map((c) => stripMarkdownDecorators(c)).filter((c) => c.length > 0 && !/^\d{1,2}\.?$/.test(c));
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
    const explicitMatch = !ELEMEN_SENTENCE_CONT_RE.test(text) ? text.match(EXPLICIT_ELEMEN_HEADER_RE) : null;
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
    if (DESCRIPTION_STARTER_RE.test(text) || ELEMEN_SENTENCE_CONT_RE.test(text) || isOperationalVerbDescription(text)) {
      appendDesc(current, text);
      continue;
    }
    const numPrefixMatch = text.match(/^(\d+)[\.\)]\s+/);
    const lineIsNumbered = Boolean(numPrefixMatch);
    const lineNum = numPrefixMatch ? parseInt(numPrefixMatch[1], 10) : null;
    if (lineIsNumbered && lineNum !== null && current) {
      const startsNestedInsideUnnumbered = !current.isNumbered && (current.descParts.length === 0 || current.hasNestedNumbered);
      const startsNestedRestartAtOne = current.isNumbered && current.descParts.length === 0 && lineNum === 1;
      const continuesNestedSequence = current.hasNestedNumbered && lineNum === current.lastNestedNumber + 1 && (!afterBlank || text.includes(":"));
      if (startsNestedInsideUnnumbered || startsNestedRestartAtOne || continuesNestedSequence) {
        current.hasNestedNumbered = true;
        current.lastNestedNumber = lineNum;
        appendDesc(current, text);
        continue;
      }
    }
    const inlineSplit = splitInlineHeaderAndDesc(text, nextLine);
    if (inlineSplit && inlineSplit.name && !isLikelyDescriptionSentence(inlineSplit.name)) {
      const hasDescOrNextIsDesc = inlineSplit.desc.length > 0 || text.trim().endsWith(":") || Boolean(
        nextLine && (DESCRIPTION_STARTER_RE.test(nextLine) || DESCRIPTION_LABEL_RE.test(nextLine) || isOperationalVerbDescription(nextLine) || nextLine.length > 55)
      );
      if (hasDescOrNextIsDesc) {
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
    if (isLikelyHeadingText(text) && nextLine) {
      const nextNumMatch = nextLine.match(/^(\d+)[\.\)]\s+/);
      const nextIsNestedRestart = Boolean(nextNumMatch && parseInt(nextNumMatch[1], 10) === 1);
      const nextIsDesc = DESCRIPTION_STARTER_RE.test(nextLine) || DESCRIPTION_LABEL_RE.test(nextLine) || isOperationalVerbDescription(nextLine) || nextLine.length > 65 || Boolean(nextNumMatch) && (!lineIsNumbered || nextIsNestedRestart) || nextLine.endsWith(".") && nextLine.split(/\s+/).length >= 6;
      const prevLineText = lines[i - 1]?.text || "";
      const prevEndedSentence = /[.:;!?]$/.test(prevLineText);
      const prevEndsMidPhrase = /[,;:\-—–]$|\b(?:dan|atau|serta|yang|di|ke|dari|pada|untuk|dengan|dalam|secara|melalui|sebagai|oleh|tetapi|namun|karena|bahwa|tentang)$/i.test(
        prevLineText.trim()
      );
      const safeBoundary = i === 0 || afterBlank || !current || prevEndedSentence || current.descParts.length > 0 && !prevEndsMidPhrase && text.split(/\s+/).length <= 5;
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
    appendDesc(current, text);
  }
  const merged = [];
  const indexByNormName = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const name = cleanElementName(e.name);
    const desc = e.descParts.join(" ").replace(/\s+/g, " ").trim();
    if (!name) continue;
    if (isLikelyDescriptionSentence(name) && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.desc = [prev.desc, name, desc].filter(Boolean).join(" ").trim();
      continue;
    }
    const norm = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const existingIdx = indexByNormName.get(norm);
    if (existingIdx !== void 0) {
      if (desc) {
        merged[existingIdx].desc = [merged[existingIdx].desc, desc].filter(Boolean).join(" ").trim();
      }
      continue;
    }
    indexByNormName.set(norm, merged.length);
    merged.push({ name, desc, explicitMarker: e.explicitMarker });
  }
  if (merged.length === 0) {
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
  const elemenList = merged.map((m, idx) => ({
    index: idx + 1,
    kodeElemen: makeElemenCode(m.name, idx + 1, usedCodes),
    name: m.name,
    desc: m.desc || `Peserta didik mampu memahami, menganalisis, dan menerapkan konsep ${m.name} secara kontekstual sesuai Capaian Pembelajaran ${subject || "mata pelajaran"}.`
  }));
  const hasExplicitElements = elemenList.length >= 2 || elemenList.length === 1 && merged[0].explicitMarker;
  return { elemenList, hasExplicitElements };
}
function formatCpElemenForPrompt(rawCpElemen, subject = "") {
  const { elemenList } = parseCpElemen(rawCpElemen, subject);
  return elemenList.map(
    (e) => `${e.index}. [Kode Elemen: ${e.kodeElemen}] Nama Elemen: ${e.name}
   Deskripsi CP Elemen: ${e.desc}`
  ).join("\n");
}
function parseCustomInstructionsBabs(customInstructions) {
  const raw = String(customInstructions || "").trim();
  if (!raw) return [];
  const rawLines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let currentSem = null;
  const result = [];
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
    const explicitJp = explicitJpMatch ? parseInt(explicitJpMatch[1], 10) : void 0;
    let cleanTitle = line.replace(/^(?:bab\s*\d+[:.\-—]*|materi\s*\d+[:.\-—]*|\d+[\.\)])\s*/i, "").replace(/\(\s*\d+\s*JP[^)]*\)/gi, "").replace(/\b\d+\s*JP\b/gi, "").replace(/[\-—:]+$/, "").replace(/\s+/g, " ").trim();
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
function stripHtmlTags(html) {
  return String(html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|li|div|tr)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&times;/gi, "\xD7").replace(/&bull;/gi, "\u2022").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
}
function splitCombinedMateriAndTp(cellHtml, plainText) {
  const strongMatch = cellHtml.match(/<strong[^>]*>([\s\S]*?)<\/strong>([\s\S]*)/i);
  if (strongMatch) {
    const titlePart = stripHtmlTags(strongMatch[1]).replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "").trim();
    const restPart = stripHtmlTags(strongMatch[2]).replace(/^[\s\-—–:]+/, "").replace(/\(\s*\d+\s*Pertemuan\s*[•\-—][^)]*\)\s*$/i, "").trim();
    if (titlePart && titlePart.length <= 120 && !DESCRIPTION_STARTER_RE.test(titlePart)) {
      return { materi: titlePart, tp: restPart || titlePart };
    }
  }
  const dashSplit = plainText.match(/^([^—–\n]{3,110}?)\s*(?:—|–|\n)\s*(.+)$/s);
  if (dashSplit) {
    const left = dashSplit[1].replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "").trim();
    const right = dashSplit[2].trim();
    if (left && !DESCRIPTION_STARTER_RE.test(left)) {
      return { materi: left, tp: right };
    }
  }
  const colonSplit = plainText.match(/^([^:\n]{3,90}?)\s*:\s*(.+)$/s);
  if (colonSplit) {
    const left = colonSplit[1].replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "").trim();
    const right = colonSplit[2].trim();
    if (left && !DESCRIPTION_STARTER_RE.test(left) && right.length >= 15) {
      return { materi: left, tp: right };
    }
  }
  const cleanMateri = plainText.replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "").replace(/^(?:peserta\s+didik|siswa|murid)\s+(?:dapat\s+|mampu\s+)?/i, "").split(/[.;\n]/)[0].slice(0, 85).trim();
  return { materi: cleanMateri, tp: plainText };
}
function parseJpCellNumber(rawCell, isDedicatedJpCol) {
  const txt = (rawCell || "").trim();
  if (!txt || txt === "-" || txt === "\u2014") return 0;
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
    if (/%/.test(txt) || /^\s*\d+\s*[-–—]\s*\d+/.test(txt)) return 0;
    const bareNum = txt.match(/^\s*(\d{1,3})(?:\s*(?:\(|\/|$))/);
    if (bareNum) {
      const v = parseInt(bareNum[1], 10);
      if (v >= 1 && v <= 300) return v;
    }
  }
  return 0;
}
function parseSemesterValue(raw) {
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
function parseHtmlTableToGrid(tableHtml) {
  const trMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const rows = [];
  const pendingSpans = [];
  for (const rowHtml of trMatches) {
    const rawCells = [];
    const cellRegex = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const tag = cellMatch[1].toLowerCase();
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
    const gridCells = [];
    const maxPending = pendingSpans.length;
    for (let c = 0; c < maxPending; c++) {
      const active = pendingSpans[c];
      if (active && active.remaining > 0) {
        gridCells[c] = active.cell;
        active.remaining -= 1;
        if (active.remaining <= 0) pendingSpans[c] = void 0;
      }
    }
    let colIdx = 0;
    for (const cell of rawCells) {
      while (gridCells[colIdx] !== void 0) {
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
function extractCurriculumUnitsFromHtml(html) {
  if (!html || !html.includes("<table")) return [];
  const units = [];
  const tableRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let match;
  while ((match = tableRegex.exec(html)) !== null) {
    const tableHtml = match[0];
    const tableStart = match.index;
    if (/ttd-table|signature-table|border\s*:\s*(?:none|0)/i.test(tableHtml.slice(0, 220)) && /kepala\s+sekolah|mengetahui/i.test(tableHtml)) {
      continue;
    }
    const beforeSlice = html.slice(Math.max(0, tableStart - 800), tableStart);
    const strictHeadingMatches = beforeSlice.match(
      /<(?:h[1-6]|div[^>]*section-title[^>]*)[^>]*>([\s\S]*?)<\/(?:h[1-6]|div)>/gi
    );
    let prevHeading = strictHeadingMatches && strictHeadingMatches.length > 0 ? stripHtmlTags(strictHeadingMatches[strictHeadingMatches.length - 1]) : "";
    if (!prevHeading) {
      const looseHeadingMatches = beforeSlice.match(/<(div|p)\b[^>]*>([^<]{3,160}|<strong[^>]*>[\s\S]{3,160}?<\/strong>)<\/\1>/gi);
      if (looseHeadingMatches && looseHeadingMatches.length > 0) {
        const lastCandidate = stripHtmlTags(looseHeadingMatches[looseHeadingMatches.length - 1]);
        if (lastCandidate.length >= 3 && lastCandidate.length <= 160) {
          prevHeading = lastCandidate;
        }
      }
    }
    if (/identitas|distribusi\s+minggu\s+efektif|analisis\s+minggu\s+efektif|rekapitulasi\s+(?:alokasi\s+waktu\s+per\s+elemen|rencana\s+pekan|jp\s+per\s+elemen|minggu\s+efektif)|kalender\s+pendidikan|panduan\s+kode|interval\s+predikat|deskripsi\s+level|rasional\s+mata\s+pelajaran|tujuan\s+mata\s+pelajaran|karakteristik\s+mata\s+pelajaran|penjabaran\s+kko|keterkaitan\s+dengan\s+8\s+dimensi|distribusi\s+roster/i.test(
      prevHeading
    )) {
      continue;
    }
    let currentSem = parseSemesterValue(prevHeading);
    const gridRows = parseHtmlTableToGrid(tableHtml);
    if (gridRows.length < 2) continue;
    let firstHeaderRow = -1;
    let lastHeaderRow = -1;
    for (let r = 0; r < Math.min(3, gridRows.length); r++) {
      const gr = gridRows[r];
      const isFullWidthBanner = gr.rawCells.length === 1 && gr.rawCells[0].colspan >= 3;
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
    let headers = [];
    if (firstHeaderRow !== -1) {
      const colCount = Math.max(
        ...gridRows.slice(firstHeaderRow, lastHeaderRow + 1).map((gr) => gr.gridCells.length)
      );
      headers = Array.from({ length: colCount }, (_, cIdx) => {
        const parts = [];
        for (let r = firstHeaderRow; r <= lastHeaderRow; r++) {
          const txt = (gridRows[r].gridCells[cIdx]?.text || "").trim().toLowerCase();
          if (txt && !parts.includes(txt)) {
            parts.push(txt);
          }
        }
        return parts.join(" ").trim();
      });
    } else {
      const firstRow = gridRows[0];
      if (firstRow.gridCells.length < 3) continue;
      const firstCells = firstRow.gridCells.map((c) => c.text.toLowerCase());
      const looksLikeHeader = firstCells.some(
        (c) => /tujuan\s+pembelajaran|materi|topik|kode\s*tp|alokasi|\bjp\b/i.test(c)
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
    const hasCurriculumCols = headers.some(
      (h) => /tujuan\s+pembelajaran|rumusan\s+tp|materi(?:\s+pokok)?|pokok\s+bahasan|ruang\s+lingkup|kode\s*tp/i.test(h)
    );
    if (/nama\s+bulan|minggu\s+kalender|jumlah\s+minggu|minggu\s+efektif|tdk\s+efektif|jumlah\s+tp|persentase|jp\s+sem\s*1|interval\s+nilai|kategori\s+capaian|nama\s+agenda|kegiatan\s+sekolah|dimensi\s+profil|uraian\s+rasional|format\s+kode|kode\s+elemen|rentang\s+jam|estimasi\s+durasi/i.test(
      headerJoined
    ) || !hasCurriculumCols && /\bbulan\b/i.test(headerJoined)) {
      continue;
    }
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
      if (colMateri === -1 && /materi(?:\s+pokok)?|topik|pokok\s+bahasan|ruang\s+lingkup|lingkup\s+materi|\bbab\b|\bkonten(?:\s+esensial)?\b/i.test(h)) {
        colMateri = idx;
      }
      if (colTp === -1 && /tujuan\s+pembelajaran|rumusan\s+tp|alur\s+tujuan/i.test(h)) {
        colTp = idx;
      }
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
        const looksLikeCalendarCol = /\b(?:jul(?:i)?|agus(?:tus)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?|jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|bulan|minggu|pekan|m\d)\b/i.test(
          h
        ) || /\b[1-5]\b/.test(h);
        if (colSem === -1 && !looksLikeCalendarCol && h.length <= 24 && /\b(?:sem(?:ester)?|smt)\b/i.test(h) && !/\bno\b|tujuan|materi|pokok/i.test(h)) {
          colSem = idx;
        }
      });
    }
    if (colTp === -1 && colMateri === -1) continue;
    for (let r = lastHeaderRow + 1; r < gridRows.length; r++) {
      const row = gridRows[r];
      if (row.rawCells.length === 0) continue;
      const rowPlain = stripHtmlTags(row.rawHtml);
      const isBannerRow = row.rawCells.length === 1 || row.rawCells[0].colspan >= 4 && row.rawCells.length <= 2;
      if (isBannerRow) {
        const bannerSem = parseSemesterValue(rowPlain);
        if (bannerSem && !/subtotal|total|jumlah/i.test(rowPlain)) {
          currentSem = bannerSem;
        }
        continue;
      }
      if (row.allTh) continue;
      if (/subtotal|total\s+alokasi|total\s+keseluruhan|jumlah\s+(?:semester|jp|pekan)|pekan\s+efektif|asesmen\s+sumatif\s+tengah|sumatif\s+tengah\s+semester|sumatif\s+akhir\s+(?:semester|tahun)|penilaian\s+tengah\s+semester|penilaian\s+akhir\s+semester|pembagian\s+rapor|libur\s+(?:semester|kenaikan|idul\s+fitri|ramadhan)|cadangan\s+asesmen/i.test(
        rowPlain
      )) {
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
      materiPokok = materiPokok.replace(/^(?:bab|chapter|materi(?:\s+pokok)?)\s*\d*\s*[:.\-—]*\s*/i, "").replace(/\s+/g, " ").trim();
      if (!materiPokok && tujuanPembelajaran) {
        const derived = splitCombinedMateriAndTp("", tujuanPembelajaran);
        materiPokok = derived.materi;
      }
      if (!materiPokok && elemenRaw) {
        materiPokok = cleanElementName(elemenRaw);
      }
      const hasUnitSignals = Boolean(kodeTp || jp > 0 || tujuanPembelajaran.length >= 10);
      if (!materiPokok || materiPokok.length < 3 && !hasUnitSignals) continue;
      if (jp === 0 && /^(?:sts|asts|sas|asas|sat|asat|pts|pas|mpls|libur|rapor|ujian)\b/i.test(materiPokok)) {
        continue;
      }
      const elemenName = elemenRaw ? cleanElementName(elemenRaw) : materiPokok;
      units.push({
        kodeTp,
        elemenName,
        rawElemenName: colElemen >= 0 && elemenRaw ? elemenRaw : void 0,
        materiPokok,
        tujuanPembelajaran: tujuanPembelajaran || `Peserta didik mampu memahami dan menerapkan konsep ${materiPokok} secara mendalam dan kontekstual.`,
        jp,
        semester: sem
      });
    }
  }
  return units;
}
function extractRawElemenRowsFromHtml(html) {
  if (!html || !html.includes("<table")) return [];
  const tableRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let match;
  while ((match = tableRegex.exec(html)) !== null) {
    const tableHtml = match[0];
    const gridRows = parseHtmlTableToGrid(tableHtml);
    if (gridRows.length < 2) continue;
    let headerIdx = gridRows.findIndex((gr) => gr.allTh && gr.rawCells.length >= 2);
    if (headerIdx === -1) {
      const candidateIdx = gridRows.findIndex(
        (gr) => gr.rawCells.length >= 2 && gr.gridCells.some((c) => /\belemen\b/i.test(c.text))
      );
      if (candidateIdx >= 0 && candidateIdx <= 2) {
        headerIdx = candidateIdx;
      } else {
        continue;
      }
    }
    const headers = gridRows[headerIdx].gridCells.map((c) => c.text.toLowerCase());
    const headerJoined = headers.join(" | ");
    if (/kko|taksonomi|dimensi\s+profil|uraian\s+rasional|rumusan\s+tujuan|tujuan\s+pembelajaran|alokasi\s+jp|kode\s*tp|jumlah\s+tp|persentase|minggu\s+efektif|interval\s+nilai|indikator\s+ketercapaian/i.test(
      headerJoined
    )) {
      continue;
    }
    const colKode = headers.findIndex((h) => /\bkode\b/i.test(h));
    let colElemen = headers.findIndex(
      (h, idx) => idx !== colKode && /\belemen\b/i.test(h) && !/deskripsi|uraian|penjelasan|cakupan|konten|kko/i.test(h)
    );
    if (colElemen === -1) {
      colElemen = headers.findIndex((h, idx) => idx !== colKode && /\belemen\b/i.test(h));
    }
    let colDesc = headers.findIndex(
      (h, idx) => idx !== colElemen && idx !== colKode && /deskripsi|uraian|capaian\s+pembelajaran|karakteristik/i.test(h)
    );
    if (colDesc === -1) {
      colDesc = headers.findIndex(
        (h, idx) => idx !== colElemen && idx !== colKode && /capaian/i.test(h)
      );
    }
    if (colDesc === -1 && colKode !== -1) {
      colDesc = headers.findIndex(
        (h, idx) => idx !== colElemen && idx !== colKode && /keterangan|cakupan|ruang\s+lingkup|penjelasan/i.test(h)
      );
    }
    if (colElemen === -1 || colDesc === -1 || colElemen === colDesc) continue;
    const rawRows = [];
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
      const rawKode = colKode >= 0 && colKode < row.gridCells.length ? row.gridCells[colKode].text.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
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
function resolveExplicitRmeTargets(formData = {}) {
  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );
  const hasExplicitCustomJp = customBabs.length > 0 && customBabs.every((b) => typeof b.explicitJp === "number" && b.explicitJp > 0);
  const summary = formData?.rme?.summary || {};
  const hasExplicitRme = Boolean(
    Number(summary.totalJp) > 0 || Number(summary.jpGanjil) > 0 && Number(summary.jpGenap) > 0 || Array.isArray(formData?.rme?.ganjil) && formData.rme.ganjil.length > 0 || Array.isArray(formData?.rme?.genap) && formData.rme.genap.length > 0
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
function formatUpstreamReferenceForPrompt(ref) {
  if (!ref) return "";
  const docLabels = {
    analisis_cp: "Analisis Capaian Pembelajaran (CP)",
    tp: "Tujuan Pembelajaran (TP)",
    atp: "Alur Tujuan Pembelajaran (ATP)",
    prota: "Program Tahunan (PROTA)",
    prosem: "Program Semester (PROSEM)"
  };
  const label = docLabels[ref.sourceDoc] || ref.sourceDoc.toUpperCase();
  if (ref.units && ref.units.length > 0) {
    const rows = ref.units.map((u, idx) => {
      const semStr = u.semester ? `Semester ${u.semester}` : "Sesuai urutan";
      const jpStr = u.jp > 0 ? `${u.jp} JP` : "Sesuaikan proporsional ke RME aktif";
      const kodeStr = u.kodeTp || `TP.${idx + 1}`;
      return `  ${idx + 1}. [${kodeStr}] (${semStr} | ${jpStr}) Elemen: ${u.elemenName} | Materi Pokok: ${u.materiPokok} | TP: ${u.tujuanPembelajaran}`;
    }).join("\n");
    const jpRule = ref.jpRebasedToRme ? `2. CATATAN PEMBARUAN RME: Dokumen ${label} sebelumnya disusun pada total ${ref.staleUpstreamJp} JP. Pertahankan PERSIS Kode TP, Elemen CP, Materi Pokok, TP, dan pembagian Semester di atas, lalu sesuaikan Alokasi JP tiap unit secara proporsional agar total JP Semester 1 & Semester 2 TEPAT SAMA dengan RME aktif saat ini!` : `2. DILARANG mengubah kode TP, menggabungkan ulang materi menjadi blok raksasa, atau mengganti alokasi JP per materi secara sembarangan!`;
    return `
[REFERENSI WAJIB DARI PERANGKAT SEBELUMNYA \u2014 ${label}]:
Daftar unit materi, kode TP, tujuan pembelajaran, semester, dan alokasi JP di bawah ini SUDAH DITETAPKAN pada dokumen ${label}:
${rows}
ATURAN SINKRONISASI KETAT (TIDAK BOLEH DILANGGAR):
1. WAJIB menyalin dan menggunakan PERSIS daftar Kode TP, Elemen CP, Materi Pokok, Tujuan Pembelajaran, dan pembagian Semester di atas${ref.jpRebasedToRme ? "" : " beserta Alokasi JP-nya"}!
${jpRule}
3. Pastikan total JP Semester 1 sama persis dengan JP Efektif Ganjil RME dan total JP Semester 2 sama persis dengan JP Efektif Genap RME.
`;
  }
  if (ref.elemenList && ref.elemenList.length > 0) {
    const rows = ref.elemenList.map((e) => `  ${e.index}. [${e.kodeElemen}] ${e.name}: ${e.desc}`).join("\n");
    return `
[REFERENSI ELEMEN CP DARI ${label}]:
${rows}
ATURAN KETAT: Gunakan daftar elemen di atas apa adanya. Setiap nama elemen dan deskripsinya adalah SATU elemen dengan SATU kode elemen yang sama.
`;
  }
  return "";
}
function normalizeRmePlan(formData) {
  const summary = formData?.rme?.summary || {};
  const rawPola = Array.isArray(summary.polaJpPerPertemuan) ? summary.polaJpPerPertemuan.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0) : void 0;
  const polaRoster = rawPola && rawPola.length > 0 ? rawPola : void 0;
  const hariRoster = Array.isArray(summary.hariPertemuanList) ? summary.hariPertemuanList.map((h) => String(h || "").trim()).filter(Boolean) : void 0;
  const ganjilMonths = Array.isArray(formData?.rme?.ganjil) && formData.rme.ganjil.length > 0 ? formData.rme.ganjil.map((m) => {
    const totalWeeks = Math.max(0, Number(m.totalWeeks) || 0);
    const nonEffective = Math.max(0, Math.min(totalWeeks, Number(m.nonEffective) || 0));
    const effective = typeof m.effective === "number" && Number.isFinite(m.effective) ? Math.max(0, m.effective) : Math.max(0, totalWeeks - nonEffective);
    return {
      month: String(m.month || ""),
      totalWeeks,
      nonEffective,
      effective,
      note: String(m.note || "")
    };
  }) : DEFAULT_FALLBACK_RME_GANJIL;
  const genapMonths = Array.isArray(formData?.rme?.genap) && formData.rme.genap.length > 0 ? formData.rme.genap.map((m) => {
    const totalWeeks = Math.max(0, Number(m.totalWeeks) || 0);
    const nonEffective = Math.max(0, Math.min(totalWeeks, Number(m.nonEffective) || 0));
    const effective = typeof m.effective === "number" && Number.isFinite(m.effective) ? Math.max(0, m.effective) : Math.max(0, totalWeeks - nonEffective);
    return {
      month: String(m.month || ""),
      totalWeeks,
      nonEffective,
      effective,
      note: String(m.note || "")
    };
  }) : DEFAULT_FALLBACK_RME_GENAP;
  const sumEffGanjil = ganjilMonths.reduce((a, m) => a + m.effective, 0);
  const sumEffGenap = genapMonths.reduce((a, m) => a + m.effective, 0);
  const pekanGanjil = Number(summary.pekanGanjil) > 0 ? Number(summary.pekanGanjil) : sumEffGanjil;
  const pekanGenap = Number(summary.pekanGenap) > 0 ? Number(summary.pekanGenap) : sumEffGenap;
  const totalPekan = pekanGanjil + pekanGenap;
  const summaryTotalJp = Number(summary.totalJp) > 0 ? Number(summary.totalJp) : 0;
  const jpFromRoster = polaRoster ? polaRoster.reduce((a, b) => a + b, 0) : 0;
  const jpFromSummary = Number(summary.jpPerMinggu) > 0 ? Number(summary.jpPerMinggu) : 0;
  const jpFromField = parseInt(String(formData?.jpPerMinggu || "").match(/\d+/)?.[0] || "", 10) || 0;
  const jpFromSummaryTotal = summaryTotalJp > 0 && totalPekan > 0 ? Math.max(1, Math.round(summaryTotalJp / totalPekan)) : 0;
  const jpPerMinggu = jpFromRoster || jpFromSummary || jpFromField || jpFromSummaryTotal || 3;
  const defaultPattern = getDefaultWeeklyPattern(jpPerMinggu);
  const jpPerPertemuan = polaRoster ? polaRoster[0] : defaultPattern[0];
  const menitPerJp = inferMenitPerJp(formData?.level);
  const hasSummaryGanjil = Number(summary.jpGanjil) > 0;
  const hasSummaryGenap = Number(summary.jpGenap) > 0;
  let jpGanjil = hasSummaryGanjil ? Number(summary.jpGanjil) : 0;
  let jpGenap = hasSummaryGenap ? Number(summary.jpGenap) : 0;
  if (hasSummaryGanjil && hasSummaryGenap) {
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
  const totalJp = summaryTotalJp > 0 && !(hasSummaryGanjil && hasSummaryGenap) ? summaryTotalJp : jpGanjil + jpGenap;
  return {
    jpPerMinggu,
    jpPerPertemuan,
    menitPerJp,
    polaRoster,
    hariRoster,
    rosterRingkasan: summary.rosterRingkasan || void 0,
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
var PROFIL_POOL = [
  "Penalaran Kritis, Kemandirian",
  "Penalaran Kritis, Kolaborasi",
  "Kreativitas, Komunikasi",
  "Kreativitas, Kolaborasi",
  "Keimanan & Ketakwaan, Penalaran Kritis",
  "Kemandirian, Komunikasi"
];
var ASESMEN_POOL = [
  "Formatif (Observasi/LKPD) & Sumatif Tes Tertulis",
  "Penilaian Kinerja, Portofolio & Unjuk Kerja Public Speaking",
  "Formatif (Kuis Kontekstual) & Sumatif Analisis Kasus",
  "Penilaian Proyek Terapan & Presentasi Lisan"
];
function allocateSemesterUnitJps(unitCount, explicitJps, totalSemJp, pekanSem, weeklyPattern) {
  if (unitCount <= 0) return [];
  const sumWeek = Math.max(1, weeklyPattern.reduce((a, b) => a + b, 0));
  if (explicitJps.every((v) => typeof v === "number" && v > 0)) {
    return explicitJps.map((v) => Math.max(1, Math.round(v)));
  }
  const fixedIndices = [];
  const openIndices = [];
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
  const result = new Array(unitCount).fill(0);
  for (const idx of fixedIndices) {
    result[idx] = Math.round(explicitJps[idx]);
  }
  const remainingJp = Math.max(openIndices.length * weeklyPattern[0], totalSemJp - fixedSum);
  const openCount = openIndices.length;
  if (fixedIndices.length === 0 && totalSemJp === pekanSem * sumWeek) {
    const totalMeetings = Math.max(openCount, pekanSem * weeklyPattern.length);
    const baseMeetings = Math.floor(totalMeetings / openCount);
    const remMeetings = totalMeetings - baseMeetings * openCount;
    let cursor2 = 0;
    for (let k = 0; k < openCount; k++) {
      const m = Math.max(1, baseMeetings + (k < remMeetings ? 1 : 0));
      let sumJp = 0;
      for (let s = 0; s < m; s++) {
        sumJp += weeklyPattern[cursor2 % weeklyPattern.length];
        cursor2 += 1;
      }
      result[openIndices[k]] = sumJp;
    }
    return result;
  }
  const approxMeetings = Math.max(openCount, Math.round(remainingJp / sumWeek * weeklyPattern.length));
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
    const targetPos = openIndices[(openCount - 1 - guard % openCount + openCount) % openCount];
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
var ELEMEN_GENERIC_DESC_WORDS = /* @__PURE__ */ new Set([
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
function matchTopicToElemen(topicTitle, elemenList, fallbackIdx) {
  if (elemenList.length === 0) {
    return { index: 1, kodeElemen: "01", name: "Materi Utama", desc: "" };
  }
  const topicLower = (topicTitle || "").toLowerCase();
  if (!topicLower.trim()) {
    return elemenList[fallbackIdx % elemenList.length];
  }
  if (/persamaan\s+garis|gradien|plsv|ptlsv|spldv|spltv/.test(topicLower)) {
    const aljElem = elemenList.find((e) => /aljabar/i.test(e.name));
    if (aljElem) return aljElem;
  }
  if (/garis\s+dan\s+sudut|segitiga|segiempat|lingkaran|pythagoras|pitagoras|kesebangunan|kekongruenan|transformasi|bangun\s+(datar|ruang)/.test(topicLower)) {
    const geoElem = elemenList.find((e) => /geometri|pengukuran/i.test(e.name));
    if (geoElem) return geoElem;
  }
  const domainBuckets = [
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
  let bestElem = null;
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
    const descWords = (elem.desc || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !ELEMEN_GENERIC_DESC_WORDS.has(w));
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
function buildCanonicalCurriculumPlan(formData = {}) {
  const subject = String(formData?.subject || "Bahasa Indonesia").trim();
  const singkatanMapel = String(formData?.singkatanMapel || subject.slice(0, 3) || "MP").trim().toUpperCase();
  const rme = normalizeRmePlan(formData);
  const upstreamRef = formData?.upstreamReference;
  const parsedCp = parseCpElemen(formData?.cpElemen, subject);
  const elemenList = upstreamRef?.elemenList && upstreamRef.elemenList.length > 0 ? upstreamRef.elemenList.map((uElem) => {
    const descLooksWeak = !uElem.desc || uElem.desc.trim().toLowerCase() === uElem.name.trim().toLowerCase() || uElem.desc.trim().length < 18;
    if (descLooksWeak) {
      const matchedOrig = parsedCp.elemenList.find(
        (pe) => pe.name.toLowerCase() === uElem.name.toLowerCase() || pe.name.toLowerCase().includes(uElem.name.toLowerCase()) || uElem.name.toLowerCase().includes(pe.name.toLowerCase())
      );
      if (matchedOrig && matchedOrig.desc.length > uElem.desc.length) {
        return { ...uElem, desc: matchedOrig.desc };
      }
    }
    return uElem;
  }) : parsedCp.elemenList;
  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );
  const drafts = [];
  if (upstreamRef?.units && upstreamRef.units.length > 0) {
    const totalUpstream = upstreamRef.units.length;
    upstreamRef.units.forEach((u, idx) => {
      const matchedElem = elemenList.find(
        (e) => e.name.toLowerCase() === (u.elemenName || "").toLowerCase() || e.name.toLowerCase().includes((u.elemenName || "").toLowerCase()) || (u.elemenName || "").toLowerCase().includes(e.name.toLowerCase())
      ) || elemenList[idx % elemenList.length];
      const sem = u.semester || (idx < Math.ceil(totalUpstream / 2) ? "1" : "2");
      drafts.push({
        kodeTp: u.kodeTp || void 0,
        elemenIndex: matchedElem.index,
        elemenName: u.elemenName || matchedElem.name,
        materiPokok: u.materiPokok,
        tujuanPembelajaran: u.tujuanPembelajaran,
        semester: sem,
        explicitJp: u.jp > 0 ? u.jp : void 0
      });
    });
  } else if (customBabs.length > 0) {
    const half = Math.ceil(customBabs.length / 2);
    customBabs.forEach((bab, idx) => {
      const matchedElem = matchTopicToElemen(bab.title, elemenList, idx);
      const sem = bab.semester || (idx < half ? "1" : "2");
      drafts.push({
        elemenIndex: matchedElem.index,
        elemenName: matchedElem.name,
        materiPokok: bab.title,
        tujuanPembelajaran: `Peserta didik mampu memahami, menganalisis, dan menerapkan konsep ${bab.title} untuk memecahkan masalah kontekstual serta mempresentasikan hasil kerja melalui praktik Public Speaking.`,
        semester: sem,
        explicitJp: bab.explicitJp
      });
    });
  } else {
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
        tpBuilder: (name) => `Peserta didik mampu memahami dan menganalisis konsep dasar ${name} serta mengidentifikasi penerapannya pada fenomena kontekstual secara kritis.`
      },
      {
        suffix: "Analisis Kasus & Penerapan",
        tpBuilder: (name) => `Peserta didik mampu mengaplikasikan prinsip ${name} untuk memecahkan studi kasus nyata serta mengomunikasikan argumen melalui praktik Public Speaking.`
      },
      {
        suffix: "Pendalaman & Proyek Terapan",
        tpBuilder: (name) => `Peserta didik mampu mengevaluasi alternatif solusi dan mengkreasi karya terapan berbasis konsep ${name} secara kolaboratif dan mandiri.`
      },
      {
        suffix: "Sintesis Lanjutan & Evaluasi",
        tpBuilder: (name) => `Peserta didik mampu mengintegrasikan pemahaman komprehensif ${name} dalam pemecahan masalah kompleks dan refleksi metakognitif.`
      },
      {
        suffix: "Eksplorasi Fenomena Kontekstual",
        tpBuilder: (name) => `Peserta didik mampu mengeksplorasi keterkaitan konsep ${name} dengan persoalan kehidupan sehari-hari secara sistematis dan berbasis bukti.`
      },
      {
        suffix: "Investigasi & Penalaran Kritis",
        tpBuilder: (name) => `Peserta didik mampu merancang investigasi terbimbing dan menarik kesimpulan logis mengenai materi ${name}.`
      },
      {
        suffix: "Kolaborasi & Presentasi Karya",
        tpBuilder: (name) => `Peserta didik mampu mengembangkan produk belajar berbasis ${name} secara kolaboratif dan mempresentasikannya melalui Public Speaking.`
      },
      {
        suffix: "Refleksi & Penguatan Kompetensi",
        tpBuilder: (name) => `Peserta didik mampu merefleksikan capaian penguasaan ${name} serta menyelesaikan tantangan evaluasi tingkat tinggi secara mandiri.`
      }
    ];
    const expanded = [];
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
  const weeklyPattern = rme.polaRoster && rme.polaRoster.length > 0 ? rme.polaRoster : getDefaultWeeklyPattern(rme.jpPerMinggu);
  const patternForCalc = rme.polaRoster && rme.polaRoster.length > 0 ? rme.polaRoster : weeklyPattern.length > 1 && !weeklyPattern.every((v) => v === weeklyPattern[0]) ? weeklyPattern : void 0;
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
  const seqByElemen = /* @__PURE__ */ new Map();
  const buildFinalUnits = (list, jps, startNumber) => {
    let slotCursor = 0;
    return list.map((d, idx) => {
      const globalNum = startNumber + idx;
      const elemSeq = (seqByElemen.get(d.elemenIndex) || 0) + 1;
      seqByElemen.set(d.elemenIndex, elemSeq);
      const kodeTp = d.kodeTp || `TP.${singkatanMapel}.${String(d.elemenIndex).padStart(2, "0")}.${String(elemSeq).padStart(2, "0")}`;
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
function normalizeKodeForCompare(kode) {
  return String(kode || "").toLowerCase().replace(/\b0+(\d+)/g, "$1").replace(/[^a-z0-9]/g, "");
}
function extractMeaningfulTokens(text) {
  const stopWords = /* @__PURE__ */ new Set([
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
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !stopWords.has(w));
}
function hasTextKeywordOverlap(a, b) {
  const aNorm = a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const bNorm = b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm || aNorm.includes(bNorm) || bNorm.includes(aNorm)) return true;
  const aTokens = extractMeaningfulTokens(aNorm);
  const bTokenSet = new Set(extractMeaningfulTokens(bNorm));
  return aTokens.some((tok) => bTokenSet.has(tok));
}
function validateGeneratedPerangkatHtml(docType, html, formData = {}) {
  const trimmed = String(html || "").trim();
  if (trimmed.length < 200 || !/<table\b/i.test(trimmed)) {
    return { valid: false, reason: "HTML tidak lengkap atau tidak memiliki tabel dokumen." };
  }
  const subject = String(formData?.subject || "").trim();
  const parsedCp = parseCpElemen(formData?.cpElemen, subject);
  const upstreamElemenList = formData?.upstreamReference?.elemenList;
  const expectedElemenList = Array.isArray(upstreamElemenList) && upstreamElemenList.length > 0 ? upstreamElemenList : parsedCp.elemenList;
  const upstreamUnits = formData?.upstreamReference?.units;
  const customBabs = parseCustomInstructionsBabs(
    formData?.customInstructions || formData?.instruksiKhusus
  );
  const rmeTargets = resolveExplicitRmeTargets(formData);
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
      const coveredInputElems = parsedCp.elemenList.filter(
        (pe) => rawElemenRows.some((r) => hasTextKeywordOverlap(r.cleanName, pe.name))
      ).length;
      const requiredCoverage = parsedCp.elemenList.length <= 2 ? parsedCp.elemenList.length : Math.ceil(parsedCp.elemenList.length * 0.6);
      if (coveredInputElems < requiredCoverage) {
        return {
          valid: false,
          reason: "Nama elemen pada tabel Analisis CP tidak mencakup seluruh Elemen CP input guru."
        };
      }
    } else if (docType === "tp" && parsedCp.hasExplicitElements && rawElemenRows.length > 0 && rawElemenRows.length !== expectedElemenList.length) {
      return {
        valid: false,
        reason: `Jumlah baris Panduan Kode Elemen TP (${rawElemenRows.length}) tidak sesuai dengan ${expectedElemenList.length} elemen CP input.`
      };
    }
  }
  function validateProsemWeeklyMatrixSums(html2) {
    const tableMatches = html2.match(/<table[\s\S]*?<\/table>/gi) || [];
    const monthNamesRe = /\b(Juli|Agustus|September|Oktober|November|Desember|Januari|Februari|Maret|April|Mei|Juni)\b/gi;
    const nonMaterialPrefixRe = /^\s*(total|jumlah|subtotal|sts|pts|sas|sat|pas|pat|libur|keterangan|ujian|asesmen|pekan|semester)\b/i;
    for (const tableHtml of tableMatches) {
      const trMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
      if (trMatches.length < 2) continue;
      const headerRows = trMatches.slice(0, 3);
      const headerText = headerRows.map((r) => stripHtmlTags(r)).join(" ");
      const distinctMonths = new Set((headerText.match(monthNamesRe) || []).map((m) => m.toLowerCase()));
      if (distinctMonths.size < 2) continue;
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
  function validateProtaHeaderTotalJp(html2, expectedTotalJp) {
    if (!expectedTotalJp || expectedTotalJp <= 0) return { valid: true };
    const maxDiff = Math.max(3, Math.round(expectedTotalJp * 0.05));
    const trMatches = html2.match(/<tr[\s\S]*?<\/tr>/gi) || [];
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
  if (docType === "prosem") {
    const hasSem1 = /semester\s*1|\bganjil\b/i.test(trimmed);
    const hasSem2 = /semester\s*2|\bgenap\b/i.test(trimmed);
    if (!hasSem1 || !hasSem2) {
      return { valid: false, reason: "PROSEM tidak mencakup kedua semester (Ganjil & Genap)." };
    }
    const matrixSumCheck = validateProsemWeeklyMatrixSums(trimmed);
    if (!matrixSumCheck.valid) return matrixSumCheck;
  }
  if (docType === "prota" && rmeTargets.expectedTotalJp > 0) {
    const protaHeaderCheck = validateProtaHeaderTotalJp(trimmed, rmeTargets.expectedTotalJp);
    if (!protaHeaderCheck.valid) return protaHeaderCheck;
  }
  const validateAgainstRmeTargets = (extracted, mode) => {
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
    const shouldCheckSem = (docType === "prota" || docType === "prosem" || mode === "rebased_upstream") && rmeTargets.hasExplicitRme && !rmeTargets.hasExplicitCustomJp && rmeTargets.expectedJpGanjil > 0 && rmeTargets.expectedJpGenap > 0 && extracted.length >= 2;
    if (shouldCheckSem) {
      const exSem1Jp = extracted.filter((u) => u.semester === "1").reduce((a, u) => a + (u.jp || 0), 0);
      const exSem2Jp = extracted.filter((u) => u.semester === "2").reduce((a, u) => a + (u.jp || 0), 0);
      if (exSem1Jp <= 0 || exSem2Jp <= 0 || Math.abs(exSem1Jp - rmeTargets.expectedJpGanjil) > Math.max(4, Math.round(rmeTargets.expectedJpGanjil * 0.1)) || Math.abs(exSem2Jp - rmeTargets.expectedJpGenap) > Math.max(4, Math.round(rmeTargets.expectedJpGenap * 0.1))) {
        return {
          valid: false,
          reason: `Distribusi JP Semester 1/2 pada ${docType.toUpperCase()} (${exSem1Jp}/${exSem2Jp} JP) tidak selaras dengan RME aktif (${rmeTargets.expectedJpGanjil}/${rmeTargets.expectedJpGenap} JP).`
        };
      }
    }
    if (customBabs.length === 0 && rmeTargets.expectedTotalJp >= 60) {
      const maxExJp = Math.max(...extracted.map((u) => u.jp || 0));
      const maxSingleUnitJp = mode === "rebased_upstream" ? Math.max(24, Math.round(rmeTargets.expectedTotalJp / Math.max(1, extracted.length) * 1.5)) : Math.max(24, Math.min(32, Math.round(rmeTargets.expectedTotalJp * 0.28)));
      if (maxExJp > maxSingleUnitJp) {
        return {
          valid: false,
          reason: `Alokasi satu materi pada ${docType.toUpperCase()} terlalu besar (${maxExJp} JP > batas proporsional ${maxSingleUnitJp} JP).`
        };
      }
    }
    return { valid: true };
  };
  const validateUnitElemenColumn = (extracted) => {
    const withElemCol = extracted.filter((u) => Boolean(u.rawElemenName));
    if (withElemCol.length === 0) return { valid: true };
    const bogusUnit = withElemCol.find(
      (u) => isBogusElementLabel(u.rawElemenName) || isBogusElementLabel(u.elemenName)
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
  const isUnitScheduleDoc = docType === "prota" || docType === "prosem" || docType === "atp" || docType === "tp";
  if (isUnitScheduleDoc) {
    const hasUpstreamUnits = Array.isArray(upstreamUnits) && upstreamUnits.length > 0;
    const shouldValidateStandalone = docType === "prota" || docType === "prosem" || docType === "tp" || rmeTargets.expectedTotalJp > 0 || customBabs.length > 0;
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
      const maxUnitDelta = upstreamUnits.length <= 6 ? 0 : Math.max(1, Math.floor(upstreamUnits.length * 0.15));
      if (Math.abs(extracted.length - upstreamUnits.length) > maxUnitDelta) {
        return {
          valid: false,
          reason: `Jumlah unit ${docType.toUpperCase()} (${extracted.length}) tidak selaras dengan dokumen sebelumnya (${upstreamUnits.length}).`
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
            (up) => hasTextKeywordOverlap(ex.materiPokok, up.materiPokok) || hasTextKeywordOverlap(ex.materiPokok, up.tujuanPembelajaran)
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
        const maxJpDiff = Math.max(2, Math.round(upstreamJpSum * 0.05));
        if (Math.abs(extractedJpSum - upstreamJpSum) > maxJpDiff) {
          return {
            valid: false,
            reason: `Total JP ${docType.toUpperCase()} (${extractedJpSum} JP) melenceng dari perangkat sebelumnya (${upstreamJpSum} JP).`
          };
        }
        const upSem1Jp = upstreamUnits.filter((u) => u.semester === "1").reduce((a, u) => a + (u.jp || 0), 0);
        const upSem2Jp = upstreamUnits.filter((u) => u.semester === "2").reduce((a, u) => a + (u.jp || 0), 0);
        if (upSem1Jp > 0 && upSem2Jp > 0) {
          const exSem1Jp = extracted.filter((u) => u.semester === "1").reduce((a, u) => a + (u.jp || 0), 0);
          const exSem2Jp = extracted.filter((u) => u.semester === "2").reduce((a, u) => a + (u.jp || 0), 0);
          if (exSem1Jp <= 0 || exSem2Jp <= 0 || Math.abs(exSem1Jp - upSem1Jp) > Math.max(3, Math.round(upSem1Jp * 0.08)) || Math.abs(exSem2Jp - upSem2Jp) > Math.max(3, Math.round(upSem2Jp * 0.08))) {
            return {
              valid: false,
              reason: `Distribusi JP Semester 1/2 pada ${docType.toUpperCase()} (${exSem1Jp}/${exSem2Jp} JP) tidak selaras dengan dokumen sebelumnya (${upSem1Jp}/${upSem2Jp} JP).`
            };
          }
        }
        const maxUpJp = Math.max(...upstreamUnits.map((u) => u.jp || 0));
        const maxExJp = Math.max(...extracted.map((u) => u.jp || 0));
        if (maxUpJp > 0 && maxExJp > Math.max(maxUpJp + 6, Math.round(maxUpJp * 1.4))) {
          return {
            valid: false,
            reason: `Ada materi dengan JP terlalu membengkak (${maxExJp} JP) dibanding batas hulu (${maxUpJp} JP).`
          };
        }
      } else if (rmeTargets.expectedTotalJp > 0) {
        const rebasedCheck = validateAgainstRmeTargets(extracted, "rebased_upstream");
        if (!rebasedCheck.valid) return rebasedCheck;
      }
    } else if (shouldValidateStandalone) {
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
        const maxCustomDelta = customBabs.length <= 6 ? 1 : Math.max(1, Math.floor(customBabs.length * 0.2));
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
    const extracted = extractCurriculumUnitsFromHtml(trimmed);
    if (extracted.length === 0) {
      return { valid: false, reason: "Tabel rubrik KKTP per Tujuan Pembelajaran tidak terbaca." };
    }
    const maxUnitDelta = upstreamUnits.length <= 6 ? 0 : Math.max(1, Math.floor(upstreamUnits.length * 0.15));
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
          (up) => hasTextKeywordOverlap(ex.materiPokok, up.materiPokok) || hasTextKeywordOverlap(ex.tujuanPembelajaran, up.tujuanPembelajaran)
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

// src/utils/kurikulumMerdekaBuilder.ts
var COMMON_CSS = `
<style>
  .document-preview-sheet, body {
    font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
    color: #1e293b;
    line-height: 1.5;
    font-size: 11pt;
    background-color: #ffffff;
    margin: 0;
    padding: 0;
  }
  .kop-surat {
    text-align: center;
    border-bottom: 3px double #0f172a;
    padding-bottom: 12px;
    margin-bottom: 20px;
    overflow: hidden;
  }
  .kop-surat h3 {
    margin: 0;
    font-size: 11.5pt;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: #334155;
  }
  .kop-surat h2 {
    margin: 4px 0;
    font-size: 14pt;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #1a3a5c;
  }
  .kop-surat p {
    margin: 2px 0 0;
    font-size: 9pt;
    color: #475569;
  }
  .doc-title {
    text-align: center;
    font-size: 14pt;
    font-weight: bold;
    color: #1a3a5c;
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .doc-subtitle {
    text-align: center;
    font-size: 10pt;
    color: #64748b;
    margin-top: 0;
    margin-bottom: 20px;
  }
  .section-title {
    font-size: 11.5pt;
    font-weight: bold;
    color: #1a3a5c;
    border-bottom: 1.5px solid #1a3a5c;
    padding-bottom: 4px;
    margin-top: 22px;
    margin-bottom: 10px;
  }
  .adm-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 16px;
    font-size: 10pt;
  }
  .adm-table th {
    background-color: #1a3a5c !important;
    color: #ffffff !important;
    font-weight: bold;
    text-align: center;
    padding: 8px 10px;
    border: 1px solid #1a3a5c;
    vertical-align: middle;
  }
  .adm-table td {
    border: 1px solid #334155;
    padding: 6px 10px;
    vertical-align: top;
    color: #1e293b;
  }
  .adm-table tr:nth-child(even) td {
    background-color: #f8fafc;
  }
  .ttd-table {
    width: 100%;
    border: none !important;
    margin-top: 35px;
    page-break-inside: avoid;
  }
  .ttd-table td {
    border: none !important;
    background-color: transparent !important;
    text-align: center;
    width: 50%;
    vertical-align: top;
    font-size: 10.5pt;
  }
  .badge-check {
    color: #166534;
    font-weight: bold;
  }
  @media print {
    @page { margin: 1.2cm; size: A4 portrait; }
    body { font-size: 10pt; }
  }
</style>
`;
function renderKop(d) {
  const school = d.school || d.schoolName || "SMP Islam Athirah Baruga";
  const isAthirah = /athirah/i.test(school);
  const yayasanOrPemda = d.pemerintah ? d.pemerintah : isAthirah ? "YAYASAN PENDIDIKAN ISLAM ATHIRAH" : "PEMERINTAH DAERAH / DINAS PENDIDIKAN DAN KEBUDAYAAN";
  const address = d.schoolAddress ? d.schoolAddress : isAthirah ? "Jl. Kajenjeng Raya Bukit Baruga Antang, Kota Makassar \u2014 Sulawesi Selatan" : "Jalan Pendidikan Terpadu No. 01 \u2014 Akreditasi A | Email: info@sekolah.sch.id";
  return `
  <div class="kop-surat" style="text-align:center; border-bottom:3px double #0f172a; padding-bottom:12px; margin-bottom:20px; overflow:hidden;">
    <h3 style="margin:0; font-size:11.5pt; font-weight:bold; text-transform:uppercase; color:#334155;">${yayasanOrPemda}</h3>
    <h2 style="margin:4px 0; font-size:14pt; font-weight:bold; text-transform:uppercase; color:#1a3a5c;">${school.toUpperCase()}</h2>
    <p style="margin:2px 0 0; font-size:9.5pt; color:#475569;">${address}</p>
  </div>`;
}
function renderSignatures(d) {
  const cityDate = d.cityDate || "Makassar, 14 Juli 2026";
  const principal = d.principal || "Dr. Ahmad Fauzi, M.Pd.";
  const nipPrincipal = d.nipPrincipal || "-";
  const teacher = d.teacher || "Guru Mata Pelajaran, S.Pd.";
  const nipTeacher = d.nipTeacher || "-";
  return `
  <table class="ttd-table">
    <tr>
      <td>
        Mengetahui,<br>
        <strong>Kepala Sekolah</strong>
        <br><br><br><br><br>
        <strong><u>${principal}</u></strong><br>
        NIP. ${nipPrincipal}
      </td>
      <td>
        ${cityDate}<br>
        <strong>Guru Mata Pelajaran</strong>
        <br><br><br><br><br>
        <strong><u>${teacher}</u></strong><br>
        NIP. ${nipTeacher}
      </td>
    </tr>
  </table>`;
}
function buildProsemSlotsForMonths(months, semester) {
  const slots = [];
  for (const m of months) {
    const totalW = Math.max(0, Math.round(Number(m.totalWeeks) || 0));
    const effW = Math.max(0, Math.min(totalW, Math.round(Number(m.effective) || 0)));
    const nonEffCount = Math.max(0, totalW - effW);
    const note = (m.note || "").toLowerCase();
    const mName = (m.month || "").toLowerCase();
    const monthSlots = Array.from({ length: totalW }, (_, idx) => ({
      month: m.month,
      weekInMonth: idx + 1,
      isEffective: true
    }));
    if (nonEffCount > 0 && totalW > 0) {
      const tags = [];
      let placeAtStart = false;
      if (mName.includes("juli") || note.includes("mpls")) {
        placeAtStart = true;
        for (let k = 0; k < nonEffCount; k++) tags.push("MPLS");
      } else if (mName.includes("desember") || semester === 1 && /sas|rapor|libur/.test(note)) {
        if (nonEffCount >= 3) {
          tags.push("SAS", "RAP");
          while (tags.length < nonEffCount) tags.push("LIB");
        } else if (nonEffCount === 2) {
          tags.push("SAS", "RAP");
        } else {
          tags.push("SAS");
        }
      } else if (mName.includes("juni") || semester === 2 && /rapor|kenaikan|wisuda/.test(note)) {
        if (nonEffCount >= 2) {
          tags.push("RAP");
          while (tags.length < nonEffCount) tags.push("LIB");
        } else {
          tags.push("RAP");
        }
      } else if (note.includes("ramadhan") && /pts|sts|asts/.test(note)) {
        tags.push("RMD", "STS");
        while (tags.length < nonEffCount) tags.push("RMD");
      } else if (/idul\s*fitri|lebaran/.test(note) && /ujian|us\b/.test(note)) {
        tags.push("IDF", "US");
        while (tags.length < nonEffCount) tags.push("IDF");
      } else if (/idul\s*fitri|lebaran/.test(note)) {
        for (let k = 0; k < nonEffCount; k++) tags.push("IDF");
      } else if (note.includes("ramadhan")) {
        for (let k = 0; k < nonEffCount; k++) tags.push("RMD");
      } else if (/sat|asat|akhir\s+tahun/.test(note)) {
        for (let k = 0; k < nonEffCount; k++) tags.push("SAT");
      } else if (/pts|sts|asts|tengah/.test(note)) {
        for (let k = 0; k < nonEffCount; k++) tags.push("STS");
      } else if (/ujian/.test(note)) {
        for (let k = 0; k < nonEffCount; k++) tags.push("US");
      } else {
        for (let k = 0; k < nonEffCount; k++) tags.push("NE");
      }
      if (placeAtStart) {
        for (let k = 0; k < nonEffCount; k++) {
          monthSlots[k].isEffective = false;
          monthSlots[k].nonEffTag = tags[k];
        }
      } else {
        const startIdx = totalW - nonEffCount;
        for (let k = 0; k < nonEffCount; k++) {
          monthSlots[startIdx + k].isEffective = false;
          monthSlots[startIdx + k].nonEffTag = tags[k];
        }
      }
    }
    slots.push(...monthSlots);
  }
  return slots;
}
function getTagStyle(tag) {
  if (tag === "STS" || tag === "US") {
    return "background-color:#fff3cd; color:#856404; font-weight:bold; text-align:center;";
  }
  if (tag === "SAS" || tag === "SAT" || tag === "RAP") {
    return "background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;";
  }
  return "background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;";
}
function renderProsemSemesterTable(options) {
  const { semester, months, units, jpPerMinggu, pekanEfektif, totalJpSemester, title } = options;
  const slots = buildProsemSlotsForMonths(months, semester);
  const totalCols = slots.length;
  const sumUnitsJp = units.reduce((acc, u) => acc + u.jp, 0);
  const sumUnitsPertemuan = units.reduce((acc, u) => acc + u.jumlahPertemuan, 0);
  const weekCapacity = slots.map((s) => s.isEffective ? jpPerMinggu : 0);
  const effectiveWeekIndices = slots.map((s, idx) => s.isEffective ? idx : -1).filter((idx) => idx >= 0);
  const totalBaseCapacity = weekCapacity.reduce((a, b) => a + b, 0);
  if (sumUnitsJp > totalBaseCapacity && effectiveWeekIndices.length > 0) {
    let extra = sumUnitsJp - totalBaseCapacity;
    let ptr = 0;
    while (extra > 0) {
      weekCapacity[effectiveWeekIndices[ptr % effectiveWeekIndices.length]] += 1;
      extra -= 1;
      ptr += 1;
    }
  }
  const rowCellValues = units.map(() => /* @__PURE__ */ new Map());
  let weekCursor = 0;
  units.forEach((u, rowIdx) => {
    let remaining = u.jp;
    while (remaining > 0 && weekCursor < slots.length) {
      if (weekCapacity[weekCursor] <= 0) {
        weekCursor += 1;
        continue;
      }
      const take = Math.min(remaining, weekCapacity[weekCursor]);
      rowCellValues[rowIdx].set(weekCursor, (rowCellValues[rowIdx].get(weekCursor) || 0) + take);
      weekCapacity[weekCursor] -= take;
      remaining -= take;
      if (weekCapacity[weekCursor] <= 0) {
        weekCursor += 1;
      }
    }
  });
  const monthHeaderCells = months.filter((m) => Number(m.totalWeeks) > 0).map(
    (m) => `<th colspan="${m.totalWeeks}" style="background-color:#1a3a5c; color:#ffffff;">${m.month}</th>`
  ).join("");
  const weekNumHeaderCells = slots.map(
    (s) => `<th style="background-color:#1a3a5c; color:#ffffff;">${s.weekInMonth}</th>`
  ).join("");
  const unitRowsHtml = units.map((u, idx) => {
    const valMap = rowCellValues[idx];
    const cells = slots.map((s, wIdx) => {
      const val = valMap.get(wIdx);
      if (val && val > 0) {
        return `<td style="background-color:#d0e4f7; color:#0369a1; font-weight:bold; text-align:center;">${val}</td>`;
      }
      if (idx === 0 && !s.isEffective && s.nonEffTag === "MPLS") {
        return `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>`;
      }
      return `<td></td>`;
    }).join("");
    return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
          <td style="text-align:left;"><strong>${u.materiPokok}</strong> \u2014 ${u.tujuanPembelajaran}<br/><span style="font-size:8pt; color:#475569;">(${u.alokasiWaktu})</span></td>
          <td style="text-align:center; font-weight:bold;">${u.jp}</td>
          ${cells}
        </tr>`;
  }).join("");
  const midTags = /* @__PURE__ */ new Set(["STS", "US", "RMD", "IDF"]);
  const endTags = /* @__PURE__ */ new Set(["SAS", "SAT", "RAP", "LIB", "NE"]);
  const midRowCells = slots.map(
    (s) => !s.isEffective && s.nonEffTag && midTags.has(s.nonEffTag) ? `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>` : `<td></td>`
  ).join("");
  const endRowCells = slots.map(
    (s) => !s.isEffective && s.nonEffTag && endTags.has(s.nonEffTag) ? `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>` : `<td></td>`
  ).join("");
  const footerSummaryText = sumUnitsJp === totalJpSemester ? `${pekanEfektif} Pekan Efektif &times; ${jpPerMinggu} JP/Minggu = ${totalJpSemester} JP (${sumUnitsPertemuan} Pertemuan, 100% Intrakurikuler)` : `Sesuai Alokasi Hulu/Guru: ${sumUnitsJp} JP (${sumUnitsPertemuan} Pertemuan) &bull; Kapasitas RME: ${pekanEfektif} Pekan &times; ${jpPerMinggu} JP = ${totalJpSemester} JP`;
  return `
<div class="section-title">${title}</div>
<div style="overflow-x:auto;">
<table class="adm-table" style="font-size:8.5pt; text-align:center;">
  <thead>
    <tr>
      <th rowspan="2" style="width:3.5%; background-color:#1a3a5c; color:#ffffff;">No</th>
      <th rowspan="2" style="width:11%; background-color:#1a3a5c; color:#ffffff;">Kode TP</th>
      <th rowspan="2" style="width:27%; text-align:left; background-color:#1a3a5c; color:#ffffff;">Tujuan Pembelajaran &amp; Pokok Bahasan Semester ${semester}</th>
      <th rowspan="2" style="width:5%; background-color:#1a3a5c; color:#ffffff;">JP</th>
      ${monthHeaderCells}
    </tr>
    <tr>
      ${weekNumHeaderCells}
    </tr>
  </thead>
  <tbody>
    ${unitRowsHtml}
    <tr style="background-color:#fff3cd; font-weight:bold;">
      <td colspan="3" style="text-align:left;">${semester === 1 ? "Asesmen Sumatif Tengah Semester (STS / ASTS) Ganjil" : "Libur Awal Ramadhan, Sumatif Tengah Semester (STS / ASTS) Genap, Idul Fitri &amp; Ujian Sekolah"}</td>
      <td style="text-align:center;">-</td>
      ${midRowCells}
    </tr>
    <tr style="background-color:#d4edda; font-weight:bold;">
      <td colspan="3" style="text-align:left;">${semester === 1 ? "Sumatif Akhir Semester (SAS / ASAS) Ganjil, Pengolahan Rapor &amp; Libur Semester 1" : "Sumatif Akhir Tahun (SAT / ASAT) Genap, Pembagian Rapor &amp; Libur Kenaikan Kelas"}</td>
      <td style="text-align:center;">-</td>
      ${endRowCells}
    </tr>
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="3" style="text-align:right;">TOTAL ALOKASI WAKTU SEMESTER ${semester} (${semester === 1 ? "GANJIL" : "GENAP"}):</td>
      <td style="text-align:center; color:#1a3a5c;">${sumUnitsJp} JP</td>
      <td colspan="${totalCols}" style="text-align:left;">${footerSummaryText}</td>
    </tr>
  </tbody>
</table>
</div>`;
}
function buildKurikulumMerdekaDocument(docType, formData = {}) {
  const plan = buildCanonicalCurriculumPlan(formData);
  const d = {
    ...formData,
    school: formData.school || formData.schoolName || "SMP Islam Athirah Baruga Antang",
    subject: plan.subject,
    singkatanMapel: plan.singkatanMapel,
    level: formData.level || "Fase D / Kelas VIII",
    year: formData.year || "2026/2027",
    totalJp: `${plan.rme.totalJp} JP / Tahun (${plan.rme.jpGanjil} JP Sem 1, ${plan.rme.jpGenap} JP Sem 2)`,
    jpPerMinggu: formData.jpPerMinggu || `${plan.rme.jpPerMinggu} JP/Minggu`,
    teacher: formData.teacher || "Guru Mata Pelajaran, S.Pd.",
    nipTeacher: formData.nipTeacher || "-",
    cityDate: formData.cityDate || "Makassar, 14 Juli 2026",
    principal: formData.principal || "Kepala Sekolah, M.Pd.",
    nipPrincipal: formData.nipPrincipal || "-",
    cpRasional: formData.cpRasional || `Pada akhir ${formData.level || "Fase D"}, peserta didik memiliki pemahaman mendalam dan keterampilan bernalar kritis dalam mata pelajaran ${plan.subject} sesuai konteks kehidupan nyata.`
  };
  const rosterRingkasan = plan.rme.rosterRingkasan;
  const rosterInfoRow = rosterRingkasan ? `<tr><td style="font-weight:bold; background-color:#f1f5f9;">Pola Roster Mingguan</td><td>${rosterRingkasan}</td></tr>` : "";
  const kop = renderKop(d);
  const ttd = renderSignatures(d);
  const totalUnitsJp = plan.units.reduce((acc, u) => acc + u.jp, 0);
  const sem1SumJp = plan.sem1Units.reduce((acc, u) => acc + u.jp, 0);
  const sem2SumJp = plan.sem2Units.reduce((acc, u) => acc + u.jp, 0);
  if (docType === "analisis_cp") {
    const elemenRows = plan.elemenList.map((e) => {
      const relatedUnits = plan.units.filter((u) => u.elemenIndex === e.index);
      const kontenStr = relatedUnits.length > 0 ? relatedUnits.map((u) => `${u.materiPokok} (${u.jp} JP)`).join("; ") : `Konsep dasar, studi kasus kontekstual, dan penerapan nyata ${e.name}.`;
      return `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td style="text-align:center; font-weight:bold;">${e.kodeElemen}</td>
        <td><strong>${e.name}</strong></td>
        <td>${e.desc}</td>
        <td>${kontenStr}</td>
      </tr>`;
    }).join("");
    const kkoRows = plan.elemenList.map(
      (e) => `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td><strong>${e.name}</strong> <span style="color:#475569; font-size:9pt;">(${e.kodeElemen})</span></td>
        <td>Memahami (C2), Menerapkan (C3), Menganalisis (C4), Mengevaluasi (C5), dan Mengkreasi (C6) pada ruang lingkup ${e.name} dengan penguatan penalaran kritis dan Public Speaking.</td>
      </tr>`
    ).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">ANALISIS CAPAIAN PEMBELAJARAN (CP)</div>
<div class="doc-subtitle">Kurikulum Merdeka \u2014 Berdasarkan Keputusan BSKAP Kemendikbudristek | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS SATUAN PENDIDIKAN &amp; PROGRAM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Tahun Pelajaran</td><td>${d.year}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Beban Mengajar</td><td>${d.totalJp} (${d.jpPerMinggu})</td></tr>
  ${rosterInfoRow}
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Guru Mata Pelajaran</td><td>${d.teacher} / NIP. ${d.nipTeacher}</td></tr>
</table>

<div class="section-title">B. RASIONAL MATA PELAJARAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:8%;">No</th>
      <th style="width:28%;">Uraian Rasional</th>
      <th>Deskripsi Penjabaran Kurikulum Merdeka</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center;">1</td>
      <td><strong>Pentingnya Mata Pelajaran</strong></td>
      <td>${d.cpRasional}</td>
    </tr>
    <tr>
      <td style="text-align:center;">2</td>
      <td><strong>Kaitan dengan 8 Dimensi Profil Lulusan</strong></td>
      <td>Membangun kompetensi bernalar kritis, mandiri, kreatif, kolaboratif, dan komunikatif serta memperkuat kesadaran sosial peserta didik dalam menghadapi tantangan global abad ke-21.</td>
    </tr>
    <tr>
      <td style="text-align:center;">3</td>
      <td><strong>Orientasi Pembelajaran (Deep Learning)</strong></td>
      <td>Menerapkan tiga pilar pembelajaran bermakna: <em>Mindful</em> (berkesadaran penuh), <em>Meaningful</em> (bermakna dalam kehidupan nyata), dan <em>Joyful</em> (menggembirakan melalui eksplorasi dan praktik Public Speaking).</td>
    </tr>
  </tbody>
</table>

<div class="section-title">C. TUJUAN MATA PELAJARAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:8%;">No</th>
      <th style="width:40%;">Tujuan Pembelajaran Mata Pelajaran</th>
      <th>Indikator Ketercapaian Terukur</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center;">1</td>
      <td>Menguasai konsep esensial, metodologi berpikir kritis, dan nalar analitis dalam bidang ${d.subject}.</td>
      <td>Mampu mengidentifikasi masalah, menganalisis hubungan sebab-akibat, dan merumuskan solusi berbasis data dan konsep ilmiah.</td>
    </tr>
    <tr>
      <td style="text-align:center;">2</td>
      <td>Mengomunikasikan gagasan, temuan riset sederhana, dan argumentasi ilmiah secara santun, persuasif, dan logis.</td>
      <td>Mampu menyajikan laporan tertulis dan presentasi lisan (Public Speaking) dengan struktur berpikir runtut.</td>
    </tr>
    <tr>
      <td style="text-align:center;">3</td>
      <td>Menerapkan prinsip kolaborasi, etika akademik, dan tanggung jawab sosial dalam proyek pembelajaran.</td>
      <td>Bekerja sama secara aktif dalam tim heterogen untuk menyelesaikan tugas nyata dengan menghargai keragaman pendapat.</td>
    </tr>
  </tbody>
</table>

<div class="section-title">D. KARAKTERISTIK MATA PELAJARAN &amp; ELEMEN CP (${plan.elemenList.length} ELEMEN UTUH)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:5%;">No</th>
      <th style="width:10%;">Kode</th>
      <th style="width:20%;">Elemen Capaian</th>
      <th style="width:37%;">Deskripsi Capaian Pembelajaran Elemen</th>
      <th>Cakupan Konten &amp; Alokasi Materi</th>
    </tr>
  </thead>
  <tbody>
    ${elemenRows}
  </tbody>
</table>

<div class="section-title">E. CAPAIAN PEMBELAJARAN FASE &amp; KOMPETENSI KUNCI</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:18%;">Fase / Jenjang</th>
      <th style="width:38%;">Capaian Pembelajaran (CP) Resmi</th>
      <th style="width:22%;">Kompetensi Kunci</th>
      <th>Konten / Materi Pokok</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center; font-weight:bold; background-color:#f8fafc;">${d.level}</td>
      <td>${d.cpRasional}</td>
      <td>Analisis, Evaluasi, Sintesis, Komunikasi Kolaboratif, Pemecahan Masalah</td>
      <td>${plan.elemenList.map((e) => e.name).join(", ")}</td>
    </tr>
  </tbody>
</table>

<div class="section-title">F. PENJABARAN KATA KERJA OPERASIONAL (KKO) PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:8%;">No</th>
      <th style="width:26%;">Elemen CP</th>
      <th>KKO Taksonomi Bloom &amp; Arah Tujuan Pembelajaran</th>
    </tr>
  </thead>
  <tbody>
    ${kkoRows}
  </tbody>
</table>

<div class="section-title">G. KETERKAITAN DENGAN 8 DIMENSI PROFIL LULUSAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">No</th>
      <th style="width:28%;">Dimensi Profil Lulusan</th>
      <th style="width:44%;">Bentuk Integrasi dalam Mata Pelajaran</th>
      <th style="width:12%; text-align:center;">Relevansi</th>
    </tr>
  </thead>
  <tbody>
    <tr><td style="text-align:center;">1</td><td><strong>Keimanan &amp; Ketakwaan</strong></td><td>Menyadari keteraturan ciptaan Tuhan dan menjunjung tinggi kejujuran ilmiah serta integritas akademik.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">2</td><td><strong>Kewargaan &amp; Kebinekaan</strong></td><td>Menghargai keragaman sosial budaya dan kearifan lokal dalam konteks tantangan global.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">3</td><td><strong>Penalaran Kritis</strong></td><td>Memproses informasi secara objektif, menganalisis argumen, dan menarik kesimpulan berbasis data valid.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">4</td><td><strong>Kreativitas &amp; Inovasi</strong></td><td>Menghasilkan gagasan orisinal, alternatif pemecahan masalah, dan produk belajar inovatif.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">5</td><td><strong>Kolaborasi &amp; Gotong Royong</strong></td><td>Membangun kemampuan kerja tim, empati, dan kepedulian sosial untuk mencapai tujuan bersama.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">6</td><td><strong>Kemandirian Belajar</strong></td><td>Mengembangkan regulasi diri, motivasi intrinsik, dan tanggung jawab atas proses pembelajaran.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">7</td><td><strong>Komunikasi Efektif</strong></td><td>Menyampaikan pendapat dengan runtut, santun, dan percaya diri melalui Public Speaking.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">8</td><td><strong>Kesehatan Jiwa &amp; Raga</strong></td><td>Menjaga keseimbangan belajar, resiliensi terhadap kesulitan, dan gaya hidup sehat berkelanjutan.</td><td style="text-align:center;" class="badge-check">\u2714 Terintegrasi</td></tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "tp") {
    const kodeElemenRows = plan.elemenList.map(
      (e) => `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td style="text-align:center; font-weight:bold;">${String(e.index).padStart(2, "0")} (${e.kodeElemen})</td>
        <td><strong>${e.name}</strong></td>
        <td>${e.desc}</td>
      </tr>`
    ).join("");
    const tpRows = plan.units.map(
      (u) => `
      <tr>
        <td style="text-align:center;">${u.index}</td>
        <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
        <td><strong>${u.elemenName}</strong></td>
        <td>${u.tujuanPembelajaran}</td>
        <td>${u.materiPokok}</td>
        <td style="text-align:center; font-weight:bold;">${u.jp} JP<br/><span style="font-size:8.5pt; font-weight:normal; color:#475569;">(${u.jumlahPertemuan} Pert.)</span></td>
        <td style="text-align:center;">Sem ${u.semester}</td>
        <td>${u.asesmen}</td>
      </tr>`
    ).join("");
    const rekapRows = plan.elemenList.map((e) => {
      const eUnits = plan.units.filter((u) => u.elemenIndex === e.index);
      const jpElem = eUnits.reduce((acc, u) => acc + u.jp, 0);
      const pct = totalUnitsJp > 0 ? Math.round(jpElem / totalUnitsJp * 100) : 0;
      return `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td><strong>${e.name}</strong> (${e.kodeElemen})</td>
        <td style="text-align:center;">${eUnits.length} TP</td>
        <td style="text-align:center; font-weight:bold;">${jpElem} JP</td>
        <td style="text-align:center;">${pct}%</td>
      </tr>`;
    }).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">TUJUAN PEMBELAJARAN (TP)</div>
<div class="doc-subtitle">Penjabaran Capaian Pembelajaran Menjadi Tujuan Pembelajaran Operasional | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Waktu Total</td><td>${d.totalJp} (${d.jpPerMinggu})</td></tr>
  ${rosterInfoRow}
</table>

<div class="section-title">B. PANDUAN KODE ELEMEN &amp; TUJUAN PEMBELAJARAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">No</th>
      <th style="width:14%;">Kode Elemen</th>
      <th style="width:24%;">Nama Elemen CP</th>
      <th>Deskripsi CP Elemen (Satu Kesatuan Kode)</th>
    </tr>
  </thead>
  <tbody>
    ${kodeElemenRows}
  </tbody>
</table>

<div class="section-title">C. MATRIKS TUJUAN PEMBELAJARAN (TP) PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:5%;">No</th>
      <th style="width:13%;">Kode TP</th>
      <th style="width:14%;">Elemen CP</th>
      <th style="width:28%;">Rumusan Tujuan Pembelajaran</th>
      <th style="width:15%;">Materi Pokok</th>
      <th style="width:8%;">Alokasi JP</th>
      <th style="width:6%;">Sem</th>
      <th>Rencana Asesmen</th>
    </tr>
  </thead>
  <tbody>
    ${tpRows}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="5" style="text-align:right;">TOTAL ALOKASI TUJUAN PEMBELAJARAN (100% SINKRON RME):</td>
      <td style="text-align:center; color:#1a3a5c;">${totalUnitsJp} JP</td>
      <td colspan="2">${plan.units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan (${plan.rme.totalPekan} Pekan Efektif)</td>
    </tr>
  </tbody>
</table>

<div class="section-title">D. REKAPITULASI ALOKASI WAKTU PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:7%;">No</th>
      <th>Elemen CP</th>
      <th style="width:14%;">Jumlah TP</th>
      <th style="width:16%;">Total JP</th>
      <th style="width:14%;">Persentase</th>
    </tr>
  </thead>
  <tbody>
    ${rekapRows}
    <tr style="background-color:#1a3a5c; color:#ffffff; font-weight:bold;">
      <td colspan="2" style="text-align:right; color:#ffffff;">TOTAL KESELURUHAN:</td>
      <td style="text-align:center; color:#ffffff;">${plan.units.length} TP</td>
      <td style="text-align:center; color:#ffffff;">${totalUnitsJp} JP</td>
      <td style="text-align:center; color:#ffffff;">100%</td>
    </tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "atp") {
    const renderAtpRows = (list, semNum) => list.map(
      (u, idx) => `
      <tr>
        <td style="text-align:center; font-weight:bold;">${semNum}.${idx + 1}</td>
        <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
        <td><strong>${u.elemenName}</strong></td>
        <td>${u.tujuanPembelajaran}</td>
        <td><strong>${u.materiPokok}</strong></td>
        <td style="text-align:center; font-weight:bold;">${u.jp} JP<br/><span style="font-size:8.5pt; font-weight:normal; color:#475569;">(${u.jumlahPertemuan} Pert.)</span></td>
        <td style="text-align:center;">${semNum}</td>
        <td>${u.profilLulusan}</td>
      </tr>`
    ).join("");
    const rekapAtpRows = plan.elemenList.map((e) => {
      const s1 = plan.sem1Units.filter((u) => u.elemenIndex === e.index);
      const s2 = plan.sem2Units.filter((u) => u.elemenIndex === e.index);
      const jp1 = s1.reduce((a, u) => a + u.jp, 0);
      const jp2 = s2.reduce((a, u) => a + u.jp, 0);
      return `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td><strong>${e.name}</strong> (${e.kodeElemen})</td>
        <td style="text-align:center;">${s1.length + s2.length} TP</td>
        <td style="text-align:center;">${jp1} JP</td>
        <td style="text-align:center;">${jp2} JP</td>
        <td style="text-align:center; font-weight:bold;">${jp1 + jp2} JP</td>
      </tr>`;
    }).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">ALUR TUJUAN PEMBELAJARAN (ATP)</div>
<div class="doc-subtitle">Sistematika Urutan Pembelajaran Logis &amp; Berjenjang (Selaras RME &amp; TP) | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS SATUAN PENDIDIKAN</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Jam Pelajaran</td><td>${d.totalJp} (${d.jpPerMinggu})</td></tr>
  ${rosterInfoRow}
</table>

<div class="section-title">B. ALUR TUJUAN PEMBELAJARAN SEMESTER 1 (GANJIL)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">Tahap</th>
      <th style="width:13%;">Kode TP</th>
      <th style="width:14%;">Elemen CP</th>
      <th>Tujuan Pembelajaran</th>
      <th style="width:17%;">Materi Pokok Esensial</th>
      <th style="width:9%;">Alokasi JP</th>
      <th style="width:5%;">Sem</th>
      <th style="width:15%;">Profil Lulusan</th>
    </tr>
  </thead>
  <tbody>
    ${renderAtpRows(plan.sem1Units, 1)}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="5" style="text-align:right;">Subtotal Semester 1 (Ganjil):</td>
      <td style="text-align:center; color:#1a3a5c;">${sem1SumJp} JP</td>
      <td colspan="2">${plan.rme.pekanGanjil} Pekan Efektif (${plan.sem1Units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan)</td>
    </tr>
  </tbody>
</table>

<div class="section-title">C. ALUR TUJUAN PEMBELAJARAN SEMESTER 2 (GENAP)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">Tahap</th>
      <th style="width:13%;">Kode TP</th>
      <th style="width:14%;">Elemen CP</th>
      <th>Tujuan Pembelajaran</th>
      <th style="width:17%;">Materi Pokok Esensial</th>
      <th style="width:9%;">Alokasi JP</th>
      <th style="width:5%;">Sem</th>
      <th style="width:15%;">Profil Lulusan</th>
    </tr>
  </thead>
  <tbody>
    ${renderAtpRows(plan.sem2Units, 2)}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="5" style="text-align:right;">Subtotal Semester 2 (Genap):</td>
      <td style="text-align:center; color:#1a3a5c;">${sem2SumJp} JP</td>
      <td colspan="2">${plan.rme.pekanGenap} Pekan Efektif (${plan.sem2Units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan)</td>
    </tr>
  </tbody>
</table>

<div class="section-title">D. REKAPITULASI ALOKASI WAKTU PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">No</th>
      <th>Elemen CP</th>
      <th style="width:12%;">Jumlah TP</th>
      <th style="width:13%;">JP Sem 1</th>
      <th style="width:13%;">JP Sem 2</th>
      <th style="width:14%;">Total JP</th>
    </tr>
  </thead>
  <tbody>
    ${rekapAtpRows}
    <tr style="background-color:#1a3a5c; color:#ffffff; font-weight:bold;">
      <td colspan="2" style="text-align:right; color:#ffffff;">TOTAL ALOKASI ATP 1 TAHUN:</td>
      <td style="text-align:center; color:#ffffff;">${plan.units.length} TP</td>
      <td style="text-align:center; color:#ffffff;">${sem1SumJp} JP</td>
      <td style="text-align:center; color:#ffffff;">${sem2SumJp} JP</td>
      <td style="text-align:center; color:#ffffff;">${totalUnitsJp} JP</td>
    </tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "prota") {
    const rmeMonthRows = [
      ...plan.rme.ganjilMonths.map((m) => ({ sem: "1 (Ganjil)", ...m })),
      ...plan.rme.genapMonths.map((m) => ({ sem: "2 (Genap)", ...m }))
    ].map(
      (m) => `
      <tr>
        <td style="text-align:center;">${m.sem}</td>
        <td><strong>${m.month}</strong></td>
        <td style="text-align:center;">${m.totalWeeks}</td>
        <td style="text-align:center;">${m.nonEffective}</td>
        <td style="text-align:center; font-weight:bold; color:#1a3a5c;">${m.effective}</td>
        <td style="text-align:center; font-weight:bold;">${m.effective * plan.rme.jpPerMinggu} JP</td>
        <td>${m.note || "-"}</td>
      </tr>`
    ).join("");
    const renderProtaRows = (list) => list.map(
      (u) => `
    <tr>
      <td style="text-align:center;">${u.semester}</td>
      <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
      <td><strong>${u.elemenName}</strong></td>
      <td><strong>${u.materiPokok}</strong> \u2014 ${u.tujuanPembelajaran}</td>
      <td style="text-align:center; font-weight:bold;">${u.jp} JP</td>
      <td>${u.alokasiWaktu}</td>
    </tr>`
    ).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">PROGRAM TAHUNAN (PROTA)</div>
<div class="doc-subtitle">Distribusi Alokasi Waktu Pembelajaran Intrakurikuler 1 Tahun Ajaran (Selaras RME, TP &amp; ATP) | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Jam Mengajar</td><td>${plan.rme.totalJp} JP / Tahun (${d.jpPerMinggu})</td></tr>
  ${rosterInfoRow}
</table>

<div class="section-title">B. DISTRIBUSI MINGGU EFEKTIF \u2014 KALENDER PENDIDIKAN (RME)</div>
<table class="adm-table" style="font-size:9.5pt;">
  <thead>
    <tr>
      <th style="width:12%;">Semester</th>
      <th style="width:14%;">Bulan</th>
      <th style="width:10%;">Minggu</th>
      <th style="width:10%;">Tdk Efektif</th>
      <th style="width:10%;">Efektif</th>
      <th style="width:10%;">Alokasi JP</th>
      <th>Keterangan</th>
    </tr>
  </thead>
  <tbody>
    ${rmeMonthRows}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="4" style="text-align:right;">Total Pekan &amp; JP Efektif Tahunan (Ganjil ${plan.rme.pekanGanjil} Pekan / ${plan.rme.jpGanjil} JP + Genap ${plan.rme.pekanGenap} Pekan / ${plan.rme.jpGenap} JP):</td>
      <td style="text-align:center; color:#1a3a5c;">${plan.rme.totalPekan}</td>
      <td style="text-align:center; color:#1a3a5c;">${plan.rme.totalJp} JP</td>
      <td>100% Intrakurikuler</td>
    </tr>
  </tbody>
</table>

<div class="section-title">C. RENCANA PROGRAM TAHUNAN (SELARAS ATP &amp; TP)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">Sem</th>
      <th style="width:13%;">Kode TP</th>
      <th style="width:15%;">Elemen CP</th>
      <th>Tujuan Pembelajaran &amp; Materi Pokok</th>
      <th style="width:10%;">Alokasi JP</th>
      <th style="width:22%;">Rincian Pertemuan &amp; Keterangan</th>
    </tr>
  </thead>
  <tbody>
    <tr style="background-color:#eff6ff; font-weight:bold;">
      <td colspan="6">SEMESTER 1 (GANJIL)</td>
    </tr>
    ${renderProtaRows(plan.sem1Units)}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="4" style="text-align:right;">Subtotal Alokasi Semester 1:</td>
      <td style="text-align:center; color:#1a3a5c;">${sem1SumJp} JP</td>
      <td>${plan.rme.pekanGanjil} Pekan Efektif (${plan.sem1Units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan)</td>
    </tr>

    <tr style="background-color:#eff6ff; font-weight:bold;">
      <td colspan="6">SEMESTER 2 (GENAP)</td>
    </tr>
    ${renderProtaRows(plan.sem2Units)}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="4" style="text-align:right;">Subtotal Alokasi Semester 2:</td>
      <td style="text-align:center; color:#1a3a5c;">${sem2SumJp} JP</td>
      <td>${plan.rme.pekanGenap} Pekan Efektif (${plan.sem2Units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan)</td>
    </tr>

    <tr style="background-color:#1a3a5c; color:#ffffff; font-weight:bold;">
      <td colspan="4" style="text-align:right; color:#ffffff;">TOTAL ALOKASI WAKTU INTRAKURIKULER 1 TAHUN AJARAN:</td>
      <td style="text-align:center; color:#ffffff;">${totalUnitsJp} JP</td>
      <td style="color:#ffffff;">${plan.rme.totalPekan} Pekan Efektif (${plan.units.reduce((a, u) => a + u.jumlahPertemuan, 0)} Pertemuan)</td>
    </tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "prosem") {
    const sem1Table = renderProsemSemesterTable({
      semester: 1,
      months: plan.rme.ganjilMonths,
      units: plan.sem1Units,
      jpPerMinggu: plan.rme.jpPerMinggu,
      pekanEfektif: plan.rme.pekanGanjil,
      totalJpSemester: plan.rme.jpGanjil,
      title: "B. MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI \u2013 DESEMBER)"
    });
    const sem2Table = renderProsemSemesterTable({
      semester: 2,
      months: plan.rme.genapMonths,
      units: plan.sem2Units,
      jpPerMinggu: plan.rme.jpPerMinggu,
      pekanEfektif: plan.rme.pekanGenap,
      totalJpSemester: plan.rme.jpGenap,
      title: "C. MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI \u2013 JUNI)"
    });
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">PROGRAM SEMESTER (PROSEM) \u2014 SEMESTER 1 (GANJIL) &amp; SEMESTER 2 (GENAP)</div>
<div class="doc-subtitle">Matriks Distribusi Alokasi Jam Pembelajaran Per Pekan (Selaras RME, ATP &amp; PROTA) | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM SEMESTER</div>
<table class="adm-table">
  <tr>
    <td style="width:22%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td>
    <td style="width:28%;">${d.school}</td>
    <td style="width:22%; font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td>
    <td style="width:28%;">${d.subject} (${d.singkatanMapel})</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td>
    <td>${d.level}</td>
    <td style="font-weight:bold; background-color:#f1f5f9;">Tahun Pelajaran</td>
    <td>${d.year} (Semester 1 &amp; Semester 2)</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f1f5f9;">Beban Tatap Muka</td>
    <td>${d.jpPerMinggu}${rosterRingkasan ? `<br/><span style="font-size:8.5pt; color:#475569;">${rosterRingkasan}</span>` : ""}</td>
    <td style="font-weight:bold; background-color:#f1f5f9;">Total Alokasi 2 Semester</td>
    <td><strong>${totalUnitsJp} JP / Tahun</strong> (Sem 1: ${sem1SumJp} JP / ${plan.rme.pekanGanjil} Pekan &bull; Sem 2: ${sem2SumJp} JP / ${plan.rme.pekanGenap} Pekan)</td>
  </tr>
</table>

<div style="margin-bottom:12px; font-size:9.5pt; display:flex; gap:12px; flex-wrap:wrap;">
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#d0e4f7; color:#0369a1; font-weight:bold;">Biru: Jam Belajar Aktif (${plan.rme.jpPerMinggu} JP/Pekan)</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#fff3cd; color:#856404; font-weight:bold;">Kuning: STS / ASTS / US</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#d4edda; color:#155724; font-weight:bold;">Hijau: SAS / SAT &amp; Rapor</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#ffd6d6; color:#721c24; font-weight:bold;">Merah: MPLS / Ramadhan / Idul Fitri / Libur Semester</span>
</div>

${sem1Table}
${sem2Table}

${ttd}
`;
  }
  if (docType === "kktp") {
    const kktpRows = plan.units.map(
      (u) => `
      <tr>
        <td style="text-align:center;">${u.index}</td>
        <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
        <td><strong>${u.materiPokok}</strong><br/>${u.tujuanPembelajaran}</td>
        <td>Mampu menganalisis konsep ${u.materiPokok}, memecahkan kasus kontekstual, dan memaparkan hasil melalui Public Speaking.</td>
        <td style="font-size:8.5pt;">Belum mampu mengidentifikasi konsep dasar ${u.materiPokok}</td>
        <td style="font-size:8.5pt;">Mampu menjelaskan konsep dasar ${u.materiPokok} dengan bimbingan minimal</td>
        <td style="font-size:8.5pt;">Mampu menganalisis dan menerapkan ${u.materiPokok} secara runtut dan tepat</td>
        <td style="font-size:8.5pt;">Mampu mengevaluasi kasus kompleks ${u.materiPokok} serta menyajikan solusi orisinal dan persuasif</td>
      </tr>`
    ).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)</div>
<div class="doc-subtitle">Standar Ketuntasan &amp; Rubrik Penilaian Berjenjang (Selaras TP &amp; ATP) | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM &amp; DASAR HUKUM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Dasar Hukum Standar</td><td>Permendikbudristek No. 21 Tahun 2022 tentang Standar Penilaian Pendidikan</td></tr>
</table>

<div class="section-title">B. PENETAPAN INTERVAL PREDIKAT &amp; TINDAK LANJUT</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:16%;">Interval Nilai</th>
      <th style="width:18%;">Kategori Capaian</th>
      <th>Deskripsi Kualitatif Capaian</th>
      <th style="width:26%;">Tindak Lanjut Intervensi</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#b91c1c;">0 \u2013 55%</td>
      <td><strong>Perlu Bimbingan</strong></td>
      <td>Peserta didik belum mencapai kriteria ketuntasan minimal; kesulitan memahami konsep esensial.</td>
      <td>Remedial intensif di seluruh materi melalui pendampingan tutor sebaya dan bimbingan guru.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#c2410c;">56 \u2013 70%</td>
      <td><strong>Cukup / Layak (KKTP)</strong></td>
      <td>Peserta didik telah memenuhi kriteria ketuntasan minimal, namun masih memiliki sedikit kelemahan pada sebagian indikator.</td>
      <td>Remedial parsial hanya pada indikator yang belum tuntas, kemudian diberikan kuis penguatan.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#15803d;">71 \u2013 85%</td>
      <td><strong>Baik / Cakap</strong></td>
      <td>Peserta didik telah mencapai tujuan pembelajaran dengan baik, mampu bernalar logis dan menyelesaikan tugas kontekstual.</td>
      <td>Diberikan pengayaan mandiri dan tantangan studi kasus aplikatif.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#0369a1;">86 \u2013 100%</td>
      <td><strong>Sangat Baik / Mahir</strong></td>
      <td>Peserta didik melampaui capaian pembelajaran, mampu mengkreasi ide orisinal dan berpikir kritis reflektif tingkat tinggi.</td>
      <td>Pengayaan tingkat lanjut (HOTS) serta diberdayakan sebagai tutor sebaya di kelas.</td>
    </tr>
  </tbody>
</table>

<div class="section-title">C. RUBRIK KKTP PER TUJUAN PEMBELAJARAN (${plan.units.length} TP SELARAS ATP)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:5%;">No</th>
      <th style="width:12%;">Kode TP</th>
      <th style="width:24%;">Tujuan Pembelajaran</th>
      <th style="width:19%;">Indikator Ketercapaian (IKTP)</th>
      <th style="width:10%; text-align:center;">Perlu Bimbingan</th>
      <th style="width:10%; text-align:center;">Cukup (KKTP)</th>
      <th style="width:10%; text-align:center;">Baik</th>
      <th style="width:10%; text-align:center;">Mahir</th>
    </tr>
  </thead>
  <tbody>
    ${kktpRows}
  </tbody>
</table>

${ttd}
`;
  }
  return `
${COMMON_CSS}
${kop}
<div class="doc-title">PERANGKAT ADMINISTRASI PEMBELAJARAN</div>
<div class="doc-subtitle">Kurikulum Merdeka \u2014 ${d.school} | Tahun Pelajaran ${d.year}</div>
<p style="text-align:center;">Dokumen ${docType} berhasil disusun sesuai format standar Kurikulum Merdeka.</p>
${ttd}
`;
}

// src/utils/athirahLogo.ts
var ATHIRAH_LOGO_BASE64 = "data:image/png;base64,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";

// src/utils/lkpdVisualBuilder.ts
var LKPD_VISUAL_THEMES = [
  {
    id: "athirah_emerald",
    name: "Athirah Geometris",
    subtitle: "Teal khas Athirah & aksen emas dengan ornamen bintang geometris",
    primary: "#0d5c63",
    dark: "#094349",
    accent: "#b45309",
    softTint: "#f0fdfa",
    softAccentTint: "#fffbeb",
    border: "#99f6e4",
    headerBg: "#0d5c63",
    headerText: "#ffffff"
  },
  {
    id: "editorial_ocean",
    name: "Akademik Blueprint",
    subtitle: "Navy & biru teknis dengan kisi kisi blueprint presisi",
    primary: "#1e3a5f",
    dark: "#0f2542",
    accent: "#0369a1",
    softTint: "#f0f9ff",
    softAccentTint: "#eff6ff",
    border: "#bae6fd",
    headerBg: "#1e3a5f",
    headerText: "#ffffff"
  },
  {
    id: "botanical_fresh",
    name: "Eksplorasi Organik",
    subtitle: "Hijau botani segar & terakota hangat yang ramah siswa",
    primary: "#166534",
    dark: "#14532d",
    accent: "#c2410c",
    softTint: "#f0fdf4",
    softAccentTint: "#fff7ed",
    border: "#bbf7d0",
    headerBg: "#166534",
    headerText: "#ffffff"
  },
  {
    id: "minimalist_monochrome",
    name: "Hemat Tinta Cetak",
    subtitle: "Monokrom tajam berkontras tinggi khusus fotokopi hitam-putih",
    primary: "#1e293b",
    dark: "#0f172a",
    accent: "#475569",
    softTint: "#f8fafc",
    softAccentTint: "#f1f5f9",
    border: "#cbd5e1",
    headerBg: "#1e293b",
    headerText: "#ffffff",
    isMonochrome: true
  }
];
function getLkpdThemeConfig(themeId) {
  return LKPD_VISUAL_THEMES.find((t) => t.id === themeId) || LKPD_VISUAL_THEMES[0];
}
function escapeHtml(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function buildCornerMotifSvg(theme) {
  if (theme.id === "athirah_emerald") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.22" fill="none" stroke="#ffffff" stroke-width="1.6">
          <rect x="20" y="20" width="60" height="60" rx="3" />
          <rect x="20" y="20" width="60" height="60" rx="3" transform="rotate(45 50 50)" />
          <circle cx="50" cy="50" r="18" />
          <circle cx="50" cy="50" r="6" fill="#fde68a" stroke="none" />
          <path d="M50 8 L56 26 L50 32 L44 26 Z" fill="#ffffff" stroke="none" />
          <path d="M50 92 L56 74 L50 68 L44 74 Z" fill="#ffffff" stroke="none" />
          <path d="M8 50 L26 44 L32 50 L26 56 Z" fill="#ffffff" stroke="none" />
          <path d="M92 50 L74 44 L68 50 L74 56 Z" fill="#ffffff" stroke="none" />
        </g>
      </svg>`;
  }
  if (theme.id === "editorial_ocean") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.24" stroke="#ffffff" fill="none" stroke-width="1.5">
          <circle cx="72" cy="28" r="32" stroke-dasharray="4 3" />
          <circle cx="72" cy="28" r="18" />
          <line x1="16" y1="82" x2="88" y2="10" />
          <polygon points="22,78 46,78 22,54" fill="#bae6fd" fill-opacity="0.35" stroke="#ffffff" />
          <circle cx="24" cy="24" r="2.5" fill="#ffffff" />
          <circle cx="40" cy="24" r="2.5" fill="#ffffff" />
          <circle cx="24" cy="40" r="2.5" fill="#ffffff" />
        </g>
      </svg>`;
  }
  if (theme.id === "botanical_fresh") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.25" fill="none" stroke="#ffffff" stroke-width="1.8">
          <path d="M18 82 C25 46, 52 24, 86 16 C78 52, 54 78, 18 82 Z" fill="#bbf7d0" fill-opacity="0.25" />
          <path d="M18 82 L78 22" />
          <path d="M36 64 L54 62 M48 52 L66 48 M60 40 L74 36" />
          <circle cx="26" cy="26" r="10" stroke-dasharray="3 3" />
        </g>
      </svg>`;
  }
  return `
    <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g opacity="0.22" stroke="#ffffff" fill="none" stroke-width="1.5">
        <rect x="14" y="14" width="72" height="72" />
        <rect x="24" y="24" width="52" height="52" stroke-dasharray="4 4" />
        <line x1="14" y1="50" x2="86" y2="50" />
        <line x1="50" y1="14" x2="50" y2="86" />
      </g>
    </svg>`;
}
function buildStepIconSvg(step, color) {
  if (step === 1) {
    return `
      <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="11" cy="11" r="7" fill="none" stroke="${color}" stroke-width="2" />
        <line x1="16.5" y1="16.5" x2="21" y2="21" stroke="${color}" stroke-width="2.2" stroke-linecap="round" />
      </svg>`;
  }
  if (step === 2) {
    return `
      <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="${color}" stroke-width="2" />
        <path d="M8 12 L11 15 L16 9" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
  }
  return `
    <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 3 C9.5 3 8 5 8 7.5 L8 11.5 C8 14 9.5 16 12 16 C14.5 16 16 14 16 11.5 L16 7.5 C16 5 14.5 3 12 3 Z" fill="none" stroke="${color}" stroke-width="2" />
      <path d="M5 11.5 C5 15.5 8 18.5 12 18.5 C16 18.5 19 15.5 19 11.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" />
      <line x1="12" y1="18.5" x2="12" y2="21.5" stroke="${color}" stroke-width="2" stroke-linecap="round" />
    </svg>`;
}
function buildPlsvBalanceSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const soft = theme.softTint;
  const softA = theme.softAccentTint;
  const ink = "#0f172a";
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustrasi Neraca Kesetimbangan PLSV">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="28" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">MODEL NERACA KESETIMBANGAN:  2x + 3 = 11</text>
      <text x="20" y="45" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Timbangan setimbang apabila beban ruas kiri tepat sama berat dengan ruas kanan.</text>

      <!-- Fulcrum & Beam -->
      <polygon points="320,136 292,188 348,188" fill="${pCol}" />
      <rect x="272" y="188" width="96" height="8" rx="3" fill="${theme.dark}" />
      <line x1="145" y1="84" x2="495" y2="84" stroke="${ink}" stroke-width="4" stroke-linecap="round" />
      <circle cx="320" cy="84" r="6" fill="${aCol}" stroke="#ffffff" stroke-width="2" />
      <line x1="320" y1="84" x2="320" y2="136" stroke="${ink}" stroke-width="3" />

      <!-- Left Pan -->
      <line x1="145" y1="84" x2="102" y2="152" stroke="#64748b" stroke-width="1.5" />
      <line x1="145" y1="84" x2="188" y2="152" stroke="#64748b" stroke-width="1.5" />
      <rect x="64" y="152" width="162" height="10" rx="4" fill="${pCol}" />
      <!-- 2x boxes -->
      <rect x="74" y="114" width="38" height="36" rx="5" fill="${soft}" stroke="${pCol}" stroke-width="2" />
      <text x="93" y="137" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">x</text>
      <rect x="116" y="114" width="38" height="36" rx="5" fill="${soft}" stroke="${pCol}" stroke-width="2" />
      <text x="135" y="137" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">x</text>
      <!-- 3 unit blocks -->
      <rect x="160" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="169" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <rect x="181" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="190" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <rect x="202" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="211" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <text x="145" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${ink}">Ruas Kiri: 2x + 3 kg</text>

      <!-- Right Pan -->
      <line x1="495" y1="84" x2="452" y2="152" stroke="#64748b" stroke-width="1.5" />
      <line x1="495" y1="84" x2="538" y2="152" stroke="#64748b" stroke-width="1.5" />
      <rect x="414" y="152" width="162" height="10" rx="4" fill="${pCol}" />
      <rect x="455" y="106" width="80" height="44" rx="6" fill="${softA}" stroke="${aCol}" stroke-width="2" />
      <text x="495" y="133" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${aCol}">11 kg</text>
      <text x="495" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${ink}">Ruas Kanan: 11 kg</text>
    </svg>`;
}
function buildPtlsvNumberLineSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ticks = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8];
  const xPos = (v) => 60 + (v + 2) * 52;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Garis Bilangan PtLSV">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="28" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">GARIS BILANGAN HIMPUNAN PENYELESAIAN PtLSV</text>

      <!-- Line 1: x > 2 -->
      <text x="20" y="58" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">1) x &gt; 2  (Bulatan Kosong: angka 2 tidak ikut)</text>
      <line x1="42" y1="86" x2="598" y2="86" stroke="#94a3b8" stroke-width="2" />
      <rect x="${xPos(2)}" y="81" width="${592 - xPos(2)}" height="10" rx="3" fill="${pCol}" fill-opacity="0.25" />
      <line x1="${xPos(2)}" y1="86" x2="594" y2="86" stroke="${pCol}" stroke-width="3.5" />
      <polygon points="602,86 590,80 590,92" fill="${pCol}" />
      ${ticks.map(
    (v) => `
          <line x1="${xPos(v)}" y1="80" x2="${xPos(v)}" y2="92" stroke="#475569" stroke-width="1.4" />
          <text x="${xPos(v)}" y="106" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">${v}</text>
        `
  ).join("")}
      <circle cx="${xPos(2)}" cy="86" r="6" fill="#ffffff" stroke="${pCol}" stroke-width="2.5" />

      <!-- Line 2: x <= 5 -->
      <text x="20" y="136" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">2) x &#8804; 5  (Bulatan Penuh: angka 5 ikut himpunan penyelesaian)</text>
      <line x1="42" y1="164" x2="598" y2="164" stroke="#94a3b8" stroke-width="2" />
      <rect x="48" y="159" width="${xPos(5) - 48}" height="10" rx="3" fill="${aCol}" fill-opacity="0.22" />
      <line x1="48" y1="164" x2="${xPos(5)}" y2="164" stroke="${aCol}" stroke-width="3.5" />
      <polygon points="38,164 50,158 50,170" fill="${aCol}" />
      ${ticks.map(
    (v) => `
          <line x1="${xPos(v)}" y1="158" x2="${xPos(v)}" y2="170" stroke="#475569" stroke-width="1.4" />
          <text x="${xPos(v)}" y="184" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">${v}</text>
        `
  ).join("")}
      <circle cx="${xPos(5)}" cy="164" r="6" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
    </svg>`;
}
function buildLinearRatioSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ox = 88;
  const oy = 175;
  const pts = [
    { x: 1, y: 15 },
    { x: 2, y: 30 },
    { x: 3, y: 45 },
    { x: 4, y: 60 }
  ];
  const sx = (v) => ox + v * 92;
  const sy = (v) => oy - v * 2;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Grafik Perbandingan Senilai">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">GRAFIK PERBANDINGAN SENILAI (JARAK TEMPUH vs BBM)</text>
      <!-- Grid & Y Labels -->
      ${[15, 30, 45, 60].map(
    (yVal) => `
          <line x1="${ox}" y1="${sy(yVal)}" x2="480" y2="${sy(yVal)}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${ox - 10}" y="${sy(yVal) + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${yVal} km</text>
        `
  ).join("")}
      <!-- Axes -->
      <line x1="${ox}" y1="42" x2="${ox}" y2="${oy}" stroke="#334155" stroke-width="2" />
      <line x1="${ox}" y1="${oy}" x2="495" y2="${oy}" stroke="#334155" stroke-width="2" />
      <text x="${ox - 8}" y="${oy + 15}" text-anchor="end" font-family="Arial, sans-serif" font-size="10" fill="#475569">0</text>
      ${pts.map(
    (pt) => `
          <line x1="${sx(pt.x)}" y1="${oy}" x2="${sx(pt.x)}" y2="${sy(pt.y)}" stroke="#cbd5e1" stroke-dasharray="3 3" />
          <text x="${sx(pt.x)}" y="${oy + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${pt.x} L</text>
        `
  ).join("")}
      <!-- Straight Line through origin -->
      <line x1="${ox}" y1="${oy}" x2="${sx(4)}" y2="${sy(60)}" stroke="${pCol}" stroke-width="3" />
      ${pts.map(
    (pt) => `
          <circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="5" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
          <text x="${sx(pt.x) + 8}" y="${sy(pt.y) - 6}" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${pCol}">(${pt.x}, ${pt.y})</text>
        `
  ).join("")}
      <!-- Formula Card -->
      <rect x="498" y="54" width="126" height="118" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="561" y="76" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${pCol}">RASIO KONSTAN</text>
      <text x="561" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${aCol}">y / x = k</text>
      <text x="561" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">15/1 = 30/2</text>
      <text x="561" y="142" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">= 45/3 = 60/4</text>
      <text x="561" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">k = 15 km/L</text>
    </svg>`;
}
function buildInverseRatioSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ox = 84;
  const oy = 175;
  const pts = [
    { x: 2, y: 12 },
    { x: 4, y: 6 },
    { x: 6, y: 4 },
    { x: 8, y: 3 }
  ];
  const sx = (v) => ox + v * 46;
  const sy = (v) => oy - v * 10;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kurva Perbandingan Berbalik Nilai">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">KURVA PERBANDINGAN BERBALIK NILAI (PEKERJA vs HARI)</text>
      ${[3, 6, 9, 12].map(
    (yVal) => `
          <line x1="${ox}" y1="${sy(yVal)}" x2="475" y2="${sy(yVal)}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${ox - 10}" y="${sy(yVal) + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${yVal} hr</text>
        `
  ).join("")}
      <line x1="${ox}" y1="42" x2="${ox}" y2="${oy}" stroke="#334155" stroke-width="2" />
      <line x1="${ox}" y1="${oy}" x2="490" y2="${oy}" stroke="#334155" stroke-width="2" />
      ${pts.map(
    (pt) => `
          <text x="${sx(pt.x)}" y="${oy + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${pt.x} org</text>
        `
  ).join("")}
      <path d="M ${sx(2)} ${sy(12)} Q ${sx(3.4)} ${sy(7.2)} ${sx(4)} ${sy(6)} T ${sx(6)} ${sy(4)} T ${sx(8)} ${sy(3)}" fill="none" stroke="${pCol}" stroke-width="3" />
      ${pts.map(
    (pt) => `
          <circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="5" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
          <text x="${sx(pt.x) + 7}" y="${sy(pt.y) - 6}" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${pCol}">(${pt.x}, ${pt.y})</text>
        `
  ).join("")}
      <rect x="498" y="54" width="126" height="118" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="561" y="76" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">HASIL KALI TETAP</text>
      <text x="561" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">x &#215; y = k</text>
      <text x="561" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">2&#215;12 = 4&#215;6</text>
      <text x="561" y="142" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">= 6&#215;4 = 8&#215;3</text>
      <text x="561" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">k = 24 hari-orang</text>
    </svg>`;
}
function buildBarChartSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const bars = [
    { label: "Pramuka", val: 18, col: pCol },
    { label: "Futsal", val: 24, col: aCol },
    { label: "Robotik", val: 15, col: pCol },
    { label: "Public Spk.", val: 27, col: theme.dark },
    { label: "Seni Rupa", val: 12, col: aCol }
  ];
  const baseY = 175;
  const scaleY = 4;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Batang Survei Ekstrakurikuler">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">DIAGRAM BATANG: MINAT EKSTRAKURIKULER KELAS VII (N = 96 SISWA)</text>
      ${[0, 10, 20, 30].map((tick) => {
    const y = baseY - tick * scaleY;
    return `
            <line x1="65" y1="${y}" x2="605" y2="${y}" stroke="${tick === 0 ? "#334155" : "#e2e8f0"}" stroke-width="${tick === 0 ? 1.8 : 1}" />
            <text x="56" y="${y + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${tick}</text>
          `;
  }).join("")}
      <line x1="65" y1="45" x2="65" y2="${baseY}" stroke="#334155" stroke-width="1.8" />
      ${bars.map((b, i) => {
    const bx = 95 + i * 102;
    const bh = b.val * scaleY;
    const by = baseY - bh;
    return `
            <rect x="${bx}" y="${by}" width="54" height="${bh}" rx="4" fill="${b.col}" />
            <text x="${bx + 27}" y="${by - 6}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">${b.val}</text>
            <text x="${bx + 27}" y="${baseY + 17}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">${b.label}</text>
          `;
  }).join("")}
    </svg>`;
}
function buildPieChartSvg(theme) {
  const slices = [
    { label: "Matematika (30%)", deg: 108, col: theme.primary },
    { label: "Sains / IPA (25%)", deg: 90, col: theme.accent },
    { label: "Bahasa (20%)", deg: 72, col: theme.dark },
    { label: "Public Speaking (15%)", deg: 54, col: "#0284c7" },
    { label: "Seni & Olahraga (10%)", deg: 36, col: "#64748b" }
  ];
  const cx = 148;
  const cy = 122;
  const r = 74;
  let angleDeg = -90;
  const paths = slices.map((s) => {
    const a1 = angleDeg * Math.PI / 180;
    const a2 = (angleDeg + s.deg) * Math.PI / 180;
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    const largeArc = s.deg > 180 ? 1 : 0;
    const midA = (angleDeg + s.deg / 2) * Math.PI / 180;
    const lx = cx + r * 0.62 * Math.cos(midA);
    const ly = cy + r * 0.62 * Math.sin(midA);
    angleDeg += s.deg;
    return `
        <path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${s.col}" stroke="#ffffff" stroke-width="2" />
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#ffffff">${s.deg}&#176;</text>
      `;
  }).join("");
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Lingkaran Alokasi Belajar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${theme.primary}">DIAGRAM LINGKARAN: DISTRIBUSI WAKTU BELAJAR MINGGUAN (360&#176;)</text>
      ${paths}
      <rect x="275" y="44" width="340" height="152" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1" />
      <text x="292" y="64" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${theme.primary}">KETERANGAN SEKTOR (SUDUT PUSAT = % &#215; 360&#176;):</text>
      ${slices.map((s, idx) => {
    const ly = 86 + idx * 23;
    return `
            <rect x="292" y="${ly - 10}" width="13" height="13" rx="3" fill="${s.col}" />
            <text x="313" y="${ly}" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">${s.label} \u2014 Sudut ${s.deg}&#176;</text>
          `;
  }).join("")}
    </svg>`;
}
function buildParallelTransversalSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Garis Sejajar Dipotong Garis Transversal">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">HUBUNGAN SUDUT: GARIS SEJAJAR k // l DIPOTONG TRANSVERSAL t</text>
      <!-- Parallel lines k & l -->
      <line x1="48" y1="80" x2="400" y2="80" stroke="#1e293b" stroke-width="2.6" />
      <line x1="48" y1="152" x2="400" y2="152" stroke="#1e293b" stroke-width="2.6" />
      <text x="32" y="84" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">k</text>
      <text x="32" y="156" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">l</text>
      <!-- Parallel arrows >> -->
      <polyline points="82,74 90,80 82,86" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="90,74 98,80 90,86" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="82,146 90,152 82,158" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="90,146 98,152 90,158" fill="none" stroke="${pCol}" stroke-width="2" />
      <!-- Transversal line t -->
      <line x1="295" y1="36" x2="155" y2="196" stroke="${aCol}" stroke-width="2.8" />
      <text x="303" y="46" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">t</text>
      <!-- Angle Highlights -->
      <path d="M 256 80 L 236 80 A 20 20 0 0 1 269 65 Z" fill="${pCol}" fill-opacity="0.24" stroke="${pCol}" stroke-width="1.5" />
      <text x="206" y="68" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">A1 = 125&#176;</text>
      <text x="278" y="68" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">A2 = x&#176;</text>
      <text x="270" y="100" font-family="Arial, sans-serif" font-size="11" fill="#334155">A4 = y&#176;</text>
      <path d="M 193 152 L 173 152 A 20 20 0 0 1 206 137 Z" fill="${pCol}" fill-opacity="0.24" stroke="${pCol}" stroke-width="1.5" />
      <text x="142" y="140" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">B1</text>
      <text x="218" y="140" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">B2 = z&#176;</text>
      <text x="212" y="172" font-family="Arial, sans-serif" font-size="11" fill="#334155">B4</text>
      <!-- Right Concept Box -->
      <rect x="422" y="48" width="200" height="142" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="436" y="70" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">SIFAT PASANGAN SUDUT:</text>
      <text x="436" y="92" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Berpelurus: A1 + A2 = 180&#176;</text>
      <text x="436" y="114" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Sehadap: &#8736;B1 = &#8736;A1</text>
      <text x="436" y="136" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Berseberangan: &#8736;B1 = &#8736;A4</text>
      <text x="436" y="158" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Bertolak Belakang: &#8736;A1 = &#8736;A4</text>
      <text x="436" y="179" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="${aCol}">Hitung nilai x, y, dan z!</text>
    </svg>`;
}
function buildComplementarySupplementarySvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sudut Berpenyiku dan Berpelurus">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <!-- Left: Berpenyiku 90 -->
      <rect x="18" y="20" width="290" height="176" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.2" />
      <text x="34" y="42" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">1) SUDUT BERPENYIKU (90&#176;)</text>
      <line x1="68" y1="62" x2="68" y2="168" stroke="#1e293b" stroke-width="2.5" />
      <line x1="68" y1="168" x2="210" y2="168" stroke="#1e293b" stroke-width="2.5" />
      <rect x="68" y="152" width="16" height="16" fill="none" stroke="${pCol}" stroke-width="1.8" />
      <line x1="68" y1="168" x2="188" y2="90" stroke="${aCol}" stroke-width="2.5" />
      <text x="95" y="114" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">3x&#176;</text>
      <text x="148" y="156" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">2x&#176;</text>
      <text x="34" y="188" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">Persamaan: 3x + 2x = 90&#176;</text>

      <!-- Right: Berpelurus 180 -->
      <rect x="330" y="20" width="290" height="176" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" stroke-width="1.2" />
      <text x="346" y="42" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">2) SUDUT BERPELURUS (180&#176;)</text>
      <line x1="358" y1="156" x2="592" y2="156" stroke="#1e293b" stroke-width="2.5" />
      <line x1="475" y1="156" x2="545" y2="76" stroke="${pCol}" stroke-width="2.5" />
      <path d="M 442 156 A 33 33 0 0 1 497 131" fill="none" stroke="${pCol}" stroke-width="1.8" />
      <path d="M 497 131 A 33 33 0 0 1 508 156" fill="none" stroke="${aCol}" stroke-width="1.8" />
      <text x="394" y="122" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">(2a + 10)&#176;</text>
      <text x="518" y="138" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">70&#176;</text>
      <text x="346" y="188" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">Persamaan: (2a + 10) + 70 = 180&#176;</text>
    </svg>`;
}
function buildAlgebraTilesSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ubin Aljabar Penjumlahan Bentuk Aljabar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">UBIN ALJABAR: PENJUMLAHAN SUKU SEJENIS (2x + 3) + (x + 2) = 3x + 5</text>

      <!-- Group 1: 2x + 3 -->
      <rect x="20" y="44" width="185" height="145" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <text x="112" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">Bentuk A: 2x + 3</text>
      <rect x="36" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="50" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="70" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="84" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="114" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="127" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="146" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="159" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="114" y="118" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="127" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>

      <text x="220" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#334155">+</text>

      <!-- Group 2: x + 2 -->
      <rect x="236" y="44" width="128" height="145" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" />
      <text x="300" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">Bentuk B: x + 2</text>
      <rect x="252" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="266" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="294" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="307" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="294" y="118" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="307" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>

      <text x="380" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#334155">=</text>

      <!-- Result: 3x + 5 -->
      <rect x="396" y="44" width="224" height="145" rx="8" fill="#ffffff" stroke="${pCol}" stroke-width="2" />
      <text x="508" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">Gabungan Sejenis: 3x + 5</text>
      <rect x="412" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="425" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="442" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="455" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="472" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="485" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="514" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="526" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="543" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="555" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="572" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="584" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="514" y="115" width="24" height="24" rx="3" fill="${aCol}" /><text x="526" y="131" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="543" y="115" width="24" height="24" rx="3" fill="${aCol}" /><text x="555" y="131" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
    </svg>`;
}
function buildAlgebraDistributiveSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Model Luas Sifat Distributif Aljabar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">MODEL LUAS SIFAT DISTRIBUTIF:  3(x + 4) = 3x + 12</text>

      <!-- Left: Area rectangle -->
      <text x="52" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">3</text>
      <text x="150" y="60" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">x</text>
      <text x="266" y="60" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${aCol}">+ 4</text>
      <rect x="74" y="70" width="152" height="104" fill="${theme.softTint}" stroke="${pCol}" stroke-width="2" />
      <rect x="226" y="70" width="84" height="104" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="2" />
      <text x="150" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${pCol}">3x</text>
      <text x="268" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${aCol}">+ 12</text>

      <!-- Right: Anatomy Card -->
      <rect x="340" y="54" width="276" height="134" rx="8" fill="#f8fafc" stroke="${theme.border}" stroke-width="1.5" />
      <text x="358" y="78" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">ANATOMI UNSUR BENTUK ALJABAR:</text>
      <text x="358" y="102" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${pCol}">Koefisien (3)</tspan>: bilangan pengali variabel</text>
      <text x="358" y="124" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${pCol}">Variabel (x)</tspan>: huruf pengganti nilai tak tentu</text>
      <text x="358" y="146" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${aCol}">Konstanta (12)</tspan>: suku tetap tanpa variabel</text>
      <text x="358" y="170" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">Gabungan: Suku Sejenis disederhanakan</text>
    </svg>`;
}
function buildIntegerThermometerSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const nums = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  const nx = (n) => 222 + (n + 6) * 31;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Termometer Suhu dan Garis Bilangan Bulat">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">FENOMENA KONTEKSTUAL BILANGAN BULAT: SUHU &amp; GARIS BILANGAN</text>

      <!-- Left: Vertical Thermometer -->
      <rect x="20" y="42" width="160" height="156" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <rect x="48" y="54" width="16" height="114" rx="8" fill="#ffffff" stroke="#334155" stroke-width="1.6" />
      <circle cx="56" cy="176" r="12" fill="${aCol}" />
      <rect x="52" y="108" width="8" height="62" fill="${aCol}" />
      <text x="76" y="68" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="${pCol}">+18&#176;C (Makassar)</text>
      <line x1="66" y1="114" x2="74" y2="114" stroke="#334155" stroke-width="1.5" />
      <text x="78" y="118" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">0&#176;C (Titik Beku)</text>
      <text x="76" y="160" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#dc2626">-12&#176;C (Pendingin)</text>

      <!-- Right: Number Line Jump -3 + 7 = +4 -->
      <rect x="196" y="42" width="424" height="156" rx="8" fill="#ffffff" stroke="${theme.border}" />
      <text x="214" y="64" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">Lompatan Operasi Garis Bilangan:  (-3) + 7 = +4</text>
      <line x1="210" y1="138" x2="608" y2="138" stroke="#334155" stroke-width="2.2" />
      ${nums.map(
    (n) => `
          <line x1="${nx(n)}" y1="132" x2="${nx(n)}" y2="144" stroke="#334155" stroke-width="1.4" />
          <text x="${nx(n)}" y="160" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="${n === -3 || n === 4 ? "bold" : "normal"}" fill="${n < 0 ? "#dc2626" : n === 4 ? pCol : "#1e293b"}">${n}</text>
        `
  ).join("")}
      <path d="M ${nx(-3)} 130 Q ${(nx(-3) + nx(4)) / 2} 72 ${nx(4)} 130" fill="none" stroke="${aCol}" stroke-width="2.5" stroke-dasharray="5 3" />
      <circle cx="${nx(-3)}" cy="138" r="5" fill="#dc2626" />
      <circle cx="${nx(4)}" cy="138" r="5.5" fill="${pCol}" />
      <rect x="${(nx(-3) + nx(4)) / 2 - 44}" y="76" width="88" height="22" rx="4" fill="${theme.softAccentTint}" stroke="${aCol}" />
      <text x="${(nx(-3) + nx(4)) / 2}" y="91" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">+7 Langkah Kanan</text>
      <text x="214" y="184" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Selisih suhu Makassar (+18&#176;C) &amp; Pendingin (-12&#176;C) = 18 - (-12) = 30&#176;C</text>
    </svg>`;
}
function buildFractionBarsSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const bars = [
    { label: "1 Utuh (100%)", filled: 1, denom: 1, col: theme.dark, eq: "= 1,00" },
    { label: "1 / 2 Bagian", filled: 1, denom: 2, col: pCol, eq: "= 0,50 (50%)" },
    { label: "3 / 4 Bagian", filled: 3, denom: 4, col: aCol, eq: "= 0,75 (75%)" },
    { label: "2 / 5 Bagian", filled: 2, denom: 5, col: "#0284c7", eq: "= 0,40 (40%)" }
  ];
  const barX = 148;
  const barW = 340;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Model Batang Pecahan Desimal dan Persen">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">EKUIVALENSI BILANGAN RASIONAL: PECAHAN, DESIMAL &amp; PERSEN</text>
      ${bars.map((b, rIdx) => {
    const y = 44 + rIdx * 40;
    const segW = barW / b.denom;
    const cells = Array.from({ length: b.denom }, (_, sIdx) => {
      const isFill = sIdx < b.filled;
      return `<rect x="${barX + sIdx * segW}" y="${y}" width="${segW}" height="26" fill="${isFill ? b.col : "#f1f5f9"}" stroke="#ffffff" stroke-width="1.5" />`;
    }).join("");
    return `
            <text x="20" y="${y + 17}" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#1e293b">${b.label}</text>
            ${cells}
            <rect x="${barX}" y="${y}" width="${barW}" height="26" fill="none" stroke="#334155" stroke-width="1.2" />
            <text x="${barX + barW + 12}" y="${y + 17}" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${b.col}">${b.eq}</text>
          `;
  }).join("")}
    </svg>`;
}
function buildFactorTreeSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pohon Faktor KPK dan FPB">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">POHON FAKTOR PRIMA: MENENTUKAN FPB &amp; KPK (36 DAN 48)</text>
      <!-- Tree 36 -->
      <rect x="18" y="38" width="286" height="162" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <line x1="150" y1="62" x2="100" y2="96" stroke="#334155" stroke-width="1.8" />
      <line x1="150" y1="62" x2="200" y2="96" stroke="#334155" stroke-width="1.8" />
      <line x1="200" y1="96" x2="155" y2="132" stroke="#334155" stroke-width="1.8" />
      <line x1="200" y1="96" x2="245" y2="132" stroke="#334155" stroke-width="1.8" />
      <line x1="245" y1="132" x2="215" y2="164" stroke="#334155" stroke-width="1.8" />
      <line x1="245" y1="132" x2="275" y2="164" stroke="#334155" stroke-width="1.8" />
      <circle cx="150" cy="58" r="14" fill="#ffffff" stroke="#334155" stroke-width="1.8" /><text x="150" y="62" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#0f172a">36</text>
      <circle cx="100" cy="96" r="13" fill="${pCol}" /><text x="100" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">2</text>
      <circle cx="200" cy="96" r="13" fill="#ffffff" stroke="#334155" stroke-width="1.5" /><text x="200" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">18</text>
      <circle cx="155" cy="132" r="13" fill="${pCol}" /><text x="155" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">2</text>
      <circle cx="245" cy="132" r="13" fill="#ffffff" stroke="#334155" stroke-width="1.5" /><text x="245" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">9</text>
      <circle cx="215" cy="164" r="13" fill="${aCol}" /><text x="215" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">3</text>
      <circle cx="275" cy="164" r="13" fill="${aCol}" /><text x="275" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">3</text>
      <text x="160" y="191" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">36 = 2&#178; &#215; 3&#178;</text>

      <!-- Tree 48 + Comparison Card -->
      <rect x="320" y="38" width="300" height="162" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" />
      <text x="470" y="62" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">FAKTORISASI PRIMA 48 &amp; HASIL</text>
      <text x="340" y="90" font-family="Arial, sans-serif" font-size="11.5" fill="#1e293b">&bull; 48 = 2 &#215; 24 = 2 &#215; 2 &#215; 12 = 2&#8308; &#215; 3</text>
      <text x="340" y="118" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">&bull; FPB(36, 48) = 2&#178; &#215; 3 = 12</text>
      <text x="340" y="144" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">&bull; KPK(36, 48) = 2&#8308; &#215; 3&#178; = 144</text>
      <text x="340" y="176" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Lingkaran berwarna menunjukkan faktor prima.</text>
    </svg>`;
}
function buildFinanceFlowSvg(theme) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Infografis Alur Saldo dan Diskon Bilangan">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">APLIKASI BILANGAN RASIONAL: ANGGARAN KEGIATAN &amp; POTONGAN DISKON</text>

      <rect x="24" y="54" width="170" height="118" rx="8" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="109" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${pCol}">DANA KAS MASUK</text>
      <text x="109" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#0f172a">+Rp450.000</text>
      <text x="109" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Iuran 30 siswa @ Rp15.000</text>

      <text x="210" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="${aCol}">&minus;</text>

      <rect x="226" y="54" width="184" height="118" rx="8" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="1.8" />
      <text x="318" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">BELANJA (-15% DISKON)</text>
      <text x="318" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#0f172a">Rp300.000 &#8594; Rp255.000</text>
      <text x="318" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Hemat potongan: Rp45.000</text>

      <text x="426" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#334155">=</text>

      <rect x="442" y="54" width="174" height="118" rx="8" fill="${pCol}" />
      <text x="529" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">SALDO AKHIR KAS</text>
      <text x="529" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#fde68a">Rp195.000</text>
      <text x="529" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#e2e8f0">43,3% dana cadangan</text>
    </svg>`;
}
function buildScienceProcessSvg(theme, topik) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const stages = [
    { no: "1", title: "Observasi", sub: "Amati gejala" },
    { no: "2", title: "Hipotesis", sub: "Dugaan awal" },
    { no: "3", title: "Eksperimen", sub: "Ukur variabel" },
    { no: "4", title: "Analisis", sub: "Olahan data" },
    { no: "5", title: "Presentasi", sub: "Public Speaking" }
  ];
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Alur Investigasi Ilmiah">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">ALUR INVESTIGASI ILMIAH: ${escapeHtml(topik.slice(0, 48).toUpperCase())}</text>
      ${stages.map((st, idx) => {
    const sx = 20 + idx * 122;
    const col = idx % 2 === 0 ? pCol : aCol;
    return `
            <rect x="${sx}" y="58" width="108" height="96" rx="8" fill="${idx % 2 === 0 ? theme.softTint : theme.softAccentTint}" stroke="${col}" stroke-width="1.6" />
            <circle cx="${sx + 54}" cy="80" r="13" fill="${col}" />
            <text x="${sx + 54}" y="84" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">${st.no}</text>
            <text x="${sx + 54}" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">${st.title}</text>
            <text x="${sx + 54}" y="134" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#475569">${st.sub}</text>
            ${idx < stages.length - 1 ? `<polygon points="${sx + 111},100 ${sx + 120},106 ${sx + 111},112" fill="${pCol}" />` : ""}
          `;
  }).join("")}
      <text x="20" y="182" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Catat seluruh variabel bebas, variabel terikat, dan hasil pengukuran pada tabel investigasi.</text>
    </svg>`;
}
function buildFlowchartSvg(theme, topik) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Alir Logika Algoritma">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">FLOWCHART LOGIKA ALGORITMA: ${escapeHtml(topik.slice(0, 44).toUpperCase())}</text>
      <rect x="24" y="76" width="90" height="44" rx="22" fill="${pCol}" /><text x="69" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">Mulai</text>
      <line x1="114" y1="98" x2="144" y2="98" stroke="#334155" stroke-width="2" />
      <polygon points="154,76 254,76 240,120 140,120" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="197" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#0f172a">Input Data</text>
      <line x1="248" y1="98" x2="278" y2="98" stroke="#334155" stroke-width="2" />
      <polygon points="334,58 394,98 334,138 274,98" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="2" />
      <text x="334" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">Cek Syarat?</text>
      <line x1="394" y1="98" x2="430" y2="98" stroke="#334155" stroke-width="2" />
      <rect x="430" y="76" width="100" height="44" rx="5" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="480" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#0f172a">Proses Solusi</text>
      <line x1="530" y1="98" x2="554" y2="98" stroke="#334155" stroke-width="2" />
      <rect x="554" y="76" width="66" height="44" rx="22" fill="${theme.dark}" /><text x="587" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">Selesai</text>
      <text x="20" y="176" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Lacak alur dekomposisi masalah dari input hingga output sebelum mempresentasikan solusi.</text>
    </svg>`;
}
function buildConceptMapSvg(theme, topik) {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const boxes = [
    { title: "1. Fenomena", desc: "Amati fakta nyata" },
    { title: "2. Gagasan Pokok", desc: "Identifikasi konsep" },
    { title: "3. Analisis Bukti", desc: "Data & penalaran" },
    { title: "4. Public Speaking", desc: "Klaim + Hikmah" }
  ];
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Peta Konsep Analisis dan Komunikasi">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">PETA KONSEP PENALARAN: ${escapeHtml(topik.slice(0, 50).toUpperCase())}</text>
      ${boxes.map((bx, i) => {
    const x = 22 + i * 154;
    const col = i % 2 === 0 ? pCol : aCol;
    return `
            <rect x="${x}" y="58" width="136" height="90" rx="8" fill="${i % 2 === 0 ? theme.softTint : theme.softAccentTint}" stroke="${col}" stroke-width="1.8" />
            <text x="${x + 68}" y="94" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${col}">${bx.title}</text>
            <text x="${x + 68}" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">${bx.desc}</text>
            ${i < 3 ? `<line x1="${x + 136}" y1="103" x2="${x + 154}" y2="103" stroke="${pCol}" stroke-width="2.2" />` : ""}
          `;
  }).join("")}
      <text x="20" y="180" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Hubungkan setiap ide utama dengan bukti pendukung sebelum tampil presentasi lisan.</text>
    </svg>`;
}
function buildLkpdTopicContentPack(topik, mapel, subFokus, p, theme) {
  const text = `${topik} ${mapel}`.toLowerCase();
  if (/plsv|ptlsv|persamaan\s+linear|pertidaksamaan/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Model Neraca Kesetimbangan PLSV (2x + 3 = 11)`,
        figureCaption: "Amati prinsip kesetimbangan kedua lengan neraca sebelum mengoperasikan kedua ruas persamaan.",
        svgHtml: buildPlsvBalanceSvg(theme),
        stimulusStory: `Sebuah laboratorium IPA Sekolah Islam Athirah menimbang dua kotak identik bermassa x kg bersama tiga anak timbangan 1 kg pada piringan kiri neraca. Piringan kanan menahan beban 11 kg sehingga lengan neraca sejajar sempurna.`,
        memahamiQuestions: [
          "Berdasarkan Gambar neraca di atas, mengapa mengurangi beban 3 kg di kiri mewajibkan pengurangan 3 kg pula di kanan?",
          `Tuliskan model Persamaan Linear Satu Variabel (PLSV) dan tentukan nilai x yang memenuhi sesuai konteks (${subFokus})!`
        ],
        aplikasiPrompt: "Selesaikan ketiga masalah PLSV kontekstual di bawah ini menggunakan langkah ekuivalen (menambah/mengurang/membagi kedua ruas) pada tabel kerja kelompok:",
        aplikasiTableHeaders: ["Situasi Kontekstual", "Model Matematika (PLSV)", "Langkah Ekuivalen & Nilai Variabel"],
        aplikasiStarterRows: [
          ["Contoh: 2x + 3 = 11", "2x + 3 - 3 = 11 - 3 => 2x = 8", "x = 4 kg (terverifikasi: 2(4)+3 = 11)"],
          ["3 buku + Rp6.000 = Rp42.000", "...........................................................", "..........................................................."],
          ["Keliling persegi panjang p = (x+5), l = 6 adalah 34 cm", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Tentukan penyelesaian persamaan 5(x - 2) = 3x + 8 beserta pembuktian substitusi balik ke ruas kiri dan kanan!",
          "Keliling sebuah taman berbentuk segitiga sama sisi adalah 45 m. Jika panjang sisinya (2a + 3) m, hitung nilai a dan panjang sisi sebenarnya!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Garis Bilangan Himpunan Penyelesaian PtLSV`,
      figureCaption: "Perhatikan perbedaan penggunaan bulatan kosong (>) dan bulatan penuh (<=) pada garis bilangan real.",
      svgHtml: buildPtlsvNumberLineSvg(theme),
      stimulusStory: `Panitia lomba sekolah menetapkan syarat tinggi minimal tim Paskibra adalah lebih dari 155 cm (t > 155), sedangkan batas maksimal berat tas kabin pesawat adalah tidak lebih dari 7 kg (b <= 7).`,
      memahamiQuestions: [
        "Berdasarkan Gambar garis bilangan di atas, apa perbedaan makna bulatan kosong di angka 2 dengan bulatan penuh di angka 5?",
        "Mengapa tanda pertidaksamaan wajib dibalik arahnya apabila kedua ruas dikalikan atau dibagi dengan bilangan negatif?"
      ],
      aplikasiPrompt: "Ubah masalah pertidaksamaan berikut ke dalam model PtLSV, tentukan penyelesaiannya, lalu gambarkan himpunan penyelesaiannya:",
      aplikasiTableHeaders: ["Kasus Pertidaksamaan", "Model PtLSV & Operasi", "Himpunan Penyelesaian (x bulat)"],
      aplikasiStarterRows: [
        ["Contoh: 2x - 1 > 3", "2x > 4 => x > 2", "{3, 4, 5, 6, ...}"],
        ["3x + 4 <= 19", "...........................................................", "..........................................................."],
        ["-2x + 5 < 11 (ingat aturan bagi negatif!)", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Selesaikan pertidaksamaan 4x - 7 <= 2x + 9 untuk x bilangan bulat positif, lalu sajikan dalam notasi himpunan!",
        "Untuk lulus seleksi Public Speaking, nilai rata-rata dari 3 kali tampil minimal 80. Jika nilai dua kali pertama adalah 76 dan 81, berapa nilai minimum pada penampilan ketiga?"
      ]
    };
  }
  if (/perbandingan|rasio|skala|senilai|berbalik/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Grafik Garis Lurus Perbandingan Senilai (Jarak vs BBM)`,
        figureCaption: "Semakin bertambah liter BBM, jarak tempuh meningkat dengan rasio tetap k = y/x.",
        svgHtml: buildLinearRatioSvg(theme),
        stimulusStory: `Bus sekolah melakukan perjalanan edukasi antar-kota. Pencatatan konsumsi bahan bakar menunjukkan 2 liter BBM cukup untuk menempuh 30 km, dan 4 liter cukup untuk 60 km pada kecepatan stabil.`,
        memahamiQuestions: [
          "Amati grafik perbandingan senilai di atas: mengapa grafik selalu melewati titik asal (0, 0) dan membentuk garis lurus?",
          "Jika bus harus menempuh jarak 135 km menuju lokasi kunjungan belajar, prediksikan berapa liter BBM minimal yang dibutuhkan!"
        ],
        aplikasiPrompt: "Lengkapi tabel investigasi rasio senilai dan skala peta bersama kelompokmu:",
        aplikasiTableHeaders: ["Kasus Perbandingan Senilai", "Nilai Konstanta k = y/x", "Hasil Perhitungan & Satuan"],
        aplikasiStarterRows: [
          ["Contoh: 2 L = 30 km, cari jarak untuk 5 L", "k = 30 / 2 = 15 km/L", "5 x 15 = 75 km"],
          ["Harga 6 paket buku tulis Rp108.000, cari harga 15 paket", "...........................................................", "..........................................................."],
          ["Skala peta 1 : 250.000, jarak di peta 6 cm -> jarak asli (km)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Sebuah denah aula sekolah digambar dengan skala 1 : 200. Jika panjang dan lebar aula pada denah berturut-turut 12 cm dan 8 cm, hitung luas sebenarnya aula tersebut dalam m\xB2!",
          "Untuk membuat 15 porsi kue dibutuhkan 600 gram tepung. Jika panitia bazar ingin membuat 40 porsi, berapa kg tepung yang perlu disiapkan?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Kurva Hiperbola Perbandingan Berbalik Nilai (Pekerja vs Hari)`,
      figureCaption: "Saat jumlah pekerja bertambah, waktu penyelesaian menurun sedemikian rupa sehingga hasil kali x * y tetap.",
      svgHtml: buildInverseRatioSvg(theme),
      stimulusStory: `Proyek renovasi taman literasi sekolah dapat diselesaikan oleh 4 pekerja dalam 6 hari. Kepala sekolah ingin pekerjaan rampung dalam 3 hari sebelum acara kunjungan tamu.`,
      memahamiQuestions: [
        "Bandingkan bentuk kurva pada Gambar dengan grafik senilai: mengapa hasil kali (jumlah pekerja x hari) selalu konstan?",
        "Jika 4 pekerja selesai dalam 6 hari, berapa tambahan pekerja yang diperlukan agar taman selesai dalam 3 hari?"
      ],
      aplikasiPrompt: "Selesaikan permasalahan perbandingan berbalik nilai pada tabel penyelidikan berikut:",
      aplikasiTableHeaders: ["Konteks Masalah Berbalik Nilai", "Persamaan Hasil Kali x1*y1 = x2*y2", "Simpulan Solusi"],
      aplikasiStarterRows: [
        ["Contoh: 4 pekerja = 6 hari -> target 3 hari", "4 x 6 = n x 3 => 24 = 3n", "Butuh 8 pekerja (+4 orang)"],
        ["Kecepatan 60 km/jam tiba 4 jam -> kecepatan 80 km/jam", "...........................................................", "..........................................................."],
        ["Persediaan pakan 24 ekor cukup 15 hari -> dijual 6 ekor", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Sebuah tim IT sekolah merencanakan pembuatan modul digital selesai dalam 18 hari oleh 6 anggota. Setelah bekerja 6 hari, 2 anggota harus ikut lomba. Berapa hari sisa waktu pekerjaan itu akan selesai?",
        "Jelaskan ciri konkret situasi sehari-hari yang termasuk perbandingan senilai versus perbandingan berbalik nilai beserta masing-masing 1 contoh nyatanya!"
      ]
    };
  }
  if (/penyajian\s+data|statistika|diagram|peluang|frekuensi|\bdata\b/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Diagram Batang Minat Ekstrakurikuler Kelas VII (N = 96)`,
        figureCaption: "Data kategorik hasil angket siswa Kelas VII untuk perencanaan program ekstrakurikuler.",
        svgHtml: buildBarChartSvg(theme),
        stimulusStory: `OSIS mendata minat ekstrakurikuler dari 96 siswa Kelas VII guna menentukan jumlah pembina dan alokasi ruang latihan setiap pekan.`,
        memahamiQuestions: [
          "Berdasarkan diagram batang di atas, ekstrakurikuler apa yang paling banyak diminati dan berapa selisihnya dengan peminat paling sedikit?",
          "Mengapa diagram batang memerlukan jarak antar-batang dan skala sumbu vertikal yang konsisten mulai dari angka nol?"
        ],
        aplikasiPrompt: "Olah data diagram batang OSIS di atas ke dalam tabel distribusi frekuensi & persentase bersama kelompokmu:",
        aplikasiTableHeaders: ["Nama Ekstrakurikuler", "Frekuensi (f)", "Persentase (% = f/96 x 100%)"],
        aplikasiStarterRows: [
          ["Contoh: Public Speaking", "27 siswa", "(27 / 96) x 100% = 28,1%"],
          ["Futsal", "...........................................................", "..........................................................."],
          ["Pramuka & Robotik (gabungan)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Tentukan kapan penyajian data lebih tepat memakai diagram batang, diagram garis, atau diagram lingkaran beserta alasan ilmiahnya!",
          "Jika sekolah membuka kuota baru untuk ekstrakurikuler berpeminat di atas rata-rata kelas, tentukan rata-rata frekuensi peminat di atas lalu sebutkan ekskul mana yang lolos syarat!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Diagram Lingkaran Alokasi Waktu Belajar Mingguan (360\xB0)`,
      figureCaption: "Besar sudut pusat setiap juring sebanding dengan persentase masing-masing aktivitas belajar.",
      svgHtml: buildPieChartSvg(theme),
      stimulusStory: `Seorang siswa teladan merancang jadwal belajar mandiri 20 jam per pekan di luar jam sekolah, terbagi untuk Matematika, IPA, Bahasa, Public Speaking, serta Seni & Olahraga.`,
      memahamiQuestions: [
        "Bagaimana cara membuktikan bahwa sudut pusat juring Public Speaking sebesar 54\xB0 setara dengan 15% dari total lingkaran 360\xB0?",
        "Jika total waktu belajar mandiri adalah 20 jam per minggu, hitung berapa jam yang dialokasikan khusus untuk Matematika dan Sains!"
      ],
      aplikasiPrompt: "Lakukan konversi data survei hobi siswa berikut ke derajat sudut pusat diagram lingkaran pada tabel kerja:",
      aplikasiTableHeaders: ["Kategori Data", "Jumlah Responden (dari 40)", "Sudut Pusat Diagram Lingkaran"],
      aplikasiStarterRows: [
        ["Contoh: Membaca", "12 siswa (30%)", "(12 / 40) x 360\xB0 = 108\xB0"],
        ["Olahraga", "16 siswa", "..........................................................."],
        ["Desain & Coding", "8 siswa", "..........................................................."]
      ],
      latihanMandiri: [
        "Dari 120 data nilai ulangan harian, 25% mendapat nilai sangat baik (A), 90\xB0 pada diagram lingkaran mendapat nilai baik (B), dan sisanya cukup (C). Hitung banyak siswa pada masing-masing kategori!",
        "Jelaskan potensi bias atau kesalahan baca yang sering muncul pada infografis data di media sosial apabila sumbu atau total persentasenya tidak diperiksa!"
      ]
    };
  }
  if (/garis|sudut|geometri|segitiga|segiempat|lingkaran|pythagoras/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Dua Garis Sejajar k // l Dipotong Garis Transversal t`,
        figureCaption: "Gunakan hubungan sehadap, bertolak belakang, dan berpelurus untuk menemukan besar sudut x, y, dan z.",
        svgHtml: buildParallelTransversalSvg(theme),
        stimulusStory: `Seorang arsitek mendesain rangka tangga sekolah dengan dua palang horizontal sejajar (k // l) yang ditopang satu batang penguat miring (transversal t) dengan sudut kemiringan utama A1 = 125\xB0.`,
        memahamiQuestions: [
          "Berdasarkan Gambar di atas, sebutkan sudut mana saja di titik potong B yang memiliki besar sudut tepat 125\xB0 dan jelaskan nama sifat hubungannya!",
          "Jika A1 dan A2 membentuk garis lurus k, hitung besar sudut x\xB0, y\xB0, dan z\xB0!"
        ],
        aplikasiPrompt: "Identifikasi pasangan sudut dan hitung nilai variabelnya pada tabel investigasi geometri berikut:",
        aplikasiTableHeaders: ["Pasangan Sudut pada Gambar", "Jenis Hubungan Sudut", "Besar Sudut & Alasan Matematis"],
        aplikasiStarterRows: [
          ["Contoh: \u2220A1 dan \u2220B1", "Sudut Sehadap (sama besar)", "\u2220B1 = 125\xB0 karena k // l"],
          ["\u2220A1 dan \u2220A2 (x\xB0)", "...........................................................", "..........................................................."],
          ["\u2220A4 (y\xB0) dan \u2220B2 (z\xB0)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Dua garis sejajar dipotong transversal membentuk dua sudut dalam sepihak sebesar (3x + 15)\xB0 dan (2x + 25)\xB0. Hitung nilai x dan besar masing-masing sudut!",
          "Mengapa tukang bangunan selalu memeriksa kesamaan sudut sehadap saat memasang anak tangga dan kusen jendela?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Hubungan Sudut Berpenyiku (90\xB0) dan Berpelurus (180\xB0)`,
      figureCaption: "Bentuk persamaan dari jumlah sudut siku-siku (90\xB0) atau sudut lurus (180\xB0) untuk mencari variabel.",
      svgHtml: buildComplementarySupplementarySvg(theme),
      stimulusStory: `Dalam seni kaligrafi dan arsitektur masjid Sekolah Islam Athirah, pembagian sudut penyiku 90\xB0 dan sudut pelurus 180\xB0 menjadi dasar simetri ornamen.`,
      memahamiQuestions: [
        "Berdasarkan Gambar 1 (Berpenyiku), bagaimana langkah menentukan nilai x dari 3x\xB0 + 2x\xB0 = 90\xB0 dan besar sudut masing-masing?",
        "Pada Gambar 2 (Berpelurus), tentukan nilai a apabila sudut pelurus dari 70\xB0 dinyatakan sebagai (2a + 10)\xB0!"
      ],
      aplikasiPrompt: "Pecahkan soal gabungan sudut berpenyiku dan berpelurus bersama kelompokmu pada tabel analisis:",
      aplikasiTableHeaders: ["Jenis Masalah Sudut", "Persamaan yang Dibentuk", "Nilai Variabel & Besar Sudut"],
      aplikasiStarterRows: [
        ["Contoh: Penyiku (3x)\xB0 & (2x)\xB0", "3x + 2x = 90 => 5x = 90", "x = 18; Sudut = 54\xB0 & 36\xB0"],
        ["Pelurus (2a + 10)\xB0 & 70\xB0", "...........................................................", "..........................................................."],
        ["Perbandingan sudut & penyikunya 2 : 3", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Besar pelurus suatu sudut sama dengan 4 kali besar penyikunya. Tentukan besar sudut tersebut!",
        "Hitung besar sudut terkecil yang dibentuk oleh jarum panjang dan jarum pendek jam dinding pada pukul 03.20!"
      ]
    };
  }
  if (/aljabar|bentuk\s+aljabar|variabel|koefisien/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Ubin Aljabar (Algebra Tiles): (2x + 3) + (x + 2) = 3x + 5`,
        figureCaption: "Ubin persegi panjang mewakili variabel x dan persegi kecil mewakili konstanta satuan 1.",
        svgHtml: buildAlgebraTilesSvg(theme),
        stimulusStory: `Sebuah koperasi siswa mengemas alat tulis dalam kotak berisi x buah pensil ditambah pensil eceran. Kelompok pertama membawa 2 kotak dan 3 pensil (2x + 3), sedangkan kelompok kedua membawa 1 kotak dan 2 pensil (x + 2).`,
        memahamiQuestions: [
          "Berdasarkan ilustrasi Ubin Aljabar di atas, mengapa ubin x hanya dapat digabungkan dengan ubin x, dan tidak boleh dijumlahkan menjadi 8x?",
          "Sebutkan suku-suku sejenis dan suku tidak sejenis dari bentuk aljabar 5x + 3y - 2x + 7 - y!"
        ],
        aplikasiPrompt: "Sederhanakan operasi penjumlahan dan pengurangan bentuk aljabar pada tabel investigasi kelompok:",
        aplikasiTableHeaders: ["Operasi Bentuk Aljabar", "Kelompokkan Suku Sejenis", "Bentuk Paling Sederhana"],
        aplikasiStarterRows: [
          ["Contoh: (2x + 3) + (x + 2)", "(2x + x) + (3 + 2)", "3x + 5"],
          ["(6a - 4b + 5) + (2a + 7b - 3)", "...........................................................", "..........................................................."],
          ["Kurangkan (3p - 5q) dari (8p + 2q)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Sederhanakan bentuk aljabar 4(2x - 3y) - 3(x - 5y) dan hitung nilainya jika x = 4 dan y = -1!",
          "Sebuah taman berbentuk persegi panjang memiliki panjang (3x + 4) m dan lebar (x + 2) m. Nyatakan keliling taman dalam bentuk aljabar paling sederhana!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Model Luas Distributif & Anatomi Unsur Aljabar 3(x + 4)`,
      figureCaption: "Sifat distributif mengalikan faktor luar terhadap setiap suku di dalam tanda kurung.",
      svgHtml: buildAlgebraDistributiveSvg(theme),
      stimulusStory: `Panitia lomba menyiapkan 3 paket bingkisan identik. Setiap paket berisi 1 voucher belajar bernilai x ribu rupiah dan uang transportasi 4 lembar pecahan sepuluh ribuan (4).`,
      memahamiQuestions: [
        "Pada Gambar model luas di atas, mengapa 3(x + 4) menghasilkan 3x + 12 dan bukan 3x + 4?",
        "Identifikasi koefisien, variabel, konstanta, dan banyak suku dari bentuk aljabar 7m\xB2 - 4mn + 9!"
      ],
      aplikasiPrompt: "Kembangkan dan faktorkan bentuk aljabar berikut memakai model luas / sifat distributif:",
      aplikasiTableHeaders: ["Bentuk Perkalian / Pemfaktoran", "Penjabaran Distributif", "Hasil Akhir"],
      aplikasiStarterRows: [
        ["Contoh: 3(x + 4)", "(3 . x) + (3 . 4)", "3x + 12"],
        ["-2(4y - 7)", "...........................................................", "..........................................................."],
        ["(x + 5)(x + 2)", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Faktorkan bentuk aljabar 12x + 18 menjadi bentuk perkalian a(bx + c) dengan faktor persekutuan terbesar!",
        "Buktikan menggunakan permisalan bilangan apakah (a + b)\xB2 selalu sama dengan a\xB2 + b\xB2!"
      ]
    };
  }
  if (/bilangan|bulat|pecahan|desimal|pangkat|aritmetika/i.test(text)) {
    const variant = (p - 1) % 4 + 1;
    if (variant === 1) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Termometer Suhu & Operasi Garis Bilangan Bulat`,
        figureCaption: "Penjumlahan bilangan positif melompat ke kanan, sedangkan bilangan negatif melompat ke kiri.",
        svgHtml: buildIntegerThermometerSvg(theme),
        stimulusStory: `Ruang penyimpanan vaksin di klinik bersuhu awal -3\xB0C. Saat dilakukan pemeriksaan teknisi, suhu ruangan dinaikkan sebesar 7\xB0C agar mencapai suhu inspeksi aman.`,
        memahamiQuestions: [
          "Berdasarkan Gambar termometer dan garis bilangan di atas, mengapa selisih suhu +18\xB0C dengan -12\xB0C adalah 30\xB0C (bukan 6\xB0C)?",
          "Jelaskan arah langkah operasi pada garis bilangan untuk (-3) + 7 dan bandingkan dengan 2 - (-4)!"
        ],
        aplikasiPrompt: "Pecahkan kasus operasi hitung campuran bilangan bulat berikut pada lembar kerja kelompok:",
        aplikasiTableHeaders: ["Masalah Kontekstual Bilangan Bulat", "Kalimat Matematika", "Hasil & Makna Kontekstual"],
        aplikasiStarterRows: [
          ["Contoh: Suhu -3\xB0C naik 7\xB0C", "(-3) + 7", "+4\xB0C (4 derajat di atas nol)"],
          ["Kapal selam kedalaman -45 m naik 18 m", "...........................................................", "..........................................................."],
          ["Skor kuis: Benar(+4), Salah(-2), Kosong(0). 18 B, 5 S, 2 K", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Hitung hasil operasi campuran: (-24) : 6 + (-5) x (-3) - 12, dengan memperhatikan urutan prioritas operasi!",
          "Pada pukul 06.00 suhu puncak gunung tercatat -4\xB0C. Setiap 2 jam suhu naik 3\xB0C hingga pukul 12.00, lalu turun 2\xB0C per jam sampai malam. Berapa suhu pada pukul 15.00?"
        ]
      };
    }
    if (variant === 2) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Model Batang Ekuivalensi Pecahan, Desimal & Persen`,
        figureCaption: "Bandingkan panjang arsiran batang pecahan untuk membandingkan nilai dan mengonversi ke desimal serta persen.",
        svgHtml: buildFractionBarsSvg(theme),
        stimulusStory: `Empat kelompok siswa menyumbangkan bagian hasil kebun sekolah: kelompok A membawa 1/2 kg, kelompok B 0,75 kg, kelompok C 40% kg, dan kelompok D 5/8 kg.`,
        memahamiQuestions: [
          "Berdasarkan Gambar model batang di atas, bagaimana cara cepat mengubah pecahan berpenyebut 4 atau 5 menjadi bentuk desimal dan persen?",
          "Urutkan nilai sumbangan keempat kelompok siswa di atas dari yang terkecil hingga yang terbesar!"
        ],
        aplikasiPrompt: "Lengkapi konversi antar-representasi bilangan rasional & operasi pecahannya di bawah ini:",
        aplikasiTableHeaders: ["Bentuk Pecahan Biasa / Campuran", "Bentuk Desimal", "Persen (%) & Urutan Nilai"],
        aplikasiStarterRows: [
          ["Contoh: 3 / 4", "0,75", "75% (kedua terbesar vs 1)"],
          ["5 / 8", "...........................................................", "..........................................................."],
          ["2 2/5 + 1,35", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Pak Ahmad memanen 3,6 ton beras. Sebanyak 3/8 bagian dijual ke koperasi, 25% dibagikan kepada warga sekitar, dan sisanya disimpan. Berapa kg beras yang disimpan?",
          "Hitung hasil dari (2 1/3 - 1/2) : 11/12 dalam bentuk pecahan paling sederhana!"
        ]
      };
    }
    if (variant === 3) {
      return {
        figureTitle: `Gambar ${p}.1 \u2014 Pohon Faktor Prima: Menentukan FPB & KPK (36 dan 48)`,
        figureCaption: "FPB mengambil faktor prima sekutu pangkat terkecil; KPK mengambil semua faktor prima pangkat terbesar.",
        svgHtml: buildFactorTreeSvg(theme),
        stimulusStory: `Komunitas literasi sekolah menyiapkan 36 buku fiksi dan 48 buku sains yang akan dikemas menjadi sejumlah parsel sama banyak tanpa sisa bagi siswa berprestasi.`,
        memahamiQuestions: [
          "Berdasarkan Pohon Faktor di atas, mengapa FPB(36, 48) = 12 memakai 2\xB2 x 3 sedangkan KPK = 144 memakai 2\u2074 x 3\xB2?",
          "Berapa paket maksimal yang dapat dibuat dan berapa isi buku fiksi dan sains di setiap paketnya?"
        ],
        aplikasiPrompt: "Selesaikan soal cerita FPB dan KPK secara terstruktur bersama kelompokmu:",
        aplikasiTableHeaders: ["Kasus Kontekstual", "Pilih FPB atau KPK & Faktorisasi Prima", "Jawaban Akhir + Pembuktian"],
        aplikasiStarterRows: [
          ["Contoh: 36 fiksi & 48 sains dibagi rata", "FPB -> 2\xB2 x 3 = 12 paket", "Tiap paket: 3 fiksi + 4 sains"],
          ["Lampu A nyala tiap 12 detik, B tiap 15 detik, C tiap 20 detik", "...........................................................", "..........................................................."],
          ["60 roti, 72 susu, 84 buah dikemas rata maksimal", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Dua bus antar-sekolah berangkat bersama pukul 06.30. Bus pertama tiba kembali tiap 45 menit dan bus kedua tiap 60 menit. Pukul berapa kedua bus berangkat bersama lagi untuk kedua kalinya?",
          "Mengapa angka 1 tidak dimasukkan sebagai bilangan prima dalam pohon faktor?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Infografis Pengelolaan Kas & Diskon Bilangan Rasional`,
      figureCaption: "Gunakan aturan persentase potongan harga (diskon) dan operasi campuran bilangan secara akurat.",
      svgHtml: buildFinanceFlowSvg(theme),
      stimulusStory: `Bendahara kelas mencatat uang kas Rp450.000 digunakan untuk membeli perlengkapan pameran Public Speaking seharga Rp300.000 dengan diskon promo toko sebesar 15%.`,
      memahamiQuestions: [
        "Berdasarkan infografis di atas, bagaimana cara membuktikan bahwa harga setelah diskon 15% dari Rp300.000 sama dengan 0,85 x Rp300.000 = Rp255.000?",
        "Hitung persentase sisa saldo kas Rp195.000 terhadap total uang kas mula-mula!"
      ],
      aplikasiPrompt: "Lakukan simulasi audit anggaran belanja & diskon bertingkat bersama kelompokmu:",
      aplikasiTableHeaders: ["Skenario Transaksi Keuangan", "Langkah Perhitungan Rasional", "Nilai Bersih / Persentase"],
      aplikasiStarterRows: [
        ["Contoh: Rp300.000 diskon 15%", "300.000 x (1 - 0,15) = 255.000", "Bayar Rp255.000 (hemat Rp45.000)"],
        ["Buku Rp120.000 diskon 20% + pajak 10%", "...........................................................", "..........................................................."],
        ["Tabungan Rp800.000 bunga/bagi hasil 6% setahun", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Sebuah toko memberi diskon 20% lalu tambahan diskon 10% dari harga setelah diskon pertama pada barang seharga Rp250.000. Apakah total potongannya sama dengan 30%? Buktikan dengan perhitungan!",
        "Tuliskan 1 masalah finansial harian di lingkungan sekolah/keluarga yang dapat diselesaikan dengan operasi pecahan atau persen!"
      ]
    };
  }
  if (/ipa|sains|biologi|fisika|kimia|zat|energi|ekosistem|sel|kalor/i.test(text)) {
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Alur Metode Ilmiah & Investigasi Eksperimen`,
      figureCaption: "Terapkan langkah observasi, hipotesis, eksperimen terukur, analisis bukti, hingga paparan lisan.",
      svgHtml: buildScienceProcessSvg(theme, topik),
      stimulusStory: `Pengamatan fenomena ${topik} (${subFokus}) menuntut keteraturan pencatatan variabel bebas, variabel terikat, dan bukti pengamatan objektif.`,
      memahamiQuestions: [
        `Berdasarkan diagram Metode Ilmiah di atas, tentukan rumusan masalah dan dugaan awal (hipotesis) untuk topik ${topik}!`,
        "Sebutkan variabel bebas, variabel terikat, serta alat ukur/pengamatan yang dibutuhkan kelompokmu!"
      ],
      aplikasiPrompt: `Lengkapi lembar data hasil pengamatan dan analisis prinsip sains untuk topik ${topik}:`,
      aplikasiTableHeaders: ["Aspek / Variabel Diamati", "Data Pengamatan / Pengukuran", "Penjelasan Konsep Ilmiah"],
      aplikasiStarterRows: [
        ["Contoh: Kondisi Kontrol", "Baseline terukur pada keadaan awal", "Pembanding objektif sebelum perlakuan"],
        ["Perlakuan Uji 1", "...........................................................", "..........................................................."],
        ["Perlakuan Uji 2", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        `Jelaskan mekanisme atau konsep inti ${subFokus} pada materi ${topik} disertai contoh aplikasinya!`,
        "Mengapa kesimpulan ilmiah wajib didasarkan pada data bukti pengamatan dan tidak boleh mengandalkan asumsi semata?"
      ]
    };
  }
  if (/informatika|algoritma|komputer|coding|pemrograman|flowchart|jaringan/i.test(text)) {
    return {
      figureTitle: `Gambar ${p}.1 \u2014 Flowchart Standar Dekomposisi Algoritma`,
      figureCaption: "Simbol terminator (Mulai/Selesai), jajargenjang (Input), belah ketupat (Keputusan), dan persegi panjang (Proses).",
      svgHtml: buildFlowchartSvg(theme, topik),
      stimulusStory: `Dalam memecahkan persoalan komputasional pada topik ${topik} (${subFokus}), langkah kerja harus dipecah secara terurut dan bebas ambiguitas.`,
      memahamiQuestions: [
        `Berdasarkan Flowchart di atas, identifikasi data input, syarat percabangan logika, dan output yang diharapkan pada studi kasus ${topik}!`,
        "Mengapa simbol belah ketupat selalu membutuhkan minimal dua cabang keluaran (Ya / Tidak)?"
      ],
      aplikasiPrompt: "Rancang tabel penelusuran langkah (tracing algoritma) bersama kelompokmu:",
      aplikasiTableHeaders: ["Langkah / Tahap Dekomposisi", "Input / Kondisi", "Output / Status Proses"],
      aplikasiStarterRows: [
        ["1. Inisialisasi & Input", "Data awal masuk dari pengguna", "Variabel siap diproses"],
        ["2. Uji Kondisi / Logika", "...........................................................", "..........................................................."],
        ["3. Tampilkan Output Solusi", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        `Susunlah pseudocode atau urutan langkah logis 4-5 tahap untuk menyelesaikan kasus terkait ${topik}!`,
        "Mengapa pengujian kasus tepi (edge case) penting sebelum program dijalankan secara luas?"
      ]
    };
  }
  return {
    figureTitle: `Gambar ${p}.1 \u2014 Peta Alur Penalaran & Konstruksi Bukti`,
    figureCaption: "Gunakan peta penalaran 4 langkah untuk membangun argumen mendalam sekaligus naskah Public Speaking.",
    svgHtml: buildConceptMapSvg(theme, topik),
    stimulusStory: `Pembelajaran ${mapel} tentang ${topik} (${subFokus}) melatih kemampuan mengamati fakta kontekstual, menarik konsep inti, mengolah bukti, dan menyampaikan gagasan secara persuasif.`,
    memahamiQuestions: [
      `Berdasarkan peta konsep di atas, tuliskan gagasan utama dan keterkaitan ${subFokus} pada materi ${topik}!`,
      "Rumuskan 1 pertanyaan kritis yang paling penting untuk diinvestigasi kelompokmu hari ini!"
    ],
    aplikasiPrompt: `Lengkapi matriks bukti & analisis kasus nyata untuk materi ${topik}:`,
    aplikasiTableHeaders: ["Fokus Analisis / Kasus", "Fakta & Bukti Pendukung", "Makna / Solusi Kontekstual"],
    aplikasiStarterRows: [
      ["Contoh: Analisis Masalah Awal", "Temuan teks / data pengamatan faktual", "Hubungan langsung dengan kehidupan nyata"],
      ["Studi Kasus Utama Kelompok", "...........................................................", "..........................................................."],
      ["Rekomendasi Tindakan Nyata", "...........................................................", "..........................................................."]
    ],
    latihanMandiri: [
      `Jelaskan konsep inti dari ${subFokus} pada topik ${topik} menggunakan kalimat efektifmu sendiri!`,
      `Bagaimana penerapan nilai-nilai pembelajaran ${topik} ini dalam sikap dan kebiasaan baik sehari-hari?`
    ]
  };
}
function getLkpdProPrintCss() {
  return `
    .lkpd-pertemuan-container {
      font-family: 'Times New Roman', Times, serif !important;
      color: #0f172a !important;
      line-height: 1.42 !important;
    }
    .lkpd-pro-hero {
      position: relative;
      border-radius: 10px;
      padding: 14px 18px;
      margin: 8px 0 12px 0;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 8.5pt !important;
      font-weight: 700 !important;
      letter-spacing: 0.03em;
      margin: 0 5px 4px 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-layout-table,
    .document-preview-sheet .lkpd-pro-layout-table {
      width: 100% !important;
      border-collapse: collapse !important;
      border-style: hidden !important;
      border-width: 0 !important;
      margin: 0 0 10px 0 !important;
    }
    .lkpd-pro-layout-table td,
    .document-preview-sheet .lkpd-pro-layout-table td {
      border-style: hidden !important;
      border-width: 0 !important;
      background-color: transparent !important;
      padding: 0 !important;
      vertical-align: top !important;
      text-align: left !important;
    }
    .lkpd-pro-card {
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
      background-color: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-section-head {
      padding: 6px 11px;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 10pt !important;
      font-weight: 700 !important;
      border-radius: 6px 6px 0 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-table,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin: 6px 0 8px 0 !important;
      font-family: 'Times New Roman', Times, serif !important;
      font-size: 10pt !important;
    }
    .lkpd-pro-table th,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table th {
      padding: 6px 8px !important;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 9.2pt !important;
      font-weight: 700 !important;
      text-align: center !important;
      border: 1px solid #334155 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-table td,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table td {
      padding: 6px 8px !important;
      border: 1px solid #64748b !important;
      vertical-align: top !important;
      text-align: left !important;
      font-family: 'Times New Roman', Times, serif !important;
      font-size: 10pt !important;
      color: #0f172a !important;
      background-color: #ffffff !important;
    }
    .lkpd-pro-figure {
      border-radius: 8px;
      padding: 8px 10px;
      margin: 8px 0;
      text-align: center;
      background-color: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .lkpd-pro-svg-wrap svg {
      width: 100%;
      max-width: 620px;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .lkpd-pro-lines {
      min-height: 54px;
      margin: 5px 0 8px 0;
      padding: 6px 10px;
      border: 1px solid #94a3b8;
      border-radius: 6px;
      background-color: #ffffff;
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0px,
        transparent 21px,
        #cbd5e1 22px
      );
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-grid-workspace {
      min-height: 76px;
      margin: 6px 0 8px 0;
      padding: 8px 10px;
      border: 1px solid #94a3b8;
      border-radius: 6px;
      background-color: #ffffff;
      background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
      background-size: 14px 14px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  `;
}
function renderProLkpdMeetingPage(opts) {
  const {
    p,
    totalPertemuan,
    kopHtml,
    needPageBreak,
    namaSekolah,
    namaGuru,
    mapel,
    kelas,
    fase,
    semester,
    topik,
    subFokus,
    alokasiPertemuanLabel,
    model,
    programKhas,
    tujuanPertemuanHtml,
    themeId,
    sertakanGambarLkpd = true,
    isStandalone = false
  } = opts;
  const theme = getLkpdThemeConfig(themeId);
  const pack = buildLkpdTopicContentPack(topik, mapel, subFokus, p, theme);
  const styleTag = isStandalone ? `<style>${getLkpdProPrintCss()}</style>` : "";
  const figureHtml = sertakanGambarLkpd ? `
      <div class="lkpd-pro-figure" style="border: 1.5px solid ${theme.border}; background-color: ${theme.softTint};">
        <div style="font-family: Arial, sans-serif; font-size: 9.5pt; font-weight: bold; color: ${theme.primary}; margin-bottom: 5px; text-align: left;">
          ${escapeHtml(pack.figureTitle)}
        </div>
        <div class="lkpd-pro-svg-wrap">
          ${pack.svgHtml}
        </div>
        <div style="font-family: Arial, sans-serif; font-size: 8.5pt; color: #475569; font-style: italic; margin-top: 4px; text-align: left;">
          Keterangan: ${escapeHtml(pack.figureCaption)}
        </div>
      </div>` : "";
  const headerCellsHtml = pack.aplikasiTableHeaders.map(
    (h, idx) => `<th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: ${idx === 0 ? "32%" : idx === 1 ? "34%" : "34%"};">${escapeHtml(h)}</th>`
  ).join("");
  const bodyRowsHtml = pack.aplikasiStarterRows.map(
    (row, rIdx) => `
      <tr>
        ${row.map(
      (cell, cIdx) => `
          <td style="${rIdx === 0 ? `background-color: ${theme.softTint}; font-style: italic;` : "height: 30px;"} font-weight: ${cIdx === 0 ? "bold" : "normal"};">${escapeHtml(cell)}</td>`
    ).join("")}
      </tr>`
  ).join("");
  return `
    ${needPageBreak ? '<div class="page-break" style="page-break-before: always; margin-top: 24px;"></div>' : ""}
    ${p === 1 || isStandalone ? styleTag : ""}
    <div class="lkpd-pertemuan-container" data-lkpd-theme="${theme.id}" style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #0f172a; line-height: 1.4;">
      ${kopHtml}

      <!-- Hero Banner Bercorak -->
      <div class="lkpd-pro-hero" style="background: linear-gradient(135deg, ${theme.primary} 0%, ${theme.dark} 100%); background-color: ${theme.primary}; color: #ffffff; border: 1.5px solid ${theme.dark};">
        <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0;">
          <tr>
            <td style="width: 82%; padding: 0; vertical-align: middle; text-align: left;">
              <div style="margin-bottom: 6px;">
                <span class="lkpd-pro-pill" style="background-color: #ffffff; color: ${theme.dark};">PERTEMUAN KE-${p} DARI ${totalPertemuan}</span>
                <span class="lkpd-pro-pill" style="background-color: ${theme.accent}; color: #ffffff;">${escapeHtml(alokasiPertemuanLabel)}</span>
                <span class="lkpd-pro-pill" style="background-color: rgba(255,255,255,0.18); color: #ffffff; border: 1px solid rgba(255,255,255,0.45);">Program Khas: ${escapeHtml(programKhas)}</span>
              </div>
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 14.5pt; font-weight: bold; color: #ffffff; line-height: 1.25; margin-bottom: 3px;">
                LEMBAR KERJA PESERTA DIDIK \u2014 ${escapeHtml(topik)}
              </div>
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #e2e8f0; line-height: 1.35;">
                Sub-Fokus Pertemuan ${p}: <strong style="color: #ffffff;">${escapeHtml(subFokus)}</strong> &bull; Model: ${escapeHtml(model)}
              </div>
            </td>
            <td style="width: 18%; padding: 0; text-align: right; vertical-align: middle;">
              ${buildCornerMotifSvg(theme)}
            </td>
          </tr>
        </table>
      </div>

      <!-- Identitas Peserta Didik & Kotak Skor -->
      <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin-bottom: 10px;">
        <tr>
          <td style="width: 78%; padding-right: 10px; text-align: left;">
            <table class="lkpd-pro-table" style="margin: 0 !important; width: 100%;">
              <tbody>
                <tr>
                  <td style="width: 24%; background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Satuan Pendidikan</td>
                  <td style="width: 28%; text-align: left;">${escapeHtml(namaSekolah)}</td>
                  <td style="width: 24%; background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Nama / Kelompok</td>
                  <td style="width: 24%; text-align: left;">............................................</td>
                </tr>
                <tr>
                  <td style="background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Mata Pelajaran</td>
                  <td style="text-align: left;"><strong>${escapeHtml(mapel)}</strong></td>
                  <td style="background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Kelas / Semester</td>
                  <td style="text-align: left;">${escapeHtml(kelas)} / ${escapeHtml(fase)} (${escapeHtml(semester)})</td>
                </tr>
              </tbody>
            </table>
          </td>
          <td style="width: 22%; vertical-align: stretch;">
            <div style="border: 2px solid ${theme.primary}; border-radius: 8px; padding: 5px 8px; text-align: center; background-color: ${theme.softTint};">
              <div style="font-family: Arial, sans-serif; font-size: 8pt; font-weight: bold; color: ${theme.primary}; letter-spacing: 0.04em;">SKOR LKPD P-${p}</div>
              <div style="font-family: Arial, sans-serif; font-size: 14pt; font-weight: bold; color: #0f172a; margin: 4px 0;">____ / 100</div>
              <div style="font-family: Arial, sans-serif; font-size: 7.5pt; color: #475569; border-top: 1px dashed ${theme.border}; padding-top: 2px;">Paraf Guru</div>
            </div>
          </td>
        </tr>
      </table>

      <!-- Bagian A: Tujuan & Alur Deep Learning -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.border}; background-color: ${theme.softTint};">
        <div style="font-family: Arial, sans-serif; font-size: 10pt; font-weight: bold; color: ${theme.primary}; margin-bottom: 4px;">
          A. TUJUAN PEMBELAJARAN &amp; ALUR BELAJAR MENDALAM
        </div>
        <div style="font-size: 10.5pt; margin-bottom: 8px; text-align: justify;">
          ${tujuanPertemuanHtml}
        </div>
        <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0 !important;">
          <tr>
            <td style="width: 33.3%; padding-right: 6px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #0070C0; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(1, "#0070C0")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #0070C0;">1. MINDFUL (MEMAHAMI)</div>
                      <div style="font-size: 8.5pt; color: #475569;">Amati visual &amp; rumuskan tanya</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
            <td style="width: 33.3%; padding: 0 3px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #00B050; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(2, "#00B050")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #00B050;">2. MEANINGFUL (MENGAPLIKASI)</div>
                      <div style="font-size: 8.5pt; color: #475569;">Investigasi kasus terstruktur</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
            <td style="width: 33.3%; padding-left: 6px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #ED7D31; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(3, "#ED7D31")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #ED7D31;">3. JOYFUL (${escapeHtml(programKhas.toUpperCase())})</div>
                      <div style="font-size: 8.5pt; color: #475569;">Paparan argumen &amp; refleksi</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Bagian B: Aktivitas 1 (Memahami + Ilustrasi Visual) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          B. AKTIVITAS 1 \u2014 MEMAHAMI KONSEP &amp; EKSPLORASI VISUAL
        </div>
        <div style="padding: 10px 12px;">
          <div style="border-left: 3.5px solid ${theme.accent}; background-color: ${theme.softAccentTint}; padding: 7px 10px; border-radius: 0 6px 6px 0; margin-bottom: 8px; font-size: 10.5pt; text-align: justify;">
            <strong>Stimulus Kontekstual:</strong> ${escapeHtml(pack.stimulusStory)}
          </div>
          ${figureHtml}
          <div style="margin-top: 6px;">
            <div style="font-weight: bold; font-size: 10.5pt;">1. ${escapeHtml(pack.memahamiQuestions[0])}</div>
            <div class="lkpd-pro-lines"></div>
            <div style="font-weight: bold; font-size: 10.5pt;">2. ${escapeHtml(pack.memahamiQuestions[1])}</div>
            <div class="lkpd-pro-lines"></div>
          </div>
        </div>
      </div>

      <!-- Bagian C: Aktivitas 2 (Mengaplikasi + Tabel & Dot-Grid Workspace) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          C. AKTIVITAS 2 \u2014 MENGAPLIKASI &amp; INVESTIGASI PEMECAHAN MASALAH
        </div>
        <div style="padding: 10px 12px;">
          <div style="font-size: 10.5pt; margin-bottom: 6px;">
            ${escapeHtml(pack.aplikasiPrompt)}
          </div>
          <table class="lkpd-pro-table">
            <thead>
              <tr>${headerCellsHtml}</tr>
            </thead>
            <tbody>${bodyRowsHtml}</tbody>
          </table>
          <div style="font-family: Arial, sans-serif; font-size: 9pt; font-weight: bold; color: ${theme.primary}; margin-top: 6px;">
            Ruang Coretan Langkah Perhitungan / Sketsa Visual Kelompok:
          </div>
          <div class="lkpd-pro-grid-workspace"></div>
          <div style="border: 1px dashed ${theme.accent}; background-color: ${theme.softAccentTint}; padding: 7px 10px; border-radius: 6px; font-size: 10pt;">
            <strong>Simpulan Solusi Kelompok Pertemuan Ke-${p}:</strong> ..................................................................................................................
          </div>
        </div>
      </div>

      <!-- Bagian D: Aktivitas 3 (Panggung Program Khas: Public Speaking) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.accent}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.accent}; color: #ffffff;">
          D. AKTIVITAS 3 \u2014 PANGGUNG PROGRAM KHAS: ${escapeHtml(programKhas.toUpperCase())} (PRESENTASI 2\u20133 MENIT)
        </div>
        <div style="padding: 10px 12px; background-color: ${theme.softAccentTint};">
          <div style="font-size: 10pt; margin-bottom: 6px;">
            Susun kerangka bicara (<em>speech outline</em>) kelompok sebelum mempresentasikan hasil kerja di depan kelas:
          </div>
          <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0 0 8px 0 !important;">
            <tr>
              <td style="width: 33.3%; padding-right: 6px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">1. Pembuka &amp; Hook</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Salam + pertanyaan pemantik...</div>
                </div>
              </td>
              <td style="width: 33.3%; padding: 0 3px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">2. Inti Argumen &amp; Bukti</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Pemaparan konsep &amp; solusi...</div>
                </div>
              </td>
              <td style="width: 33.3%; padding-left: 6px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">3. Penutup &amp; Nilai Hikmah</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Simpulan &amp; refleksi nilai...</div>
                </div>
              </td>
            </tr>
          </table>
          <table class="lkpd-pro-table" style="margin: 0 !important;">
            <thead>
              <tr>
                <th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: 65%;">Rubrik Penilaian Unjuk Kerja ${escapeHtml(programKhas)}</th>
                <th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: 35%;">Skor Sejawat / Guru</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>1. Kejelasan artikulasi, tempo bicara, dan intonasi suara</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
              <tr><td>2. Keruntutan penjelasan logika &amp; ketepatan bukti materi</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
              <tr><td>3. Kontak mata, sikap tubuh percaya diri, &amp; kesantunan Q&amp;A</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Bagian E: Uji Pemahaman Mandiri & Refleksi Diri -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          E. UJI PEMAHAMAN MANDIRI &amp; REFLEKSI DIRI
        </div>
        <div style="padding: 10px 12px;">
          <div style="font-size: 10.5pt;">
            <strong>1.</strong> ${escapeHtml(pack.latihanMandiri[0])}
            <div class="lkpd-pro-lines"></div>
            <strong>2.</strong> ${escapeHtml(pack.latihanMandiri[1])}
            <div class="lkpd-pro-lines"></div>
          </div>
          <div style="background-color: ${theme.softTint}; border: 1px solid ${theme.border}; border-radius: 6px; padding: 8px 10px; font-size: 9.8pt; margin-top: 6px;">
            <strong style="color: ${theme.primary};">Refleksi Peserta Didik (Mindful, Meaningful, Joyful):</strong><br/>
            &bull; Tingkat penguasaan saya pada Pertemuan Ke-${p}: &nbsp; &#9744; Sangat Paham &nbsp;&nbsp; &#9744; Cukup Paham &nbsp;&nbsp; &#9744; Perlu Bimbingan<br/>
            &bull; Hal paling bermakna yang akan saya ingat &amp; praktikkan: ...............................................................................................
          </div>
        </div>
      </div>

      <div style="font-family: Arial, sans-serif; font-size: 8pt; color: #64748b; text-align: center; border-top: 1px solid #cbd5e1; padding-top: 5px; margin-top: 6px;">
        ${escapeHtml(namaSekolah)} &bull; Guru Pengampu: ${escapeHtml(namaGuru)} &bull; LKPD Pertemuan Ke-${p} dari ${totalPertemuan} (${escapeHtml(theme.name)})
      </div>
    </div>
  `;
}

// src/utils/athirahModulBuilder.ts
function buildAthirahIsoKopTable(options) {
  const {
    formTitle,
    docNumber,
    revisi = "00",
    tanggalTerbit = "17/09/2025",
    halaman = formTitle === "LAMPIRAN ASESMEN DALAM RPP/MA" ? "2 dari 2" : "1 dari 5"
  } = options;
  const cellBase = "border: 1px solid #000000; padding: 3px 6px; font-family: Arial, Helvetica, sans-serif; font-size: 8pt; color: #000000; line-height: 1.2;";
  return `
    <table class="iso-kop-table" style="width: 100%; border-collapse: collapse; border: 1px solid #000000; margin-bottom: 10px; font-family: Arial, Helvetica, sans-serif; font-size: 8pt; color: #000000;">
      <colgroup>
        <col style="width: 14.5%;" />
        <col style="width: 39.1%;" />
        <col style="width: 15.5%;" />
        <col style="width: 16.4%;" />
        <col style="width: 14.5%;" />
      </colgroup>
      <tbody>
        <tr>
          <td colspan="4" style="${cellBase} text-align: center; vertical-align: middle;">FORMULIR</td>
          <td rowspan="5" style="${cellBase} text-align: center; vertical-align: middle; padding: 4px;">
            <img src="${ATHIRAH_LOGO_BASE64}" alt="Sekolah Islam Athirah" class="logo-athirah-kop" style="width: 66px; max-width: 66px; height: auto; max-height: 66px; display: block; margin: 0 auto; object-fit: contain;" />
          </td>
        </tr>
        <tr>
          <td colspan="4" style="${cellBase} text-align: center; vertical-align: middle;">${formTitle}</td>
        </tr>
        <tr>
          <td rowspan="3" style="${cellBase} text-align: left; vertical-align: middle;">NO. DOKUMEN</td>
          <td rowspan="3" style="${cellBase} text-align: center; vertical-align: middle;">${docNumber}</td>
          <td style="${cellBase} text-align: left; vertical-align: middle;">Revisi</td>
          <td style="${cellBase} text-align: center; vertical-align: middle;">${revisi}</td>
        </tr>
        <tr>
          <td style="${cellBase} text-align: left; vertical-align: middle;">Tanggal Terbit</td>
          <td style="${cellBase} text-align: center; vertical-align: middle;">${tanggalTerbit}</td>
        </tr>
        <tr>
          <td style="${cellBase} text-align: left; vertical-align: middle;">Halaman</td>
          <td style="${cellBase} text-align: center; vertical-align: middle;">${halaman}</td>
        </tr>
      </tbody>
    </table>
  `;
}
function getDefaultSpiritualisasi(mapel = "", topik = "", customSpiritualisasi) {
  if (customSpiritualisasi && customSpiritualisasi.trim()) {
    return customSpiritualisasi.trim();
  }
  const m = `${mapel} ${topik}`.toLowerCase();
  if (m.includes("matematika") || m.includes("bilangan") || m.includes("aljabar") || m.includes("data")) {
    return `<strong>QS. Al-Qamar [54]: 49</strong> \u2014 <em>"Sesungguhnya Kami menciptakan segala sesuatu menurut ukuran (perhitungan yang teliti)."</em> &amp; <strong>QS. Yunus [10]: 5</strong> tentang keteraturan perhitungan waktu dan bilangan sebagai tanda kebesaran Allah SWT. Peserta didik menyadari bahwa ketelitian berpikir logis dan matematis merupakan bagian dari syukur atas karunia akal.`;
  }
  if (m.includes("ipa") || m.includes("sains") || m.includes("fisika") || m.includes("biologi") || m.includes("ekosistem") || m.includes("zat")) {
    return `<strong>QS. Ali 'Imran [3]: 190\u2013191</strong> \u2014 <em>"Sesungguhnya dalam penciptaan langit dan bumi, dan silih bergantinya malam dan siang terdapat tanda-tanda bagi orang-orang yang berakal (Ulul Albab)..."</em> Peserta didik mentadabburi keteraturan hukum alam (sunnatullah) melalui pengamatan ilmiah yang jujur dan bertanggung jawab menjaga kelestarian alam.`;
  }
  if (m.includes("bahasa") || m.includes("indonesia") || m.includes("inggris") || m.includes("teks") || m.includes("komunikasi")) {
    return `<strong>QS. Ar-Rahman [55]: 1\u20134</strong> \u2014 <em>"(Allah) Yang Maha Pengasih, Yang telah mengajarkan Al-Qur'an. Dia menciptakan manusia, mengajarnya pandai berbicara (al-bayan)."</em> &amp; <strong>QS. Al-Ahzab [33]: 70</strong> tentang berkata benar (<em>qaulan sadida</em>). Peserta didik menggunakan kemampuan berbahasa dan <strong>Public Speaking</strong> untuk menyampaikan kebenaran secara santun dan berdampak positif.`;
  }
  if (m.includes("informatika") || m.includes("komputer") || m.includes("algoritma") || m.includes("tik")) {
    return `<strong>QS. Al-Hujurat [49]: 6</strong> \u2014 <em>"Wahai orang-orang yang beriman! Jika seseorang yang fasik datang kepadamu membawa suatu berita, maka telitilah kebenarannya (tabayyun)..."</em> &amp; <strong>QS. Al-Mujadilah [58]: 11</strong>. Peserta didik memanfaatkan teknologi informasi dan berpikir komputasional secara beretika, cerdas, dan bermanfaat bagi umat.`;
  }
  return `<strong>QS. Al-Mujadilah [58]: 11</strong> \u2014 <em>"Allah akan meninggikan orang-orang yang beriman di antaramu dan orang-orang yang diberi ilmu pengetahuan beberapa derajat."</em> &amp; Hadits Nabi SAW: <em>"Sebaik-baik manusia adalah yang paling bermanfaat bagi manusia lainnya."</em> (HR. Ahmad).`;
}
function parseMeetingTiming(waktu = "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)", jumlahPertemuan = 2, jenjang, jpPerPertemuanInput, polaJpPerPertemuan, meetingNumber) {
  const safeMeetings = Math.max(1, jumlahPertemuan);
  const w = String(waktu || "");
  const menitExplicit = w.match(/(?:@|x|×)\s*(30|35|40|45|50)\s*(?:menit|mnt)/i);
  const jLower = String(jenjang || "").toLowerCase();
  const menitPerJp = menitExplicit ? parseInt(menitExplicit[1], 10) : jLower.includes("sd") ? 35 : jLower.includes("smp") ? 40 : 45;
  const parsedTotalJp = parseTotalJpFromWaktu(w);
  let jpPerPertemuan = 0;
  if (Array.isArray(polaJpPerPertemuan) && polaJpPerPertemuan.length > 0 && typeof meetingNumber === "number" && meetingNumber >= 1) {
    const cleanPola = polaJpPerPertemuan.map((v) => Math.round(Number(v))).filter((v) => Number.isFinite(v) && v > 0).map((v) => Math.min(8, Math.max(1, v)));
    if (cleanPola.length > 0 && cleanPola.length <= safeMeetings) {
      const projected = Array.from(
        { length: safeMeetings },
        (_, i) => cleanPola[i % cleanPola.length]
      );
      const projectedSum = projected.reduce((a, b) => a + b, 0);
      if (!parsedTotalJp || projectedSum === parsedTotalJp) {
        jpPerPertemuan = projected[(meetingNumber - 1) % projected.length];
      }
    }
  }
  if (!jpPerPertemuan) {
    if (parsedTotalJp && parsedTotalJp >= safeMeetings) {
      const dist = distributeJpAcrossMeetings(parsedTotalJp, safeMeetings);
      const idx = typeof meetingNumber === "number" && meetingNumber >= 1 ? (meetingNumber - 1) % dist.length : 0;
      jpPerPertemuan = Math.min(8, Math.max(1, dist[idx]));
    } else if (parsedTotalJp && parsedTotalJp > 0) {
      jpPerPertemuan = 1;
    }
  }
  if (!jpPerPertemuan) {
    jpPerPertemuan = Number(jpPerPertemuanInput) || 2;
  }
  const totalMenit = jpPerPertemuan * menitPerJp;
  const menitPembuka = totalMenit <= 50 ? 10 : 15;
  const menitPenutup = totalMenit <= 50 ? 10 : 15;
  const menitInti = Math.max(20, totalMenit - menitPembuka - menitPenutup);
  const menitMemahami = Math.max(10, Math.round(menitInti * 0.3));
  const menitMerefleksi = Math.max(5, Math.round(menitInti * 0.2));
  const menitMengaplikasi = Math.max(10, menitInti - menitMemahami - menitMerefleksi);
  return {
    jpPerPertemuan,
    menitPerJp,
    totalMenit,
    menitPembuka,
    menitInti,
    menitMemahami,
    menitMengaplikasi,
    menitMerefleksi,
    menitPenutup
  };
}
function formatModulAlokasiDisplay(formData, jumlahPertemuan) {
  const waktu = formData.waktu || "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)";
  const timings = Array.from(
    { length: jumlahPertemuan },
    (_, idx) => parseMeetingTiming(
      waktu,
      jumlahPertemuan,
      formData.jenjang,
      formData.jpPerPertemuan,
      formData.polaJpPerPertemuan,
      idx + 1
    )
  );
  const perMeetingJps = timings.map((t) => t.jpPerPertemuan);
  const totalJp = perMeetingJps.reduce((a, b) => a + b, 0);
  const menitPerJp = timings[0]?.menitPerJp || 40;
  const isUniform = perMeetingJps.every((v) => v === perMeetingJps[0]);
  if (isUniform) {
    return `${totalJp} JP (${jumlahPertemuan} Pertemuan \xD7 ${perMeetingJps[0]} JP @ ${menitPerJp} Menit)`;
  }
  const polaLabel = perMeetingJps.length <= 8 ? perMeetingJps.join("+") : `${perMeetingJps.slice(0, 4).join("+")}+\u2026`;
  return `${totalJp} JP (${jumlahPertemuan} Pertemuan: ${polaLabel} JP @ ${menitPerJp} Menit)`;
}
var MEETING_SUB_FOCUS_POOL = [
  "Konsep Fundamental, Observasi Fenomena Kontekstual & Identifikasi Masalah Awal",
  "Eksplorasi Mendalam, Pemetaan Prinsip Kerja & Analisis Data Terbimbing",
  "Investigasi Studi Kasus Nyata, Pemodelan & Pemecahan Masalah Kolaboratif",
  "Elaborasi Kasus Lanjutan, Verifikasi Bukti & Unjuk Kerja Public Speaking",
  "Pendalaman Aplikasi Lintas Konteks, Pengujian Alternatif Solusi & Argumentasi",
  "Pengembangan Karya / Produk Belajar, Uji Validitas & Umpan Balik Sejawat",
  "Simulasi Pemecahan Masalah Kompleks (HOTS) & Diskusi Panel Terbuka",
  "Penguatan Kompetensi Esensial, Integrasi Nilai & Presentasi Reflektif",
  "Analisis Studi Kasus Kritis Lanjutan & Penyusunan Rekomendasi Solutif",
  "Praktik Terapan Mandiri, Kolaborasi Tutor Sebaya & Klinik Konsep",
  "Gelar Karya Argumentatif, Pemaparan Publik & Evaluasi Kinerja Lisan",
  "Eksperimen Pemodelan Lanjutan, Evaluasi Strategi & Diskusi Kritis",
  "Studi Komparasi Kasus Nyata, Interpretasi Data & Komunikasi Ilmiah",
  "Pemecahan Tantangan Terpadu, Review Sejawat & Penguatan Argumentasi",
  "Konsolidasi Konsep Bab, Simulasi Asesmen & Presentasi Eksekutif",
  "Sintesis Menyeluruh Akhir Bab, Asesmen Sumatif & Refleksi Metakognitif"
];
function getMeetingSubFocus(p, totalPertemuan) {
  if (totalPertemuan > 1 && p === totalPertemuan) {
    return "Sintesis Menyeluruh Materi Bab, Unjuk Kerja Public Speaking, Evaluasi & Refleksi Akhir";
  }
  return MEETING_SUB_FOCUS_POOL[(p - 1) % MEETING_SUB_FOCUS_POOL.length];
}
function getModelSyntaxInfo(model = "Problem Based Learning (PBL)") {
  const m = (model || "").toLowerCase();
  if (m.includes("pjbl") || m.includes("project")) {
    return {
      tahapMemahami: "Penentuan Pertanyaan Mendasar & Pemahaman Konsep Proyek",
      tahapOrganisasi: "Perancangan Rencana Produk/Proyek & Pembagian Peran Tim",
      tahapInvestigasi: "Pelaksanaan Penyusunan Produk/Proyek & Pemantauan Kemajuan",
      tahapPenyajian: "Uji Hasil Karya & Presentasi Publik (Public Speaking)",
      tahapEvaluasi: "Evaluasi Pengalaman Belajar & Penguatan Konsep Proyek"
    };
  }
  if (m.includes("discovery")) {
    return {
      tahapMemahami: "Pemberian Rangsangan (Stimulation) & Identifikasi Masalah (Problem Statement)",
      tahapOrganisasi: "Pengorganisasian Kelompok & Perencanaan Pengumpulan Data",
      tahapInvestigasi: "Pengumpulan Data (Data Collection) & Pengolahan Data (Data Processing)",
      tahapPenyajian: "Pembuktian (Verification) & Pemaparan Temuan (Public Speaking)",
      tahapEvaluasi: "Penarikan Simpulan (Generalization) & Konfirmasi Konsep"
    };
  }
  if (m.includes("inquiry")) {
    return {
      tahapMemahami: "Orientasi Fenomena, Perumusan Masalah & Pengajuan Hipotesis Awal",
      tahapOrganisasi: "Pengorganisasian Tim Penyelidikan & Strategi Uji Hipotesis",
      tahapInvestigasi: "Eksplorasi Bukti, Pengumpulan Data & Analisis Uji Hipotesis",
      tahapPenyajian: "Penyajian Argumentasi Berbasis Bukti (Public Speaking)",
      tahapEvaluasi: "Verifikasi Hipotesis, Perumusan Simpulan & Refleksi Ilmiah"
    };
  }
  if (m.includes("cooperative")) {
    return {
      tahapMemahami: "Penyajian Informasi Esensial & Pemahaman Konsep Dasar",
      tahapOrganisasi: "Pengorganisasian Tim Kooperatif Heterogen & Pembagian Tanggung Jawab",
      tahapInvestigasi: "Kerja Tim Terbimbing, Diskusi Saling Mengajar & Pemecahan Tugas LKPD",
      tahapPenyajian: "Presentasi Hasil Kelompok (Public Speaking) & Saling Memberi Tanggapan",
      tahapEvaluasi: "Penghargaan Kelompok, Konfirmasi Konsep & Evaluasi Individu"
    };
  }
  if (m.includes("tarl") || m.includes("right level") || m.includes("diferensiasi") || m.includes("differentiated")) {
    return {
      tahapMemahami: "Eksplorasi Materi Berdiferensiasi Sesuai Tingkat Kesiapan Belajar",
      tahapOrganisasi: "Pengelompokan Fleksibel (Fondasi, Cakap, Mahir) & Penetapan Target Kerja",
      tahapInvestigasi: "Aktivitas Berjenjang pada LKPD dengan Pendampingan Terfokus (Scaffolding)",
      tahapPenyajian: "Berbagi Hasil Karya Lintas Kelompok melalui Praktik Public Speaking",
      tahapEvaluasi: "Umpan Balik Individual, Penguatan Konsep & Pemetaan Progres Belajar"
    };
  }
  return {
    tahapMemahami: "Orientasi Peserta Didik pada Masalah Autentik & Eksplorasi Konsep",
    tahapOrganisasi: "Mengorganisasikan Peserta Didik untuk Belajar Kolaboratif",
    tahapInvestigasi: "Membimbing Penyelidikan Individu maupun Kelompok pada LKPD",
    tahapPenyajian: "Mengembangkan & Menyajikan Hasil Karya melalui Public Speaking",
    tahapEvaluasi: "Menganalisis & Mengevaluasi Proses Pemecahan Masalah"
  };
}
function buildDetailedMeetingPlan(p, totalPertemuan, ctx) {
  const { topik, mapel, model, programKhas, karakteristik, tujuanPertemuan, timing } = ctx;
  const subFokus = getMeetingSubFocus(p, totalPertemuan);
  const syntax = getModelSyntaxInfo(model);
  const isFirst = p === 1;
  const isLast = p === totalPertemuan;
  const cleanTopik = topik.replace(/\(\s*\d+\s*JP[^)]*\)/gi, "").replace(/^Bab\s*\d+\s*[:.\-]\s*/i, "").trim() || topik;
  const topikPertemuanLabel = `${cleanTopik} \u2014 ${subFokus}`;
  const pembukaPoints = [
    `Guru mengucapkan salam yang hangat dan memimpin doa bersama untuk mengawali kegiatan pembelajaran, serta membimbing peserta didik mentadabburi nilai spiritualisasi terkait materi <em>'${cleanTopik}'</em>. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`,
    `Guru mengecek kehadiran siswa dan menanyakan kabar serta kondisi emosional mereka (misal: dengan emoticon atau kartu ekspresi perasaan) untuk menciptakan suasana kelas yang nyaman dan positif. <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`,
    `Guru menyampaikan Tujuan Pembelajaran (TP) Pertemuan Ke-${p} (<em>${tujuanPertemuan}</em>) dan alur kegiatan yang akan dilakukan melalui model <em>${model}</em> pada <strong>LKPD Pertemuan Ke-${p}</strong> serta target unjuk kerja <strong>${programKhas}</strong>.`,
    `<strong>Motivasi:</strong> Guru memaparkan kegunaan praktis dan manfaat nyata mempelajari <em>'${topikPertemuanLabel}'</em> di dunia nyata serta kaitannya dengan kehidupan sehari-hari. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    isFirst ? `<strong>Apersepsi:</strong> Guru menggali pengetahuan prasyarat siswa pada mata pelajaran ${mapel} dan mengaitkan pengalaman awal mereka dengan topik <em>'${topikPertemuanLabel}'</em> melalui pertanyaan pemantik.` : `<strong>Apersepsi:</strong> Guru mengaitkan materi pertemuan sebelumnya (Pertemuan Ke-${p - 1}) dengan topik <em>'${topikPertemuanLabel}'</em> yang akan dipelajari pada hari ini.`
  ];
  const intiMemahamiPoints = [
    `<strong>${syntax.tahapMemahami}:</strong> Guru menyajikan bahan stimulus utama (tayangan interaktif, bacaan kontekstual, atau studi kasus) terkait <em>'${topikPertemuanLabel}'</em>. Peserta didik mengamati secara saksama, mencatat kata kunci penting, dan menandai informasi pokok yang ditemukan. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`,
    `<strong>Eksplorasi Konsep pada LKPD Pertemuan Ke-${p} (Aktivitas 1):</strong> Peserta didik membaca panduan eksplorasi dan mengerjakan Aktivitas 1 pada <strong>LKPD Pertemuan Ke-${p}</strong> untuk menguraikan pengertian, prinsip dasar, serta keterkaitan konsep <em>'${cleanTopik}'</em> dengan masalah nyata secara mandiri. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Perumusan Pertanyaan Kritis &amp; Diskusi Terbimbing:</strong> Peserta didik merumuskan pertanyaan investigatif berdasarkan pengamatan awal, lalu guru memfasilitasi tanya jawab sokratik untuk memperdalam pemahaman konseptual dan meluruskan potensi miskonsepsi. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Diferensiasi Konten &amp; Scaffolding Awal:</strong> Guru menyediakan dukungan belajar berjenjang sesuai kesiapan belajar siswa (${karakteristik})\u2014berupa panduan visual/contoh konkret bagi siswa yang membutuhkan bimbingan serta tantangan analitis bagi siswa berkemampuan mahir. <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`
  ];
  const intiMengaplikasiPoints = [
    `<strong>${syntax.tahapOrganisasi}:</strong> Guru mengelompokkan peserta didik secara heterogen (3\u20135 orang per kelompok) untuk menjalankan sintaks <em>${model}</em>. Setiap anggota membagi peran secara adil (ketua diskusi, analis data/konsep, pencatat temuan, dan juru bicara presentasi) agar seluruh siswa berkontribusi aktif. <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`,
    `<strong>${syntax.tahapInvestigasi}:</strong> Secara kolaboratif, peserta didik mengerjakan studi kasus dan tantangan pemecahan masalah <em>'${topikPertemuanLabel}'</em> pada <strong>LKPD Pertemuan Ke-${p} (Aktivitas 2)</strong> dengan mengumpulkan data/bukti, menganalisis hubungan konsep, dan menyusun penyelesaian secara sistematis. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Pendampingan Berdiferensiasi &amp; Observasi Proses:</strong> Guru berkeliling memantau dinamika setiap kelompok, memberikan pertanyaan pemandu (<em>scaffolding</em>) saat kelompok mengalami kendala, mendorong partisipasi anggota yang pasif, serta mencatat perkembangan penalaran kritis dan kolaborasi pada lembar observasi formatif. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`,
    `<strong>Verifikasi Solusi &amp; Penyusunan Kerangka Bicara:</strong> Setiap kelompok memeriksa ulang ketepatan langkah analisis pada <strong>LKPD Pertemuan Ke-${p}</strong>, merumuskan simpulan solusi, lalu menyusun kerangka presentasi lisan (<em>speech outline</em>: pembuka, isi argumen, dan penutup) pada Aktivitas 3. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`,
    `<strong>${syntax.tahapPenyajian} \u2014 Integrasi Program Khas ${programKhas}:</strong> Perwakilan kelompok tampil di depan kelas menyampaikan hasil analisis <strong>LKPD Pertemuan Ke-${p}</strong> menggunakan teknik <strong>${programKhas}</strong> (artikulasi jelas, intonasi teratur, kontak mata merata, dan bahasa tubuh percaya diri), dilanjutkan sesi tanya jawab serta tanggapan konstruktif antar-kelompok secara santun. <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`
  ];
  const intiMerefleksiPoints = [
    `<strong>${syntax.tahapEvaluasi}:</strong> Guru bersama peserta didik meninjau kembali paparan seluruh kelompok, mengonfirmasi kebenaran konsep <em>'${topikPertemuanLabel}'</em> pada Pertemuan Ke-${p}, serta menyelaraskan variasi strategi pemecahan masalah yang muncul di kelas. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Apresiasi &amp; Umpan Balik Terarah ${programKhas}:</strong> Guru dan rekan sejawat memberikan apresiasi atas keberanian tampil serta umpan balik spesifik terhadap empat indikator <strong>${programKhas}</strong> (vokal/artikulasi, penguasaan materi, kepercayaan diri, dan adab menjawab pertanyaan). <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`,
    isLast ? `<strong>Asesmen Pemahaman Akhir Bab &amp; Integrasi Spiritualisasi:</strong> Peserta didik mengerjakan evaluasi individu pada <strong>LKPD Pertemuan Ke-${p} (Bagian E)</strong> dan soal sumatif lingkup materi <em>'${cleanTopik}'</em> (Formulir 017), kemudian memaknai nilai spiritualisasi yang tertanam sepanjang pembelajaran bab ini. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>` : `<strong>Uji Pemahaman Mandiri &amp; Pemaknaan Spiritualisasi:</strong> Peserta didik menjawab soal latihan mandiri singkat pada <strong>LKPD Pertemuan Ke-${p} (Bagian E)</strong> untuk mengecek ketercapaian kompetensi individu, lalu mengaitkan pelajaran hari ini dengan nilai spiritualisasi dan karakter positif. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`
  ];
  const penutupPoints = [
    `<strong>Penyimpulan Pembelajaran secara Mandiri:</strong> Guru memandu 2\u20133 peserta didik untuk menyampaikan rangkuman konsep inti <em>'${topikPertemuanLabel}'</em> pada Pertemuan Ke-${p} dengan bahasa sendiri sebagai penguatan pemahaman yang utuh. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Refleksi Metakognitif Siswa &amp; Guru:</strong> Peserta didik melengkapi jurnal refleksi pada LKPD mengenai hal paling bermakna yang dipahami hari ini, bagian materi yang masih memerlukan penguatan, serta evaluasi kepercayaan diri saat praktik <strong>${programKhas}</strong>. <span style="color:#0070C0; font-weight:bold;">[PM: Mindful]</span>`,
    isLast ? `<strong>Tindak Lanjut Remedial/Pengayaan &amp; Informasi Bab Berikutnya:</strong> Guru menyampaikan rencana tindak lanjut berupa bimbingan remedial terfokus bagi siswa yang belum mencapai KKTP dan tantangan pengayaan bagi siswa yang telah mahir, sekaligus memberikan pengantar singkat mengenai bab pembelajaran berikutnya. <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>` : `<strong>Tindak Lanjut &amp; Informasi Pertemuan Ke-${p + 1}:</strong> Guru menyampaikan umpan balik ketercapaian LKPD Pertemuan Ke-${p} serta memberikan arahan persiapan untuk <strong>Pertemuan Ke-${p + 1}</strong> (topik: <em>'${cleanTopik} \u2014 ${getMeetingSubFocus(p + 1, totalPertemuan)}'</em>). <span style="color:#00B050; font-weight:bold;">[PM: Meaningful]</span>`,
    `<strong>Penguatan Motivasi, Doa &amp; Salam Penutup:</strong> Guru memberikan apresiasi positif atas usaha dan kolaborasi seluruh kelas, mengajak peserta didik merapikan ruang belajar, lalu menutup pertemuan dengan doa kafaratul majelis/hamdalah dan salam penutup. <span style="color:#ED7D31; font-weight:bold;">[PM: Joyful]</span>`
  ];
  return {
    pertemuan: p,
    subFokus,
    timing,
    pembukaPoints,
    intiMemahamiPoints,
    intiMengaplikasiPoints,
    intiMerefleksiPoints,
    penutupPoints
  };
}
function renderBulletList(items) {
  return `<div style="margin: 3px 0 6px 4px; padding: 0;">${items.map((item, idx) => {
    const cleaned = item.replace(/^\d+[\.\)]\s*/, "");
    return `<div style="margin-bottom: 4px; text-align: justify; line-height: 1.4;"><strong>${idx + 1}.</strong> ${cleaned}</div>`;
  }).join("")}</div>`;
}
function buildPerMeetingLkpdHtml(formData, optionsOrMeeting, standaloneArg) {
  const options = typeof optionsOrMeeting === "number" ? { selectedMeeting: optionsOrMeeting, standalone: standaloneArg } : optionsOrMeeting || { standalone: standaloneArg };
  const mapel = formData.mataPelajaran || "Mata Pelajaran";
  const topik = formData.topik || "Materi Pokok Pembelajaran";
  const kelas = formData.kelas || "VII";
  const fase = formData.fase || "Fase D";
  const namaSekolah = formData.namaSekolah || "Sekolah Islam Athirah";
  const namaGuru = formData.namaGuru || "Guru Mata Pelajaran";
  const programKhas = formData.programKhas?.trim() || "Public Speaking";
  const model = formData.model || "Problem Based Learning (PBL)";
  const tujuanItems = (formData.tujuan || "").split(/\n+/).map((line) => line.replace(/^\d+[\.\)]\s*/, "").trim()).filter((line) => line.length >= 10);
  const waktu = formData.waktu || "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)";
  const totalPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
  const isAthirah = formData.formatOutput === "sekolah_format1_iso" || formData.formatOutput === "sekolah_format2_iso" || formData.templateCategory === "sekolah";
  const lkpdPages = [];
  const startP = options?.selectedMeeting && options.selectedMeeting >= 1 ? options.selectedMeeting : 1;
  const endP = options?.selectedMeeting && options.selectedMeeting >= 1 ? Math.min(totalPertemuan, options.selectedMeeting) : totalPertemuan;
  for (let p = startP; p <= endP; p++) {
    const timing = parseMeetingTiming(
      waktu,
      totalPertemuan,
      formData.jenjang,
      formData.jpPerPertemuan,
      formData.polaJpPerPertemuan,
      p
    );
    const hariP = Array.isArray(formData.hariPertemuanList) && formData.hariPertemuanList.length > 0 ? formData.hariPertemuanList[(p - 1) % formData.hariPertemuanList.length] : "";
    const subFokus = getMeetingSubFocus(p, totalPertemuan);
    const kopHtml = isAthirah && formData.sertakanKop !== false ? buildAthirahIsoKopTable({
      formTitle: "LEMBAR KERJA PESERTA DIDIK (LKPD)",
      docNumber: `015-LKPD-${p}/F/KUR/00/IX/2025`,
      revisi: "00",
      tanggalTerbit: "17/09/2025",
      halaman: `${p} dari ${totalPertemuan}`
    }) : "";
    const needPageBreak = !(options?.standalone && p === startP);
    const alokasiPertemuanLabel = `${timing.jpPerPertemuan} JP (${timing.totalMenit} Menit)${hariP ? ` \u2022 ${hariP}` : ""}`;
    const tujuanPertemuanHtml = tujuanItems.length > 0 ? `${tujuanItems[(p - 1) % tujuanItems.length]}<br/><span style="font-size: 9.5pt; font-style: italic; color: #334155;">Fokus Pertemuan Ke-${p} (Model ${model}): ${subFokus} &amp; unjuk kerja ${programKhas}.</span>` : `Melalui model <strong>${model}</strong>, kegiatan eksplorasi visual, diskusi kolaboratif, dan unjuk kerja <strong>${programKhas}</strong>, peserta didik mampu menguasai <em>${subFokus.toLowerCase()}</em> pada topik <strong>${topik}</strong> secara bernalar kritis dan bertanggung jawab.`;
    lkpdPages.push(
      renderProLkpdMeetingPage({
        p,
        totalPertemuan,
        kopHtml,
        needPageBreak,
        namaSekolah,
        namaGuru,
        mapel,
        kelas,
        fase,
        semester: formData.semester || "Ganjil",
        topik,
        subFokus,
        alokasiPertemuanLabel,
        model,
        programKhas,
        tujuanPertemuanHtml,
        themeId: formData.lkpdTheme || "athirah_emerald",
        sertakanGambarLkpd: formData.sertakanGambarLkpd !== false,
        isStandalone: Boolean(options?.standalone)
      })
    );
  }
  return lkpdPages.join("\n");
}
function buildExactAthirahModulHtml(formData) {
  const namaSekolah = formData.namaSekolah || "Sekolah Islam Athirah";
  const namaGuru = formData.namaGuru || "Ahmad Rifky Ridha, S.Pd., M.Pd.";
  const nipGuru = formData.nipGuru || "-";
  const namaKepsek = formData.namaKepsek || "Kepala Sekolah Islam Athirah";
  const nipKepsek = formData.nipKepsek || "-";
  const tempatTtd = formData.tempatTtd || "Makassar";
  const tanggalTtd = formData.tanggalTtd || (/* @__PURE__ */ new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const tahunAjaran = formData.tahunAjaran || "2025/2026";
  const semester = formData.semester || "Ganjil";
  const kelas = formData.kelas || "VIII";
  const fase = formData.fase || "Fase D";
  const mapel = formData.mataPelajaran || "Matematika";
  const topik = formData.topik || "Materi Pokok Pembelajaran";
  const waktu = formData.waktu || "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)";
  const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
  const alokasiDisplay = formatModulAlokasiDisplay(formData, jumlahPertemuan);
  const model = formData.model || "Problem Based Learning (PBL)";
  const karakteristik = formData.karakteristik || "Peserta didik reguler dengan keberagaman kesiapan belajar serta gaya belajar visual, auditori, dan kinestetik.";
  const docNumber015 = formData.docNumberIso || "015/F/KUR/00/IX/2025";
  const programKhas = formData.programKhas && formData.programKhas.toLowerCase().includes("public speaking") ? formData.programKhas : "Public Speaking";
  const spiritualisasiHtml = getDefaultSpiritualisasi(mapel, topik, formData.spiritualisasi);
  const rawTujuan = formData.tujuan && formData.tujuan.trim() ? formData.tujuan.split(/\n+/).map((line) => line.replace(/^\d+[\.\)]\s*/, "").trim()).filter(Boolean) : [
    `Peserta didik mampu memahami dan menganalisis konsep fundamental ${topik} dalam mata pelajaran ${mapel} secara mendalam dan bernalar kritis.`,
    `Peserta didik mampu menerapkan konsep ${topik} untuk memecahkan masalah kontekstual serta mempresentasikan solusinya melalui unjuk kerja ${programKhas} secara percaya diri.`
  ];
  const tujuanListHtml = `<ol style="margin: 4px 0 0 18px; padding: 0;">
    ${rawTujuan.map((t) => `<li style="margin-bottom: 3px;">${t}</li>`).join("")}
    <li style="margin-bottom: 3px;"><strong>Tujuan Spiritualisasi &amp; Karakter:</strong> Peserta didik mampu menghayati nilai keislaman terkait materi <em>${topik}</em> serta mengomunikasikan gagasan secara santun dan sistematis melalui program khas <strong>${programKhas}</strong>.</li>
  </ol>`;
  const memahamiPerPertemuan = [];
  const mengaplikasiPerPertemuan = [];
  const merefleksiPerPertemuan = [];
  for (let p = 1; p <= jumlahPertemuan; p++) {
    const timing = parseMeetingTiming(
      waktu,
      jumlahPertemuan,
      formData.jenjang,
      formData.jpPerPertemuan,
      formData.polaJpPerPertemuan,
      p
    );
    const hariP = Array.isArray(formData.hariPertemuanList) && formData.hariPertemuanList.length > 0 ? formData.hariPertemuanList[(p - 1) % formData.hariPertemuanList.length] : "";
    const hariLabel = hariP ? ` \u2022 ${hariP}` : "";
    const tujuanPertemuan = rawTujuan[(p - 1) % rawTujuan.length] || rawTujuan[0];
    const plan = buildDetailedMeetingPlan(p, jumlahPertemuan, {
      topik,
      mapel,
      model,
      programKhas,
      karakteristik,
      tujuanPertemuan,
      timing
    });
    const dividerStyle = p < jumlahPertemuan ? "margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed #64748b;" : "margin-bottom: 2px;";
    memahamiPerPertemuan.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 4px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} (${timing.jpPerPertemuan} JP / ${timing.totalMenit} Menit${hariLabel}) \u2014 <em>Sub-Fokus: ${plan.subFokus}</em>
        </div>
        <div style="margin-top: 4px; font-weight: bold;">A. Kegiatan Pembuka / Pendahuluan (${timing.menitPembuka} Menit):</div>
        ${renderBulletList(plan.pembukaPoints)}
        <div style="margin-top: 6px; font-weight: bold;">B. Kegiatan Inti \u2014 Fase Memahami (${timing.menitMemahami} Menit):</div>
        ${renderBulletList(plan.intiMemahamiPoints)}
      </div>
    `);
    mengaplikasiPerPertemuan.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 4px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} \u2014 <em>Sub-Fokus: ${plan.subFokus}</em>
        </div>
        <div style="margin-top: 4px; font-weight: bold;">Kegiatan Inti \u2014 Fase Mengaplikasi, Elaborasi (${model}) &amp; Unjuk Kerja ${programKhas} (${timing.menitMengaplikasi} Menit):</div>
        ${renderBulletList(plan.intiMengaplikasiPoints)}
      </div>
    `);
    merefleksiPerPertemuan.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 4px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} \u2014 <em>Sub-Fokus: ${plan.subFokus}</em>
        </div>
        <div style="margin-top: 4px; font-weight: bold;">A. Kegiatan Inti \u2014 Fase Merefleksi &amp; Evaluasi (${timing.menitMerefleksi} Menit):</div>
        ${renderBulletList(plan.intiMerefleksiPoints)}
        <div style="margin-top: 6px; font-weight: bold;">B. Kegiatan Penutup (${timing.menitPenutup} Menit):</div>
        ${renderBulletList(plan.penutupPoints)}
      </div>
    `);
  }
  const tdBase = "border: 1px solid #000000; padding: 6px 8px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; vertical-align: top; line-height: 1.35;";
  const thBlue = "border: 1px solid #000000; padding: 7px 8px; background-color: #9CC2E5; font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; color: #000000; text-align: center; vertical-align: middle;";
  const kop015Html = formData.sertakanKop !== false ? buildAthirahIsoKopTable({
    formTitle: "MODUL AJAR",
    docNumber: docNumber015,
    revisi: "00",
    tanggalTerbit: "17/09/2025",
    halaman: "1 dari 5"
  }) : "";
  const ttdHtml = formData.sertakanTtd !== false ? `
        <table class="ttd-table" style="width: 100%; border: none !important; border-collapse: collapse; margin-top: 22px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000;">
          <tbody>
            <tr style="border: none !important;">
              <td style="width: 50%; border: none !important; text-align: center; vertical-align: top; padding: 4px;">
                Mengetahui,<br/>
                <strong>Kepala ${namaSekolah}</strong>
                <br/><br/><br/><br/>
                <strong><u>${namaKepsek}</u></strong><br/>
                NIP/NRP. ${nipKepsek}
              </td>
              <td style="width: 50%; border: none !important; text-align: center; vertical-align: top; padding: 4px;">
                ${tempatTtd}, ${tanggalTtd}<br/>
                <strong>Guru Mata Pelajaran</strong>
                <br/><br/><br/><br/>
                <strong><u>${namaGuru}</u></strong><br/>
                NIP/NRP. ${nipGuru}
              </td>
            </tr>
          </tbody>
        </table>
      ` : "";
  const lampiran017Rows = Array.from({ length: jumlahPertemuan }, (_, idx) => {
    const p = idx + 1;
    const tpItem = rawTujuan[idx % rawTujuan.length] || rawTujuan[0];
    return `
      <tr>
        <td style="${tdBase}">
          <strong>${topik}</strong><br/>
          <span style="font-size: 10pt;">(Pertemuan Ke-${p})</span>
        </td>
        <td style="${tdBase}">${tpItem}</td>
        <td style="${tdBase}">
          <ul style="margin: 0 0 0 16px; padding: 0;">
            <li>Mengidentifikasi konsep esensial ${topik} pada pertemuan ke-${p} (MH-${p}).</li>
            <li>Menyelesaikan pemecahan masalah kontekstual pada LKPD Pertemuan Ke-${p} (MA-${p}).</li>
            <li>Mempresentasikan argumen ilmiah melalui unjuk kerja <strong>${programKhas}</strong> (MR-${p}).</li>
          </ul>
        </td>
        <td style="${tdBase} text-align: center;">
          <strong>Tulis</strong> &amp; <strong>Nontulis</strong><br/>
          <span style="font-size: 10pt;">(Tes Tertulis &amp; Unjuk Kerja ${programKhas})</span>
        </td>
        <td style="${tdBase}">
          <ol style="margin: 0 0 0 16px; padding: 0;">
            <li>Jelaskan konsep utama dan prinsip dasar pada materi <em>${topik}</em> pertemuan ke-${p}!</li>
            <li>Selesaikan studi kasus kontekstual pada LKPD Pertemuan Ke-${p} beserta langkah analisisnya secara sistematis!</li>
          </ol>
        </td>
        <td style="${tdBase}">
          <strong>Observasi Diskusi &amp; Unjuk Kerja ${programKhas}:</strong><br/>
          Peserta didik mempresentasikan hasil eksplorasi LKPD Pertemuan Ke-${p} di depan kelas selama 2\u20133 menit dengan penilaian aspek: (1) Kejelasan artikulasi lisan, (2) Ketepatan argumen konsep <em>${topik}</em>, (3) Kepercayaan diri &amp; adab komunikasi.
        </td>
        <td style="${tdBase} text-align: center; vertical-align: middle; font-size: 14pt; font-weight: bold;">&#10003;</td>
      </tr>
    `;
  }).join("");
  const lampiran017Html = formData.sertakanLampiran017 !== false ? `
        <div class="page-break" style="page-break-before: always; margin-top: 24px;"></div>
        <div class="lampiran-017-section" style="font-family: 'Times New Roman', Times, serif; color: #000000;">
          ${formData.sertakanKop !== false ? buildAthirahIsoKopTable({
    formTitle: "LAMPIRAN ASESMEN DALAM RPP/MA",
    docNumber: "017/F/KUR/00/IX/2025",
    revisi: "00",
    tanggalTerbit: "17/09/2025",
    halaman: "2 dari 2"
  }) : ""}

          <div style="text-align: center; font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; line-height: 1.35; margin: 10px 0 12px 0; color: #000000;">
            <div>Form Lampiran Asesmen dalam RPP/MA</div>
            <div>Sekolah Islam Athirah</div>
          </div>

          <table class="table-asesmen-017" style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; margin-bottom: 16px;">
            <colgroup>
              <col style="width: 14.28%;" />
              <col style="width: 14.28%;" />
              <col style="width: 14.28%;" />
              <col style="width: 14.28%;" />
              <col style="width: 14.29%;" />
              <col style="width: 14.29%;" />
              <col style="width: 14.30%;" />
            </colgroup>
            <thead>
              <tr>
                <th style="${thBlue}">Materi</th>
                <th style="${thBlue}">Tujuan Pembelajaran</th>
                <th style="${thBlue}">Indikator Asesmen (soal)</th>
                <th style="${thBlue}">Jenis Asesmen (Tulis/Nontulis)</th>
                <th style="${thBlue}">Uraian Soal Tertulis</th>
                <th style="${thBlue}">Deskripsi Aktivitas Non-tertulis</th>
                <th style="${thBlue}">LKPD (&#10003;/&#10007;)</th>
              </tr>
            </thead>
            <tbody>
              ${lampiran017Rows}
            </tbody>
          </table>

          <!-- 1. Rubrik Penilaian Unjuk Kerja Non-Tertulis (Program Khas: Public Speaking) -->
          <div style="font-family: 'Times New Roman', Times, serif; font-size: 11.5pt; font-weight: bold; margin: 18px 0 6px 0; color: #000000;">
            A. Rubrik Penilaian Unjuk Kerja \u2014 Program Khas (${programKhas})
          </div>
          <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt; color: #000000; margin-bottom: 12px;">
            <thead>
              <tr>
                <th style="${thBlue} width: 5%;">No</th>
                <th style="${thBlue} width: 22%;">Aspek Penilaian</th>
                <th style="${thBlue} width: 18.25%;">Sangat Baik (Skor 4)</th>
                <th style="${thBlue} width: 18.25%;">Baik (Skor 3)</th>
                <th style="${thBlue} width: 18.25%;">Cukup (Skor 2)</th>
                <th style="${thBlue} width: 18.25%;">Perlu Bimbingan (Skor 1)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">1</td>
                <td style="${tdBase}"><strong>Artikulasi &amp; Volume Suara (Vokal)</strong></td>
                <td style="${tdBase}">Suara lantang, pelafalan sangat jelas, intonasi dinamis dan menghidupkan suasana kelas.</td>
                <td style="${tdBase}">Suara jelas terdengar hingga belakang, pelafalan tepat dengan intonasi wajar.</td>
                <td style="${tdBase}">Suara kurang terdengar jelas di baris belakang, pelafalan agak terburu-buru atau datar.</td>
                <td style="${tdBase}">Suara sangat pelan/bergumam, artikulasi tidak jelas, intonasi monoton.</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">2</td>
                <td style="${tdBase}"><strong>Penguasaan Materi &amp; Alur Konsep</strong></td>
                <td style="${tdBase}">Menguasai konsep materi <em>${topik}</em> secara mendalam, penjelasan runtut, logis, dan analitis.</td>
                <td style="${tdBase}">Memahami konsep materi dengan baik, penyampaian runtut dan relevan dengan topik.</td>
                <td style="${tdBase}">Cukup memahami materi namun sesekali terhenti atau membaca catatan secara penuh.</td>
                <td style="${tdBase}">Belum menguasai materi, konsep yang disampaikan keliru atau terputus-putus.</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">3</td>
                <td style="${tdBase}"><strong>Kepercayaan Diri &amp; Kontak Mata</strong></td>
                <td style="${tdBase}">Kontak mata merata ke seluruh audiens, gestur tubuh wajar, santun, dan sangat percaya diri.</td>
                <td style="${tdBase}">Kontak mata baik ke audiens, postur berdiri tegak, tenang dan percaya diri.</td>
                <td style="${tdBase}">Kontak mata hanya tertuju ke guru atau catatan, sesekali tampak gugup/kaku.</td>
                <td style="${tdBase}">Menghindari kontak mata, membungkuk atau menunjukkan rasa cemas berlebih.</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">4</td>
                <td style="${tdBase}"><strong>Responsivitas &amp; Adab Komunikasi</strong></td>
                <td style="${tdBase}">Menjawab pertanyaan/tanggapan dengan tangkas, logis, santun (<em>qaulan sadida</em>), dan solutif.</td>
                <td style="${tdBase}">Mampu menjawab pertanyaan dengan benar dan argumentasi yang memadai.</td>
                <td style="${tdBase}">Menjawab pertanyaan namun membutuhkan bantuan arahan teman kelompok/guru.</td>
                <td style="${tdBase}">Tidak mampu menjawab pertanyaan atau pasif saat sesi tanya jawab.</td>
              </tr>
            </tbody>
          </table>
          <div style="font-size: 10pt; margin-bottom: 16px; font-style: italic;">
            * <strong>Pedoman Skor Public Speaking:</strong> Nilai = (Total Skor Perolehan / 16) &times; 100. Kategori: 88\u2013100 (Sangat Baik / Mahir), 78\u201387 (Baik / Cakap), 70\u201377 (Cukup / Layak), &lt;70 (Perlu Bimbingan).
          </div>

          <!-- 2. Rubrik Asesmen Sikap & Kalla Core Values (Spiritualisasi) -->
          <div style="font-family: 'Times New Roman', Times, serif; font-size: 11.5pt; font-weight: bold; margin: 16px 0 6px 0; color: #000000;">
            B. Rubrik Observasi Sikap &amp; Karakter (Kalla Core Values &amp; Profil Athirah)
          </div>
          <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt; color: #000000; margin-bottom: 12px;">
            <thead>
              <tr>
                <th style="${thBlue} width: 5%;">No</th>
                <th style="${thBlue} width: 25%;">Dimensi Sikap / Nilai</th>
                <th style="${thBlue} width: 45%;">Indikator Perilaku yang Diamati</th>
                <th style="${thBlue} width: 25%;">Keterlaksanaan (SB / B / C / K)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">1</td>
                <td style="${tdBase}"><strong>Ikhlas &amp; Berkesadaran (Mindful)</strong></td>
                <td style="${tdBase}">Mengawali pembelajaran dengan doa khusyuk, berniat menuntut ilmu lillahi ta'ala, beradab santun terhadap guru dan teman sebaya.</td>
                <td style="${tdBase} text-align: center; vertical-align: middle;">Teramati Mandiri</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">2</td>
                <td style="${tdBase}"><strong>Cerdas &amp; Kritis (Meaningful)</strong></td>
                <td style="${tdBase}">Menganalisis masalah konteksual pada LKPD secara teliti, berani bertanya esensial, dan menghubungkan materi dengan kebesaran Allah SWT.</td>
                <td style="${tdBase} text-align: center; vertical-align: middle;">Teramati Mandiri</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">3</td>
                <td style="${tdBase}"><strong>Cepat &amp; Kolaboratif (Joyful)</strong></td>
                <td style="${tdBase}">Cekatan dalam berdiskusi kelompok, menghargai perbedaan gagasan, aktif berkontribusi menyelesaikan tugas tepat waktu.</td>
                <td style="${tdBase} text-align: center; vertical-align: middle;">Teramati Mandiri</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center; font-weight: bold;">4</td>
                <td style="${tdBase}"><strong>Keras &amp; Pantang Menyerah</strong></td>
                <td style="${tdBase}">Gigih memecahkan tantangan materi yang rumit, tidak mudah putus asa saat menghadapi kendala, dan berdedikasi tinggi hingga tuntas.</td>
                <td style="${tdBase} text-align: center; vertical-align: middle;">Teramati Mandiri</td>
              </tr>
            </tbody>
          </table>

          <!-- 3. Format Rekap Nilai Formatif Pertemuan -->
          <div style="font-family: 'Times New Roman', Times, serif; font-size: 11.5pt; font-weight: bold; margin: 16px 0 6px 0; color: #000000;">
            C. Format Lembar Penilaian &amp; Rekap Asesmen Formatif Siswa
          </div>
          <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10pt; color: #000000; margin-bottom: 14px;">
            <thead>
              <tr>
                <th style="${thBlue} width: 6%;">No</th>
                <th style="${thBlue} width: 24%;">Nama Peserta Didik</th>
                <th style="${thBlue} width: 15%;">Tes Tertulis (LKPD)</th>
                <th style="${thBlue} width: 17%;">Unjuk Kerja (${programKhas})</th>
                <th style="${thBlue} width: 14%;">Observasi Sikap</th>
                <th style="${thBlue} width: 12%;">Nilai Akhir Formatif</th>
                <th style="${thBlue} width: 12%;">Tindak Lanjut (T/R)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="${tdBase} text-align: center;">1</td>
                <td style="${tdBase}">..................................................</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">Tuntas / Rem</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center;">2</td>
                <td style="${tdBase}">..................................................</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">Tuntas / Rem</td>
              </tr>
              <tr>
                <td style="${tdBase} text-align: center;">3</td>
                <td style="${tdBase}">..................................................</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">......</td>
                <td style="${tdBase} text-align: center;">Tuntas / Rem</td>
              </tr>
            </tbody>
          </table>
          <div style="font-size: 9.5pt; color: #333333; margin-bottom: 10px;">
            <em>Keterangan: T = Tuntas (mencapai KKTP), R = Remedial (memerlukan bimbingan tutor sebaya atau penugasan ulang).</em>
          </div>
        </div>
      ` : "";
  const lkpdPerPertemuanHtml = formData.sertakanLkpd !== false ? buildPerMeetingLkpdHtml({ ...formData, programKhas }) : "";
  return `
    <div class="athirah-modul-015-wrapper" style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; line-height: 1.35;">
      ${kop015Html}

      <!-- Judul & Identitas sesuai 015 Formulir-Modul Ajar.docx -->
      <div style="text-align: center; font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; line-height: 1.35; margin: 8px 0 6px 0; color: #000000;">
        <div>MODUL AJAR</div>
        <div>Sekolah Islam Athirah</div>
        <div style="margin-top: 6px;">Identitas</div>
      </div>

      <!-- Tabel Identitas Modul Ajar -->
      <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; margin-bottom: 12px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000;">
        <tbody>
          <tr>
            <td style="${tdBase} width: 22%; font-weight: bold;">Unit / Satuan Pendidikan</td>
            <td style="${tdBase} width: 28%;">${namaSekolah}</td>
            <td style="${tdBase} width: 22%; font-weight: bold;">Kelas / Fase</td>
            <td style="${tdBase} width: 28%;">${kelas} / ${fase}</td>
          </tr>
          <tr>
            <td style="${tdBase} font-weight: bold;">Nama Penyusun</td>
            <td style="${tdBase}">${namaGuru}</td>
            <td style="${tdBase} font-weight: bold;">Rumpun / Mata Pelajaran</td>
            <td style="${tdBase}">${mapel}</td>
          </tr>
          <tr>
            <td style="${tdBase} font-weight: bold;">Tahun Pelajaran / Semester</td>
            <td style="${tdBase}">${tahunAjaran} / ${semester}</td>
            <td style="${tdBase} font-weight: bold;">Materi Pokok</td>
            <td style="${tdBase}"><strong>${topik}</strong></td>
          </tr>
          <tr>
            <td style="${tdBase} font-weight: bold;">Durasi / Jumlah Pertemuan</td>
            <td style="${tdBase}">${alokasiDisplay}</td>
            <td style="${tdBase} font-weight: bold;">Program Khas Sekolah</td>
            <td style="${tdBase}"><strong>${programKhas}</strong></td>
          </tr>
        </tbody>
      </table>

      <!-- Tabel Utama 14 Baris (R0 - R13) Persis 015 Formulir-Modul Ajar.docx -->
      <table class="table-format1-athirah" style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000;">
        <colgroup>
          <col style="width: 15%;" />
          <col style="width: 24%;" />
          <col style="width: 9%;" />
          <col style="width: 16%;" />
          <col style="width: 24%;" />
          <col style="width: 6%;" />
          <col style="width: 6%;" />
        </colgroup>
        <thead>
          <!-- R0: Header Komponen | Deskripsi (#9CC2E5) -->
          <tr>
            <th colspan="1" style="${thBlue}">Komponen</th>
            <th colspan="6" style="${thBlue}">Deskripsi</th>
          </tr>
        </thead>
        <tbody>
          <!-- R1: Identifikasi | Dimensi Profil Lulusan | Program Khas (Public Speaking) -->
          <tr>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">Identifikasi</td>
            <td colspan="2" style="${tdBase}">
              <strong>Dimensi Profil Lulusan</strong>
              <ul style="margin: 4px 0 0 16px; padding: 0;">
                <li>Keimanan dan Ketakwaan terhadap Tuhan YME</li>
                <li>Penalaran Kritis</li>
                <li>Kreativitas</li>
                <li>Kolaborasi</li>
                <li>Komunikasi</li>
                <li>Kemandirian</li>
              </ul>
            </td>
            <td colspan="4" style="${tdBase}">
              <strong>Program Khas</strong>
              <div style="margin-top: 4px;">
                <strong>${programKhas}</strong>
              </div>
              <div style="margin-top: 3px; font-size: 10.5pt;">
                Integrasi keterampilan <strong>${programKhas}</strong> dalam setiap pertemuan: peserta didik dilatih menyusun kerangka berpikir runtut, mempresentasikan hasil eksplorasi dan pemecahan masalah materi <em>${topik}</em> secara lisan dengan artikulasi jelas, percaya diri, santun, dan berbasis bukti ilmiah.
              </div>
            </td>
          </tr>

          <!-- R2: Spiritualisasi -->
          <tr>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">Spiritualisasi</td>
            <td colspan="6" style="${tdBase}">
              ${spiritualisasiHtml}
            </td>
          </tr>

          <!-- R3: Desain Pembelajaran (rowspan=4) -> Tujuan Pembelajaran -->
          <tr>
            <td rowspan="4" colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">Desain Pembelajaran</td>
            <td colspan="6" style="${tdBase}">
              <strong>Tujuan Pembelajaran</strong>
              ${tujuanListHtml}
            </td>
          </tr>

          <!-- R4: Praktik Pedagogis (Model, Metode, Strategi, Teknik) -->
          <tr>
            <td colspan="6" style="${tdBase}">
              <strong>Praktik Pedagogis (Model, Metode, Strategi, Teknik)</strong>
              <ul style="margin: 4px 0 0 18px; padding: 0;">
                <li><strong>Model Pembelajaran:</strong> ${model}</li>
                <li><strong>Pendekatan:</strong> Pembelajaran Mendalam (<em>Deep Learning</em>: <span style="color: #0070C0; font-weight: bold;">Berkesadaran/Mindful</span>, <span style="color: #00B050; font-weight: bold;">Bermakna/Meaningful</span>, <span style="color: #ED7D31; font-weight: bold;">Menggembirakan/Joyful</span>) &amp; Diferensiasi (${karakteristik}).</li>
                <li><strong>Metode &amp; Teknik:</strong> Observasi Kontekstual, Diskusi Kolaboratif, Investigasi Terbimbing, Tanya Jawab Sokratik, dan Unjuk Kerja <strong>${programKhas}</strong>.</li>
              </ul>
            </td>
          </tr>

          <!-- R5: Media, Sarana, dan Pemanfaatan Digital -->
          <tr>
            <td colspan="6" style="${tdBase}">
              <strong>Media, Sarana, dan Pemanfaatan Digital</strong>
              <ul style="margin: 4px 0 0 18px; padding: 0;">
                <li><strong>Media &amp; Bahan Ajar:</strong> LKPD Pertemuan 1 s.d. ${jumlahPertemuan}, Slide Interaktif Visualisasi <em>${topik}</em>, Video Fenomena Kontekstual, dan Buku Teks Kurikulum Merdeka ${mapel}.</li>
                <li><strong>Sarana &amp; Prasarana:</strong> Ruang kelas kondusif, proyektor/smart TV, papan tulis, dan mimbar/area presentasi <strong>${programKhas}</strong>.</li>
                <li><strong>Pemanfaatan Digital:</strong> Simulasi interaktif digital, kuis formatif terpadu, serta dokumentasi portofolio presentasi siswa.</li>
              </ul>
            </td>
          </tr>

          <!-- R6: Lingkungan dan Kemitraan Pembelajar -->
          <tr>
            <td colspan="6" style="${tdBase}">
              <strong>Lingkungan dan Kemitraan Pembelajar</strong>
              <ul style="margin: 4px 0 0 18px; padding: 0;">
                <li><strong>Lingkungan Belajar:</strong> Budaya kelas yang aman secara psikologis, inklusif, saling menghargai pendapat, serta mendukung keberanian berbicara di depan umum (<strong>${programKhas}</strong>).</li>
                <li><strong>Kemitraan Pembelajaran:</strong> Kolaborasi antar-peserta didik (tutor sebaya), guru mata pelajaran serumpun, serta keterlibatan orang tua dalam mendampingi refleksi belajar di rumah.</li>
              </ul>
            </td>
          </tr>

          <!-- R7: Pengalaman Belajar (rowspan=3) -> Memahami -->
          <tr>
            <td rowspan="3" colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">
              Pengalaman Belajar<br/><br/>
              <span style="font-size: 9.5pt; font-weight: normal;">
                Integrasi Prinsip PM:<br/>
                <span style="color: #0070C0; font-weight: bold;">&#9632; Biru: Berkesadaran</span><br/>
                <span style="color: #00B050; font-weight: bold;">&#9632; Hijau: Bermakna</span><br/>
                <span style="color: #ED7D31; font-weight: bold;">&#9632; Oranye: Menggembirakan</span>
              </span>
            </td>
            <td colspan="1" style="${tdBase}">
              <strong>Memahami</strong><br/>
              Eksplorasi<br/>
              Instruksional<br/>
              Informasi<br/>
              Kognitif
            </td>
            <td colspan="5" style="${tdBase}">
              ${memahamiPerPertemuan.join("")}
            </td>
          </tr>

          <!-- R8: Mengaplikasi -->
          <tr>
            <td colspan="1" style="${tdBase}">
              <strong>Mengaplikasi</strong><br/>
              Elaborasi<br/>
              Investigational<br/>
              Transformasi<br/>
              Asosiatif
            </td>
            <td colspan="5" style="${tdBase}">
              ${mengaplikasiPerPertemuan.join("")}
            </td>
          </tr>

          <!-- R9: Merefleksi -->
          <tr>
            <td colspan="1" style="${tdBase}">
              <strong>Merefleksi</strong><br/>
              Konfirmasi<br/>
              Immersi<br/>
              Evaluasi<br/>
              Otonom
            </td>
            <td colspan="5" style="${tdBase}">
              ${merefleksiPerPertemuan.join("")}
            </td>
          </tr>

          <!-- R10: Asesmen (rowspan=4) -> Deskripsi & LKPD dilampirkan -->
          <tr>
            <td rowspan="4" colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">Asesmen</td>
            <td colspan="6" style="${tdBase}">
              <strong>- Deskripsi dituliskan, LKPD dilampirkan</strong>
              <div style="margin-top: 4px;">
                Asesmen dilaksanakan secara autentik dan berkelanjutan meliputi: (1) <strong>Asesmen Formatif Awal</strong> (pemetaan kesiapan belajar), (2) <strong>Asesmen Formatif Proses</strong> melalui pengerjaan <strong>LKPD Pertemuan 1 s.d. ${jumlahPertemuan}</strong> dan observasi unjuk kerja <strong>${programKhas}</strong>, serta (3) <strong>Asesmen Sumatif Lingkup Materi</strong> (tes tertulis &amp; evaluasi proyek). Rincian matriks soal dilampirkan pada <strong>Formulir 017</strong> dan lembar <strong>LKPD Setiap Pertemuan</strong> di bawah ini.
              </div>
            </td>
          </tr>

          <!-- R11: Indikator (rowspan=3) | Asesmen (rowspan=3) | Penguatan pada Aktivitas Kode. (rowspan=3) | MH | 1 / 2 / 3 (stacked vertically per 015 docx) -->
          <tr>
            <td rowspan="3" colspan="1" style="${tdBase}">
              <strong>Indikator</strong>
              <ul style="margin: 6px 0 0 16px; padding: 0;">
                <li style="margin-bottom: 4px;">Mengidentifikasi dan menjelaskan konsep esensial pada materi <em>${topik}</em> secara tepat (MH).</li>
                <li style="margin-bottom: 4px;">Menerapkan konsep <em>${topik}</em> dalam memecahkan masalah kontekstual pada LKPD setiap pertemuan (MA).</li>
                <li style="margin-bottom: 4px;">Mengevaluasi simpulan dan mengomunikasikan hasil analisis melalui <strong>${programKhas}</strong> serta refleksi spiritualisasi (MR).</li>
              </ul>
            </td>
            <td rowspan="3" colspan="2" style="${tdBase}">
              <strong>Asesmen</strong>
              <ul style="margin: 6px 0 0 16px; padding: 0;">
                <li style="margin-bottom: 4px;"><strong>Tes Tertulis &amp; Eksplorasi Konsep:</strong> Soal identifikasi dan analisis konsep pada LKPD Pertemuan 1\u2013${jumlahPertemuan} (Aktivitas 1).</li>
                <li style="margin-bottom: 4px;"><strong>Penugasan Investigasi Kelompok:</strong> Pemecahan studi kasus kontekstual pada LKPD Pertemuan 1\u2013${jumlahPertemuan} (Aktivitas 2).</li>
                <li style="margin-bottom: 4px;"><strong>Unjuk Kerja Non-Tertulis (${programKhas}) &amp; Refleksi:</strong> Rubrik performa presentasi lisan, argumentasi ilmiah, dan jurnal refleksi (Aktivitas 3).</li>
              </ul>
            </td>
            <td rowspan="3" colspan="1" style="${tdBase} text-align: center;">
              <strong>Penguatan pada Aktivitas</strong>
              <div style="margin-top: 6px; font-weight: bold;">Kode.</div>
              <div style="margin-top: 6px; font-size: 10pt; text-align: left;">
                &bull; <strong>MH:</strong> Memahami (Pertemuan 1\u2013${jumlahPertemuan})<br/>
                &bull; <strong>MA:</strong> Mengaplikasi &amp; ${programKhas}<br/>
                &bull; <strong>MR:</strong> Merefleksi &amp; Evaluasi
              </div>
            </td>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">MH</td>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; line-height: 1.25;"><strong>1</strong><br/>2<br/>3</td>
          </tr>

          <!-- R12: MA | 1 / 2 / 3 -->
          <tr>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">MA</td>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; line-height: 1.25;">1<br/><strong>2</strong><br/>3</td>
          </tr>

          <!-- R13: MR | 1 / 2 / 3 -->
          <tr>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; font-weight: bold;">MR</td>
            <td colspan="1" style="${tdBase} text-align: center; vertical-align: middle; line-height: 1.25;">1<br/>2<br/><strong>3</strong></td>
          </tr>
        </tbody>
      </table>

      ${ttdHtml}
      ${lampiran017Html}
      ${lkpdPerPertemuanHtml}
    </div>
  `;
}
function buildExactAthirahFormat2Html(formData) {
  const namaSekolah = formData.namaSekolah || "SMP Islam Athirah";
  const namaGuru = formData.namaGuru || "Guru Mata Pelajaran";
  const nipGuru = formData.nipGuru || "-";
  const namaKepsek = formData.namaKepsek || "Kepala Sekolah";
  const nipKepsek = formData.nipKepsek || "-";
  const tempatTtd = formData.tempatTtd || "Makassar";
  const tanggalTtd = formData.tanggalTtd || (/* @__PURE__ */ new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const mapel = formData.mataPelajaran || "Matematika";
  const kelas = formData.kelas || "VIII";
  const fase = formData.fase || "Fase D";
  const tahunAjaran = formData.tahunAjaran || "2025/2026";
  const semester = formData.semester || "Ganjil";
  const topik = formData.topik || "Materi Pokok Pembelajaran";
  const waktu = formData.waktu || "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)";
  const jumlahPertemuan = Math.min(
    MAX_MEETINGS_PER_BAB,
    Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2)
  );
  const alokasiDisplay = formatModulAlokasiDisplay(formData, jumlahPertemuan);
  const model = formData.model || "Problem Based Learning (PBL)";
  const karakteristik = formData.karakteristik || "Peserta didik reguler dengan keberagaman kesiapan belajar serta gaya belajar visual, auditori, dan kinestetik.";
  const programKhas = formData.programKhas?.trim() || "Public Speaking";
  const docNumber015 = formData.docNumberIso || "015/F/KUR/00/IX/2025";
  const tujuanRaw = formData.tujuan || `1. Peserta didik mampu memahami konsep esensial pada materi ${topik} secara cermat dan berkesadaran.
2. Peserta didik mampu mengaplikasikan prinsip ${topik} untuk memecahkan permasalahan kontekstual secara kolaboratif.
3. Peserta didik mampu mengomunikasikan hasil analisis dan simpulan di depan kelas melalui praktik ${programKhas} yang sistematis dan percaya diri.`;
  const tujuanLines = tujuanRaw.split(/\n+/).map((s) => s.replace(/^\d+[\.\)]\s*/, "").trim()).filter(Boolean);
  const tujuanListHtml = tujuanLines.length > 1 ? `<ol style="margin: 4px 0 0 18px; padding: 0;">${tujuanLines.map((line) => `<li style="margin-bottom: 3px;">${line}</li>`).join("")}</ol>` : `<p style="margin: 4px 0 0 0;">${tujuanRaw}</p>`;
  const spiritualisasiHtml = formData.spiritualisasi?.trim() ? formData.spiritualisasi.trim().replace(/\n/g, "<br/>") : `<strong>Integrasi Nilai Islam &amp; Al-Qur'an (QS. Al-Mujadilah: 11 &amp; QS. Ar-Rahman: 1\u20134):</strong><br/>
       <em>"Allah akan meninggikan orang-orang yang beriman di antaramu dan orang-orang yang diberi ilmu pengetahuan beberapa derajat."</em><br/>
       Melalui kajian materi <strong>${topik}</strong>, peserta didik menyadari keteraturan sunnatullah di alam semesta sebagai tanda kebesaran Allah SWT serta melatih keterampilan <strong>${programKhas}</strong> (<em>Qaulan Sadida</em> &amp; <em>Qaulan Baligha</em>).`;
  const thBlue = "border: 1px solid #000000; padding: 6px 8px; background-color: #9CC2E5; color: #000000; font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; text-align: center; vertical-align: middle;";
  const tdBase = "border: 1px solid #000000; padding: 6px 8px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; vertical-align: top; line-height: 1.35;";
  const kop015Html = formData.sertakanKop !== false ? buildAthirahIsoKopTable({
    formTitle: "MODUL AJAR",
    docNumber: docNumber015,
    revisi: "00",
    tanggalTerbit: "17/09/2025",
    halaman: "2 dari 5"
  }) : "";
  const memahamiBlocks = [];
  const mengaplikasiBlocks = [];
  const merefleksiBlocks = [];
  for (let p = 1; p <= jumlahPertemuan; p++) {
    const timing = parseMeetingTiming(
      waktu,
      jumlahPertemuan,
      formData.jenjang,
      formData.jpPerPertemuan,
      formData.polaJpPerPertemuan,
      p
    );
    const hariP = Array.isArray(formData.hariPertemuanList) && formData.hariPertemuanList.length > 0 ? formData.hariPertemuanList[(p - 1) % formData.hariPertemuanList.length] : "";
    const hariLabel = hariP ? ` \u2022 ${hariP}` : "";
    const tujuanPertemuan = tujuanLines[(p - 1) % Math.max(1, tujuanLines.length)] || tujuanRaw;
    const plan = buildDetailedMeetingPlan(p, jumlahPertemuan, {
      topik,
      mapel,
      model,
      programKhas,
      karakteristik,
      tujuanPertemuan,
      timing
    });
    const dividerStyle = p < jumlahPertemuan ? "margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px dashed #64748b;" : "margin-bottom: 2px;";
    memahamiBlocks.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 3px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} (${timing.jpPerPertemuan} JP / ${timing.totalMenit} Menit${hariLabel}) \u2014 <em>${plan.subFokus}</em>
        </div>
        <div style="margin-top: 3px; font-weight: bold;">A. Kegiatan Pembuka / Pendahuluan (${timing.menitPembuka} Menit):</div>
        ${renderBulletList(plan.pembukaPoints)}
        <div style="margin-top: 4px; font-weight: bold;">B. Kegiatan Inti \u2014 Fase Memahami (${timing.menitMemahami} Menit):</div>
        ${renderBulletList(plan.intiMemahamiPoints)}
      </div>
    `);
    mengaplikasiBlocks.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 3px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} \u2014 <em>${plan.subFokus}</em>
        </div>
        <div style="margin-top: 3px; font-weight: bold;">Kegiatan Inti \u2014 Fase Mengaplikasi (${model}) &amp; ${programKhas} (${timing.menitMengaplikasi} Menit):</div>
        ${renderBulletList(plan.intiMengaplikasiPoints)}
      </div>
    `);
    merefleksiBlocks.push(`
      <div style="${dividerStyle}">
        <div style="font-weight: bold; margin-bottom: 3px;">
          Pertemuan Ke-${p} dari ${jumlahPertemuan} \u2014 <em>${plan.subFokus}</em>
        </div>
        <div style="margin-top: 3px; font-weight: bold;">A. Kegiatan Inti \u2014 Fase Merefleksi &amp; Evaluasi (${timing.menitMerefleksi} Menit):</div>
        ${renderBulletList(plan.intiMerefleksiPoints)}
        <div style="margin-top: 4px; font-weight: bold;">B. Kegiatan Penutup (${timing.menitPenutup} Menit):</div>
        ${renderBulletList(plan.penutupPoints)}
      </div>
    `);
  }
  const memahamiHtml = memahamiBlocks.join("");
  const mengaplikasiHtml = mengaplikasiBlocks.join("");
  const merefleksiHtml = merefleksiBlocks.join("");
  const full015 = buildExactAthirahModulHtml({
    ...formData,
    sertakanKop: formData.sertakanKop,
    sertakanTtd: formData.sertakanTtd,
    sertakanLampiran017: formData.sertakanLampiran017,
    sertakanLkpd: formData.sertakanLkpd
  });
  const ttdIndex = full015.indexOf('<table class="ttd-table"');
  const lampiranIndex = full015.indexOf('<div class="page-break"');
  const tailStart = ttdIndex !== -1 ? ttdIndex : lampiranIndex;
  const tailHtml = tailStart !== -1 ? full015.slice(tailStart) : "</div>";
  return `
    <div class="athirah-modul-015-wrapper" style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; line-height: 1.35;">
      ${kop015Html}

      <div style="text-align: center; font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; line-height: 1.35; margin: 8px 0 6px 0; color: #000000;">
        <div>Format Modul Ajar 2</div>
        <div>Sekolah Islam Athirah</div>
        <div style="margin-top: 6px;">Identitas</div>
      </div>

      <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; margin-bottom: 10px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000;">
        <tbody>
          <tr>
            <td style="${tdBase} width: 22%; font-weight: bold;">Unit / Satuan Pendidikan</td>
            <td style="${tdBase} width: 28%;">${namaSekolah}</td>
            <td style="${tdBase} width: 22%; font-weight: bold;">Kelas / Fase</td>
            <td style="${tdBase} width: 28%;">${kelas} / ${fase}</td>
          </tr>
          <tr>
            <td style="${tdBase} font-weight: bold;">Nama Penyusun</td>
            <td style="${tdBase}">${namaGuru}</td>
            <td style="${tdBase} font-weight: bold;">Rumpun / Mata Pelajaran</td>
            <td style="${tdBase}">${mapel}</td>
          </tr>
          <tr>
            <td style="${tdBase} font-weight: bold;">Tahun Pelajaran / Semester</td>
            <td style="${tdBase}">${tahunAjaran} / ${semester}</td>
            <td style="${tdBase} font-weight: bold;">Materi Pokok &amp; Alokasi</td>
            <td style="${tdBase}"><strong>${topik}</strong> (${alokasiDisplay})</td>
          </tr>
        </tbody>
      </table>

      <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; margin: 8px 0 4px 0; color: #000000;">
        Identifikasi
      </div>
      <div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; margin-bottom: 10px; color: #000000;">
        <strong>Dimensi Profil Lulusan:</strong> Keimanan &amp; Ketakwaan terhadap Tuhan YME, Penalaran Kritis, Kreativitas, Kolaborasi, Komunikasi, Kemandirian.<br/>
        <strong>Program Khas Sekolah:</strong> <strong>${programKhas}</strong>
      </div>

      <!-- Tabel Format Modul Ajar 2 (4 Kolom x 5 Baris sesuai 015 Formulir-Modul Ajar.docx) -->
      <table class="table-format1-athirah table-format2-athirah" style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000;">
        <thead>
          <tr>
            <th style="${thBlue} width: 22%;">Tujuan Pembelajaran</th>
            <th style="${thBlue} width: 19%;">Asesmen</th>
            <th style="${thBlue} width: 35%;">Aktivitas, Praktik Pedagogi</th>
            <th style="${thBlue} width: 24%;">Media, Sarana, Digital, Lingkungan, Kemitraan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td rowspan="4" style="${tdBase}">
              ${tujuanListHtml}
            </td>
            <td rowspan="4" style="${tdBase}">
              <ul style="margin: 0 0 0 16px; padding: 0;">
                <li style="margin-bottom: 4px;"><strong>Asesmen Formatif Awal:</strong> Pemetaan kesiapan belajar.</li>
                <li style="margin-bottom: 4px;"><strong>Asesmen Proses (LKPD):</strong> Eksplorasi &amp; pemecahan kasus Pertemuan 1\u2013${jumlahPertemuan}.</li>
                <li style="margin-bottom: 4px;"><strong>Unjuk Kerja (${programKhas}):</strong> Rubrik presentasi lisan &amp; argumentasi ilmiah.</li>
                <li><strong>Asesmen Sumatif:</strong> Evaluasi penguasaan materi <em>${topik}</em> (Formulir 017).</li>
              </ul>
            </td>
            <td style="${tdBase}">
              <strong>Memahami</strong>
              <div style="margin-top: 4px;">${memahamiHtml}</div>
            </td>
            <td rowspan="3" style="${tdBase}">
              <ul style="margin: 0 0 0 16px; padding: 0;">
                <li style="margin-bottom: 4px;"><strong>Model:</strong> ${model}</li>
                <li style="margin-bottom: 4px;"><strong>Media &amp; Digital:</strong> LKPD Pertemuan 1\u2013${jumlahPertemuan}, Slide Interaktif, Proyektor/Smart TV.</li>
                <li style="margin-bottom: 4px;"><strong>Lingkungan:</strong> Kelas kolaboratif &amp; mimbar <strong>${programKhas}</strong>.</li>
                <li><strong>Kemitraan:</strong> Kolaborasi sebaya, guru serumpun, dan orang tua.</li>
              </ul>
            </td>
          </tr>
          <tr>
            <td style="${tdBase}">
              <strong>Mengaplikasi</strong>
              <div style="margin-top: 4px;">${mengaplikasiHtml}</div>
            </td>
          </tr>
          <tr>
            <td style="${tdBase}">
              <strong>Merefleksi</strong>
              <div style="margin-top: 4px;">${merefleksiHtml}</div>
            </td>
          </tr>
          <tr>
            <td style="${tdBase}">
              <strong>Deskripsi Integrasi Program Khas (${programKhas})</strong>
              <div style="margin-top: 4px;">
                Setiap pertemuan melatih peserta didik menyusun kerangka gagasan dan mempresentasikan hasil analisis <em>${topik}</em> di depan kelas melalui praktik <strong>${programKhas}</strong> secara runtut, santun, dan komunikatif.
              </div>
            </td>
            <td style="${tdBase}">
              <strong>Spiritualisasi</strong>
              <div style="margin-top: 4px;">${spiritualisasiHtml}</div>
            </td>
          </tr>
        </tbody>
      </table>

      ${tailHtml}
  `;
}
function buildCompleteModulAjarHtml(formData) {
  const formatOutput = formData.formatOutput || "sekolah_format1_iso";
  if (formatOutput === "sekolah_format2_iso") {
    return buildExactAthirahFormat2Html(formData);
  }
  if (formatOutput === "sekolah_format1_iso" || formData.templateCategory === "sekolah") {
    return buildExactAthirahModulHtml(formData);
  }
  const namaSekolah = formData.namaSekolah || "SMP Islam Athirah";
  const namaGuru = formData.namaGuru || "Guru Mata Pelajaran";
  const nipGuru = formData.nipGuru || "-";
  const namaKepsek = formData.namaKepsek || "Kepala Sekolah";
  const nipKepsek = formData.nipKepsek || "-";
  const tempatTtd = formData.tempatTtd || "Makassar";
  const tanggalTtd = formData.tanggalTtd || (/* @__PURE__ */ new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const mapel = formData.mataPelajaran || "Matematika";
  const kelas = formData.kelas || "VIII";
  const fase = formData.fase || "Fase D";
  const topik = formData.topik || "Materi Pokok";
  const waktu = formData.waktu || "4 JP (2 Pertemuan \xD7 2 JP @ 40 Menit)";
  const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
  const alokasiDisplay = formatModulAlokasiDisplay(formData, jumlahPertemuan);
  const model = formData.model || "Problem Based Learning (PBL)";
  const programKhas = formData.programKhas?.trim() || "Public Speaking";
  const karakteristik = formData.karakteristik || "Peserta didik reguler dengan keberagaman kesiapan belajar serta gaya belajar visual, auditori, dan kinestetik.";
  const tujuan = formData.tujuan || `1. Peserta didik mampu memahami dan menganalisis konsep fundamental ${topik} secara mendalam dan bernalar kritis.
2. Peserta didik mampu menerapkan konsep ${topik} untuk memecahkan masalah kontekstual serta mempresentasikannya melalui ${programKhas}.`;
  const tujuanLines = tujuan.split(/\n+/).map((s) => s.replace(/^\d+[\.\)]\s*/, "").trim()).filter(Boolean);
  const thStyle = "border: 1px solid #1e293b; padding: 7px 10px; background-color: #9CC2E5; color: #000000; font-weight: bold; text-align: center;";
  const tdStyle = "border: 1px solid #1e293b; padding: 7px 10px; vertical-align: top; color: #000000;";
  const pertemuanRows = Array.from({ length: jumlahPertemuan }, (_, idx) => {
    const p = idx + 1;
    const timing = parseMeetingTiming(
      waktu,
      jumlahPertemuan,
      formData.jenjang,
      formData.jpPerPertemuan,
      formData.polaJpPerPertemuan,
      p
    );
    const hariP = Array.isArray(formData.hariPertemuanList) && formData.hariPertemuanList.length > 0 ? formData.hariPertemuanList[(p - 1) % formData.hariPertemuanList.length] : "";
    const tujuanPertemuan = tujuanLines[idx % Math.max(1, tujuanLines.length)] || tujuan;
    const plan = buildDetailedMeetingPlan(p, jumlahPertemuan, {
      topik,
      mapel,
      model,
      programKhas,
      karakteristik,
      tujuanPertemuan,
      timing
    });
    return `
      <tr>
        <td style="${tdStyle} text-align: center; font-weight: bold;">
          Pertemuan Ke-${p}<br/>
          <span style="font-size: 9.5pt; font-weight: normal;">(${timing.jpPerPertemuan} JP / ${timing.totalMenit} Menit${hariP ? ` \u2022 ${hariP}` : ""})</span><br/>
          <div style="margin-top: 6px; font-size: 9.5pt; font-weight: normal; text-align: left; background-color: #f8fafc; padding: 4px 6px; border: 1px solid #cbd5e1;">
            <strong>Sub-Fokus:</strong><br/>${plan.subFokus}
          </div>
        </td>
        <td style="${tdStyle}">
          <div style="margin-bottom: 8px;">
            <strong>1. Kegiatan Pembuka / Pendahuluan (${timing.menitPembuka} Menit):</strong>
            ${renderBulletList(plan.pembukaPoints)}
          </div>
          <div style="margin-bottom: 8px;">
            <strong>2. Kegiatan Inti (${timing.menitInti} Menit) \u2014 Model <em>${model}</em> &amp; Pembelajaran Mendalam:</strong>
            <div style="margin: 4px 0 2px 6px; font-weight: bold;">a. Tahap Memahami (${timing.menitMemahami} Menit):</div>
            ${renderBulletList(plan.intiMemahamiPoints)}
            <div style="margin: 6px 0 2px 6px; font-weight: bold;">b. Tahap Mengaplikasi &amp; Unjuk Kerja ${programKhas} (${timing.menitMengaplikasi} Menit):</div>
            ${renderBulletList(plan.intiMengaplikasiPoints)}
            <div style="margin: 6px 0 2px 6px; font-weight: bold;">c. Tahap Merefleksi &amp; Evaluasi (${timing.menitMerefleksi} Menit):</div>
            ${renderBulletList(plan.intiMerefleksiPoints)}
          </div>
          <div>
            <strong>3. Kegiatan Penutup (${timing.menitPenutup} Menit):</strong>
            ${renderBulletList(plan.penutupPoints)}
          </div>
        </td>
      </tr>
    `;
  }).join("");
  const lkpdHtml = formData.sertakanLkpd !== false ? buildPerMeetingLkpdHtml({ ...formData, programKhas }) : "";
  return `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; line-height: 1.4;">
      ${formData.sertakanKop !== false ? `
      <div style="text-align: center; border-bottom: 3px double #000000; padding-bottom: 10px; margin-bottom: 14px;">
        <div style="font-size: 13pt; font-weight: bold; text-transform: uppercase;">${namaSekolah}</div>
        <div style="font-size: 12pt; font-weight: bold; margin-top: 2px;">MODUL AJAR KURIKULUM MERDEKA (${formatOutput.toUpperCase()})</div>
        <div style="font-size: 10pt; margin-top: 2px;">Mata Pelajaran: ${mapel} | Kelas/Fase: ${kelas} (${fase}) | Tahun Pelajaran: ${formData.tahunAjaran || "2025/2026"}</div>
      </div>` : ""}

      <h3 style="font-size: 11.5pt; font-weight: bold; margin: 10px 0 6px 0;">I. INFORMASI UMUM &amp; IDENTIFIKASI</h3>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px;">
        <tbody>
          <tr>
            <td style="${tdStyle} width: 25%; font-weight: bold;">Nama Penyusun</td>
            <td style="${tdStyle} width: 25%;">${namaGuru}</td>
            <td style="${tdStyle} width: 25%; font-weight: bold;">Alokasi Waktu</td>
            <td style="${tdStyle} width: 25%;">${alokasiDisplay}</td>
          </tr>
          <tr>
            <td style="${tdStyle} font-weight: bold;">Topik / Materi Pokok</td>
            <td style="${tdStyle}"><strong>${topik}</strong></td>
            <td style="${tdStyle} font-weight: bold;">Model &amp; Program Khas</td>
            <td style="${tdStyle}">${model} &bull; <strong>${programKhas}</strong></td>
          </tr>
          <tr>
            <td style="${tdStyle} font-weight: bold;">Dimensi Profil Lulusan</td>
            <td colspan="3" style="${tdStyle}">Keimanan &amp; Ketakwaan terhadap Tuhan YME, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Komunikasi.</td>
          </tr>
        </tbody>
      </table>

      <h3 style="font-size: 11.5pt; font-weight: bold; margin: 12px 0 6px 0;">II. TUJUAN &amp; SKENARIO PEMBELAJARAN PER PERTEMUAN</h3>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px;">
        <thead>
          <tr>
            <th style="${thStyle} width: 22%;">Komponen / Pertemuan</th>
            <th style="${thStyle} width: 78%;">Deskripsi Kegiatan Pembelajaran</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="${tdStyle} font-weight: bold; text-align: center;">Tujuan Pembelajaran</td>
            <td style="${tdStyle}">${tujuan.replace(/\n/g, "<br/>")}</td>
          </tr>
          ${pertemuanRows}
        </tbody>
      </table>

      ${formData.sertakanTtd !== false ? `
        <table class="ttd-table" style="width: 100%; border: none !important; margin-top: 20px;">
          <tr style="border: none !important;">
            <td style="width: 50%; border: none !important; text-align: center;">
              Mengetahui,<br/><strong>Kepala Sekolah</strong><br/><br/><br/><br/>
              <strong><u>${namaKepsek}</u></strong><br/>NIP. ${nipKepsek}
            </td>
            <td style="width: 50%; border: none !important; text-align: center;">
              ${tempatTtd}, ${tanggalTtd}<br/><strong>Guru Mata Pelajaran</strong><br/><br/><br/><br/>
              <strong><u>${namaGuru}</u></strong><br/>NIP. ${nipGuru}
            </td>
          </tr>
        </table>
      ` : ""}

      ${lkpdHtml}
    </div>
  `;
}

// server.ts
dotenv.config();
function createApiApp() {
  const app2 = express();
  app2.use(express.json({ limit: "10mb" }));
  const extractPersonalGeminiKey = (req) => {
    const raw = String(req.headers["x-user-gemini-key"] || "").trim();
    return raw.length >= 20 && raw.length <= 200 && /^[\w-]+$/.test(raw) ? raw : "";
  };
  app2.use((req, _res, next) => {
    if (req.url.startsWith("/api/index/")) {
      req.url = req.url.replace("/api/index/", "/api/");
    } else if (req.url.startsWith("/index/")) {
      req.url = req.url.replace("/index/", "/api/");
    } else if (req.url === "/api/index" || req.url === "/index" || req.url === "/api/index.js" || req.url.startsWith("/api/index.js")) {
      req.url = req.originalUrl || req.url;
    }
    next();
  });
  const rateLimitMap = /* @__PURE__ */ new Map();
  const RATE_LIMIT_WINDOW_MS = 60 * 1e3;
  const RATE_LIMIT_MAX_REQUESTS = Number(process.env.AI_RATE_LIMIT_MAX) || 30;
  app2.use(["/api/ai", "/ai"], (req, res, next) => {
    if (req.method === "GET" || req.method === "OPTIONS") return next();
    const personalKey = extractPersonalGeminiKey(req);
    const authHeader = String(req.headers["authorization"] || "");
    const clientId = personalKey ? `ukey_${personalKey.slice(-16)}` : authHeader ? `auth_${authHeader.slice(-24)}` : `ip_${req.ip || req.socket.remoteAddress || "caller"}`;
    const maxAllowedRequests = personalKey ? Math.max(RATE_LIMIT_MAX_REQUESTS, 60) : RATE_LIMIT_MAX_REQUESTS;
    const now = Date.now();
    const clientData = rateLimitMap.get(clientId);
    if (!clientData || now > clientData.resetAt) {
      rateLimitMap.set(clientId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return next();
    }
    if (clientData.count >= maxAllowedRequests) {
      const waitSeconds = Math.ceil((clientData.resetAt - now) / 1e3);
      return res.status(429).json({
        status: "error",
        code: "RATE_LIMIT_EXCEEDED",
        message: `Terlalu banyak permintaan generasi AI dalam waktu singkat. Mohon tunggu ${waitSeconds} detik sebelum mencoba kembali.`
      });
    }
    clientData.count += 1;
    next();
  });
  const concurrencyBuckets = /* @__PURE__ */ new Map();
  const DEFAULT_GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
  ];
  let modelRotationCursor = 0;
  const createGeminiClient = (apiKey) => new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const acquireConcurrencySlot = async (bucketKey, maxConcurrent, queueTimeoutMs = 25e3) => {
    let bucket = concurrencyBuckets.get(bucketKey);
    if (!bucket) {
      bucket = { active: 0, waiters: [] };
      concurrencyBuckets.set(bucketKey, bucket);
    }
    if (bucket.active < maxConcurrent) {
      bucket.active += 1;
    } else {
      await new Promise((resolve, reject) => {
        let settled = false;
        const onGrant = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          const idx = bucket.waiters.indexOf(onGrant);
          if (idx >= 0) bucket.waiters.splice(idx, 1);
          reject(new Error("Antrean permintaan AI penuh sementara. Silakan ulangi sesaat lagi."));
        }, queueTimeoutMs);
        bucket.waiters.push(onGrant);
      });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const nextWaiter = bucket.waiters.shift();
      if (nextWaiter) {
        nextWaiter();
      } else {
        bucket.active = Math.max(0, bucket.active - 1);
        if (bucket.active === 0) {
          concurrencyBuckets.delete(bucketKey);
        }
      }
    };
  };
  const generateAiText = async (req, promptText) => {
    const personalKey = extractPersonalGeminiKey(req);
    const serverKey = (process.env.GEMINI_API_KEY || "").trim();
    const clientEntries = [];
    if (personalKey) {
      clientEntries.push({
        apiKey: personalKey,
        slotKey: `ukey_${personalKey.slice(-16)}`,
        maxConc: 6
      });
    }
    if (serverKey && serverKey !== personalKey) {
      clientEntries.push({
        apiKey: serverKey,
        slotKey: "shared_server",
        maxConc: 4
      });
    }
    if (clientEntries.length === 0) {
      throw new Error("GEMINI_API_KEY environment variable is missing.");
    }
    const envModels = process.env.GEMINI_MODEL_CANDIDATES ? process.env.GEMINI_MODEL_CANDIDATES.split(",").map((m) => m.trim()).filter(Boolean) : [];
    const baseModels = envModels.length > 0 ? envModels : DEFAULT_GEMINI_MODELS;
    const startIdx = modelRotationCursor % baseModels.length;
    modelRotationCursor = (modelRotationCursor + 1) % 1e6;
    const rotatedModels = baseModels.map((_, i) => baseModels[(startIdx + i) % baseModels.length]);
    let lastError = null;
    for (const entry of clientEntries) {
      const release = await acquireConcurrencySlot(entry.slotKey, entry.maxConc);
      try {
        const ai = createGeminiClient(entry.apiKey);
        const unavailableModels = /* @__PURE__ */ new Set();
        let keyRejected = false;
        for (let pass = 0; pass < 2; pass++) {
          let sawTransientInPass = false;
          for (const modelCandidate of rotatedModels) {
            if (unavailableModels.has(modelCandidate)) continue;
            try {
              const interaction = await ai.interactions.create({
                model: modelCandidate,
                input: promptText,
                store: false
              });
              return interaction.output_text || "";
            } catch (err) {
              lastError = err;
              const status = err?.status || err?.code || err?.error?.code;
              const errMsg = String(err?.message || err || "");
              const isAuthError = status === 401 || status === 403 || /401|403|UNAUTHENTICATED|PERMISSION_DENIED|ACCESS_TOKEN_TYPE_UNSUPPORTED|API key not valid|API_KEY_INVALID/i.test(errMsg);
              if (isAuthError) {
                keyRejected = true;
                break;
              }
              const isModelNotFound = status === 404 || /404|not found|is not supported/i.test(errMsg);
              if (isModelNotFound) {
                unavailableModels.add(modelCandidate);
                continue;
              }
              const isTransient = status === 429 || status === 503 || status === 500 || /429|503|UNAVAILABLE|high demand|resource exhausted|Quota exceeded|RESOURCE_EXHAUSTED|rate-limits/i.test(errMsg);
              if (isTransient) {
                sawTransientInPass = true;
                continue;
              }
            }
          }
          if (keyRejected) break;
          if (pass === 0 && sawTransientInPass) {
            const jitterMs = 2200 + Math.floor(Math.random() * 1800);
            await new Promise((resolve) => setTimeout(resolve, jitterMs));
          } else {
            break;
          }
        }
      } finally {
        release();
      }
    }
    throw lastError || new Error("Layanan AI sedang sibuk. Silakan coba beberapa saat lagi.");
  };
  app2.get(["/api/health", "/health"], (_req, res) => {
    res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app2.post(["/api/ai/generate-modul", "/ai/generate-modul"], async (req, res) => {
    try {
      const formData = req.body || {};
      const formatOutput = formData.formatOutput || "standar_merdeka";
      const sertakanKop = formData.sertakanKop !== false;
      const sertakanTtd = formData.sertakanTtd !== false;
      const sertakanLkpd = formData.sertakanLkpd !== false;
      const namaGuru = formData.namaGuru || "Guru Pengampu, S.Pd.";
      const nipGuru = formData.nipGuru || "-";
      const namaSekolah = formData.namaSekolah || "SMP Negeri 3 Kerinci";
      const alamatSekolah = formData.alamatSekolah || "Jalan Raya Lintas Sungai Penuh";
      const pemerintah = formData.pemerintah || "PEMERINTAH KABUPATEN / KOTA";
      const namaKepsek = formData.namaKepsek || "Kepala Sekolah, M.Pd.";
      const nipKepsek = formData.nipKepsek || "-";
      const tempatTtd = formData.tempatTtd || "Kerinci";
      const tanggalTtd = formData.tanggalTtd || (/* @__PURE__ */ new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
      const metodeText = formData.metode && formData.metode.trim() ? formData.metode.trim() : "Diskusi kelompok, tanya jawab interaktif, penugasan studi kasus, presentasi, dan refleksi terbimbing";
      const safeJumlahPertemuan = Math.min(
        MAX_MEETINGS_PER_BAB,
        Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2)
      );
      const waktuLabelForPrompt = formatModulAlokasiDisplay(formData, safeJumlahPertemuan);
      const commonRules = `
ATURAN FORMAT DOKUMEN HTML:
1. Hasilkan MURNI KODE HTML TANPA MARKDOWN (DILARANG menggunakan \\\`\\\`\\\`html, \\\`\\\`\\\`, tanda pagar #, atau simbol markdown). Gunakan tag HTML murni (<h1>, <h2>, <h3>, <h4>, <p>, <table>, <tr>, <th>, <td>, <ul>, <li>, <strong>, <em>).
2. TAMPILAN TABEL: Setiap elemen <th> WAJIB memiliki styling inline: style="background-color:#1a3a5c; color:#ffffff; font-weight:bold; text-align:center; padding:8px 10px; border:1px solid #1a3a5c;"
3. TAMPILAN CELL: Setiap elemen <td> WAJIB memiliki styling inline: style="border:1px solid #cbd5e1; padding:6px 10px; font-size:11pt; color:#1e293b;"
4. DILARANG KERAS MENAMBAHKAN TEKS WATERMARK ATAU HAK CIPTA SEPERTI "Hak Cipta EdAdmin Pro" DI AKHIR DOKUMEN.
5. DILARANG KERAS MENYINGKAT PENJELASAN ATAU MENULIS SATU KALIMAT SAJA PADA KEGIATAN PEMBELAJARAN. Pada SETIAP PERTEMUAN (Pertemuan 1 s.d. ${formData.jumlahPertemuan || "2"}), WAJIB jabarkan secara LENGKAP, OPERASIONAL, DIBERI NOMOR URUT (1., 2., 3., dst. pada setiap butir kegiatan), dan BERBEDA SUB-FOKUS ANTAR PERTEMUAN dalam 3 bagian terpisah:
   a) Kegiatan Pembuka / Pendahuluan: WAJIB memuat 5 poin bernomor (1. s.d. 5.) dengan struktur persis seperti berikut:
      1. Guru mengucapkan salam yang hangat dan memimpin doa bersama untuk mengawali kegiatan. [PM: Mindful]
      2. Guru mengecek kehadiran siswa dan menanyakan kondisi emosional mereka (misal: dengan emoticon). [PM: Joyful]
      3. Guru menyampaikan Tujuan Pembelajaran (TP) dan alur kegiatan yang akan dilakukan.
      4. Motivasi: Guru memaparkan kegunaan praktis mempelajari '${formData.topik || "Materi Pokok"}' di dunia nyata. [PM: Meaningful]
      5. Apersepsi: Guru mengaitkan materi pertemuan sebelumnya (atau pengetahuan awal siswa) dengan topik '${formData.topik || "Materi Pokok"}'.
   b) Kegiatan Inti: WAJIB diberi nomor urut (1., 2., 3., 4., 5., 6., dst.), minimal 6 poin penjelasan lengkap mengikuti sintaks model pembelajaran ${formData.model || "PBL"}, fase Memahami\u2013Mengaplikasi\u2013Merefleksi [PM: Mindful / Meaningful / Joyful], diferensiasi belajar, pengerjaan LKPD Pertemuan Ke-p, serta integrasi Program Khas ${formData.programKhas || "Public Speaking"}.
   c) Kegiatan Penutup: WAJIB diberi nomor urut (1., 2., 3., 4.), minimal 4 poin penjelasan lengkap meliputi penyimpulan mandiri [PM: Meaningful], refleksi metakognitif guru & siswa [PM: Mindful], tindak lanjut/informasi pertemuan berikutnya [PM: Meaningful], serta doa & salam penutup [PM: Joyful].
6. DILARANG MENCANTUMKAN KEGIATAN P5 (Projek Penguatan Profil Pelajar Pancasila). Fokuskan penuh pada pembelajaran intrakurikuler, 8 Dimensi Profil Lulusan (Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi), dan Program Khas ${formData.programKhas || "Public Speaking"}.
7. ${sertakanKop ? `Sertakan Kop Satuan Pendidikan Resmi di bagian atas:
<div style="text-align:center; border-bottom:3px double #000000; padding-bottom:10px; margin-bottom:20px;">
  <h3 style="margin:0; font-size:12pt; text-transform:uppercase; font-weight:bold; letter-spacing:0.5px;">${pemerintah}</h3>
  <h2 style="margin:2px 0; font-size:14pt; text-transform:uppercase; font-weight:bold; letter-spacing:1px; color:#1a3a5c;">${namaSekolah}</h2>
  <p style="margin:0; font-size:9.5pt; color:#475569;">${alamatSekolah}</p>
</div>` : ""}
8. ${sertakanTtd ? `Di bagian paling bawah modul ajar, sertakan Lembar Pengesahan Tanda Tangan Sejajar:
<table style="width:100%; border:none; margin-top:35px; page-break-inside:avoid;">
  <tr>
    <td style="border:none; text-align:center; width:50%; vertical-align:top; font-size:11pt;">
      Mengetahui,<br><strong>Kepala Sekolah</strong><br><br><br><br><br>
      <strong><u>${namaKepsek}</u></strong><br>
      NIP. ${nipKepsek}
    </td>
    <td style="border:none; text-align:center; width:50%; vertical-align:top; font-size:11pt;">
      ${tempatTtd}, ${tanggalTtd}<br><strong>Guru Mata Pelajaran</strong><br><br><br><br><br>
      <strong><u>${namaGuru}</u></strong><br>
      NIP. ${nipGuru}
    </td>
  </tr>
</table>` : ""}
`;
      const docNumberIso = formData.docNumberIso || "015/F/KUR/00/IX/2025";
      const kepemimpinan = formData.kepemimpinan || "Kalla Core Values & Kepemimpinan Athirah: Ikhlas, Cepat, Cerdas, Keras";
      const spiritualisasi = formData.spiritualisasi || "";
      const sertakanLampiran017 = formData.sertakanLampiran017 !== false;
      let systemPrompt = "";
      let formatTemplate = "";
      if (formatOutput === "sekolah_format1_iso" || formatOutput === "sekolah_format2_iso") {
        systemPrompt = "";
        formatTemplate = "";
      } else if (formatOutput === "ringkas_1lembar") {
        systemPrompt = `Anda adalah Ahli Kurikulum Nasional Indonesia. Buatkan RPP / MODUL AJAR FORMAT RINGKAS ESENSIAL (1-2 Halaman Praktis) yang padat, aplikatif, dan terstruktur sesuai regulasi penyederhanaan RPP Kemendikbudristek.
Fokus pada 3 Komponen Inti Utama:
1. Tujuan Pembelajaran (Berpusat pada siswa, memuat kompetensi dan materi spesifik).
2. Langkah-Langkah Kegiatan Pembelajaran (Pendahuluan, Inti per sintak model secara ringkas namun jelas, Penutup).
3. Asesmen Pembelajaran (Teknik dan instrumen penilaian Sikap, Pengetahuan, dan Keterampilan).
${commonRules}`;
        formatTemplate = `
<h1 style="text-align:center; font-size:14pt; font-weight:bold; margin-bottom:12px; color:#1a3a5c;">MODUL AJAR RINGKAS (RPP ESENSIAL)</h1>

<table style="width:100%; border-collapse:collapse; margin-bottom:16px;">
  <tr>
    <td style="border:1px solid #cbd5e1; padding:6px; width:22%; font-weight:bold; background-color:#f8fafc;">Satuan Pendidikan</td>
    <td style="border:1px solid #cbd5e1; padding:6px; width:28%;">${namaSekolah}</td>
    <td style="border:1px solid #cbd5e1; padding:6px; width:22%; font-weight:bold; background-color:#f8fafc;">Mata Pelajaran</td>
    <td style="border:1px solid #cbd5e1; padding:6px; width:28%;">${formData.mataPelajaran}</td>
  </tr>
  <tr>
    <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; background-color:#f8fafc;">Fase / Kelas</td>
    <td style="border:1px solid #cbd5e1; padding:6px;">${formData.fase} / Kelas ${formData.kelas}</td>
    <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; background-color:#f8fafc;">Tahun Ajaran</td>
    <td style="border:1px solid #cbd5e1; padding:6px;">${formData.tahunAjaran}</td>
  </tr>
  <tr>
    <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; background-color:#f8fafc;">Topik / Materi</td>
    <td style="border:1px solid #cbd5e1; padding:6px;">${formData.topik}</td>
    <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td>
    <td style="border:1px solid #cbd5e1; padding:6px;">${waktuLabelForPrompt}</td>
  </tr>
  <tr>
    <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; background-color:#f8fafc;">Model & Metode</td>
    <td colspan="3" style="border:1px solid #cbd5e1; padding:6px;">${formData.model} | Metode: ${metodeText}</td>
  </tr>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:14px;">I. TUJUAN PEMBELAJARAN</h2>
<p style="margin-bottom:8px;">Tuliskan tujuan pembelajaran terukur (ABCD / HOTS) yang jelas dan kontekstual.</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:14px;">II. LANGKAH-LANGKAH PEMBELAJARAN LENGKAP PER PERTEMUAN</h2>
(WAJIB jabarkan secara lengkap dan operasional untuk seluruh ${formData.jumlahPertemuan} pertemuan \u2014 Pertemuan 1 s.d. ${formData.jumlahPertemuan}. Setiap pertemuan wajib memuat: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti dengan sintak ${formData.model} & Program Khas ${formData.programKhas || "Public Speaking"} minimal 6 poin penjelasan lengkap, 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN menulis satu kalimat singkat saja, dan DILARANG menyertakan kegiatan P5).

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:14px;">III. ASESMEN PEMBELAJARAN</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <thead>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Aspek</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Teknik Penilaian</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Bentuk Instrumen</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Keterangan</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Sikap (8 Dimensi Profil Lulusan)</td><td>Observasi</td><td>Jurnal Pengamatan Sikap</td><td>Kritis, Kolaboratif, Mandiri, Komunikatif</td></tr>
    <tr><td>Pengetahuan</td><td>Tes Tertulis / Lisan</td><td>Soal HOTS & Kuis</td><td>Pemahaman Konsep</td></tr>
    <tr><td>Keterampilan</td><td>Kinerja / Portofolio</td><td>Rubrik Penilaian Unjuk Kerja</td><td>Aplikasi Praktis</td></tr>
  </tbody>
</table>
`;
      } else if (formatOutput === "kemenag_kbc") {
        systemPrompt = `Anda adalah Ahli Kurikulum Kementerian Agama RI dan Pengembang Modul Ajar Kurikulum Berbasis Cinta (KBC). Susunlah Modul Ajar yang mengintegrasikan Panca Cinta Kemenag serta 10 Nilai Profil Pelajar Rahmatan lil 'Alamin (PPRA: Ta'addub, Qudwah, Muwa\u1E6Danah, Tawassu\u1E6D, Taw\u0101zun, I'tid\u0101l, Mus\u0101wah, Sy\u016Br\u0101, Tas\u0101muh, Tathawwur wa Ibtik\u0101r).
Struktur Modul KBC:
1. INFORMASI UMUM (Identitas, Kompetensi Awal, Panca Cinta & Nilai PPRA, Sarpras, Target Peserta Didik).
2. KOMPONEN INTI (Tujuan Pembelajaran Berbasis Nilai, Pemahaman Bermakna, Pertanyaan Pemantik, Kegiatan Pembelajaran Berdiferensiasi & Penuh Kasih Sayang per Pertemuan).
3. ASESMEN & REFLEKSI (Asesmen Kognitif, Non-Kognitif, Karakter PPRA).
${sertakanLkpd ? "4. LAMPIRAN (LKPD Siswa Penuh Nilai KBC, Rubrik Karakter, Glosarium)." : ""}
${commonRules}`;
        formatTemplate = `
<h1 style="text-align:center; font-size:15pt; font-weight:bold; margin-bottom:14px; color:#1a3a5c;">MODUL AJAR KURIKULUM BERBASIS CINTA (KBC)</h1>
<p style="text-align:center; font-size:10pt; color:#475569; margin-top:-8px; margin-bottom:16px;">Terintegrasi Panca Cinta & 10 Nilai Profil Pelajar Rahmatan Lil 'Alamin (PPRA)</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">A. INFORMASI UMUM</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <tr><td style="font-weight:bold; width:30%; background-color:#f8fafc;">Penyusun / Guru</td><td>${namaGuru} (NIP: ${nipGuru})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Satuan Pendidikan</td><td>${namaSekolah}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Jenjang / Fase / Kelas</td><td>${formData.jenjang} / ${formData.fase} / Kelas ${formData.kelas}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Mata Pelajaran</td><td>${formData.mataPelajaran}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Topik / Materi</td><td>${formData.topik} ${formData.subTopik ? `(${formData.subTopik})` : ""}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td><td>${waktuLabelForPrompt}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Model & Metode</td><td>${formData.model} \u2014 ${metodeText}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Integrasi KBC & PPRA</td><td>Panca Cinta Kemenag & Nilai PPRA (Ta'addub, Qudwah, Tawassu\u1E6D, Sy\u016Br\u0101, dll)</td></tr>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">B. KOMPONEN INTI</h2>
<h3>1. Tujuan Pembelajaran</h3>
<p>Tujuan pembelajaran yang mengintegrasikan kompetensi kognitif/keterampilan dan internalisasi nilai kasih sayang.</p>
<h3>2. Pemahaman Bermakna</h3>
<h3>3. Pertanyaan Pemantik Berorientasi Hikmah</h3>
<h3>4. Kegiatan Pembelajaran Bermakna per Pertemuan (Pertemuan 1 sampai ${formData.jumlahPertemuan})</h3>
(WAJIB jabarkan secara detail setiap pertemuan dari Pertemuan 1 s.d. ${formData.jumlahPertemuan} dengan sub-fokus materi berbeda. Setiap pertemuan WAJIB memuat Kegiatan Pembuka minimal 4 poin lengkap, Kegiatan Inti minimal 6 poin lengkap sesuai sintak ${formData.model} & praktik ${formData.programKhas || "Public Speaking"}, serta Kegiatan Penutup minimal 4 poin lengkap. DILARANG menyingkat jadi 1 kalimat dan DILARANG memasukkan kegiatan P5).

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">C. ASESMEN & EVALUASI</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <thead>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Jenis Asesmen</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Bentuk & Teknik</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Kriteria Ketuntasan</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Asesmen Diagnostik</td><td>Tanya Jawab & Pengamatan Awal</td><td>Mengetahui kesiapan & suasana hati siswa</td></tr>
    <tr><td>Asesmen Formatif</td><td>Observasi LKPD & Kinerja Kelompok</td><td>Antusiasme, kolaborasi, dan pemahaman konsep</td></tr>
    <tr><td>Asesmen Sumatif</td><td>Tes Tulis / Penugasan Proyek KBC</td><td>Penguasaan materi & aplikasi nilai dalam kehidupan</td></tr>
  </tbody>
</table>

${sertakanLkpd ? `
<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">D. LAMPIRAN LKPD & BAHAN AJAR</h2>
<h3>1. Lembar Kerja Peserta Didik (LKPD) Penuh Makna</h3>
<p>Petunjuk dan soal aplikatif siap cetak untuk siswa.</p>
<h3>2. Glosarium & Daftar Pustaka</h3>
` : ""}
`;
      } else if (formatOutput === "deep_learning") {
        systemPrompt = `Anda adalah Ahli Kurikulum dan Desain Pembelajaran Mendalam (Deep Learning Specialist).
Susunlah MODUL AJAR DEEP LEARNING (PEMBELAJARAN MENDALAM) yang komprehensif, berbasis 3 Dimensi Utama:
- Mindful Learning (Olah Pikir: Kesadaran Penuh, Fokus, Berpikir Kritis).
- Meaningful Learning (Olah Rasa: Relevansi Kontekstual, Makna Kehidupan Nyata).
- Joyful Learning (Olah Karsa: Menggembirakan, Menyenangkan, Kolaboratif, Produktif).

Setiap tahapan pembelajaran mengintegrasikan 3 Fase:
1. Memahami (Concept Acquisition)
2. Mengaplikasi (Contextual Application)
3. Merefleksi (Metacognitive Reflection)
${sertakanLkpd ? "Wajib sertakan LKPD Interaktif dan rubrik evaluasi siap pakai." : ""}
${commonRules}`;
        formatTemplate = `
<h1 style="text-align:center; font-size:15pt; font-weight:bold; margin-bottom:14px; color:#1a3a5c;">MODUL AJAR DEEP LEARNING (PEMBELAJARAN MENDALAM)</h1>
<p style="text-align:center; font-size:10pt; color:#475569; margin-top:-8px; margin-bottom:16px;">Prinsip Pembelajaran: Mindful, Meaningful, dan Joyful Learning</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">A. INFORMASI UMUM</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <tr><td style="font-weight:bold; width:28%; background-color:#f8fafc;">Nama Sekolah</td><td>${namaSekolah}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Nama Penyusun</td><td>${namaGuru} (NIP: ${nipGuru})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Tahun Ajaran</td><td>${formData.tahunAjaran}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Jenjang / Fase / Kelas</td><td>${formData.jenjang} / ${formData.fase} / Kelas ${formData.kelas}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Mata Pelajaran</td><td>${formData.mataPelajaran}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Topik & Sub-Topik</td><td>${formData.topik} ${formData.subTopik ? `- ${formData.subTopik}` : ""}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td><td>${waktuLabelForPrompt}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Model Pembelajaran</td><td>${formData.model} (Pendekatan Deep Learning)</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Metode Pembelajaran</td><td>${metodeText}</td></tr>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">B. TUJUAN & DIMENSI DEEP LEARNING</h2>
<p>Uraikan Tujuan Pembelajaran (HOTS), Pemahaman Bermakna (Meaningful), dan Pertanyaan Pemantik (Mindful).</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">C. PEMETAAN KESIAPAN & ASESMEN DIAGNOSTIK</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <thead>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Kategori Kesiapan</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Karakteristik Siswa</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Intervensi / Scaffolding</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Fondasi (Perlu Bimbingan)</td><td>Belum memahami konsep dasar</td><td>Pendampingan intensif & contoh visual konkret</td></tr>
    <tr><td>Cakap (Sesuai Standar)</td><td>Memahami sebagian besar konsep</td><td>Tantangan aplikasi mandiri & diskusi kelompok</td></tr>
    <tr><td>Mahir (Pengayaan)</td><td>Mampu menganalisis tingkat tinggi</td><td>Tutor sebaya & studi kasus kompleks</td></tr>
  </tbody>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">D. SKENARIO PENGALAMAN BELAJAR LENGKAP PER PERTEMUAN (PERTEMUAN 1 s.d. ${formData.jumlahPertemuan})</h2>
<p><em>(WAJIB uraikan secara mendalam dan operasional per pertemuan dari Pertemuan 1 sampai ${formData.jumlahPertemuan} dengan sub-fokus materi berjenjang. Setiap pertemuan WAJIB terdiri dari: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti meliputi Fase Memahami, Fase Mengaplikasi dengan sintak ${formData.model} & unjuk kerja ${formData.programKhas || "Public Speaking"}, serta Fase Merefleksi minimal 6 poin penjelasan lengkap, dan 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN menulis satu kalimat singkat saja dan DILARANG mencantumkan kegiatan P5).</em></p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">E. ASESMEN AUTENTIK & RUBRIK</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <thead>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Aspek</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Teknik</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Instrumen</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Kriteria</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Mindful (Karakter)</td><td>Observasi Jurnal</td><td>Lembar Catatan Perilaku</td><td>Fokus, kritis, reflektif</td></tr>
    <tr><td>Meaningful (Konsep)</td><td>Tes Tertulis / Lisan</td><td>Soal Analisis Kontekstual</td><td>Paham hubungan konsep & fakta</td></tr>
    <tr><td>Joyful (Praktik)</td><td>Kinerja / Portofolio</td><td>Rubrik Produk Kreatif</td><td>Hasil kerja kolaboratif aplikatif</td></tr>
  </tbody>
</table>

${sertakanLkpd ? `
<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">F. BAHAN AJAR & LKPD INTERAKTIF SIAP PAKAI</h2>
<h3>1. Ringkasan Bahan Ajar Esensial</h3>
<h3>2. LKPD (Lembar Kerja Peserta Didik)</h3>
<p>Soal kasus dan instruksi kerja siap dikerjakan siswa.</p>
` : ""}
`;
      } else {
        systemPrompt = `Anda adalah Ahli Kurikulum Nasional Indonesia dan Pengembang Perangkat Ajar Resmi Kurikulum Merdeka.
Susunlah MODUL AJAR KURIKULUM MERDEKA LENGKAP & RESMI yang berstandar nasional sesuai Panduan Pembelajaran dan Asesmen (PPA) Kemendikbudristek RI.
Modul Ajar harus memuat 3 Bagian Utama yang lengkap dan berbobot:
BAGIAN I: INFORMASI UMUM
- Identitas Modul (Penyusun, NIP, Satuan Pendidikan, Tahun Ajaran, Jenjang/Fase/Kelas, Alokasi Waktu).
- Kompetensi Awal.
- 8 Dimensi Profil Lulusan (Keimanan & Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi). TANPA kegiatan P5.
- Program Khas Sekolah: ${formData.programKhas || "Public Speaking"}.
- Sarana dan Prasarana Pembelajaran.
- Target Peserta Didik (Reguler/Tipikal, Kesulitan Belajar, Pencapaian Tinggi).
- Model & Metode Pembelajaran yang Digunakan.

BAGIAN II: KOMPONEN INTI
- Tujuan Pembelajaran (Spesifik, Terukur, HOTS).
- Pemahaman Bermakna (Relevansi Konsep dalam Dunia Nyata).
- Pertanyaan Pemantik (Memicu Rasa Ingin Tahu dan Nalar Kritis).
- Persiapan Pembelajaran.
- Kegiatan Pembelajaran Rinci & Lengkap per Pertemuan (Pertemuan 1 sampai ${formData.jumlahPertemuan}):
  Setiap pertemuan WAJIB berbeda sub-fokus materinya dan memuat 3 bagian lengkap dengan banyak poin penjelasan operasional (TIDAK boleh hanya satu kalimat):
  a. Kegiatan Pembuka / Pendahuluan (minimal 4 poin penjelasan lengkap: Orientasi & Doa/Mindful, Asesmen Awal/Reviu Pertemuan Sebelumnya, Apersepsi Kontekstual & Pertanyaan Pemantik, Penyampaian Tujuan & Target ${formData.programKhas || "Public Speaking"}).
  b. Kegiatan Inti (minimal 6 poin penjelasan lengkap mengikuti sintak Model ${formData.model}, tahap Memahami\u2013Mengaplikasi\u2013Merefleksi, Diferensiasi Pembelajaran, pengerjaan LKPD Pertemuan Ke-p, dan Unjuk Kerja ${formData.programKhas || "Public Speaking"}).
  c. Kegiatan Penutup (minimal 4 poin penjelasan lengkap: Penyimpulan Mandiri, Refleksi Metakognitif Guru & Siswa, Umpan Balik & Tindak Lanjut Pertemuan Berikutnya, Doa & Salam Penutup).
- Asesmen Pembelajaran (Diagnostik, Formatif, Sumatif) disertai tabel rubrik.
- Pengayaan dan Remedial.
- Refleksi Guru dan Peserta Didik.

${sertakanLkpd ? `BAGIAN III: LAMPIRAN
- Lembar Kerja Peserta Didik (LKPD) Siap Pakai secara utuh.
- Bahan Bacaan Pendidik dan Peserta Didik.
- Glosarium Istilah Penting.
- Daftar Pustaka.` : ""}

${commonRules}`;
        formatTemplate = `
<h1 style="text-align:center; font-size:15pt; font-weight:bold; margin-bottom:14px; color:#1a3a5c;">MODUL AJAR KURIKULUM MERDEKA</h1>
<p style="text-align:center; font-size:10.5pt; color:#475569; margin-top:-8px; margin-bottom:16px;">Dokumen Perencanaan Pembelajaran Berpusat pada Peserta Didik</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:16px;">I. INFORMASI UMUM</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <tr>
    <td style="font-weight:bold; width:30%; background-color:#f8fafc;">Nama Penyusun</td>
    <td>${namaGuru} ${nipGuru !== "-" ? `(NIP: ${nipGuru})` : ""}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Satuan Pendidikan</td>
    <td>${namaSekolah}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Tahun Pelajaran</td>
    <td>${formData.tahunAjaran}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Jenjang / Fase / Kelas</td>
    <td>${formData.jenjang} / ${formData.fase} / Kelas ${formData.kelas}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Mata Pelajaran</td>
    <td>${formData.mataPelajaran}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Topik / Materi Pokok</td>
    <td>${formData.topik} ${formData.subTopik ? `(${formData.subTopik})` : ""}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td>
    <td>${waktuLabelForPrompt}</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Kompetensi Awal</td>
    <td>Kemampuan prasyarat yang perlu dikuasai peserta didik sebelum mempelajari materi ini.</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Dimensi Profil Lulusan</td>
    <td>Keimanan &amp; Ketakwaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Komunikasi.</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Program Khas Sekolah</td>
    <td><strong>${formData.programKhas || "Public Speaking"}</strong></td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Sarana & Prasarana</td>
    <td>Buku teks, perangkat digital, LCD/Proyektor, jaringan internet, dan lembar kerja.</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Target Peserta Didik</td>
    <td>Peserta didik reguler/tipikal, dengan pendekatan diferensiasi bimbingan dan pengayaan.</td>
  </tr>
  <tr>
    <td style="font-weight:bold; background-color:#f8fafc;">Model & Metode Pembelajaran</td>
    <td>Model: ${formData.model} | Metode: ${metodeText}</td>
  </tr>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:16px;">II. KOMPONEN INTI</h2>
<h3>A. Tujuan Pembelajaran</h3>
<p>Tuliskan Tujuan Pembelajaran yang spesifik, terukur, berfokus pada peserta didik (ABCD) dan menstimulasi HOTS.</p>

<h3>B. Pemahaman Bermakna</h3>
<p>Manfaat dan relevansi materi ini yang dapat diaplikasikan peserta didik dalam kehidupan nyata.</p>

<h3>C. Pertanyaan Pemantik</h3>
<p>3-4 butir pertanyaan terbuka untuk menumbuhkan nalar kritis dan rasa ingin tahu.</p>

<h3>D. Kegiatan Pembelajaran Berdiferensiasi Lengkap per Pertemuan (Pertemuan 1 s.d. ${formData.jumlahPertemuan})</h3>
(WAJIB jabarkan secara lengkap, detail, dan terstruktur untuk setiap pertemuan dari Pertemuan 1 sampai ${formData.jumlahPertemuan} dengan sub-fokus materi yang progresif. Setiap pertemuan WAJIB memiliki: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti sesuai sintak model ${formData.model} & praktik ${formData.programKhas || "Public Speaking"} minimal 6 poin penjelasan lengkap, dan 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN disingkat menjadi satu kalimat dan DILARANG memasukkan kegiatan P5).

<h3>E. Asesmen Pembelajaran</h3>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <thead>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Bentuk Asesmen</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Teknik Penilaian</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Instrumen Penilaian</th>
      <th style="background-color:#1a3a5c; color:#ffffff; padding:6px 8px;">Kriteria Ketuntasan</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Diagnostik</td><td>Tanya jawab lisan & kuis singkat</td><td>Daftar Pertanyaan Diagnostik</td><td>Mengetahui kesiapan awal murid</td></tr>
    <tr><td>Formatif</td><td>Observasi unjuk kerja & LKPD</td><td>Lembar Observasi & Rubrik LKPD</td><td>Nilai capaian proses >= 75</td></tr>
    <tr><td>Sumatif</td><td>Tes tertulis akhir topik</td><td>Soal Pilihan Ganda & Uraian HOTS</td><td>Nilai ketuntasan tujuan belajar</td></tr>
  </tbody>
</table>

<h3>F. Pengayaan dan Remedial</h3>
<p>Program pengayaan untuk peserta didik berkemampuan tinggi dan program remedi terfokus bagi peserta didik yang memerlukan bimbingan tambahan.</p>

<h3>G. Refleksi Guru dan Peserta Didik</h3>
<p>Pertanyaan reflektif untuk mengevaluasi efektivitas pembelajaran dan pengalaman belajar peserta didik.</p>

${sertakanLkpd ? `
<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:16px;">III. LAMPIRAN</h2>
<h3>A. Lembar Kerja Peserta Didik (LKPD) Siap Pakai</h3>
<div style="border:1px solid #cbd5e1; padding:12px; border-radius:6px; background-color:#f8fafc; margin-bottom:12px;">
  <p style="text-align:center; font-weight:bold; margin-bottom:6px;">LEMBAR KERJA PESERTA DIDIK (LKPD)</p>
  <p style="font-size:10pt;">Nama Siswa / Kelompok: ....................................................<br>Kelas: ${formData.kelas} | Topik: ${formData.topik}</p>
  <p style="font-weight:bold; font-size:10.5pt; margin-top:8px;">Petunjuk Pengerjaan & Soal Studi Kasus:</p>
  (Buat minimal 3-5 soal kontekstual dan tugas proyek/diskusi yang langsung bisa dikerjakan siswa).
</div>

<h3>B. Bahan Bacaan Guru & Peserta Didik</h3>
<p>Rangkuman materi esensial yang ringkas dan padat untuk dipelajari.</p>

<h3>C. Glosarium</h3>
<p>Daftar istilah penting dan definisinya.</p>

<h3>D. Daftar Pustaka</h3>
<p>Referensi buku teks, modul resmi Kemendikbudristek, dan sumber belajar tepercaya.</p>
` : ""}
`;
      }
      const userPrompt = `DATA MODUL AJAR (CAKUPAN 1 BAB UTUH DARI AWAL HINGGA AKHIR PERTEMUAN):
- Format Dokumen yang Diminta: ${formatOutput}
- Nama Guru: ${namaGuru} (NIP: ${nipGuru})
- Satuan Pendidikan: ${namaSekolah} (${alamatSekolah})
- Pemerintah / Dinas: ${pemerintah}
- Tahun Ajaran: ${formData.tahunAjaran || "2026/2027"}
- Jenjang: ${formData.jenjang || "SMP"}
- Fase: ${formData.fase || "Fase D (Kelas 7-9)"}
- Kelas: ${formData.kelas || "VII"}
- Alokasi Waktu: ${formData.waktu || "4 x 45 JP"}${formData.rosterRingkasan ? `
- Pola Roster Mingguan: ${formData.rosterRingkasan}` : ""}${Array.isArray(formData.polaJpPerPertemuan) && formData.polaJpPerPertemuan.length > 0 ? `
- Pembagian JP Tiap Pertemuan Berurutan: ${formData.polaJpPerPertemuan.map((jp, i) => `Pertemuan ${i + 1} (${jp} JP)`).join(", ")}` : ""}
- Mata Pelajaran: ${formData.mataPelajaran || "Umum"}
- Bab / Topik Utama (1 Bab Penuh): ${formData.topik || "Topik Pembelajaran"}
- Jumlah Pertemuan Bab: ${formData.jumlahPertemuan || "2"} Pertemuan (Jelaskan seluruh pertemuan 1 s.d. ${formData.jumlahPertemuan || "2"} secara berurutan dan mendalam dari awal hingga penuntasan bab)
- Model Pembelajaran: ${formData.model || "Problem Based Learning (PBL)"}
- Metode Pembelajaran: ${metodeText}
- Tujuan Pembelajaran (TP) Bab: ${formData.tujuan || "Siswa dapat menganalisis dan menerapkan konsep materi bab secara kritis, mandiri, dan bermakna."}
- Karakteristik Murid: ${formData.karakteristik || "Heterogen, siap belajar aktif."}

INSTRUKSI KHUSUS CAKUPAN 1 BAB PENUH:
- Modul Ajar ini mencakup 1 Bab penuh dari awal sampai akhir materi sesuai alokasi waktu perangkat ajar (${formData.waktu || "4 x 45 JP"}, ${formData.jumlahPertemuan || "2"} Pertemuan).
- Seluruh pertemuan (Pertemuan 1 s.d. ${formData.jumlahPertemuan || "2"}) WAJIB dijabarkan lengkap, operasional, dan detail \u2014 BUKAN satu kalimat ringkas. Setiap pertemuan wajib memuat Kegiatan Pembuka (min. 4 poin lengkap), Kegiatan Inti (min. 6 poin lengkap sesuai sintaks model ${formData.model || "PBL"}, prinsip Mindful-Meaningful-Joyful, dan Program Khas ${formData.programKhas || "Public Speaking"}), serta Kegiatan Penutup (min. 4 poin lengkap).
- DILARANG menyertakan kegiatan P5 / Projek Penguatan Profil Pelajar Pancasila. Gunakan 8 Dimensi Profil Lulusan.
- Lengkapi dengan asesmen formatif berkala dan asesmen sumatif penutup bab.

FORMAT WAJIB LAYOUT HTML:
${formatTemplate}`;
      let text = "";
      if (formatOutput === "sekolah_format1_iso" || formatOutput === "sekolah_format2_iso" || formData.templateCategory === "sekolah") {
        text = buildCompleteModulAjarHtml({
          ...formData,
          formatOutput,
          namaGuru,
          nipGuru,
          namaSekolah,
          alamatSekolah,
          pemerintah,
          namaKepsek,
          nipKepsek,
          tempatTtd,
          tanggalTtd,
          docNumberIso,
          programKhas: formData.programKhas || "Public Speaking",
          kepemimpinan,
          spiritualisasi,
          sertakanKop,
          sertakanTtd,
          sertakanLampiran017,
          sertakanLkpd
        });
      } else {
        try {
          const timeoutPromise = new Promise(
            (_, reject) => setTimeout(() => reject(new Error("AI generation timed out after 45s")), 45e3)
          );
          const rawGenerated = await Promise.race([
            generateAiText(req, `${systemPrompt}

${userPrompt}`),
            timeoutPromise
          ]);
          text = (rawGenerated || "").replace(/```[a-zA-Z]*\n?/g, "").replace(/```/g, "").replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\*(.*?)\*/g, "<em>$1</em>").replace(/^#+\s*(.*?)$/gm, "<h3>$1</h3>").replace(/`/g, "").trim();
          if (sertakanLkpd && !text.includes("lkpd-pertemuan-container")) {
            text += buildPerMeetingLkpdHtml({
              ...formData,
              namaSekolah,
              namaGuru,
              programKhas: formData.programKhas || "Public Speaking"
            });
          }
        } catch (aiErr) {
          console.warn("Notice: Gemini API notice on generate-modul, activating standard engine:", aiErr?.message || aiErr);
          text = buildCompleteModulAjarHtml({
            ...formData,
            namaGuru,
            nipGuru,
            namaSekolah,
            alamatSekolah,
            pemerintah,
            namaKepsek,
            nipKepsek,
            tempatTtd,
            tanggalTtd,
            programKhas: formData.programKhas || "Public Speaking",
            sertakanKop,
            sertakanTtd,
            sertakanLkpd
          });
        }
      }
      res.json({ status: "success", html: text });
    } catch (error) {
      console.warn("Fallback notice in generate-modul:", error?.message || error);
      const fallbackHtml = buildCompleteModulAjarHtml({
        ...req.body || {},
        programKhas: req.body?.programKhas || "Public Speaking"
      });
      res.json({ status: "success", html: fallbackHtml });
    }
  });
  app2.post(["/api/ai/generate-lkpd", "/ai/generate-lkpd"], (req, res) => {
    try {
      const formData = req.body || {};
      const targetMeeting = formData.selectedMeeting || formData.pertemuanTarget;
      const html = buildPerMeetingLkpdHtml(
        {
          ...formData,
          programKhas: formData.programKhas || "Public Speaking"
        },
        {
          selectedMeeting: targetMeeting ? Number(targetMeeting) : void 0,
          standalone: true
        }
      );
      res.json({ status: "success", html });
    } catch (err) {
      res.status(500).json({ status: "error", message: err?.message || "Gagal menyusun LKPD per pertemuan." });
    }
  });
  app2.post(["/api/ai/chat-asisten", "/ai/chat-asisten"], async (req, res) => {
    try {
      const { message, context } = req.body;
      const systemPrompt = `Anda adalah "EdAdmin AI Assistant", asisten kecerdasan buatan khusus administrasi guru dan pendidik profesional di Indonesia.
Tugas Anda membantu guru dalam:
1. Merumuskan ide RPP, alur tujuan pembelajaran (ATP), dan rubrik asesmen.
2. Memberikan ide metode pengajaran kreatif, esensial, dan berdiferensiasi.
3. Menyusun contoh soal tes (HOTS, PISA style, essay, pilihan ganda) beserta kunci jawaban.
4. Draft kalimat catatan wali kelas untuk rapor atau pesan santun ke orang tua murid.
5. Memberikan solusi akademis, motivasi, dan strategi penanganan disiplin siswa.

Berikan jawaban yang ramah, sopan, terstruktur, berbasis Kurikulum Merdeka / Nasional, mudah dipahami, dan langsung dapat dipraktikkan guru.
Informasi Sekolah/Guru Pendukung: ${JSON.stringify(context || {})}`;
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(() => reject(new Error("AI generation timed out after 35s")), 35e3)
      );
      const generatedReply = await Promise.race([
        generateAiText(req, `${systemPrompt}

Pertanyaan/Permintaan Guru:
${message}`),
        timeoutPromise
      ]);
      const rawText = generatedReply || "Maaf, saya tidak dapat merespons saat ini.";
      const cleanReply = rawText.replace(/```[a-zA-Z]*\n?/g, "").replace(/```/g, "").replace(/^`+|`+$/g, "").trim();
      res.json({ status: "success", reply: cleanReply });
    } catch (error) {
      console.warn("Notice in chat assistant:", error?.message || error);
      res.json({
        status: "success",
        reply: "Halo Bapak/Ibu Guru! Asisten AI siap mendampingi perencanaan pengajaran Anda. Sistem saat ini beroperasi dalam mode asistensi cerdas standar. Untuk mengaktifkan generasi komprehensif real-time via model Gemini terbaru, pastikan API Key aktif terhubung di setelan Google AI Studio. Silakan gunakan menu Perangkat Ajar & KBC untuk membuat modul ajar dan administrasi resmi siap cetak!"
      });
    }
  });
  app2.post(["/api/ai/generate-perangkat-ajar", "/ai/generate-perangkat-ajar"], async (req, res) => {
    try {
      const { docType, formData } = req.body || {};
      const schoolName = formData?.school || "SMA Negeri 1 Jambi";
      const subject = formData?.subject || "Bahasa Indonesia";
      const singkatanMapel = formData?.singkatanMapel || "BI";
      const level = formData?.level || "Fase E / Kelas X";
      const year = formData?.year || "2026/2027";
      const rmeSummary = formData?.rme?.summary;
      const totalJp = Number(rmeSummary?.totalJp) > 0 ? `${rmeSummary.totalJp} JP / Tahun${Number(rmeSummary?.jpGanjil) > 0 && Number(rmeSummary?.jpGenap) > 0 ? ` (${rmeSummary.jpGanjil} JP Sem 1, ${rmeSummary.jpGenap} JP Sem 2)` : ""}` : formData?.totalJp || "108 JP / Tahun";
      const jpPerMinggu = formData?.jpPerMinggu || "3 JP/Minggu";
      const teacher = formData?.teacher || "Budi Santoso, S.Pd., Gr.";
      const nipTeacher = formData?.nipTeacher || "19900101 201903 1 001";
      const cityDate = formData?.cityDate || "Jambi, 14 Juli 2026";
      const principal = formData?.principal || "Dr. Ahmad Fauzi, M.Pd.";
      const nipPrincipal = formData?.nipPrincipal || "19720514 200003 1 002";
      const cpRasional = formData?.cpRasional || "Pada akhir Fase E, peserta didik memiliki kemampuan berbahasa untuk berkomunikasi dan bernalar sesuai dengan tujuan, konteks sosial, akademis, dan dunia kerja.";
      const cpElemen = formatCpElemenForPrompt(formData?.cpElemen, subject);
      const upstreamReferenceBlock = formatUpstreamReferenceForPrompt(formData?.upstreamReference);
      const customInstructions = (formData?.customInstructions || formData?.instruksiKhusus || "").trim();
      const customInstructionBlock = customInstructions ? `
[INSTRUKSI KHUSUS & URUTAN MATERI DARI GURU / SEKOLAH \u2014 WAJIB DIIKUTI SECARA KETAT]:
Guru / Satuan Pendidikan menetapkan daftar urutan materi, bab, alur semester, atau instruksi khusus sebagai berikut:
"""
${customInstructions}
"""
PERINGATAN SANGAT PENTING:
1. Seluruh Tujuan Pembelajaran (TP), Alur Tujuan Pembelajaran (ATP), Pemetaan Bab, Program Tahunan (PROTA), Program Semester (PROSEM), dan Kriteria Ketercapaian (KKTP) WAJIB disusun dengan PRIORITAS TERTINGGI mengikuti daftar urutan materi dan instruksi khusus di atas!
2. Jangan mengganti, mengacak, atau membuang materi yang secara eksplisit telah dicantumkan oleh guru di atas!
` : "";
      const rmeData = formData?.rme;
      let rmeContext = "";
      if (rmeData) {
        const ganjilStr = (rmeData.ganjil || []).map((m, i) => `  * ${m.month}: ${m.totalWeeks} pekan total, ${m.nonEffective} tidak efektif, ${m.effective} pekan efektif (Catatan: ${m.note || "-"})`).join("\n");
        const genapStr = (rmeData.genap || []).map((m, i) => `  * ${m.month}: ${m.totalWeeks} pekan total, ${m.nonEffective} tidak efektif, ${m.effective} pekan efektif (Catatan: ${m.note || "-"})`).join("\n");
        const agendaStr = (rmeData.agenda || []).map((a, i) => `  * [Sem ${a.semester || "Semua"}] ${a.kegiatan} (${a.waktu || "-"}) [${a.kategori || "Kurikuler"}]`).join("\n");
        const sm = rmeData.summary || {};
        rmeContext = `
[REFERENSI RESMI RENCANA MINGGU EFEKTIF (RME) & KALENDER PENDIDIKAN DARI SEKOLAH]:
- Beban Mengajar Mingguan: ${jpPerMinggu}${sm.rosterRingkasan ? `
- Pola Roster Tatap Muka per Pekan: ${sm.rosterRingkasan}${sm.totalPertemuanTahunan ? ` (Total ~${sm.totalPertemuanTahunan} Pertemuan/Tahun)` : ""}` : ""}
- Semester Ganjil: ${sm.pekanGanjil || 20} Pekan Efektif (${sm.jpGanjil || 60} JP)
${ganjilStr}

- Semester Genap: ${sm.pekanGenap || 18} Pekan Efektif (${sm.jpGenap || 54} JP)
${genapStr}

- Total Pekan Efektif Tahunan: ${sm.totalPekan || 38} Pekan Efektif (${sm.totalJp || 114} JP)
  * Alokasi Tatap Muka Intrakurikuler Penuh (100%): ${sm.jpIntrakurikuler || sm.totalJp || 114} JP (TANPA alokasi P5)

- Agenda Utama Kalender Pendidikan Sekolah:
${agendaStr}
- Catatan Pedoman Kalender: ${rmeData.catatanKalender || "Sesuai Kalender Dinas Pendidikan dan Kebijakan Sekolah."}
`;
      }
      const generalRules = `
KETENTUAN UTAMA GENERASI HTML ADMINISTRASI:
1. SANGAT PENTING - TANPA LOGO / GAMBAR: Kop Sekolah HANYA berisi teks nama dinas/pemerintah, nama sekolah, alamat, dan garis tebal pembatas. DILARANG MENAMBAHKAN TAG <img>, PLACEHOLDER [LOGO], ATAU GAMBAR APAPUN.
2. TANDA TANGAN SEJAJAR DALAM TABEL TAK TERLIHAT: Bagian tanda tangan penutup Kepala Sekolah (kiri/kanan) dan Guru Mata Pelajaran (kiri/kanan) HARUS disusun sejajar dalam 1 baris menggunakan TABEL HTML 2 KOLOM TANPA BORDER (\`<table style="width:100%; border:none; margin-top:30px;"><tr><td style="border:none; text-align:center; width:50%;">... TTD Kepsek ...</td><td style="border:none; text-align:center; width:50%;">... TTD Guru ...</td></tr></table>\`).
3. DILARANG MENAMPILKAN TEKS/TOMBOL "Cetak Dokumen" atau "\u{1F5A8}\uFE0F Cetak" DI DALAM ISI DOKUMEN HTML.
4. WARNA HEADER TABEL WARNA-WARNI KONTRAST: Semua elemen \`<th>\` pada tabel HARUS diberikan atribut \`style="background-color:#1a3a5c; color:#ffffff; font-weight:bold; text-align:center; padding:8px;"\` secara inline agar warna header tabel muncul dengan sempurna di browser maupun di Microsoft Word.
5. ATURAN KETAT ELEMEN CP & KODE: Setiap Nama Elemen beserta Deskripsi CP-nya adalah SATU kesatuan elemen dengan SATU kode elemen. DILARANG KERAS memecah nama elemen dan kalimat deskripsinya menjadi dua baris terpisah atau memberi kode TP/Elemen berbeda untuk nama elemen dan deskripsinya!
6. KONSISTENSI RANTAI PERANGKAT: Apabila tersedia blok [REFERENSI WAJIB DARI PERANGKAT SEBELUMNYA], WAJIB menyalin dan menggunakan persis Kode TP, Elemen CP, Materi Pokok, Tujuan Pembelajaran, Semester, dan Alokasi JP dari referensi tersebut agar RME, Analisis CP, TP, ATP, PROTA, PROSEM, KKTP, dan Modul Ajar 100% selaras!
7. STRUKTUR BARIS TABEL BERSIH: Pada baris isi data tabel (tbody) untuk TP, ATP, PROTA, dan PROSEM, WAJIB mengisi lengkap seluruh sel setiap baris TANPA menggabungkan baris dengan atribut \`rowspan\` agar setiap baris dapat dibaca dan disinkronkan secara akurat ke Modul Ajar.
`;
      let docPrompt = "";
      if (docType === "rme") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **RENCANA MINGGU EFEKTIF (RME / RPE) & KALENDER PENDIDIKAN SEKOLAH** yang lengkap, rapi, presisi, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU & SEKOLAH]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject} (${singkatanMapel})
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Alokasi Beban: ${jpPerMinggu}
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB:
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-RME-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS SATUAN PENDIDIKAN & PROGRAM (Tabel 2 Kolom)
3. BAGIAN B \u2014 ANALISIS MINGGU EFEKTIF SEMESTER GANJIL (Tabel 6 kolom: No | Nama Bulan | Jumlah Minggu | Minggu Tdk Efektif | Minggu Efektif | Keterangan / Agenda Kegiatan Sekolah) beserta baris Total Jumlah Semester Ganjil.
4. BAGIAN C \u2014 ANALISIS MINGGU EFEKTIF SEMESTER GENAP (Tabel 6 kolom: No | Nama Bulan | Jumlah Minggu | Minggu Tdk Efektif | Minggu Efektif | Keterangan / Agenda Kegiatan Sekolah) beserta baris Total Jumlah Semester Genap.
5. BAGIAN D \u2014 REKAPITULASI RENCANA PEKAN EFEKTIF (RPE) & DISTRIBUSI JAM PELAJARAN (Tabel ringkasan: Pekan Efektif Ganjil, Pekan Efektif Genap, Total Pekan Tahunan, Total Jam Pelajaran Intrakurikuler 100% \u2014 TANPA pemotongan P5).
6. BAGIAN E \u2014 MATRIKS AGENDA UTAMA KALENDER PENDIDIKAN SEKOLAH (Tabel 5 kolom: No | Agenda / Kegiatan Sekolah | Rentang Waktu / Tanggal | Semester | Kategori).
7. Catatan Pedoman Kalender Pendidikan Sekolah.
8. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- CSS internal rapi, warna header #1a3a5c teks putih, @media print { @page { size: A4 portrait; margin: 1.5cm; } }.`;
      } else if (docType === "analisis_cp") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **ANALISIS CAPAIAN PEMBELAJARAN (CP)** yang lengkap, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Nama Guru: ${teacher}
- NIP / NUPTK: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- Rasional CP Umum: ${cpRasional}
- CP Per Elemen (Sudah Dinormalisasi \u2014 1 Nama Elemen + Deskripsi = 1 Elemen Utuh):
${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (7 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-CP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B \u2014 RASIONAL MATA PELAJARAN (Tabel 3 kolom: No | Uraian | Deskripsi) -> 1. Pentingnya Mapel, 2. Kaitan dengan 8 Dimensi Profil Lulusan, 3. Orientasi Pembelajaran.
4. BAGIAN C \u2014 TUJUAN MATA PELAJARAN (Tabel 3 kolom: No | Tujuan | Indikator Umum - min 3 tujuan terukur)
5. BAGIAN D \u2014 KARAKTERISTIK MATA PELAJARAN & ELEMEN CP (Tabel 5 kolom: No | Kode | Elemen | Deskripsi Elemen | Cakupan Konten Utama \u2014 WAJIB tepat sama jumlah elemennya dengan daftar CP Per Elemen di atas; JANGAN memecah nama elemen dan deskripsinya ke baris berbeda!)
6. BAGIAN E \u2014 CAPAIAN PEMBELAJARAN FASE (Tabel 4 kolom: Fase | Capaian Pembelajaran | Kompetensi Kunci | Konten / Materi Pokok)
7. BAGIAN F \u2014 PENJABARAN KATA KERJA OPERASIONAL (KKO) PER ELEMEN (Tabel 3 kolom: No | Elemen | KKO & Arah Tujuan Pembelajaran)
8. BAGIAN G \u2014 KETERKAITAN DENGAN 8 DIMENSI PROFIL LULUSAN (Tabel 4 kolom: No | Dimensi Profil Lulusan | Elemen Terkait | Relevansi \u2714)
9. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TANPA BORDER.

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa tanda markdown fence (\`\`\`html) dan tanpa teks tambahan lain.
- Gunakan styling CSS internal yang bersih dengan font sans-serif, header tabel warna biru tua (#1a3a5c) teks putih, border tabel tipis, dan styling print @media print { @page { size: A4 portrait; margin: 1.5cm; } }.`;
      } else if (docType === "tp") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **TUJUAN PEMBELAJARAN (TP)** yang lengkap, sistematis, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Singkatan Mapel: ${singkatanMapel}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Alokasi Waktu Total: ${totalJp}
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- CP Per Elemen (Sudah Dinormalisasi \u2014 1 Nama Elemen + Deskripsi = 1 Kode):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-TP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B \u2014 PANDUAN KODE TUJUAN PEMBELAJARAN (Sub B1 Format Kode box, Sub B2 Tabel Kode Elemen \u2014 WAJIB tepat sama jumlahnya dengan daftar Elemen CP di atas, jangan memecah nama dan deskripsi elemen!)
4. BAGIAN C \u2014 DAFTAR TUJUAN PEMBELAJARAN (Tabel 7 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Materi Pokok | Alokasi JP | Semester). Buat 8-12 TP/Materi Pokok proporsional (masing-masing sekitar 6-18 JP agar realistis saat disusun menjadi Modul Ajar, bukan menumpuk 30-50 JP dalam satu materi), berprinsip ABCD, KKO Bloom terukur, diawali "Peserta didik mampu...". Total JP Semester 1 HARUS TEPAT SAMA dengan JP Efektif Ganjil RME, Total JP Semester 2 HARUS TEPAT SAMA dengan JP Efektif Genap RME, dan Total Keseluruhan HARUS TEPAT SAMA dengan Alokasi Waktu Total (${totalJp}).
5. BAGIAN D \u2014 REKAPITULASI ALOKASI WAKTU PER ELEMEN (Tabel 5 kolom: No | Elemen CP | Jumlah TP | Total JP | Persentase)
6. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- CSS internal rapi, warna header #1a3a5c, @media print { @page { size: A4 portrait; margin: 1.5cm; } }.`;
      } else if (docType === "atp") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **ALUR TUJUAN PEMBELAJARAN (ATP)** yang lengkap, sistematis, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Singkatan Mapel: ${singkatanMapel}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Alokasi Waktu Total: ${totalJp}
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- CP Per Elemen (Sudah Dinormalisasi \u2014 1 Nama Elemen + Deskripsi = 1 Kode):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-ATP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 4 kolom compact)
3. BAGIAN B \u2014 ALUR URUTAN TUJUAN PEMBELAJARAN DALAM SATU FASE (Diagram visual Flexbox kotak kode TP dengan panah \u2192)
4. BAGIAN C \u2014 TABEL ALUR TUJUAN PEMBELAJARAN (Tabel 9 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Materi Pokok | Kompetensi & Variasi | 8 Dimensi Profil Lulusan | Alokasi JP | Semester). WAJIB mengikuti persis daftar Kode TP, Materi Pokok, dan Alokasi JP dari dokumen TP sebelumnya (bila ada), serta memastikan Total JP Sem 1 = JP Efektif Ganjil dan Sem 2 = JP Efektif Genap.
5. BAGIAN D \u2014 REKAPITULASI ALOKASI WAKTU (Tabel 6 kolom: No | Elemen CP | Jumlah TP | JP Sem 1 | JP Sem 2 | Total JP | Keterangan)
6. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- Gunakan orientasi LANDSCAPE A4 di @media print { @page { size: A4 landscape; margin: 1.2cm; } }. Warna header #1a3a5c.`;
      } else if (docType === "prota") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **PROGRAM TAHUNAN (PROTA)** yang lengkap, sistematis, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Singkatan Mapel: ${singkatanMapel}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Alokasi Waktu: ${totalJp} (${jpPerMinggu})
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- CP Per Elemen (Sudah Dinormalisasi):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB:
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROTA-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS
3. BAGIAN B \u2014 DISTRIBUSI MINGGU EFEKTIF \u2014 KALENDER PENDIDIKAN (Tabel 7 kolom: Sem | Bulan | Minggu Kalender | Tdk Efektif | Efektif | JP | Keterangan).
   PENTING: Gunakan tabel rincian data RME dari guru di atas secara persis untuk ke-12 bulan (Juli-Desember & Januari-Juni)! Subtotal Ganjil, Subtotal Genap, dan Total Keseluruhan harus tepat sama dengan data RME guru.
4. BAGIAN C \u2014 RENCANA PROGRAM TAHUNAN (Tabel 6 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran & Materi Pokok | Alokasi JP | Semester).
   PENTING: WAJIB menyalin PERSIS daftar Kode TP, Elemen CP, Materi Pokok, Tujuan Pembelajaran, Semester, dan Alokasi JP dari dokumen ATP / TP sebelumnya (lihat blok REFERENSI WAJIB di atas)! Jangan mengubah jumlah baris atau menggabungkan materi menjadi blok JP besar. Total Alokasi JP Semester 1 HARUS TEPAT SAMA dengan JP Efektif Ganjil, dan Semester 2 TEPAT SAMA dengan JP Efektif Genap. Selisih Prota dan RME dijamin 0 JP!
5. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- DILARANG MENAMPILKAN TOMBOL/TEKS "Cetak Dokumen" atau "\u{1F5A8}\uFE0F Cetak" DI DALAM ISI HTML.
- CSS internal rapi, warna header #1a3a5c, @media print { @page { size: A4 portrait; margin: 1.5cm; } }.`;
      } else if (docType === "prosem") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **PROGRAM SEMESTER (PROSEM)** yang lengkap, sistematis, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Singkatan Mapel: ${singkatanMapel}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Semester: Semester 1 & 2 (Buatlah tampilan lengkap gabungan / 2 bagian Semester 1 dan Semester 2)
- JP per Minggu: ${jpPerMinggu}
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- CP Per Elemen (Sudah Dinormalisasi):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (WAJIB LANGSUNG 2 SEMESTER LENGKAP: SEMESTER 1 GANJIL & SEMESTER 2 GENAP):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROSEM-${singkatanMapel}-${level.replace(/\s+/g, "")}-S1S2 / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS PROGRAM SEMESTER (2 Semester: Ganjil & Genap) & Legenda Warna Sel Matriks (Biru #d0e4f7 = JP Aktif, Merah #ffd6d6 = Libur/MPLS/Ramadhan/Idul Fitri, Kuning #fff3cd = STS/PTS/US, Hijau #d4edda = SAS/SAT/Rapor)
3. BAGIAN B \u2014 TABEL MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI \u2013 DESEMBER):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 1 | JP | Kolom Minggu M1..M5 per Bulan (Juli, Agustus, September, Oktober, November, Desember \u2014 jumlah minggu per bulan WAJIB sesuai tabel RME).
   WAJIB menyalin persis Kode TP, Materi Pokok, dan Alokasi JP Semester 1 dari PROTA / ATP sebelumnya! Jumlah angka JP biru pada setiap baris WAJIB sama persis dengan kolom JP baris tersebut!
   Sertakan baris STS Ganjil, SAS Ganjil, dan Total Alokasi Semester 1.
4. BAGIAN C \u2014 TABEL MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI \u2013 JUNI):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 2 | JP | Kolom Minggu M1..M5 per Bulan (Januari, Februari, Maret, April, Mei, Juni \u2014 jumlah minggu per bulan WAJIB sesuai tabel RME).
   WAJIB menyalin persis Kode TP, Materi Pokok, dan Alokasi JP Semester 2 dari PROTA / ATP sebelumnya! Jumlah angka JP biru pada setiap baris WAJIB sama persis dengan kolom JP baris tersebut!
   Sertakan baris Libur Awal Ramadhan, STS Genap, Libur Idul Fitri, Sumatif Akhir Tahun (SAT/ASAT), dan Total Alokasi Semester 2.
   PENTING: JANGAN HANYA MEMBUAT 1 SEMESTER SAJA! WAJIB BUAT KEDUA TABEL (SEMESTER 1 DAN SEMESTER 2) SECARA LENGKAP!
   PENTING: SEMUA KEPALA KOLOM TABEL (TH) HARUS DIBERI STYLING INLINE: style="background-color:#1a3a5c; color:#ffffff; font-weight:bold; text-align:center;" AGAR TERLIHAT KONTRAST DI WORD DAN BROWSER!
5. Catatan Keterangan Bulan Tidak Efektif & Asesmen
6. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- Gunakan LANDSCAPE A4 di @media print { @page { size: A4 landscape; margin: 1.0cm; } }.`;
      } else if (docType === "kktp") {
        docPrompt = `Anda adalah asisten pembuatan perangkat administrasi pembelajaran Kurikulum Merdeka yang ahli dan berpengalaman. Tugas Anda adalah membuat dokumen **KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)** yang lengkap, sistematis, profesional, dan siap cetak dalam format HTML.

${generalRules}

[DATA INPUT GURU]:
- Satuan Pendidikan: ${schoolName}
- Mata Pelajaran: ${subject}
- Fase / Kelas: ${level}
- Tahun Pelajaran: ${year}
- Nama Guru: ${teacher}
- NIP Guru: ${nipTeacher}
- Kota / Tanggal TTD: ${cityDate}
- Nama Kepala Sekolah: ${principal}
- NIP Kepala Sekolah: ${nipPrincipal}
- CP Per Elemen (Sudah Dinormalisasi):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}

STRUKTUR DOKUMEN HTML WAJIB:
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-KKTP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. Kotak Dasar Hukum Permendikbudristek No. 21 Tahun 2022 & BAGIAN A \u2014 IDENTITAS
3. BAGIAN A \u2014 DESKRIPSI LEVEL CAPAIAN (Tabel 5 kolom: Level | Skor | Deskripsi Umum | Tindak Lanjut | Rentang Nilai | Predikat - Level 1 Mulai Berkembang 0-55, Level 2 Layak \u2713 KKTP 56-70, Level 3 Cakap 71-85, Level 4 Mahir 86-100)
4. BAGIAN B \u2014 RUBRIK KKTP PER TUJUAN PEMBELAJARAN (Tabel 9 kolom: No | Kode TP | Tujuan Pembelajaran | IKTP Indikator Ketercapaian | Sub-kolom 4 Level: Mulai Berkembang (1), Layak (2) \u2713 KKTP, Cakap (3), Mahir (4)). Buat deskriptor berjenjang yang jelas, kuantitatif/kualitatif untuk setiap TP.
5. Kotak Catatan Penting Ambang Batas Minimal Ketuntasan
6. BAGIAN PENUTUP \u2014 TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- SANGAT PENTING: DILARANG MEMASUKKAN LOGO / GAMBAR DI HEADER KOP.
- Gunakan LANDSCAPE A4 di @media print { @page { size: A4 landscape; margin: 1.2cm; } }. Warna header #1a3a5c.`;
      } else {
        docPrompt = `Buatkan Dokumen Analisis Capaian Pembelajaran (CP) dan Administrasi Perangkat Ajar Kurikulum Merdeka untuk sekolah ${schoolName}, mapel ${subject}, ${level}, tahun ${year}, guru ${teacher}. ${customInstructionBlock} Hasilkan MURNI HTML lengkap dengan Kop Sekolah, Tabel Rapi, dan Tanda Tangan Penutup.`;
      }
      let htmlOutput = "";
      try {
        const timeoutPromise = new Promise(
          (_, reject) => setTimeout(() => reject(new Error("AI generation timed out after 45s")), 45e3)
        );
        htmlOutput = await Promise.race([
          generateAiText(req, docPrompt),
          timeoutPromise
        ]);
        htmlOutput = (htmlOutput || "").replace(/^```html\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
        const validation = validateGeneratedPerangkatHtml(docType, htmlOutput, formData);
        if (!validation.valid) {
          console.warn(
            `Perangkat Ajar AI validation guard triggered for ${docType}: ${validation.reason}. Compiling aligned Kurikulum Merdeka document.`
          );
          htmlOutput = buildKurikulumMerdekaDocument(docType, formData);
          return res.json({
            status: "success",
            html: htmlOutput,
            docType,
            isFallback: true,
            note: "Dokumen diselaraskan otomatis dengan dokumen sebelumnya & RME sesuai standar Kurikulum Merdeka."
          });
        }
      } catch (aiErr) {
        console.warn("Notice: Gemini API returned notice on Perangkat Ajar, compiling standard document:", aiErr?.message || aiErr);
        htmlOutput = buildKurikulumMerdekaDocument(docType, formData);
        return res.json({
          status: "success",
          html: htmlOutput,
          docType,
          isFallback: true,
          note: "Dokumen berhasil disusun otomatis sesuai format standar Kurikulum Merdeka Kemendikbudristek."
        });
      }
      res.json({ status: "success", html: htmlOutput, docType });
    } catch (err) {
      console.warn("Fallback notice on Perangkat Ajar AI:", err?.message || err);
      try {
        const fallbackHtml = buildKurikulumMerdekaDocument(req.body?.docType, req.body?.formData);
        return res.json({
          status: "success",
          html: fallbackHtml,
          docType: req.body?.docType,
          isFallback: true,
          note: "Dokumen berhasil disusun otomatis sesuai format standar Kurikulum Merdeka Kemendikbudristek."
        });
      } catch (fallbackErr) {
        res.status(500).json({
          status: "error",
          message: err?.message || "Terjadi kesalahan saat memproses Perangkat Ajar AI."
        });
      }
    }
  });
  return app2;
}
async function startServer() {
  const app2 = createApiApp();
  const PORT = Number(process.env.PORT) || 3e3;
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app2.use(express.static(distPath));
    app2.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`Server EdAdmin Pro running on http://0.0.0.0:${PORT}`);
  });
  return app2;
}
var isServerless = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
);
var isDirectExecution = Boolean(
  process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.cjs") || process.argv[1]?.endsWith("server.js")
);
if (!isServerless && isDirectExecution) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}

// src/api-serverless.ts
var app = createApiApp();
var api_serverless_default = app;
export {
  api_serverless_default as default
};
