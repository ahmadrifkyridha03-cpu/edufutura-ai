/**
 * Kurikulum Merdeka Official Document Builder
 * Generates comprehensive, standardized, printable HTML documents for:
 * 1. Analisis Capaian Pembelajaran (CP)
 * 2. Tujuan Pembelajaran (TP)
 * 3. Alur Tujuan Pembelajaran (ATP)
 * 4. Program Tahunan (Prota)
 * 5. Program Semester (Prosem)
 * 6. Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)
 * 7. Rencana Minggu Efektif (RME / RPE) & Kalender Pendidikan
 *
 * Seluruh 6 dokumen diturunkan dari satu Rencana Kurikulum Kanonik tunggal
 * (`buildCanonicalCurriculumPlan`) agar Elemen, Kode TP, Materi Pokok, Alokasi JP,
 * dan Jumlah Pertemuan selaras 100% dari Analisis CP -> TP -> ATP -> Prota -> Prosem -> KKTP.
 */

import type { RmeMonthItem } from "../types";
import {
  buildCanonicalCurriculumPlan,
  type CurriculumTpUnit,
  type UpstreamPerangkatReference
} from "./perangkatCurriculumHelper";

export interface KurikulumMerdekaFormData {
  school?: string;
  schoolName?: string;
  subject?: string;
  singkatanMapel?: string;
  level?: string;
  year?: string;
  totalJp?: string;
  jpPerMinggu?: string;
  teacher?: string;
  nipTeacher?: string;
  cityDate?: string;
  principal?: string;
  nipPrincipal?: string;
  cpRasional?: string;
  cpElemen?: string;
  rme?: any;
  upstreamReference?: UpstreamPerangkatReference;
  [key: string]: any;
}

const COMMON_CSS = `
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

function renderKop(d: KurikulumMerdekaFormData): string {
  const school = d.school || d.schoolName || "SMP Islam Athirah Baruga";
  const isAthirah = /athirah/i.test(school);
  const yayasanOrPemda = d.pemerintah
    ? d.pemerintah
    : isAthirah
    ? "YAYASAN PENDIDIKAN ISLAM ATHIRAH"
    : "PEMERINTAH DAERAH / DINAS PENDIDIKAN DAN KEBUDAYAAN";
  const address = d.schoolAddress
    ? d.schoolAddress
    : isAthirah
    ? "Jl. Kajenjeng Raya Bukit Baruga Antang, Kota Makassar — Sulawesi Selatan"
    : "Jalan Pendidikan Terpadu No. 01 — Akreditasi A | Email: info@sekolah.sch.id";

  return `
  <div class="kop-surat" style="text-align:center; border-bottom:3px double #0f172a; padding-bottom:12px; margin-bottom:20px; overflow:hidden;">
    <h3 style="margin:0; font-size:11.5pt; font-weight:bold; text-transform:uppercase; color:#334155;">${yayasanOrPemda}</h3>
    <h2 style="margin:4px 0; font-size:14pt; font-weight:bold; text-transform:uppercase; color:#1a3a5c;">${school.toUpperCase()}</h2>
    <p style="margin:2px 0 0; font-size:9.5pt; color:#475569;">${address}</p>
  </div>`;
}

function renderSignatures(d: KurikulumMerdekaFormData): string {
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

interface ProsemWeekSlot {
  month: string;
  weekInMonth: number;
  isEffective: boolean;
  nonEffTag?: "MPLS" | "STS" | "SAS" | "SAT" | "RAP" | "LIB" | "RMD" | "IDF" | "US" | "NE";
}

function buildProsemSlotsForMonths(months: RmeMonthItem[], semester: 1 | 2): ProsemWeekSlot[] {
  const slots: ProsemWeekSlot[] = [];

  for (const m of months) {
    const totalW = Math.max(0, Math.round(Number(m.totalWeeks) || 0));
    const effW = Math.max(0, Math.min(totalW, Math.round(Number(m.effective) || 0)));
    const nonEffCount = Math.max(0, totalW - effW);
    const note = (m.note || "").toLowerCase();
    const mName = (m.month || "").toLowerCase();

    const monthSlots: ProsemWeekSlot[] = Array.from({ length: totalW }, (_, idx) => ({
      month: m.month,
      weekInMonth: idx + 1,
      isEffective: true
    }));

    if (nonEffCount > 0 && totalW > 0) {
      const tags: Array<ProsemWeekSlot["nonEffTag"]> = [];
      let placeAtStart = false;

      if (mName.includes("juli") || note.includes("mpls")) {
        placeAtStart = true;
        for (let k = 0; k < nonEffCount; k++) tags.push("MPLS");
      } else if (mName.includes("desember") || (semester === 1 && /sas|rapor|libur/.test(note))) {
        if (nonEffCount >= 3) {
          tags.push("SAS", "RAP");
          while (tags.length < nonEffCount) tags.push("LIB");
        } else if (nonEffCount === 2) {
          tags.push("SAS", "RAP");
        } else {
          tags.push("SAS");
        }
      } else if (mName.includes("juni") || (semester === 2 && /rapor|kenaikan|wisuda/.test(note))) {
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

function getTagStyle(tag?: ProsemWeekSlot["nonEffTag"]): string {
  if (tag === "STS" || tag === "US") {
    return "background-color:#fff3cd; color:#856404; font-weight:bold; text-align:center;";
  }
  if (tag === "SAS" || tag === "SAT" || tag === "RAP") {
    return "background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;";
  }
  return "background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;";
}

function renderProsemSemesterTable(options: {
  semester: 1 | 2;
  months: RmeMonthItem[];
  units: CurriculumTpUnit[];
  jpPerMinggu: number;
  pekanEfektif: number;
  totalJpSemester: number;
  title: string;
}): string {
  const { semester, months, units, jpPerMinggu, pekanEfektif, totalJpSemester, title } = options;
  const slots = buildProsemSlotsForMonths(months, semester);
  const totalCols = slots.length;

  const sumUnitsJp = units.reduce((acc, u) => acc + u.jp, 0);
  const sumUnitsPertemuan = units.reduce((acc, u) => acc + u.jumlahPertemuan, 0);

  // Kapasitas JP tiap pekan efektif (menjamin jumlah sel biru tiap baris === unit.jp secara presisi)
  const weekCapacity = slots.map((s) => (s.isEffective ? jpPerMinggu : 0));
  const effectiveWeekIndices = slots
    .map((s, idx) => (s.isEffective ? idx : -1))
    .filter((idx) => idx >= 0);
  const totalBaseCapacity = weekCapacity.reduce((a, b) => a + b, 0);
  if (sumUnitsJp > totalBaseCapacity && effectiveWeekIndices.length > 0) {
    // Bila total JP unit hulu/kustom melampaui kapasitas pekan RME, tambah kapasitas pekan efektif merata agar tidak ada JP yang hilang
    let extra = sumUnitsJp - totalBaseCapacity;
    let ptr = 0;
    while (extra > 0) {
      weekCapacity[effectiveWeekIndices[ptr % effectiveWeekIndices.length]] += 1;
      extra -= 1;
      ptr += 1;
    }
  }

  const rowCellValues: Array<Map<number, number>> = units.map(() => new Map<number, number>());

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

  const monthHeaderCells = months
    .filter((m) => Number(m.totalWeeks) > 0)
    .map(
      (m) =>
        `<th colspan="${m.totalWeeks}" style="background-color:#1a3a5c; color:#ffffff;">${m.month}</th>`
    )
    .join("");

  const weekNumHeaderCells = slots
    .map(
      (s) =>
        `<th style="background-color:#1a3a5c; color:#ffffff;">${s.weekInMonth}</th>`
    )
    .join("");

  const unitRowsHtml = units
    .map((u, idx) => {
      const valMap = rowCellValues[idx];
      const cells = slots
        .map((s, wIdx) => {
          const val = valMap.get(wIdx);
          if (val && val > 0) {
            return `<td style="background-color:#d0e4f7; color:#0369a1; font-weight:bold; text-align:center;">${val}</td>`;
          }
          if (idx === 0 && !s.isEffective && s.nonEffTag === "MPLS") {
            return `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>`;
          }
          return `<td></td>`;
        })
        .join("");

      return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
          <td style="text-align:left;"><strong>${u.materiPokok}</strong> — ${u.tujuanPembelajaran}<br/><span style="font-size:8pt; color:#475569;">(${u.alokasiWaktu})</span></td>
          <td style="text-align:center; font-weight:bold;">${u.jp}</td>
          ${cells}
        </tr>`;
    })
    .join("");

  const midTags = new Set<ProsemWeekSlot["nonEffTag"]>(["STS", "US", "RMD", "IDF"]);
  const endTags = new Set<ProsemWeekSlot["nonEffTag"]>(["SAS", "SAT", "RAP", "LIB", "NE"]);

  const midRowCells = slots
    .map((s) =>
      !s.isEffective && s.nonEffTag && midTags.has(s.nonEffTag)
        ? `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>`
        : `<td></td>`
    )
    .join("");

  const endRowCells = slots
    .map((s) =>
      !s.isEffective && s.nonEffTag && endTags.has(s.nonEffTag)
        ? `<td style="${getTagStyle(s.nonEffTag)}">${s.nonEffTag}</td>`
        : `<td></td>`
    )
    .join("");

  const footerSummaryText =
    sumUnitsJp === totalJpSemester
      ? `${pekanEfektif} Pekan Efektif &times; ${jpPerMinggu} JP/Minggu = ${totalJpSemester} JP (${sumUnitsPertemuan} Pertemuan, 100% Intrakurikuler)`
      : `Sesuai Alokasi Hulu/Guru: ${sumUnitsJp} JP (${sumUnitsPertemuan} Pertemuan) &bull; Kapasitas RME: ${pekanEfektif} Pekan &times; ${jpPerMinggu} JP = ${totalJpSemester} JP`;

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
      <td colspan="3" style="text-align:left;">${
        semester === 1
          ? "Asesmen Sumatif Tengah Semester (STS / ASTS) Ganjil"
          : "Libur Awal Ramadhan, Sumatif Tengah Semester (STS / ASTS) Genap, Idul Fitri &amp; Ujian Sekolah"
      }</td>
      <td style="text-align:center;">-</td>
      ${midRowCells}
    </tr>
    <tr style="background-color:#d4edda; font-weight:bold;">
      <td colspan="3" style="text-align:left;">${
        semester === 1
          ? "Sumatif Akhir Semester (SAS / ASAS) Ganjil, Pengolahan Rapor &amp; Libur Semester 1"
          : "Sumatif Akhir Tahun (SAT / ASAT) Genap, Pembagian Rapor &amp; Libur Kenaikan Kelas"
      }</td>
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

/**
 * Builds standard Kurikulum Merdeka document for any of the 7 docTypes.
 */
export function buildKurikulumMerdekaDocument(
  docType: string,
  formData: KurikulumMerdekaFormData = {}
): string {
  const plan = buildCanonicalCurriculumPlan(formData);
  const d: KurikulumMerdekaFormData = {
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
    cpRasional:
      formData.cpRasional ||
      `Pada akhir ${formData.level || "Fase D"}, peserta didik memiliki pemahaman mendalam dan keterampilan bernalar kritis dalam mata pelajaran ${plan.subject} sesuai konteks kehidupan nyata.`
  };

  const rosterRingkasan = plan.rme.rosterRingkasan;
  const rosterInfoRow = rosterRingkasan
    ? `<tr><td style="font-weight:bold; background-color:#f1f5f9;">Pola Roster Mingguan</td><td>${rosterRingkasan}</td></tr>`
    : "";

  const kop = renderKop(d);
  const ttd = renderSignatures(d);
  const totalUnitsJp = plan.units.reduce((acc, u) => acc + u.jp, 0);
  const sem1SumJp = plan.sem1Units.reduce((acc, u) => acc + u.jp, 0);
  const sem2SumJp = plan.sem2Units.reduce((acc, u) => acc + u.jp, 0);

  if (docType === "analisis_cp") {
    const elemenRows = plan.elemenList
      .map((e) => {
        const relatedUnits = plan.units.filter((u) => u.elemenIndex === e.index);
        const kontenStr =
          relatedUnits.length > 0
            ? relatedUnits.map((u) => `${u.materiPokok} (${u.jp} JP)`).join("; ")
            : `Konsep dasar, studi kasus kontekstual, dan penerapan nyata ${e.name}.`;
        return `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td style="text-align:center; font-weight:bold;">${e.kodeElemen}</td>
        <td><strong>${e.name}</strong></td>
        <td>${e.desc}</td>
        <td>${kontenStr}</td>
      </tr>`;
      })
      .join("");

    const kkoRows = plan.elemenList
      .map(
        (e) => `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td><strong>${e.name}</strong> <span style="color:#475569; font-size:9pt;">(${e.kodeElemen})</span></td>
        <td>Memahami (C2), Menerapkan (C3), Menganalisis (C4), Mengevaluasi (C5), dan Mengkreasi (C6) pada ruang lingkup ${e.name} dengan penguatan penalaran kritis dan Public Speaking.</td>
      </tr>`
      )
      .join("");

    return `
${COMMON_CSS}
${kop}
<div class="doc-title">ANALISIS CAPAIAN PEMBELAJARAN (CP)</div>
<div class="doc-subtitle">Kurikulum Merdeka — Berdasarkan Keputusan BSKAP Kemendikbudristek | Tahun Pelajaran ${d.year}</div>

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
    <tr><td style="text-align:center;">1</td><td><strong>Keimanan &amp; Ketakwaan</strong></td><td>Menyadari keteraturan ciptaan Tuhan dan menjunjung tinggi kejujuran ilmiah serta integritas akademik.</td><td style="text-align:center;" class="badge-check">✔ Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">2</td><td><strong>Kewargaan &amp; Kebinekaan</strong></td><td>Menghargai keragaman sosial budaya dan kearifan lokal dalam konteks tantangan global.</td><td style="text-align:center;" class="badge-check">✔ Kuat</td></tr>
    <tr><td style="text-align:center;">3</td><td><strong>Penalaran Kritis</strong></td><td>Memproses informasi secara objektif, menganalisis argumen, dan menarik kesimpulan berbasis data valid.</td><td style="text-align:center;" class="badge-check">✔ Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">4</td><td><strong>Kreativitas &amp; Inovasi</strong></td><td>Menghasilkan gagasan orisinal, alternatif pemecahan masalah, dan produk belajar inovatif.</td><td style="text-align:center;" class="badge-check">✔ Kuat</td></tr>
    <tr><td style="text-align:center;">5</td><td><strong>Kolaborasi &amp; Gotong Royong</strong></td><td>Membangun kemampuan kerja tim, empati, dan kepedulian sosial untuk mencapai tujuan bersama.</td><td style="text-align:center;" class="badge-check">✔ Kuat</td></tr>
    <tr><td style="text-align:center;">6</td><td><strong>Kemandirian Belajar</strong></td><td>Mengembangkan regulasi diri, motivasi intrinsik, dan tanggung jawab atas proses pembelajaran.</td><td style="text-align:center;" class="badge-check">✔ Kuat</td></tr>
    <tr><td style="text-align:center;">7</td><td><strong>Komunikasi Efektif</strong></td><td>Menyampaikan pendapat dengan runtut, santun, dan percaya diri melalui Public Speaking.</td><td style="text-align:center;" class="badge-check">✔ Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">8</td><td><strong>Kesehatan Jiwa &amp; Raga</strong></td><td>Menjaga keseimbangan belajar, resiliensi terhadap kesulitan, dan gaya hidup sehat berkelanjutan.</td><td style="text-align:center;" class="badge-check">✔ Terintegrasi</td></tr>
  </tbody>
</table>

${ttd}
`;
  }

  if (docType === "tp") {
    const kodeElemenRows = plan.elemenList
      .map(
        (e) => `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td style="text-align:center; font-weight:bold;">${String(e.index).padStart(2, "0")} (${e.kodeElemen})</td>
        <td><strong>${e.name}</strong></td>
        <td>${e.desc}</td>
      </tr>`
      )
      .join("");

    const tpRows = plan.units
      .map(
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
      )
      .join("");

    const rekapRows = plan.elemenList
      .map((e) => {
        const eUnits = plan.units.filter((u) => u.elemenIndex === e.index);
        const jpElem = eUnits.reduce((acc, u) => acc + u.jp, 0);
        const pct = totalUnitsJp > 0 ? Math.round((jpElem / totalUnitsJp) * 100) : 0;
        return `
      <tr>
        <td style="text-align:center;">${e.index}</td>
        <td><strong>${e.name}</strong> (${e.kodeElemen})</td>
        <td style="text-align:center;">${eUnits.length} TP</td>
        <td style="text-align:center; font-weight:bold;">${jpElem} JP</td>
        <td style="text-align:center;">${pct}%</td>
      </tr>`;
      })
      .join("");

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
    const renderAtpRows = (list: CurriculumTpUnit[], semNum: 1 | 2) =>
      list
        .map(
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
        )
        .join("");

    const rekapAtpRows = plan.elemenList
      .map((e) => {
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
      })
      .join("");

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
    ]
      .map(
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
      )
      .join("");

    const renderProtaRows = (list: CurriculumTpUnit[]) =>
      list
        .map(
          (u) => `
    <tr>
      <td style="text-align:center;">${u.semester}</td>
      <td style="text-align:center; font-weight:bold;">${u.kodeTp}</td>
      <td><strong>${u.elemenName}</strong></td>
      <td><strong>${u.materiPokok}</strong> — ${u.tujuanPembelajaran}</td>
      <td style="text-align:center; font-weight:bold;">${u.jp} JP</td>
      <td>${u.alokasiWaktu}</td>
    </tr>`
        )
        .join("");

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

<div class="section-title">B. DISTRIBUSI MINGGU EFEKTIF — KALENDER PENDIDIKAN (RME)</div>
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
      title: "B. MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI – DESEMBER)"
    });

    const sem2Table = renderProsemSemesterTable({
      semester: 2,
      months: plan.rme.genapMonths,
      units: plan.sem2Units,
      jpPerMinggu: plan.rme.jpPerMinggu,
      pekanEfektif: plan.rme.pekanGenap,
      totalJpSemester: plan.rme.jpGenap,
      title: "C. MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI – JUNI)"
    });

    return `
${COMMON_CSS}
${kop}
<div class="doc-title">PROGRAM SEMESTER (PROSEM) — SEMESTER 1 (GANJIL) &amp; SEMESTER 2 (GENAP)</div>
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
    const kktpRows = plan.units
      .map(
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
      )
      .join("");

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
      <td style="text-align:center; font-weight:bold; color:#b91c1c;">0 – 55%</td>
      <td><strong>Perlu Bimbingan</strong></td>
      <td>Peserta didik belum mencapai kriteria ketuntasan minimal; kesulitan memahami konsep esensial.</td>
      <td>Remedial intensif di seluruh materi melalui pendampingan tutor sebaya dan bimbingan guru.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#c2410c;">56 – 70%</td>
      <td><strong>Cukup / Layak (KKTP)</strong></td>
      <td>Peserta didik telah memenuhi kriteria ketuntasan minimal, namun masih memiliki sedikit kelemahan pada sebagian indikator.</td>
      <td>Remedial parsial hanya pada indikator yang belum tuntas, kemudian diberikan kuis penguatan.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#15803d;">71 – 85%</td>
      <td><strong>Baik / Cakap</strong></td>
      <td>Peserta didik telah mencapai tujuan pembelajaran dengan baik, mampu bernalar logis dan menyelesaikan tugas kontekstual.</td>
      <td>Diberikan pengayaan mandiri dan tantangan studi kasus aplikatif.</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; color:#0369a1;">86 – 100%</td>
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

  // Fallback default
  return `
${COMMON_CSS}
${kop}
<div class="doc-title">PERANGKAT ADMINISTRASI PEMBELAJARAN</div>
<div class="doc-subtitle">Kurikulum Merdeka — ${d.school} | Tahun Pelajaran ${d.year}</div>
<p style="text-align:center;">Dokumen ${docType} berhasil disusun sesuai format standar Kurikulum Merdeka.</p>
${ttd}
`;
}
