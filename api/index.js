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
function calculateMeetingsFromPattern(totalJpBab, polaJp, hariList, menitPerJp = 40, fallbackJpPerPertemuan = 2, startSlotIndex = 0) {
  const safeTotalJp = Math.max(1, Math.round(totalJpBab));
  if (!polaJp || polaJp.length === 0) {
    const jpEach = Math.max(1, Math.round(fallbackJpPerPertemuan));
    const jumlahPertemuan = Math.min(16, Math.max(1, Math.round(safeTotalJp / jpEach)));
    const polaBab2 = Array.from({ length: jumlahPertemuan }, () => jpEach);
    return {
      jumlahPertemuan,
      polaBab: polaBab2,
      hariBab: [],
      alokasiWaktu: `${safeTotalJp} JP (${jumlahPertemuan} Pertemuan \xD7 ${jpEach} JP @ ${menitPerJp} Menit)`,
      jpPertemuanUtama: jpEach,
      nextSlotIndex: 0
    };
  }
  const cleanPattern = polaJp.map((v) => Math.max(1, Math.round(Number(v) || 2)));
  const isUniform = cleanPattern.every((v) => v === cleanPattern[0]);
  if (isUniform) {
    const jpEach = cleanPattern[0];
    const jumlahPertemuan = Math.min(16, Math.max(1, Math.round(safeTotalJp / jpEach)));
    const polaBab2 = Array.from({ length: jumlahPertemuan }, () => jpEach);
    const hariBab2 = hariList && hariList.length > 0 ? Array.from({ length: jumlahPertemuan }, (_, i) => hariList[(startSlotIndex + i) % hariList.length]) : [];
    return {
      jumlahPertemuan,
      polaBab: polaBab2,
      hariBab: hariBab2,
      alokasiWaktu: `${safeTotalJp} JP (${jumlahPertemuan} Pertemuan \xD7 ${jpEach} JP @ ${menitPerJp} Menit)`,
      jpPertemuanUtama: jpEach,
      nextSlotIndex: hariList && hariList.length > 0 ? (startSlotIndex + jumlahPertemuan) % hariList.length : 0
    };
  }
  let bestM = 1;
  let bestDiff = Infinity;
  let bestSum = cleanPattern[0];
  let runningSum = 0;
  for (let m = 1; m <= 16; m++) {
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
  const hariBab = hariList && hariList.length > 0 ? Array.from({ length: bestM }, (_, i) => hariList[(startSlotIndex + i) % hariList.length]) : [];
  return {
    jumlahPertemuan: bestM,
    polaBab,
    hariBab,
    alokasiWaktu: `${safeTotalJp} JP (${bestM} Pertemuan \u2014 Pola ${cleanPattern.join("+")} JP @ ${menitPerJp} Menit)`,
    jpPertemuanUtama: polaBab[0] || cleanPattern[0],
    nextSlotIndex: (startSlotIndex + bestM) % cleanPattern.length
  };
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
  const cityDate = d.cityDate || "Jambi, 14 Juli 2026";
  const principal = d.principal || "Dr. Ahmad Fauzi, M.Pd.";
  const nipPrincipal = d.nipPrincipal || "19720514 200003 1 002";
  const teacher = d.teacher || "Budi Santoso, S.Pd., Gr.";
  const nipTeacher = d.nipTeacher || "19900101 201903 1 001";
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
function buildKurikulumMerdekaDocument(docType, formData = {}) {
  const d = {
    ...formData,
    school: formData.school || formData.schoolName || "SMA Negeri 1 Jambi",
    subject: formData.subject || "Bahasa Indonesia",
    singkatanMapel: formData.singkatanMapel || "BI",
    level: formData.level || "Fase E / Kelas X",
    year: formData.year || "2026/2027",
    totalJp: formData.totalJp || "108 JP / Tahun",
    jpPerMinggu: formData.jpPerMinggu || "3 JP/Minggu",
    teacher: formData.teacher || "Budi Santoso, S.Pd., Gr.",
    nipTeacher: formData.nipTeacher || "19900101 201903 1 001",
    cityDate: formData.cityDate || "Jambi, 14 Juli 2026",
    principal: formData.principal || "Dr. Ahmad Fauzi, M.Pd.",
    nipPrincipal: formData.nipPrincipal || "19720514 200003 1 002",
    cpRasional: formData.cpRasional || "Pada akhir Fase E, peserta didik memiliki kemampuan berbahasa untuk berkomunikasi dan bernalar sesuai dengan tujuan, konteks sosial, akademis, dan dunia kerja.",
    cpElemen: formData.cpElemen || `Elemen 1 \u2014 Menyimak: Peserta didik mampu mengevaluasi dan mengkreasi informasi berupa gagasan dari berbagai tipe teks lisan.
Elemen 2 \u2014 Membaca dan Memirsa: Peserta didik mampu mengevaluasi gagasan dari berbagai teks nonsastra dan sastra.
Elemen 3 \u2014 Berbicara dan Mempresentasikan: Peserta didik mampu mengolah dan menyajikan gagasan secara santun dan logis.
Elemen 4 \u2014 Menulis: Peserta didik mampu menulis gagasan tertulis secara terstruktur dan kreatif.`,
    rme: formData.rme || {}
  };
  const rosterRingkasan = d.rme?.summary?.rosterRingkasan;
  const polaRoster = Array.isArray(d.rme?.summary?.polaJpPerPertemuan) ? d.rme.summary.polaJpPerPertemuan : void 0;
  const hariRoster = Array.isArray(d.rme?.summary?.hariPertemuanList) ? d.rme.summary.hariPertemuanList : void 0;
  const rosterInfoRow = rosterRingkasan ? `<tr><td style="font-weight:bold; background-color:#f1f5f9;">Pola Roster Mingguan</td><td>${rosterRingkasan}</td></tr>` : "";
  const kop = renderKop(d);
  const ttd = renderSignatures(d);
  const customInst = (d.customInstructions || d.instruksiKhusus || "").trim();
  const customBabLines = customInst ? customInst.split("\n").map((l) => l.trim()).filter((l) => /^(bab\s*\d+|materi\s*\d+|\d+[\.\)])/i.test(l)) : [];
  const elemenLines = customBabLines.length > 0 ? customBabLines : (d.cpElemen || "").split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
  const parsedElemenList = elemenLines.length > 0 ? elemenLines.map((line, idx) => {
    const parts = line.split(":");
    let name = parts[0]?.trim() || `Elemen ${idx + 1}`;
    name = name.replace(/^(bab\s*\d+[:\.\-]*|materi\s*\d+[:\.\-]*|\d+[\.\)])\s*/i, "").trim() || name;
    const desc = parts.slice(1).join(":")?.trim() || `Kajian mendalam materi ${name} sesuai kurikulum satuan pendidikan.`;
    return { name, desc };
  }) : [
    { name: "Menyimak", desc: "Mengevaluasi dan mengkreasi informasi dari teks lisan." },
    { name: "Membaca & Memirsa", desc: "Menganalisis gagasan dan pandangan dalam teks multimodal." },
    { name: "Berbicara & Mempresentasikan", desc: "Menyampaikan gagasan, sanggahan, dan rekomendasi secara santun." },
    { name: "Menulis", desc: "Menyusun teks deskripsi, laporan, dan argumentasi terstruktur." }
  ];
  if (docType === "analisis_cp") {
    const elemenRows = parsedElemenList.map((e, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${e.name}</strong></td>
        <td>${e.desc}</td>
        <td>Analisis teks kontekstual, nalar kritis, eksplorasi isu nyata, dan penyusunan karya nyata.</td>
      </tr>
    `).join("");
    const kkoRows = parsedElemenList.map((e, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${e.name}</strong></td>
        <td>Menganalisis (C4), Mengevaluasi (C5), Mengkreasi (C6) \u2014 Terarah pada perumusan TP berbasis pemecahan masalah kontekstual.</td>
      </tr>
    `).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">ANALISIS CAPAIAN PEMBELAJARAN (CP)</div>
<div class="doc-subtitle">Kurikulum Merdeka \u2014 Berdasarkan Keputusan BSKAP Kemendikbudristek | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS SATUAN PENDIDIKAN & PROGRAM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Tahun Pelajaran</td><td>${d.year}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Beban Mengajar</td><td>${d.totalJp} (${d.jpPerMinggu})</td></tr>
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
      <td><strong>Kaitan dengan 8 Dimensi Profil Kelulusan</strong></td>
      <td>Membangun kompetensi bernalar kritis, mandiri, kreatif, dan komunikatif serta memperkuat kesadaran sosial peserta didik dalam menghadapi tantangan global abad ke-21.</td>
    </tr>
    <tr>
      <td style="text-align:center;">3</td>
      <td><strong>Orientasi Pembelajaran (Deep Learning)</strong></td>
      <td>Menerapkan tiga pilar pembelajaran bermakna: <em>Mindful</em> (kesadaran penuh dalam memahami materi), <em>Meaningful</em> (kebermaknaan konsep dengan kehidupan nyata), dan <em>Joyful</em> (kegembiraan eksplorasi sains & literasi).</td>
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
      <td>Mampu menyajikan laporan tertulis dan presentasi lisan dengan struktur berpikir runtut dan menggunakan bahasa yang efektif.</td>
    </tr>
    <tr>
      <td style="text-align:center;">3</td>
      <td>Menerapkan prinsip kolaborasi, etika akademik, dan tanggung jawab sosial dalam proyek pembelajaran.</td>
      <td>Bekerja sama secara aktif dalam tim heterogen untuk menyelesaikan tugas nyata dengan menghargai keragaman pendapat.</td>
    </tr>
  </tbody>
</table>

<div class="section-title">D. KARAKTERISTIK MATA PELAJARAN & ELEMEN CP</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">No</th>
      <th style="width:24%;">Elemen Capaian</th>
      <th style="width:42%;">Deskripsi Karakteristik Elemen</th>
      <th>Cakupan Konten Utama</th>
    </tr>
  </thead>
  <tbody>
    ${elemenRows}
  </tbody>
</table>

<div class="section-title">E. CAPAIAN PEMBELAJARAN FASE & KOMPETENSI KUNCI</div>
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
      <td>Konsep Esensial Mapel ${d.subject}, Studi Kasus Kontekstual, dan Proyek Terapan</td>
    </tr>
  </tbody>
</table>

<div class="section-title">F. PENJABARAN KATA KERJA OPERASIONAL (KKO) PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:8%;">No</th>
      <th style="width:26%;">Elemen CP</th>
      <th>KKO Taksonomi Bloom & Arah Tujuan Pembelajaran</th>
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
      <th style="width:28%;">Dimensi Profil Kelulusan</th>
      <th style="width:44%;">Bentuk Integrasi dalam Mata Pelajaran</th>
      <th style="width:12%; text-align:center;">Relevansi</th>
    </tr>
  </thead>
  <tbody>
    <tr><td style="text-align:center;">1</td><td><strong>Keimanan & Ketakwaan</strong></td><td>Menyadari keteraturan ciptaan Tuhan dan menjunjung tinggi kejujuran ilmiah serta integritas akademik.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">2</td><td><strong>Kewargaan & Kebinekaan</strong></td><td>Menghargai keragaman sosial budaya dan kearifan lokal dalam konteks tantangan global.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">3</td><td><strong>Penalaran Kritis</strong></td><td>Memproses informasi secara objektif, menganalisis argumen, dan menarik kesimpulan berbasis data valid.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">4</td><td><strong>Kreativitas & Inovasi</strong></td><td>Menghasilkan gagasan orisinal, alternatif pemecahan masalah, dan produk belajar inovatif.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">5</td><td><strong>Kolaborasi & Gotong Royong</strong></td><td>Membangun kemampuan kerja tim, empati, dan kepedulian sosial untuk mencapai tujuan bersama.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">6</td><td><strong>Kemandirian Belajar</strong></td><td>Mengembangkan regulasi diri, motivasi intrinsik, dan tanggung jawab atas proses pembelajaran.</td><td style="text-align:center;" class="badge-check">\u2714 Kuat</td></tr>
    <tr><td style="text-align:center;">7</td><td><strong>Komunikasi Efektif</strong></td><td>Menyampaikan pendapat dengan runtut, santun, dan mampu mendengarkan secara aktif.</td><td style="text-align:center;" class="badge-check">\u2714 Sangat Kuat</td></tr>
    <tr><td style="text-align:center;">8</td><td><strong>Kesehatan Jiwa & Raga</strong></td><td>Menjaga keseimbangan belajar, resiliensi terhadap kesulitan, dan gaya hidup sehat berkelanjutan.</td><td style="text-align:center;" class="badge-check">\u2714 Terintegrasi</td></tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "tp") {
    const tpRows = parsedElemenList.map((e, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${e.name}</strong></td>
        <td>TP.${d.singkatanMapel}.${(idx + 1).toString().padStart(2, "0")}.01</td>
        <td>Peserta didik mampu menganalisis konsep dasar ${e.name} dan mengevaluasi kasus kontekstual secara kritis.</td>
        <td>Konsep Dasar & Struktur ${e.name}</td>
        <td style="text-align:center; font-weight:bold;">${Math.round(18 / Math.max(1, parsedElemenList.length))} JP</td>
        <td>Formatif (Anekdotal/Kuis) & Sumatif Tes Tertulis</td>
      </tr>
      <tr>
        <td style="text-align:center;">${idx + 1}b</td>
        <td><strong>${e.name}</strong></td>
        <td>TP.${d.singkatanMapel}.${(idx + 1).toString().padStart(2, "0")}.02</td>
        <td>Peserta didik mampu mengkreasi solusi inovatif atau karya nyata berbasis pemahaman materi ${e.name}.</td>
        <td>Aplikasi & Praktik ${e.name}</td>
        <td style="text-align:center; font-weight:bold;">${Math.round(18 / Math.max(1, parsedElemenList.length))} JP</td>
        <td>Penilaian Kinerja / Portofolio Proyek</td>
      </tr>
    `).join("");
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
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Waktu Total</td><td>${d.totalJp}</td></tr>
</table>

<div class="section-title">B. MATRIKS TUJUAN PEMBELAJARAN (TP) PER ELEMEN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:5%;">No</th>
      <th style="width:16%;">Elemen CP</th>
      <th style="width:14%;">Kode TP</th>
      <th style="width:32%;">Rumusan Tujuan Pembelajaran</th>
      <th style="width:16%;">Lingkup Materi</th>
      <th style="width:7%;">Alokasi</th>
      <th>Rencana Asesmen</th>
    </tr>
  </thead>
  <tbody>
    ${tpRows}
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "atp") {
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">ALUR TUJUAN PEMBELAJARAN (ATP)</div>
<div class="doc-subtitle">Sistematika Urutan Pembelajaran Logis & Berjenjang | Tahun Pelajaran ${d.year}</div>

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
      <th style="width:14%;">Kode TP</th>
      <th>Tujuan Pembelajaran</th>
      <th style="width:20%;">Materi Pokok Esensial</th>
      <th style="width:8%;">Alokasi</th>
      <th style="width:18%;">Profil Lulusan Terkait</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center; font-weight:bold;">1.1</td>
      <td>TP.${d.singkatanMapel}.01.01</td>
      <td>Memahami konsep dasar, terminologi ilmiah, dan kerangka teoritis dalam lingkup awal materi.</td>
      <td>Pengenalan & Teori Dasar</td>
      <td style="text-align:center; font-weight:bold;">12 JP</td>
      <td>Bernalar Kritis, Mandiri</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">1.2</td>
      <td>TP.${d.singkatanMapel}.01.02</td>
      <td>Menganalisis data, studi kasus, atau fenomena kontekstual menggunakan konsep yang telah dipelajari.</td>
      <td>Analisis Kasus Kontekstual</td>
      <td style="text-align:center; font-weight:bold;">18 JP</td>
      <td>Bernalar Kritis, Kolaborasi</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">1.3</td>
      <td>TP.${d.singkatanMapel}.02.01</td>
      <td>Mengevaluasi berbagai argumen, hipotesis, dan alternatif pemecahan masalah secara objektif.</td>
      <td>Evaluasi Kritis & Sintesis</td>
      <td style="text-align:center; font-weight:bold;">15 JP</td>
      <td>Kreativitas, Komunikasi</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">1.4</td>
      <td>TP.${d.singkatanMapel}.02.02</td>
      <td>Mengkreasi karya atau proyek solusi nyata sederhana sebagai wujud pemahaman konsep yang bermakna.</td>
      <td>Proyek Terapan & Gelar Karya</td>
      <td style="text-align:center; font-weight:bold;">15 JP</td>
      <td>Kreativitas, Gotong Royong</td>
    </tr>
  </tbody>
</table>

<div class="section-title">C. ALUR TUJUAN PEMBELAJARAN SEMESTER 2 (GENAP)</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">Tahap</th>
      <th style="width:14%;">Kode TP</th>
      <th>Tujuan Pembelajaran</th>
      <th style="width:20%;">Materi Pokok Esensial</th>
      <th style="width:8%;">Alokasi</th>
      <th style="width:18%;">Profil Lulusan Terkait</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center; font-weight:bold;">2.1</td>
      <td>TP.${d.singkatanMapel}.03.01</td>
      <td>Memperdalam konsep tingkat lanjut dan mengidentifikasi relasi antar variabel dalam materi kompleks.</td>
      <td>Konsep Lanjutan & Integrasi</td>
      <td style="text-align:center; font-weight:bold;">15 JP</td>
      <td>Penalaran Kritis, Mandiri</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">2.2</td>
      <td>TP.${d.singkatanMapel}.03.02</td>
      <td>Melakukan investigasi mandiri dan merumuskan laporan ilmiah terstruktur.</td>
      <td>Investigasi & Analisis Data</td>
      <td style="text-align:center; font-weight:bold;">15 JP</td>
      <td>Mandiri, Komunikasi</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">2.3</td>
      <td>TP.${d.singkatanMapel}.04.01</td>
      <td>Mengembangkan inovasi atau ide gagasan baru yang berkontribusi bagi lingkungan sekitar.</td>
      <td>Inovasi Solutif Lingkungan</td>
      <td style="text-align:center; font-weight:bold;">12 JP</td>
      <td>Kreativitas, Gotong Royong</td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold;">2.4</td>
      <td>TP.${d.singkatanMapel}.04.02</td>
      <td>Mempresentasikan hasil proyek akhir semester dan merefleksikan proses belajar secara komprehensif.</td>
      <td>Refleksi & Asesmen Sumatif Akhir</td>
      <td style="text-align:center; font-weight:bold;">12 JP</td>
      <td>Komunikasi, Resiliensi</td>
    </tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "prota") {
    const jpPerMingguNum = Math.max(1, parseInt(String(d.jpPerMinggu || "3").match(/\d+/)?.[0] || "3", 10) || 3);
    const pekanGanjil = Number(d.rme?.summary?.pekanGanjil) || 20;
    const pekanGenap = Number(d.rme?.summary?.pekanGenap) || 18;
    const jpGanjilTotal = Number(d.rme?.summary?.jpGanjil) || pekanGanjil * jpPerMingguNum;
    const jpGenapTotal = Number(d.rme?.summary?.jpGenap) || pekanGenap * jpPerMingguNum;
    const totalPekanAll = pekanGanjil + pekanGenap;
    const totalJpAll = jpGanjilTotal + jpGenapTotal;
    const half = Math.max(1, Math.ceil(parsedElemenList.length / 2));
    const sem1Elemen = parsedElemenList.slice(0, half);
    const sem2Elemen = parsedElemenList.slice(half).length > 0 ? parsedElemenList.slice(half) : parsedElemenList.slice(-1);
    const distributeJp = (total, count) => {
      const base = Math.floor(total / count);
      const rem = total - base * count;
      return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
    };
    const sem1Jp = distributeJp(jpGanjilTotal, sem1Elemen.length);
    const sem2Jp = distributeJp(jpGenapTotal, sem2Elemen.length);
    const menitPerJpRoster = inferMenitPerJp(d.level);
    const formatProtaKet = (jpBab) => {
      if (polaRoster && polaRoster.length > 0) {
        const alloc = calculateMeetingsFromPattern(jpBab, polaRoster, hariRoster, menitPerJpRoster);
        return `Tatap Muka Intrakurikuler (${alloc.jumlahPertemuan} Pertemuan \u2014 Pola ${polaRoster.join("+")} JP) &amp; Asesmen`;
      }
      return "Tatap Muka Intrakurikuler &amp; Asesmen Formatif/Sumatif";
    };
    const sem1Rows = sem1Elemen.map(
      (e, i) => `
    <tr>
      <td style="text-align:center;">1</td>
      <td>TP.${d.singkatanMapel}.0${i + 1}.01</td>
      <td><strong>Bab ${i + 1}: ${e.name}</strong> \u2014 ${e.desc}</td>
      <td style="text-align:center; font-weight:bold;">${sem1Jp[i]} JP</td>
      <td>${formatProtaKet(sem1Jp[i])}</td>
    </tr>`
    ).join("");
    const sem2Rows = sem2Elemen.map(
      (e, i) => `
    <tr>
      <td style="text-align:center;">2</td>
      <td>TP.${d.singkatanMapel}.0${sem1Elemen.length + i + 1}.01</td>
      <td><strong>Bab ${sem1Elemen.length + i + 1}: ${e.name}</strong> \u2014 ${e.desc}</td>
      <td style="text-align:center; font-weight:bold;">${sem2Jp[i]} JP</td>
      <td>${formatProtaKet(sem2Jp[i])}</td>
    </tr>`
    ).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">PROGRAM TAHUNAN (PROTA)</div>
<div class="doc-subtitle">Distribusi Alokasi Waktu Pembelajaran Intrakurikuler 1 Tahun Ajaran | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Alokasi Jam Mengajar</td><td>${totalJpAll} JP / Tahun (${d.jpPerMinggu})</td></tr>
  ${rosterInfoRow}
</table>

<div class="section-title">B. MATRIKS ALOKASI WAKTU PROGRAM TAHUNAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:6%;">Sem</th>
      <th style="width:14%;">Kode TP</th>
      <th>Tujuan Pembelajaran & Ruang Lingkup Materi</th>
      <th style="width:14%;">Alokasi JP</th>
      <th style="width:22%;">Keterangan</th>
    </tr>
  </thead>
  <tbody>
    <tr style="background-color:#eff6ff; font-weight:bold;">
      <td colspan="5">SEMESTER 1 (GANJIL)</td>
    </tr>
    ${sem1Rows}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="3" style="text-align:right;">Subtotal Alokasi Semester 1:</td>
      <td style="text-align:center; color:#1a3a5c;">${jpGanjilTotal} JP</td>
      <td>${pekanGanjil} Pekan Efektif</td>
    </tr>

    <tr style="background-color:#eff6ff; font-weight:bold;">
      <td colspan="5">SEMESTER 2 (GENAP)</td>
    </tr>
    ${sem2Rows}
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="3" style="text-align:right;">Subtotal Alokasi Semester 2:</td>
      <td style="text-align:center; color:#1a3a5c;">${jpGenapTotal} JP</td>
      <td>${pekanGenap} Pekan Efektif</td>
    </tr>

    <tr style="background-color:#1a3a5c; color:#ffffff; font-weight:bold;">
      <td colspan="3" style="text-align:right;">TOTAL ALOKASI WAKTU INTRAKURIKULER 1 TAHUN AJARAN:</td>
      <td style="text-align:center; color:#ffffff;">${totalJpAll} JP</td>
      <td>${totalPekanAll} Pekan Efektif</td>
    </tr>
  </tbody>
</table>

${ttd}
`;
  }
  if (docType === "prosem") {
    const jpPerMingguNum = Math.max(1, parseInt(String(d.jpPerMinggu || "3").match(/\d+/)?.[0] || "3", 10) || 3);
    const pekanGanjil = Number(d.rme?.summary?.pekanGanjil) || 19;
    const pekanGenap = Number(d.rme?.summary?.pekanGenap) || 17;
    const jpGanjilTotal = Number(d.rme?.summary?.jpGanjil) || pekanGanjil * jpPerMingguNum;
    const jpGenapTotal = Number(d.rme?.summary?.jpGenap) || pekanGenap * jpPerMingguNum;
    const totalJpAll = jpGanjilTotal + jpGenapTotal;
    const half = Math.max(1, Math.ceil(parsedElemenList.length / 2));
    const sem1List = parsedElemenList.slice(0, half);
    const sem2List = parsedElemenList.slice(half).length > 0 ? parsedElemenList.slice(half) : parsedElemenList.slice(-1);
    const distributeJp = (total, count) => {
      const base = Math.floor(total / count);
      const rem = total - base * count;
      return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
    };
    const sem1JpList = distributeJp(jpGanjilTotal, sem1List.length);
    const sem2JpList = distributeJp(jpGenapTotal, sem2List.length);
    const sem1NonEffSet = /* @__PURE__ */ new Set([0, 1, 12, 22, 23, 24, 25]);
    const sem1ActiveSlots = [];
    for (let w = 0; w < 26; w++) {
      if (!sem1NonEffSet.has(w)) sem1ActiveSlots.push(w);
    }
    let sem1SlotCursor = 0;
    const sem1RowsHtml = sem1List.map((item, idx) => {
      const babNum = idx + 1;
      const jpBab = sem1JpList[idx];
      const weeksNeeded = Math.max(1, Math.round(jpBab / jpPerMingguNum));
      const activeForRow = /* @__PURE__ */ new Set();
      for (let k = 0; k < weeksNeeded && sem1SlotCursor < sem1ActiveSlots.length; k++) {
        activeForRow.add(sem1ActiveSlots[sem1SlotCursor++]);
      }
      if (idx === sem1List.length - 1) {
        while (sem1SlotCursor < sem1ActiveSlots.length) {
          activeForRow.add(sem1ActiveSlots[sem1SlotCursor++]);
        }
      }
      const cells = Array.from({ length: 26 }, (_, wIdx) => {
        if (idx === 0 && (wIdx === 0 || wIdx === 1)) {
          return `<td style="background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;">MPLS</td>`;
        }
        if (activeForRow.has(wIdx)) {
          return `<td style="background-color:#d0e4f7; color:#0369a1; font-weight:bold; text-align:center;">${jpPerMingguNum}</td>`;
        }
        return `<td></td>`;
      }).join("");
      return `
        <tr>
          <td style="text-align:center;">${babNum}</td>
          <td style="text-align:center; font-weight:bold;">TP.${d.singkatanMapel}.1.${babNum}</td>
          <td style="text-align:left;"><strong>Bab ${babNum}: ${item.name}</strong> \u2014 ${item.desc}</td>
          <td style="text-align:center; font-weight:bold;">${jpBab}</td>
          ${cells}
        </tr>`;
    }).join("");
    const stsGanjilCells = Array.from(
      { length: 26 },
      (_, wIdx) => wIdx === 12 ? `<td style="background-color:#fff3cd; color:#856404; font-weight:bold; text-align:center;">STS</td>` : `<td></td>`
    ).join("");
    const sasGanjilCells = Array.from({ length: 26 }, (_, wIdx) => {
      if (wIdx === 22) return `<td style="background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;">SAS</td>`;
      if (wIdx === 23) return `<td style="background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;">RAP</td>`;
      if (wIdx === 24 || wIdx === 25) return `<td style="background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;">LIB</td>`;
      return `<td></td>`;
    }).join("");
    const sem2NonEffSet = /* @__PURE__ */ new Set([5, 8, 9, 10, 15, 21, 23, 24, 25]);
    const sem2ActiveSlots = [];
    for (let w = 0; w < 26; w++) {
      if (!sem2NonEffSet.has(w)) sem2ActiveSlots.push(w);
    }
    let sem2SlotCursor = 0;
    const sem2RowsHtml = sem2List.map((item, idx) => {
      const babNum = sem1List.length + idx + 1;
      const jpBab = sem2JpList[idx];
      const weeksNeeded = Math.max(1, Math.round(jpBab / jpPerMingguNum));
      const activeForRow = /* @__PURE__ */ new Set();
      for (let k = 0; k < weeksNeeded && sem2SlotCursor < sem2ActiveSlots.length; k++) {
        activeForRow.add(sem2ActiveSlots[sem2SlotCursor++]);
      }
      if (idx === sem2List.length - 1) {
        while (sem2SlotCursor < sem2ActiveSlots.length) {
          activeForRow.add(sem2ActiveSlots[sem2SlotCursor++]);
        }
      }
      const cells = Array.from({ length: 26 }, (_, wIdx) => {
        if (idx === 0 && wIdx === 5) {
          return `<td style="background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;">RMD</td>`;
        }
        if (activeForRow.has(wIdx)) {
          return `<td style="background-color:#d0e4f7; color:#0369a1; font-weight:bold; text-align:center;">${jpPerMingguNum}</td>`;
        }
        return `<td></td>`;
      }).join("");
      return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center; font-weight:bold;">TP.${d.singkatanMapel}.2.${idx + 1}</td>
          <td style="text-align:left;"><strong>Bab ${babNum}: ${item.name}</strong> \u2014 ${item.desc}</td>
          <td style="text-align:center; font-weight:bold;">${jpBab}</td>
          ${cells}
        </tr>`;
    }).join("");
    const stsGenapCells = Array.from({ length: 26 }, (_, wIdx) => {
      if (wIdx === 8) return `<td style="background-color:#fff3cd; color:#856404; font-weight:bold; text-align:center;">STS</td>`;
      if (wIdx === 9 || wIdx === 10) return `<td style="background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;">IDF</td>`;
      if (wIdx === 15) return `<td style="background-color:#fff3cd; color:#856404; font-weight:bold; text-align:center;">US</td>`;
      return `<td></td>`;
    }).join("");
    const satGenapCells = Array.from({ length: 26 }, (_, wIdx) => {
      if (wIdx === 21) return `<td style="background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;">SAT</td>`;
      if (wIdx === 23) return `<td style="background-color:#d4edda; color:#155724; font-weight:bold; text-align:center;">RAP</td>`;
      if (wIdx === 24 || wIdx === 25) return `<td style="background-color:#ffd6d6; color:#721c24; font-weight:bold; text-align:center;">LIB</td>`;
      return `<td></td>`;
    }).join("");
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">PROGRAM SEMESTER (PROSEM) \u2014 SEMESTER 1 (GANJIL) &amp; SEMESTER 2 (GENAP)</div>
<div class="doc-subtitle">Matriks Distribusi Alokasi Jam Pembelajaran Per Pekan (2 Semester Lengkap) | Tahun Pelajaran ${d.year}</div>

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
    <td><strong>${totalJpAll} JP / Tahun</strong> (Sem 1: ${jpGanjilTotal} JP / ${pekanGanjil} Pekan &bull; Sem 2: ${jpGenapTotal} JP / ${pekanGenap} Pekan)</td>
  </tr>
</table>

<div style="margin-bottom:12px; font-size:9.5pt; display:flex; gap:12px; flex-wrap:wrap;">
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#d0e4f7; color:#0369a1; font-weight:bold;">Biru: Jam Belajar Aktif (${jpPerMingguNum} JP/Pekan)</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#fff3cd; color:#856404; font-weight:bold;">Kuning: STS / ASTS / US</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#d4edda; color:#155724; font-weight:bold;">Hijau: SAS / SAT &amp; Rapor</span>
  <span style="display:inline-block; padding:3px 8px; border-radius:4px; background-color:#ffd6d6; color:#721c24; font-weight:bold;">Merah: MPLS / Ramadhan / Idul Fitri / Libur Semester</span>
</div>

<div class="section-title">B. MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI \u2013 DESEMBER)</div>
<div style="overflow-x:auto;">
<table class="adm-table" style="font-size:8.5pt; text-align:center;">
  <thead>
    <tr>
      <th rowspan="2" style="width:3.5%; background-color:#1a3a5c; color:#ffffff;">No</th>
      <th rowspan="2" style="width:10%; background-color:#1a3a5c; color:#ffffff;">Kode TP</th>
      <th rowspan="2" style="width:26%; text-align:left; background-color:#1a3a5c; color:#ffffff;">Tujuan Pembelajaran &amp; Pokok Bahasan Semester 1</th>
      <th rowspan="2" style="width:5%; background-color:#1a3a5c; color:#ffffff;">JP</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">Juli</th>
      <th colspan="5" style="background-color:#1a3a5c; color:#ffffff;">Agustus</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">September</th>
      <th colspan="5" style="background-color:#1a3a5c; color:#ffffff;">Oktober</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">November</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">Desember</th>
    </tr>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th><th style="background-color:#1a3a5c; color:#ffffff;">5</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th><th style="background-color:#1a3a5c; color:#ffffff;">5</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
    </tr>
  </thead>
  <tbody>
    ${sem1RowsHtml}
    <tr style="background-color:#fff3cd; font-weight:bold;">
      <td colspan="3" style="text-align:left;">Asesmen Sumatif Tengah Semester (STS / ASTS) Ganjil</td>
      <td style="text-align:center;">-</td>
      ${stsGanjilCells}
    </tr>
    <tr style="background-color:#d4edda; font-weight:bold;">
      <td colspan="3" style="text-align:left;">Sumatif Akhir Semester (SAS / ASAS) Ganjil, Pengolahan Rapor &amp; Libur Semester 1</td>
      <td style="text-align:center;">-</td>
      ${sasGanjilCells}
    </tr>
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="3" style="text-align:right;">TOTAL ALOKASI WAKTU SEMESTER 1 (GANJIL):</td>
      <td style="text-align:center; color:#1a3a5c;">${jpGanjilTotal} JP</td>
      <td colspan="26" style="text-align:left;">${pekanGanjil} Pekan Efektif &times; ${jpPerMingguNum} JP/Minggu = ${jpGanjilTotal} Jam Pelajaran (100% Intrakurikuler)</td>
    </tr>
  </tbody>
</table>
</div>

<div class="section-title">C. MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI \u2013 JUNI)</div>
<div style="overflow-x:auto;">
<table class="adm-table" style="font-size:8.5pt; text-align:center;">
  <thead>
    <tr>
      <th rowspan="2" style="width:3.5%; background-color:#1a3a5c; color:#ffffff;">No</th>
      <th rowspan="2" style="width:10%; background-color:#1a3a5c; color:#ffffff;">Kode TP</th>
      <th rowspan="2" style="width:26%; text-align:left; background-color:#1a3a5c; color:#ffffff;">Tujuan Pembelajaran &amp; Pokok Bahasan Semester 2</th>
      <th rowspan="2" style="width:5%; background-color:#1a3a5c; color:#ffffff;">JP</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">Januari</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">Februari</th>
      <th colspan="5" style="background-color:#1a3a5c; color:#ffffff;">Maret</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">April</th>
      <th colspan="5" style="background-color:#1a3a5c; color:#ffffff;">Mei</th>
      <th colspan="4" style="background-color:#1a3a5c; color:#ffffff;">Juni</th>
    </tr>
    <tr>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th><th style="background-color:#1a3a5c; color:#ffffff;">5</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th><th style="background-color:#1a3a5c; color:#ffffff;">5</th>
      <th style="background-color:#1a3a5c; color:#ffffff;">1</th><th style="background-color:#1a3a5c; color:#ffffff;">2</th><th style="background-color:#1a3a5c; color:#ffffff;">3</th><th style="background-color:#1a3a5c; color:#ffffff;">4</th>
    </tr>
  </thead>
  <tbody>
    ${sem2RowsHtml}
    <tr style="background-color:#fff3cd; font-weight:bold;">
      <td colspan="3" style="text-align:left;">Sumatif Tengah Semester (STS / ASTS) Genap, Libur Idul Fitri &amp; Ujian Sekolah</td>
      <td style="text-align:center;">-</td>
      ${stsGenapCells}
    </tr>
    <tr style="background-color:#d4edda; font-weight:bold;">
      <td colspan="3" style="text-align:left;">Sumatif Akhir Tahun (SAT / ASAT) Genap, Pembagian Rapor &amp; Libur Kenaikan Kelas</td>
      <td style="text-align:center;">-</td>
      ${satGenapCells}
    </tr>
    <tr style="background-color:#f1f5f9; font-weight:bold;">
      <td colspan="3" style="text-align:right;">TOTAL ALOKASI WAKTU SEMESTER 2 (GENAP):</td>
      <td style="text-align:center; color:#1a3a5c;">${jpGenapTotal} JP</td>
      <td colspan="26" style="text-align:left;">${pekanGenap} Pekan Efektif &times; ${jpPerMingguNum} JP/Minggu = ${jpGenapTotal} Jam Pelajaran (100% Intrakurikuler)</td>
    </tr>
  </tbody>
</table>
</div>

${ttd}
`;
  }
  if (docType === "kktp") {
    return `
${COMMON_CSS}
${kop}
<div class="doc-title">KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)</div>
<div class="doc-subtitle">Standar Ketuntasan & Rubrik Penilaian Berjenjang | Tahun Pelajaran ${d.year}</div>

<div class="section-title">A. IDENTITAS PROGRAM & DASAR HUKUM</div>
<table class="adm-table">
  <tr><td style="width:25%; font-weight:bold; background-color:#f1f5f9;">Satuan Pendidikan</td><td>${d.school}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Mata Pelajaran</td><td>${d.subject} (${d.singkatanMapel})</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Fase / Kelas</td><td>${d.level}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f1f5f9;">Dasar Hukum Standar</td><td>Permendikbudristek No. 21 Tahun 2022 tentang Standar Penilaian Pendidikan</td></tr>
</table>

<div class="section-title">B. PENETAPAN INTERVAL PREDIKAT & TINDAK LANJUT</div>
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

<div class="section-title">C. RUBRIK KKTP PER TUJUAN PEMBELAJARAN</div>
<table class="adm-table">
  <thead>
    <tr>
      <th style="width:5%;">No</th>
      <th style="width:12%;">Kode TP</th>
      <th style="width:24%;">Tujuan Pembelajaran</th>
      <th style="width:20%;">Indikator Ketercapaian (IKTP)</th>
      <th style="width:10%; text-align:center;">Perlu Bimbingan</th>
      <th style="width:10%; text-align:center;">Cukup (KKTP)</th>
      <th style="width:10%; text-align:center;">Baik</th>
      <th style="width:9%; text-align:center;">Mahir</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="text-align:center;">1</td>
      <td>TP.01.01</td>
      <td>Menganalisis konsep esensial dan fenomena kontekstual materi ${d.subject}.</td>
      <td>Mampu menguraikan fakta, konsep, dan relasi logis dengan tepat.</td>
      <td style="font-size:8.5pt;">Belum mampu mengidentifikasi fakta dasar</td>
      <td style="font-size:8.5pt;">Mampu mengidentifikasi fakta namun analitis terbatas</td>
      <td style="font-size:8.5pt;">Mampu menganalisis dengan benar dan runtut</td>
      <td style="font-size:8.5pt;">Mampu menganalisis mendalam dan membuat kesimpulan orisinal</td>
    </tr>
    <tr>
      <td style="text-align:center;">2</td>
      <td>TP.01.02</td>
      <td>Memecahkan studi kasus kontekstual menggunakan metode analitis terstruktur.</td>
      <td>Mampu merumuskan alternatif solusi berbasis data valid.</td>
      <td style="font-size:8.5pt;">Tidak mampu menawarkan solusi terarah</td>
      <td style="font-size:8.5pt;">Solusi cukup tepat tetapi kurang didukung bukti data</td>
      <td style="font-size:8.5pt;">Solusi tepat dan sistematis sesuai prinsip materi</td>
      <td style="font-size:8.5pt;">Solusi sangat komprehensif, inovatif, dan aplikatif</td>
    </tr>
    <tr>
      <td style="text-align:center;">3</td>
      <td>TP.02.01</td>
      <td>Mengomunikasikan hasil penyelidikan dalam bentuk laporan dan presentasi.</td>
      <td>Menyajikan data visual dan memaparkan argumentasi secara persuasif.</td>
      <td style="font-size:8.5pt;">Presentasi terbata dan data tidak lengkap</td>
      <td style="font-size:8.5pt;">Data cukup lengkap namun penyampaian kurang percaya diri</td>
      <td style="font-size:8.5pt;">Penyajian menarik, data runtut dan komunikatif</td>
      <td style="font-size:8.5pt;">Penyajian sangat memukau, interaktif, dan argumentatif</td>
    </tr>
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
var ATHIRAH_LOGO_BASE64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAADxCAYAAAD1CTo3AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAGloSURBVHhe7X0HeBzF2f8lX9qX5COVBJB2TjamQ4CYZutk+Xb3JFm7J8kGE0ogDQj80zspcDIthQRCQkhMs3V7fffuJLlgqoEECAQSeg0QIDQDxtJ1ydL+n9/s7XlvdKdmSZat/T3PPJZvZ2d3Z+adeeetDocNGzZs2LBhw4YNGzZs2LBhw8ZuDn31wvfrMcf/sL/bsGFjN0DKT/hMF3cM+7sNGzZ2A2QCtZdkFOf/Y3+3YcPGboBUgNycVrjV7O82bNiY5dB9jvf2+8kraT+5m71mw4aNWY6MUlObVshQyk9e1dc4P8Ret2HDxixGys959HidnlHIUH+X8xD2ug0bNmYx0gr5kd5dp1Mi9pMT2es2bNiYxUgrJKwn63QQMaTR7HUbNmzMUui6470pP/fEcMyp64k6PeXn1rN1bNiYE8iEuP3yQc6bVrjz0wHyp34/p/QrJJzyk7Vphftj2s/9NOuvPWWbUnusHiSfYO/fFdgaqHOm/FyuEHLqQ1Gn3t/F/Wf4qgUfZOvtCgzH538mGyD1aT93ZlohF6YUck1KIV39XSSMf9MB7g8phfv+YIjz9Af3/TR7vw0b40ImXNdeCDl7s0HSp2sGK0pZUpSE5W+UeJ1eCBE9EyBvZoPkjlyQXJYLOVv6uvb7FNvuTCDtr23B7psJED0fJHraT7b3B50Hs/VmAnQBDDtX5ALk97kAd29G4bYORgzOoGqf4nfVqeeCZMtA2Kn0K1wD264NGxXx5nW1CwphchOIEpNqIGwQQlqpXjIK0bNBotOJifuKEzCrkC25gFMrhMkZqdC8z7LPmi6kFefPQAjmu2EBSincyWy96cJwlMzLBcg3sgGyKRvgtpUWQM3oz+wY/UnfO1Dsz+46ykXkw2TttutqP8k+y4aNEvq69ltUiJA3MWnGM8lGK6UJiJ0lQdt7Jx8iwXSAyHrs0A+wz55KwPrKJGAU/J3q4r7L1ptKvK0s2KsQdp6WC5HeXJBkTM5kPAvgWCUXJLreO0/Ph8hj765x1rHPtmHD0ResOSAfIu9g0qX8IyfRzpbBsNNgDzWnnguRJ/Mh50+zgTon+x5TgbRC/swScEYh32LrTQUKIe6wXJC7PBckL5uLFc7e7PdPRaES9SD3hB6b/zH2PWzMYei64z0pP/krJsh0EK+1YDfSIR3ursPO0l8IcavTIefR7DvtDGaCgFMhwhfCTjUfIgMmm8t+63QUfd08va+Lu559HxtzGCk/WUkn+U6yehMtYC8x+fMh59BA2Kllw1MjrJlOAs74nR35MLkDBIt286GR3zWdBc/Lh516OuA8in03G3MUfdh9Ezsm/EwXesZL1tEzcyHs7B0Iz9spQp4OAs4otcvzIec9VCAV33kZwc4UvYfqtq9j39HGHMQ2f+2CtEIGoQZiJ8p4CojPNJigZ9xKRTNYTNRl72fbQjsgZOzImdDknPGnkoDTwdrmfJjcaRLuaFwKVVsVdc9UGs/2g1niRn9MdhHYHnXiqPNfvXffD7Pva2OOIaWQL4JooG5hJ0q1kjLZ3yQ9x+oZhXsq7efUfj/3W9ggZxTuO2k/+XFKIb/KKGRNWiF3phXyUlohwyahg+irTWBzRy6EyPZ82HndtiCZz773aJgKAh4IkoUDEdJNF6dRCJe+q2ocBVAvrXADaYX8O61wt2KXTAXIJWk/+SGk4NQYxk9+n1JIb0bhXtwOKf0k2HA8E4KyPn/N8ex725hjSCncrzH52ElSrVC9qjHp3s0EyO8ySu2xD652vJ9tl8Ww/7MfKURqD88GyBnZgPO6XJA8beo5qc64AoFgYoNdzIVIXy7Idb51/af+j223EnaGgN9eW1uTD5FrCmEyiPsqvRclWuzIxvXhbJD8Kxsgv88o5KS+8H4HDm8c2+rrdf9nP5JTnEszAbI2FyKDBvGPfFalQseAHnm4L7Ht2phjSCtcYLznX0xmujOGSTI3wV2RBXTBA2GyOBcil2SD5FGwhSBmELX1mdjtqQqqp04fCJFnUgHnaWxbLCZDwLGY43/yIe67VA/eA52rkz7b+i6UNTak53ouQO7Nh7mfFCJ1R7JtTRSI25UPk79PZCHFN/X7iY9ty8YcQ8pPNo5n9Td33nSA+yPbxs4CxDMQrGvMBrlrcyHyFp6DXZllWymrCj1rmGxI+6sTzkQJOKUQIRciD4CAsJBYn0kXraJVWiFEXswFuV+DvWbb2Fm8unrfD+eC3HpKxONQ5VFjG4VcwbZjY44h7eduHYuAsRMZxEuS7P1TDZhc5kPk27kgeZgSDiPxpXpkgwvIFcLOzpd/V/u/bBvjJeCUf/5nsGjQ3Z/pA/McPhRzgpW/MxvkzhzuPmhcLPxkASLO4rup6efIcbAWugN3cVexbdiYY8j4ufXs5GXLQMQJW+d3ZtKeGfGcMwHnikKI3EENPwxzTPo+JSFaTx1shB9JBYlovXc8BJxVyBcHIs6XwS6DWE2CMQkXLHQhTBKDEafbet90Y9va2uMKEbJ9LIl9caf+HXu/jTmGtJ9TxjoDGxZau84pPhesbS6EyS26ukOVYxIcdivsoPmQ848vXun8OOqnKhFwgHwD12BLXAhzKr4ZEmazjnm+B+HmQiSSCe06CW/Kz8XHHBN8Xxe5kL3XxhxDuotcMZrwBO54uRAZ6FPqDmLvnWnkg87WQoTcTVlr1XhnmH7SXbNnnl6IkGeyQc6FnamMgKEm85Nz6I4edm6h58fiIkBZcuhlY1RP3dPX5VzEPnemke4i8rBWXXVlflM6QL7G3mtjjiGlkG9ZJztbQCgpP/cQe9+uRDbgPC0fJo9ToVOEGjXseFeFDKYU8l8rC1ok1pdMB/9S/SJrXgiRuxEEj33OroK+xvnxlJ+8w0rkzQLCNmyvuSb2XhtzDDmFaxrNqALEnVJmn/H8i2ucH8qHnD8ohMlbpmoHhAndMc7HrFMGiAE+y/i9QM/P80C4/4Zwim17NgDxrHE8YMcDBd+Y8nMDsKJj77Mxx5AN7IPwM/lqppTG7sydz943W/DOjftxAyHndYMVJMlssUqwoX/eunr2uuVR2UQVzsjgIrjnp9uv2sZuAASASyvk8WG1MrtG1RV+7jz2vtmGXMDphjFEPkSG2W8wibcQdg4Wws71qVDN59j7ZxvSfnJlNQIG25/ykx72HhtzFKkusqaaIMuQhjq/yt4zW5ELkru3V1iMqFBI4fxs/dmKVID8sioBG2P1I/YeG3MUpkMDO1FMAs4o3NfZe2Yb3l3j/Hg+5PQPhEmhkvQW59+BiDOVCXK/huUXe/9sAytJL32HwUnosEFn77ExR5Ht2pekFSMMKzthqBArUPsD9p7ZBHjlDETIkzDsqES8ZjHVTfkQ2TzbY0ulFHJjJQKGuivVxb0wHocJG3MIqS5Dv8pOGDqJ/LWz1uInHSBnD0ScWbw7JMyQNltVSyj4ezjqNGJV+Y1vGog4X+tTiMS2N1uAYPSVuCKwzxmFu5atb2OOAz6rlc7BhsCES7D1dzUeXL3w/dmgYXFF9aVFwoQOOOXn/gU20/yGHNQuCndvys+lTEKHYwQk19kg9zO27V0NxCjrV8hjeEfrWFApOlRLQWcre4+NOQ7oFLNBMsA6l2MS9fvJ45hU7D27Cluvr3Pmw+QusMM4E8JajOp1w87bkVaU9XE2uAjuTMSRyoWdT5isNswmUS8fIuHx+hrPBGBz3u/n+qHPto5FMRLHq/AlZu+xYcPR38XdzrLRhTDNbJCFvpWtvyuQWut0D0Scrxj22UY4n+0xsMfkEt1hLDLpAPmL9fyIv01nhudXz/9YLkjWmjs3dZM0nCL++daaXZO9gUV/V20jiJU1rsE393dxV7P1bdigwC7FCk6MzAaIgkhktv5MA/bMA1EyQO2gwQZ307Psq2nmLDseb6RMkJxTiDgzJZYaJpUR8lbfWucya71dgb4uIzWqdRwggINXWMZft8ucLGzMcmyNzf9Y2k+2sE7txm7H/YatP5PIBJ2Xg8jAVhrSZFhUcbeCnWbrjoeAgW3XIxKG8zGw36iH3Xwg6hyqVHcmASMNVoCFs29/F3nQUeQybNioiLTCXcWu/tTB3E8eYOvOBJ696pN75YIkYZ53aSC4OGyfnZf7fI73svWB8RIwAHPKXIiE9W6qXqKSatTPBneNszwW0ZSf24LvZBfR/t1AH29jF6NfIYfmgmS7VZgFYQ8EXH1d8w5k608n3r2WzMuHnf/AbksnMbIghp2prJ+czta1YtBf+/syIVZ3nT7s33dU1zukSYVU2nTsKDr69+DMzNadTqS7nK2sKyHeK62QLSButr4NGyPQv5Zbx56FKRutTG+CMCtgnFEIO18p7p70HD4cqnlA//MHSwYYbd3ifstU8ZhWVVwhae7zJJW/uCHe9Ps7gwc/oYe5He8e5vRw6Ii/NSSarpA13iep7rOluLutNeY5annc8xmzveEbP7F4OFL7AtwMLcKtf8yk0QdNzMZyQLTvya/YujZsVEQq4HQPMaFeKRvdxd3D1p0O9PtrOwYjzrQeJ7rur9GHQ7WDb4Tm3XN2pOHERfHmb0txUZMTwmOyJvR5k6LesaFZX76pRV9xc4su3iLp3dqRut5Vs+Pdu2r0PyeP04VbJFoHdTs2NOneuKjLceEdOS7+U06IgWMSLV+9JHLcmX2RuieHQ7VDeLbe7dQHIuTlbV2TCzI/ESD0bn8X95pVBgGWPhskuZlcRGzsAQCxWlVKNJRqkAyl/LWHs3WnEsP+/c7TI7W6HuL0ZwILcrHwEemfxhalW1ThDU/cUyLA9vVNelu3R/cmKBHqsmaUxniTnggfQQm/RMD+Gv3qyEJ9SbypVA/34F600bG+qbQA8JqYb1P5Lauix2d6QodnXgrMz+kxTh8O1/QPKzXTarmF9C00ZFDxvWkwQao6IjeydW3YGBV9fs5rxp9iWLnL2LpTheGufS58Nbq/Hot+LvfNmCuzTBMHlmhNw3y8SZeSHt1rIdRqBUS6MXyYrnftQwmXlq599NWRz+sNVgKuUkDUrUmP7o436Xi2V+MHfhhdnNkQPXzgzVDdwHDX3mew7z1VSClc0ip9hhwCQd/7u5yHsHVt2BgVMIpIdZEHrLuwYQnEvVQplOvOwLe58X3+6NG/vaL7BL1d44catKZhMeHRW8HiViCy0YpHE/ULYifowfCR+prI0bTg7+/E6nWP5hlRf6yCd8AC0qA1DZ2iufWr1GP1teGjvsN+w87iXT+Zlw0gsILBPu/YfbkAW9eGjXHB3IXNs7CZ0iMb4L7A1h0PEPf4baWmttC139HDaz+9bNta7uRz1fqfLNOEh5dvbNb5ZJO+bBJEay1eTdBFzUN3YrDTKPi7SRPpNbb+REpLXNTF7mZ9xfom/H3X+ZETvjvs3+fE4bV7NxUCtUekFbLv8FWT8xLK+LmLrMIrc/fNh+3d18ZOIOXn/mZl66jlklJZmIVYzin/Zz+TVsjncZ7LKDSh11XZAEmmFPKPtMK9NKzUpAeV2oFbQocOf7d7Sek8yxLLrC5xQW/f2KyvuKlZ/2myXr83ePDQsFIzMKTU9KcU7oV0gNyXDXBqRuEuT3WRb+UVIqXW1nyur2u/T7F9BgxHa/83rZBXS8IrWIb11On9a7kb2Lo2bEwI/QrXMBBxlgKN5wJG0DiEaO1fQ+rh7J9WyBUpP7cxE+CeyCjkHapHLSb/ogUZCTWoc2r1B4IHDnwzVp9v1JqGPYmJs7SzrQiJJt0d9wz9NHZC7illwXYqgNOYdKvFELgZhWxJK+SRtJ90Z4LkV2l/7VcyQbIwpXDftx5VqLVZiLybDc8O+3Mbuzng5ADjAnOCIboF/qXRHTFBi6k1oT81TR1BxPh3EBkGlRr9TaUue2nkuDSvNQ3yid1sxx1HWZpo0ps1ceDP4YWpfoXL45tH9AWsyIr5nWifJYrpWQNGKXE5RsyrP7PjYMPGmBhWFuyVDZD6TID7Xloh4UyAPJYJkD7WM4ZOzCIh04BxMEG0JvqO1+kD/tr8sL/m5U3hw/tP1PgczqLSTp5xZ3OBwKsh3qx/SW3M3hc8uA/fnvNzRk7k4iKHwAI435qqIms/lhZIg6Dfzga4h7IBcmMmwJ2LnRoyBHa8bMxx6LG9P4psBtkgd34mwK3PBsirdKcwWV8jY0HZBDOL6RgPFjETIFmw0Gk/SaS6uIuHu/Zp/WvXAeIXE+5bPb3Ng80Jz04LkXaHgm/E0aCppyn/FW1p+CWFaxhWak7KKNyvUwq3Acm/MwEyAGIu+veO6FcUmhsZfVtkw+HzjKTg2QCnQbaAmFiTFZjZ2M2Ri9YuyAXJWVmFxLIB8gp1ECiydPib3W2xQ9BM9UygcdjopvxkLYQ0ubCzDkIs8xnvT7YfIfQ0PypvbBkxyedCoZzGxhad72251RE6pZQUDkSXD+93YD7o7MgEyKbBYn4mqI2o7KBI2OwYYBGl+YmLHA7s0zMB8lw+RG4sBJ2nDEdra0oDbGPPQ0Ehn88GnT/PB8nd2SCXM1f2SpMFhWb/w7m2mzoQIKLF02k/uYsKsIp1MJn61o7UU0qacF5bj2cQJo6yOnJyz6UCKXtbr+ftVlVoZ/sprXB/N+NxYwxSCo1pfUvKT14xk4lj0QSxsuMDggY7bh5XcgFuWz5ANmWC3HfywdkRmMDGTqIQqT08H3T+PBck/6BhZ0aZECDKQRAtVniEkg2Q/kyAuy0P1jpUc7y+euH70SbUQYYqyZh0sJlGgmzzmd6EeAVMEtt6PHOeeGlRBb19XRMtUowvOYOk/OQbGA/0u2G0AZ9kLohrw9d/6v9yYefSTIBckgk478lAKFYk1EqRQ8sW3CQVjBXyQbI5EyDfzq3l9jefaWM3AJJWgz1GXt1sgGynRKsa0k520FGo8AlES1dx8lYuRGKFCDk9U4Ul6/OTxQNFQQydeLhP4e6Rgq5PNGti4MRblxn2yexEnuMFNtdY2JZq4kWJxMGfyvoNpwX0YTFv07bM2sp9jnhluRB3bi5INmYDJGUSMxZldjxR6Pm5yD3lgiSTC5DeQog7+c2r9/4o27aNWYKBEHdMIUz+lAuSLWMNMI1uCAGJkWYzUwiRbiS8BvGz7VZCXxe5xvTRpdZZhrPAs+6NreOyV56rBQtbY2+Lvi50+HN6sHZH/xnxvWj+4rEA3fBAmDsvG3Tebi7QYLfNYw1brAt0PkheLITJZbMhVayNIvIhImWD5CYzwmK1lJQoNBQNBlOlkuVH8yHy45yfzGPbHAvIgpANklco++wn+vYAp7+uLtBXaDx0oSMmrl2MImge/WxtiZ6LUq6lFIsrrXD3mAH5JgKYb+ZC5NJCyPk83XEtZq9sAYGb5+pciOTyIRKE9oFt08YMIR9wrsiHnPfQrPVFgwB20MxCWaqi5LIQIr35sHOZVWI8GeTX1HYMR7mCqcPELhwOH0n1oOzEtYugS5oAiy39r6FDaF+BdcbuOByufbewdueSrb1JVYHk9HyY3Em1BdRefeQ8MIsZNgiLfS5ENiAxHNumjWkCElHnQ8Us9Yy7H1vojmsINbbnQs5AJjjvOLa9ncGjgQMe02PGWRg7Slbh9PNUl85PwutnTy7QDcOIZVX0eEq8JSl+3Kn/1X/glGYZzClEKIS4dThfF4WRI+ZF2fyA6pBmraDmnQvZ9mxMESDIGAiTMHLjjEW4xuSoo3rafIhE4FzAtrezWBpvuuz09cLQm4E6fVCpNQRa/hr9H6GDKKvYWmEiz9WCY0WHxusvBebr20t9Vas/ETpQl9Y3FfgoP2q8rskAUux8yHkrXegrZGu0FnBRWOgLETKQDzv/0L9630+z7dnYCeSD3HcKYbKtKFUcMQBmobmBoE4wsg3cN12skRQVvgRPnMZks35J9LjyXcVfo18ZOYY6z88Fy6vxFPRFLPy5EuucVzjKsXwj5tKF3ha9vcczKIX5BrafpwKFCFlZCJOni0nd6PPZeUPnTjF4IeoNhMlLKcV5KtuWjQkCMY8LEbLRFE5V63yzUD1h2JnOB53fj63cuTNuNcgR/vNt3WK+vddDz3Xwt705dFhpcg4onP52oE4/XV1K/XLZyTyXChawpfEm/Xuxer1QJFpzkbsxcrQRIUQVaHwuOSm82hpr3Ift76kA0sYgDC8Cw0NmUs18szSPzHN0iKx59qoFe7Ht2RgHtq3lmpB1wFT2s51sLWYY1HyI3D+d2edXbm78qBwXnl5+0w4LK0TAOFFz6/8NzLOwhzX65tCh+tK4QeTsxJ4rpUUT6VHiqeACfdi/o2/+FTyQBhhYZkrsVUFfccsyXdL4m9k+n0qkuog4EHY+jznFziG20DnVC4m187Gt103fnNoj0b+m9mvwwcXZZazVkgoiQOQBcuOLPueH2LamEpLK3whDDauFFXYZ7MI/iy7Sh/y1etaiG/5V9Ng5zUrj25XwUbru34+OFXbhfsWpf01dUlHQh75tVfmfsP0+lXhzjXOfQohswoI/lhwFBTvxQMS5dVtXbTPblo0KSK0h36YCKCbHbaVCzyzQIwaIj21nqiFF+eXYeatZWWGyRsJHUsLFu4GVfkup00+bg6y0yTojDpd53jUXtd/RRa254qIGa622Hs8A4lWz/T+VwPGKJngbBxGbHmcQcCHEEtuWDQv61nJngnhh1zrWeZdKDg0jgGnPbwszSTku/hfhV9lJZxawi2AJHwseUDoP49+/hQ7R+fjckkqbxizPBRbow5Zjxa2hwyhhVz1WqIbzg6Tx9zmqpI2ZSoBrGw87DSKG9mMgQvL9a2uXsO3YMGICH1uIkAJ10avQiWwxzO+4P7HtTAdao/w1LOvMFuwoYAvPUpfo/UV2kb6nv0b/Q2Sh7qqy6+yJBTrfhEXqPKTUUhXSco2nZ1+2PluK5+FvsuMwHcgEyE1QIY3F7dGdWKNakDcQmJBtZ07DCGrGPYXdd8yOLEqb0wHywM5aU40Hcpz/fFuPZwgZENiJxhYQKFjp31hUS2Ah8d5fVxuoJdKeTMSmwYYveoI+rNRQeQC+HwWSaMgKxvP9bb0IWC+84+3hS37E04X+4L6fzgXJf7HDsnONLZSIe+jGsZFtZ04jrXDn671GisuxSj7o1PMRMvjuNBhnVEKryt+6YtP4nfJN1dI6mh1hv5LRwpOBAygbDVabvWdPKTjrn6ouRfwvatyC8cJC9pfI53XXOILKl4pqCLQklZ8RDivlJytHs6O2FiqdTiJetXMF286chF4lJ2+1QjtvreE3Ot1ojQstiNdsTV0ynoIzIAj5KXoe3nEGBFtJ42JVuGd3Lzj/C3GPfl/o4DIZwB2hQ2mWh9YJLlxtSVH3JsWBtqh7RjyHUl3c362BC0crIPZ+P3lQ1yfugLHHoa+LnAGiZDupUsHqhzPyTAkSJJW/l+p8K0yw0Yp5Hoa6pE9xUom0KYWF5daeqFqCZBlZIEyVEfS+L07g3FuprLgFnA+/lh2X6UD/WnLWeOehGWEzE6ydUtv63RIpP+cfb8fBHQypTZ6dgWBmsupuohZCE9x9zWKehy+KHk8nM86DIOR3Faf+laIedE8gYvPce35sEWWb4dABAR4WrP8Xc1Gp82S/E3IHb7dYWBYWpj0vM2KapRWkdhk57yoVCFH7/eQXbDtzDsh8zwaLq1aoE4NCZkSAIEXdtyzfNPHdly0gYuQmMncm7MJPBA+gbPTu7jsMwoTjBnTdcOrY7q8tcRqXF41Y2HsmWlYY0v8/suMz1aBZNbq4Z+GOyM67SoUe5fxciG1nTkH3Od6bVrgnYXvKdlClUtypp/382xprPKotKQ5XM9qYSMHZUIx79HuYs+H68OFU2LU7n4chkMMi9FDwwLJv06bwrE9ji2nCu3Jv47R7CKUV8nczi8RYxdCYzHFpNKIwpBXy2LgJGIYbfk5l25lqyKr7j9BFspNpMgW7FLICIloHzoQwbKDfUtIP7/wutSsKiBNEGrfoe/HvA8GD6Jl3KqXtiKUlq/y4Qu7sDFIK96+xXA/L5yLpZtuYc0gpZBPV61boJLZgdYT0j21jKrFvr/xhSeXfhLcRO5EmW0zTQuiCYQuMs7CpH/1BbDElhMmeE3dVgWEKzCJNfTfO+S8H5usrNTdVJ03l93RsbEZEy3+wYzWV2Bqb/7FUF/fWaCGZyuaikfr0aradOYeMwnWaAeLGKgiFkglwuWzXvoRtZ6pwXrT+a8tvGr/ed7zFEGo1652x46nTA+yDIfTB2fGLaiM1t5zKST9dBe8I1h+GGfgGLEJYkLADnxdr2CmhVbWCo8zyHo/+k9jx0xbDKqU4l1aLEV6pUHfDYO0pbDtzDoVQzefgaF0tgiRbcA7u6+K+z7YzFdDXfOrgS9Tj3mnu3XnhVbUCwc51kc+Xdi78+3hRqDVZdctMFVNoBV/n1yG0UoyFCAsSwuVMZzywZetb9D9HP//U8O8cn2THbSqQ6uJWj1cbQlVIfm5rtXSpcw79XdxGao9aobPYsj2GEKLc8/qaqXUdHL78sx95R3E+eHbPUr15GhOQwaABuxSEWFbJ9G2hQ+kuXPKRnYUFCwwWGiw41gXo2sjnp0TiPFqBkcgF61z6gFKrsWO3s8h2zSe5IEnRDBwV5hxb4MXUr5Ar2HbmLNJdzqPzYefQuDsQjgxruYvYdnYGw137rnk8cQic8Lezk2eqiym9hcAHBEC/yV+jByJHUUKYCuntVBcsLFhgbg8dall49tN7i9L06fa2QubDVpXf/nZ8ga6vqTmfHb+dQcpPYuPdfWEznQ2Qd+BXzLYzp5HycxfBHnqs6BsoYLnh8J9aU7OUbWcySPu5L+txTr8m/Pk8BErs5JnqAlYUgh5Ipv8d2J+aW8LQA0QMwRAEROw9u7KYEudwUeKMMcC/MJvErjxT+uwlWtPwhvBhA8OR2iEkV2fHcTLo99d+bawwtGYxo5z2rSVfZNuZ84BdKYw0xuPUQP0zVaeeD5M3+67fuSj7/WucB+fDJDMQIvo3Y/U5MTF10ufRCogY3klfVhv1LcXzpCkQ+mls0awyt4SqCyovK9v8dGCB3q7xVEU2U++Jo8elkWOzusrBEf9FBNhnx3MieHcNEQYipAD/c3aOsYV+d+88SJ6n3ahkt8XbyoK9ckFyH84YbAeyhbp20WRX5MU+Zb9JEbG+2fG+tELu15NO/b9KXb5DdQ8sm8bzL1tMiS4iV+CbQLwosJ8+T20Yt/vddBYsJJ3RE8oEVq8F5lHrq5k2B22Ke/Svqg2FlJ8MUs2Ff/JOLe+uqVmaD5N+sMRjubDSVDzGxhJj27HBYNs15BM0cDvY6THYGpOI82Hna1k/Wcy2NRb613K/wWKhK7X6vcGDM7wmDu2K8yeI5MLYCVSthF0YDvAgEqiXdpUPMZ4JthnqIuw+sG/G+21TnPq5u2hxwTlYVoXBF5T5+aEgV2Rna7/CjutYgPvgQNSZQWrTsYiXss3GXAzNhP/5HoHXL//sR3JBEgVxQfc7mnTaiFlEg3Ln0gFyNttWNby7Zj8BEm0aVwsCpNDnMku06T//Vis4914RPYa+i3kefi6wP414CdXNTBILngV2FdFF3lGclHDNsLA/3sWGJ27NM3RX8JAsFl14puXCpH/bBFKIZoJcJ3ZdmhlxFOLFNTO7Q9qWOE8O6QD5xUDEOTSWswM6G7o5miMp5Aykrps3aiQHnJ3SQfIftEsXAKVG/2X02Bx2FXbCzFTBzo+d+HrqkrfjrPlw8EB6fabOmubZHLpehMqF6SdlnZVa/eLo8bvc9BOLbCD0uQE9UGOMHaTHfu6usZKjQdZRCJNbikH/R90UUNDuQJT0pQPcl9m2bEwAsJAZCDsfG89uTKMldCMoHnklG6r7EtuWif61RkRCTAAIr3L+2m1fVpf8tzk5MwKsagWqmMa4R48Wpb0mEd8bOphKeiHxnU4iRtvY7U/S3HT3N6TjHH2H39NsE7teOi52N+k/iS56edhfkwd7S/uohwZ5qBiO9nGf4wP5MPlRIUL6irtp1YK5tR0bQQ+VrWzuV8ihbHs2JgHKUofILwshUsDKOJrIH4NgZqjLh5y3ZQPlzv99CteGc7OZokXXnPpLyrzOeq3psam0f55sgb4VESw2MIYe0L9C9TRdKhsQL9pv0/gRhhrgCmaLfrp9Q5O+WGu+adDP/Yka/2ARDlNWOp/y1x5uHeuM4lyeD5N/lTJ7jMIywxLQWPydb2cU7rvWdmxMEdJrnEcVwiRJk3OPobujkkMjKLdeiDhj6YDzKJi+ZQPkVVPyCELe3lVz9zHhdm6ZKqQRxoWdMLuigEjhgohwNFYi3hA6nEp+p9LTBwXECxYdBPpQ0bjEJF74MuPMO92GGuMtWGTFuPjUbWuPrCko3H8hx6BjmaDufffCQo9msAw7b8cRaazjVymDZcg5PBB2XvfuGmcdO+9sTDFyCtdUiDhvG09uYHOAUgo3kPJzz4NFSvuN3wsRMjh842eO+L/ukw5CUPGp8P+digKCMl3y7g0afsQmQSXDR9Az6lSZXBrEa8S0NuNZmc9KhI+gwqypetZUFIyTrAr9js36+7Z37fcFGuQhYLDSOGKl/dzTiKox1gJPhZfISIjdO8RpCGvMzjMb04xcyNkyECIbaUZCCB1GUchjwBCSx/w/XbG7yBq0wyWlhrZJBK+bzmISFnbFB5ldUQ1/bkoIy7pQmIm3ad8UAw7AdHKqd/udLQiz06IJQ46bz/0Mxi6tcPcMa8a4gpBxfBptQadn3O55SOw9kA+RcEZxnsDOKxszjIEwWYxUGfkQ6cPggMUebfVFyYWcei5AXh5Saq+6LnT0pd4eT2FJvGlYALs4g8YcoxXzXIp/IY22EjEEXZCaT5aITeJFuatIvGbbyLYIFn66ztuTKTCwcSea9MZE01CHxuduDx/yo0Gldk0uQN7KjRHHinJhyBMMCXSQvJELkysKkfLzso1ZAPgJD0TIj3NB8jB226JQoqLwwhR+YOceihD9RWV+NhY+Iv2D6OKMrPEg5iFMmJZdTMymZBgJsh8LlAuXouEjJ7UTm7s7CPTOMuLdj3pFeYrEO50S77EKjRkW99Dva9Q8Q8tVd/7nsRPS60KHpV8PzMuaKUAhfKo2vsZuiyOWE/XuHghyX++/YZ+92XljY5YBdtWDyNAedF6dC5KXwD6zA2wtYL22Bwx1yZBSO/AfZX62N3xEqjN6QuYUdWmej4vbIciBS9tMmlqahRJx3ENDtLISYrDTkFqPl9U1iRf17y5jm/fT7wgdQoVZ062uqlRAsFgs+XgTFZp5NM/gGeqS/GXR49K3hA5Nv67UZYf9NYPQ2Q8GqC30iHG0Fox5LkieLITIrwZC3DHsHLGxm6C/i9xsSiJLq3KyjrLZlc5KIAxKzEqNPuyv2f6O4szfHzoofV346PT3YoszK1R33h33UILmE010l5BmgKhNIoYHE0vEEDa5i9Lp0QjPZMkhUTaD7BnEawRgb4pPv67ZLDimoO+w+NDFUfMMnqwuzf84uijTFT4y/a/ggZk+PykM+2uGSkRbhVCptBkCKdgJFHdj7M79XdxV7HywsRthm7/2FFNKiUGFyiHtJ4+mFO7ytEIeyQTIECXmRB0VcCHjIUvMBUrMtSDm4UF/7eDrgXm5e4IHZ26MHJ3+WWxR+nS1Md+iCoONcc8QJeq4QdSYoFOtN7XuxGYWRJOIIXTCtWoEaLLi+LfcD3k/qmM2z8OV7t2Zgj5AX8ARwdxdwRK3asLAl9UlOV/shHQgclTqgeCBmbcDdbkhf80g+hp9ng8YeaWsBYsu1fMXxy2jkHxa4e5N+ckvU37udagNTcJGStDCDKXgsTHFGPZ/9iNphbwEt0MMKLXSMoLnSWadQog7LBfizs0FSDQb5F6ASsGcGJgkOF9ZV30anN1C0ENKDXI05Z8KLMhsDB2W/lNkYfrHscWZM7QlORjdwzmiUWsaxjkOuzUmMVhwaZzsbqViEjHOxKxgC+k7QYRgka2EiL8hUQbhV7oH9XeWeEGkYIFxfgahQsCGbxfi4vY2lR/4irok97PoCZlrI0enbwsdkn5W2T+bUkgeXA7eA32KxdLa31h46Q5rEmySLsbD2QB5Khska9IK96Wcv3aBOZ5pP/cTM74ajZJp6IbvLE0KG7sP+rrKg+XROL5d3H1sPRPIkIizUj5Avp0LkkhaIc+mFbLdlF5So4+IwXabkwz/YpcYMlnurprh7V2127cppPBCYH7+3uBBmVj4iMyVkWMyP4kuynwl1pA/UXXnWzRx0K2J2zHBYdu7NIGd26N7Eh66e4PIzR280i5u7qZt1PDCIEhjN62h6iAsEOZui4IF5BR1qf50cEEZ8W4MHV6y7qpEvObzTeLEu0E6DQLFO8PBHt/Aa57BZaowuFJz586OuXI/jy7KXB1ZmE6ED888EDgo+5IyL9+vkIEhf812Y3etoceUfFF/WyLWoJF9A4RH+5wefbh8RiGP5wKkKxciZxcCtUfomxvfx44fAHfUlMK9bubZMo154H3E1rUxi5FRamqzAZIy9cLUuwesdBfXztatBn31wvfnw85Dsorz1IxCfpsJcLdB7UQnhUnUmGhI/Bw22G/ToAAugcY5upYSCibtdn/NIIxJwII/FViQvTt4cLYndET/6vDR2d9Ej+3/cXRR/jy1IXtGbEn+JNU96NX4fJMmDgmaOLQ0XiR2c2cDAcWb9BPiLZSQbgsfpm+35CMGUWO3bUw0UfvlL6tL9P8E5pcIHVxEMHqUfnyiRa+PNxuS3mIpsrjDWGDw7CZNwA6aP0lbuv1MdUnuGzFX7qfRRdnfRo9N3xA+KgOpMBaqZwL7Z7cE6nIZhRuAsMkkVOo1FIAnk9E36CMzt5BpUbeDWMn2bIB7Phvg1mcU58WZYG1HLsztjwQA7PhUA810aUnaDZfBtEKeG944/el4bEwR+rq462keV3MQ4XXUxT08kYlQCWDLEUUzBaL2k0uzAZJAYPq0wr1LWT2TsMHuaca5mtrpBg0WHjsOiGcIDgJF4i4S+PZBf+1Qzs8VtirOwdeUOuzg6YcDBwzeFzwofXvw0G2J0BGFYOjI/I3ho9+9Orxw22+ix+QuiR439NPo4uzPYyf0/ScwP4dgACYRPxk8QP9GrD734+iiwuuBeaUsiajzcOCAzA9ii/p/HjuBtvGb8DHZa8JHb1sbOnJbKHRkoTt8eO7O0CHv3h84KPto8ICBFwPz068H6gbeVchA3l87sN1fO0SFS8X3x7dgAcG35QLGt+Kb8e30vIp+QZ8UCZXq6P3krYzC/TOtUG7nwkyXc0W+y3nIzgYr3Bat/WQmQN62xnemjitdtn3zbgEYtOdCZLupOqLsIhy//dPjFgaVVXqNcx+w3yl/7SlwgcwFyNqUn9ydVrgX0grXTw0JzN2meJajk1p16sNRJ92NYP5Hi0nkAY668lFCp8XYycGm04K/jTI46K8t9PnJdnPCUq8apVYf6KrFwrDdjNtsXu9XyOB2f83AcJdx/mTbNXdOetYHcQYM4hyA+SnikYUMaT4lTkiArd9VlB8YgkPuXeMowt2eVbhr0wHy40zAuaIQqTsSibXZvpwqpPwI1LBjFwZLnQmQLduC5BNsXRuzDDTCoIWFKmY0fBlnXLbudAO7SSbE7betizsm3UXkTBd3LoL3pRRyY8oPNpE8mA6Q51J+8k7azxWwM5V2LJMozB29SBz0GgoIB4sCSsxYCDBRreakODpYz+tYKNAf9Bko5v1oy2zX+lzz2cXn4l60k/JzeeR0TivkmZRC7k8rJJlRnNf2K+SC/i5ydjpY2wznkZR//mf0Bxe+n+2X6ca2IJmfC5IctY227MJ9fm4VW9fGLMK2IFlIjdMt6iBMQhANW3e2AKlSYR2UC5L5aYV8PqcQIRMkJ1JC8JMfphTu4rTCXZXyY1fn4ik/2ZT2kzvSCrk35ef+mfJzT6QULALci2mFex7nPZNgzT7Abog4Uik/93Sx3gt0Z/STx1N+7qGUwt2DXRLJulJ+Tk0p3I3pALky5edWpRTu+2ml9qv9Su3y1FqnO+2vOzK3xlkHzy7ICdjvmS3Ad2DxMfsAi1c2wL3bH7UtsWYt+rq4JAbNZBfB7uWCBI7f89m6ewoQp0mPHfoBnO/fuv5T/5cJkiBCzZiTFgsaCHgw6hzIKOQy3ed4H6S4uCe2B8d4Sitc05C6wwbA2IWR1YNcyta1MQuQDux3FHw6rSlawPr1d3Hr2bp7Il66hnyiEHKuwzfTbzdUMG+mFdIPlpnqwSFACpG/sPfuicBCleringYRW3fhjMJtnc7zt41Jor+LhCi7bDnzUd2vwp3M1t3TkL6h5shCmDxlnv3hkVUIO5/I+ck8uMsNhMkWqkYrngXzIbL5reu5/dh29jSk/cTHJs6j4Xe6uJ+zdW3sQsAaJxckBavQgjruK9wWPTb/Y2z9PQn9a8iJhTDZVkagYXLn6/7PUn9ZILWWOywXIc+AsA0Cp5FKnu/rci4qb23PQgEaiSDZbuXKitEoX4VKkK1vYxcBiaZGrLQ0WiEJsXX3JKSD5AKYimJSUlVVDxzVnYEXK+hSkcsnHyJ3oQ4ldI0ScSarcFWD/+0J6O8iD7JhdSinEiBfY+va2AWgIWL9pCwxM52g1IRuz8zfiuD3uTCJYkct5okyLM0CowtoXvQ5P5QLcn5K6KY1VLwO6qYrfDtp5DJbQXNuWdSKlIANw56HoMNn69uYYWQU7uvsABV1oem0QvZl6+/ugE55IEIeN9PPIC4Y8vuk/ePfUTIBbhUmsaFaMc/Fztu2TmPi9F2F/gCpN7/TnB/4G55p/V21jWx9GzOMfj/5xwgWCf/3c39j6+7uyCnkrIGwM0OFc8Wg5oWw87WUMvEsjX1+7syBiDNr9JXBVhYizlfTAecytu7uDL133w/jzGvIRBg22s8pbH0bM4htSu2xrOEGHRyqwOd+y9bfXfHsVZ/cKx9yXo9jgaEKKQmr/r7thsnruCHEQnI4sOJ0QVCdNF0Jdmi27u6MjMKtw6LHcmkZhdsGazG2vo0ZQlqpvYJln01voT3l/NunOE/Ih52PUuFTwAidim/Oh0jXq6v3/TBbf6KAOikbdN4OISB1uEBI1h4aFP/WnVkcZhMyCtfJzpPSQt81/nxaNqYQMEFEnGcEabcOStHzZxgmf+w9uxvSCvlRIUwKJZaZnnfpee6HbN2dwWaf4335IPcHc4c3J/dAhGzJhpynsvV3N2QUchKOCmwcreKufAtb38YMIBusawTxsuFjESMazgH6bmxt866fzMuFyEaqr4VAzjzvRpyvpbtqm9n6U4Wc4vwqVEvmgkGd65G+NeS8/uXraj/J1t9dABtz+GuzRy1wM1mFZLPh/Tn2HhvTDKR8rMQWwWww5SfP7K65XNOUiMhbpiG+od+FsIrcsfX6Oidbf6qxbW3tcQMR8qSpL94hpSbP5fy1LWz93QEg0H4/yVgNfUq7sNHPZ7H32JhGwHC/v4s8Woy2UD4g0PEp5O/sPbMdWwN1zkKIxMHGmrlrTX/bTNB5eWzlzC1INMl62DBNNeNqQ8AFjicfcv4Runf2ntmMravnfyyljJRE0/lCbce5OHuPjWkEcr1mAmQQApcRA2KokO5g75nNyAS4c3HeBMGY5zRDRUS2ZPzkRLb+TCET5L4zECF5k6U2rb0KYfJsJjD+8ES7GsOQlyjcC9bUOmYBUfd3ca/psUM/yt5nY5qAaISm1w1bigS8mb1nNoJmWwyRm0Gs5q5LpcyQAgedt88GKTBUTWZ+ZrDT5m6Mfs4FncrW1fNnvfEH4mHBD7oSAeObIBjs85PF7H02pglphVxT6fxLCVilhPAge89swttXLdirECKX5EMkD+I1olwYi08h4hwu6mFnjZnf24Ye+jrsxIj8gXelZ2MYf4TJllyIfMvnmL2mmNuuq/1kv8K9aTW3LZszRp7hb7P32Zgm0DywVfK+0lXWz/1nZ4OjTReyAedpA/AMooIpgxhKrGmEPJXyE569Z7YgFXCeBoKlrL6Z6YLmoJqHBNt/hxM9e89swDZ/7YKUn0M2whHzpUTAipGp0sY0Y/j6g/6v38+9UUkggYJByiB6YnD+Aey9uxJZhWsohLlbaXypovCN7rpFQVU+zF374pWzXziEBNi5ELcORGzNek9jZtEQuyQM90X2vl2JtL+2Be/G6oFLBAzBp796zHAbU4g+pe6gtJ9sZ3V6Zil5Iinki+y9uwKIkpkPOwPUYwipQIrnSOgl6a4bIi8jBhZ732xHLki+ORAhfdYjAOUkwFaHnNlciPw+G95vVuhXM/7aS6sduVCo/EEh/33d9hGefuSUmqXocNaAw1qMUDqkl713JtGn7HdQIUSuKeCcS1NcGuFe6fsVhUADYbIWfrrsvbsL+ruch+QhhOs2slaAiPGNpiAuF3JuzYXIJZldGP0DKse0n3vCTLFTqRSTomWzXbNfILfbo99PTqxkFmctYKPzYefAOzfWHsHeP91A4uhCmPylECLZ4m5EJzWKYWdMw908vzvuutWQCzr/XyHsfAffa11Yqb+xsXi9nQuRX2YD02+IwoLOF0uCu0oFiyu4CETwYO+3McVIddWeRlnRCgNhLVTN5OduY++fLuQCTjdyKuVCZMAk3LL3iRt2zIWI84+7s1liNUDlVYiQGL7TPOObxSTkfIj05UPkTzBtZO+fDoAlzgTJc6Ptvig4zmBx7fPXHM+2YWOKAUnoeAiYnoUN6eJlbBtThf4bFuxdCDm/Wghxf6N2w0k6SUvvQDMkUCktVbfc199Vt8c7kGeDZCUMPYqcRllGCFh10V06SIZzQbIxHyInTee5Mxssjw1drRgE7NQz/jqbgKcbsEyiLHSFgWALFaqA2EPkd7qvcka7iQIufIORuuZ8kLs+FyRvYoLgfdgzuYVd3pIPct+ZSVPIXY1nr1qwF1jmQtiZRf+wfWOOS5G1fTEXJFcMBEj9VNmvw9QzG3JqprqLnRdsoSw0hIuBmT9yzTlAHcOGSBmtmAYH+RC5Px90trLtjQfZrn1JVuFOzgTIDZhwVAiV3OF6Zy3UHxk7cdg5nA9xq9+5cXZIYncFQBCFMEnADZISK9tXRb29qZLKBLgns0HuKuRwToXmfZZtbyy8/Lva/y2EyRmFEHnOlI6z41OpgFNACKbM2toatk0bUwwQRErhyvLejKdgl6QBzhXyL2Qo6PNz3nzQeTAmCpJe6UHyiXTMuU9eqTsotYYIuaDzvJSfuzbtJw9kFJLC/ZgUND9QhcWDsuyoA51uiGza00O2TgT5EJEKIecDlFth/LfNQhda6MSRj0mlUUfeSQdogrirciHnV7FwI3ywOV4oiHmGRSLrJyvTCvfHTIA8R8/gVZ5RrWBeICXNbE4Vs8eAqgUU8siwJeL+eAudJMXds2hyuT2tcNtgGEKzGPi5vrRCBqkXkJlQTDUEUpWIFoUSrrkjh8n9+d3IyH8mgSNELkjOglsiiLSSXXKpT2GfjPNycdGkHlpGnO9C2l8cLz/3RsrP9acVMkyJNmmYeY5317UWQ1bCaew725gmpBXyWzYO9EQLJgkCfmOigH1Dwd/UkqsKsZbdTwnXmDj5MHk0G+TO3FNDs04l3ozt/dFsyPmDfJC8DEIG0bF9W6kY4X6MMbKOl6kCYutPpFAjjwlE9bSxk0DqyjyIrYo11nQWuosX03AOhMm/ChHnVx73HfoB9h1tjA6wwPkg+VG+GFSvyDaP6O/pLjSIn9/OlzTj6OviVEh5TVvc6S7Uuqh4hiuEyV8L4bovbJ4iyfZcxtbVn/hYLkS+AS6GLoxxw2qN7f/pKvq6eWCfO9n3sjHNQJiUXMj5tq7tMKif6kIlykXBSi5Ecrkgp+ZCnId9Fxs7DwiQoBcuBMktYJWxK5sJxdlxmYpCHUkMSfWjUxHd08YksO0GIg5ESa4YXXBKCojWNL4AW5cLkicHw87OfNe8A9nn25geDIS4YwphcmUO5+SigMqMh82O12SLsSg7X4NzDPt8GzMIpMcYiJAX9d55FfWyYxVMCrriQyBlEm2AvAwH9lywtvnB1Q5btbCL8LayYC9YduUCJJoLGilSzWPMZNlsqnfuRVB85wNwOGGfaWMX4LWr9tk7FyZXmAb15iCDoEGcGGwIvHCOhTqCqn1gCYS61BqIy2cD3EO5ILkyF3K2INM9+wwbuxbD0QV7g8XOBLjrsgHuSao+sowhVH8Yb4wxxhpjjr+pHbapOkxQjcEr+ZDzp4grzj7Dxi7G22tra3Jhcg5W7EyAeyKtkLdSfq6QUshwyk+GUkbCs1fTfu7RdID0ZALkl3SF99cuYNuyMXsBk0v4WSM2WjpArswqZGNa4Z7MKNANk2xKIUMpPxlOK1wuo5A3Mgr3r1yArC1EnafubhE15ywwyFAN5IM1BxRC3GH9CjkUoVuHlQV72Wkl9zxgvKGayvnJPEQESYW4w7at5faHhR1b14YNGzZs2LBhw4YNGzZs2LBhw4YNGzZs2LCxW+KkaNMnpaR7oaSJza1xQZITYmNLlD9UWu+aUnXAytjKDzT6Gt/XuLnxffJq+cMrY40zktxqZezQHc/tlT/sudkzJTGhWja2fBDfgDZblJa9vD38Zxc+OMUO6lC/VXOZxO+TV8+9B+OxMrbyf9AvHr/nI1PVLzZmCC3RpY1t3R7NGxe2nnjrMn3lnZJ+0h2ttCy/qVmXNOEtb1L8e6vmvvKk6An/y94/EYCAJE24xdsjvixpwtNt65tfllW+h6031VgZW/lRSeXvbUsKL+G5yzc0vyypgp+tNxnImvCj5Zuat0oa/6qcEF6TVOGttmjzlJoKygn+3I6NTW/IKv+kFOP/Lqn8fca/whMdG5reaI3yF7L3jAdNWLRV4SFvQnhJivHPdNzU/IqkCdex9WzMUkhR/pvt65oosbb1enRJ46OSJpznVd0nS6p4tqwJsY4NTfqJty/TJZUfWh5f9Bm2jQniPXJcOFZOiNdjsUC7siZMe05h7DByTHR5E6J64m3L6Pd6NWEjW28yaOsW92vvbT5DTgiF5ZuadW9c1FvD4iFsvZ2BHOc/37Gx6SJJ5V9ecesyHWOy4hbad1s6NjZdKql8A3vPeEC5kejSRikuJI1+kfRW1Z1g69mYhcCkaOvx0Mng7RGzkuauGHgOOwwmi6Tyb8u9jVPifL0sLBzoTYj68k0tmIR3s9enC62qezEWrBV4ripM6c4vq8L99HtUYVDWmg5mr08F8P4YM/Rdx4ZmXdZ4L1tnMmjVeDddFDa10EWcvW5jFkLS+CuwC1I2OSYk2esm6PkuLqQklc9MFQF71ebDZFUYnmkCxi7c1u3RV9w89QQMFn26CViOiURW+bxJxFiE2TqTgTfKe+jCdrNNwLsNZE1QMeHoZI7xN7DXrWhVhf/KmjDUEnXtzV6bDKS45/BdQcBgNaeRgO8zCbg1MbUstIkV691OWRNyJgG3qeIxbJ3JQFbdTTYB72aQNX4tWGM6GZLCS94QXy0e8Hta1aXHywnRtbBK+E+wct6k58/euLhZjgv3yAkhIXcL32sON9axdYFqBOyNCi1t3eJXZE04Udb4jlbVvcLbI3xJigtnnsM8G223JTzf98aFJM7RckK4y9st/qUt7lnuqJL0eiwCxgLV1uNZKWvCpbLGr5c14X4UKS70epOeC1pC/OfYe0yYBCxp/Haci+XVCz/s7RHO8yaEsDchJrxJ4VpvQjx1JyTGjvZkY914CLjpxgaurVv8Du2buHC/rAoPygnhdjkuXNOe9HwdO7m1/lgEvDzu+YycFL4gx/nLZJXfQPslLvxd1oSetoTwCynSOCK3EeZLe6/n617VfaqcEM+VNfEM/O7xL/oM3k1OCOG2pCfe3iNeJccaXdZ7oQnxJsWrvUkxIccFxZv0fLna3JuzAIGAgDER2tc36d6k+AwGCWoRtm41NMcb9m1LirdAAALptawJr8ka/ygm2RfukfW2dZ53l0X4s9j7qhGwFOOv6NjYTNl6lJV3SXpbUhyWNOE263vJUf7ctl7Pu1/4m4z7ByWNf0BW+WdOur0ooOoR75G0JSPyFI9FwK0x4f+d/DeZtiFp/HOSKvTKGr8Zzzj5r7Levs4zIEX577D3AaUdWOO3SVH+JDkhvIj+be/16Cfd3kr7B0cWWRXWT6SPrRgPAUOW0b7O8xbeV9aE12VNUGSNvxb9jPc79e9tuqQKF1jvGYuAW2Pub538Ny/tF1njn0G/SCp/p6QJQ3hOW6+nIKv8udZ7JI3/Tsf6prfwTIyjpPIPSElhqbfH04/f8Dz8jr7pwPyLC99yrHT8jzchaphPuG5qRfCvNy78VVovTalKc7dHa5RfjUmPSQYiXr6xGRPjaSkudLZ1u0dVhUDvKWvCgyvvbNXbuj0DWGEh1cQ1KSh9Qo7zN9DB2QhVlNhsvbcaAQOtMXcvJgru8yaEq1uUxtqy66r7VEw0vLc3LtzcrDTsa16T4mKbt1vMnrS5VZfjwnPsgI+DgL918t2yLieE71t/b4437ysnxHswkUA8eH/rdQAEjHeW40LOmxTy3qR4g1flP4fdztCrCy+YEn9JdZ/N3j8ejEXA7cnGj0uq8MbKuyW8x6bGNY0fsl6XVH6l8fyJEbAU478LYvMmxG9af2+JN9Z6E+IDlMCS4nBreEnZ0eE45bi9ZE14udgv/5E1oa+t23MlFWJGPfNkTfi+t1scwLMllX7X5rZu8T+YL7TfNPcSb0J4GHNz5WYJ73aVtX0bGJyE+M22bs/rK25poSshOgt/e5NiztstJlvjQgt7DyBr4vkgUMo2RoVV7HXEapZV/tmT0PEqf6+VdbQSsKTxfzV/l2P8RcVdq0+KCaeXGiuCCtRU4ZXlIMCEmJKi/IiUHHgXSFPxbl5VuKTs2hgELKviD2WNz/t8vhEsuBR1t1GV2m1Q34zUu1IC3tBsSLg1Ic5eb1WFdvRvkUjWsdfHg7EIuCXeeAIWY/qOMfcvrNdMSCqflePCb62/jUXAXpX/iazxafZ3AIsCuCU80xsXf8JelzXhH/huELkU54Mjr/NrcT/emy6OwXLOCWpHb49nO10EVOHfNitdAR6/5zPepOfH3qT4FHZhdCg6EwRm7IRipK17cSncDdUfqvyTdAdNiLnWWGPFZNmSyv+G6npVsLnC/NLvJgFTQuI3gaX0JsQAVvn2Xs8/q501sZMZ7LVxH3sdkOKNh8sJYQjfIWn80yZXQK+NQcDYaWF9xv4OSHH3kegTLG5gS0dcL+7AIHJZ5Zex18EpyCqfLnIdj00mGP1YBNwaazwK1ygxdItb2hL8Sut1AMS6LCqUJRMbi4Bxpq+m2/bGxRPovbRfRgpDYSiCfkEdqKvY67LmPgN9QrUhUeEW9vqXNjd+SFaF/xbHc1u1uWYDK/hVlJBWeLs9G7zd0DU2gfUx2L6YsBEGEajXqrmdksrnsbJKMf41TCRMCrCMO4r7MEnlfwfjBrQjaUtLbLRJwBhUWeOflDX+HyBeOSH+E0KzspeyQNb4n2Oi0Imm8r9jrwNiTPwY2Ej6TFXI4V3Na2MRMLDSd+gHvD3iira4eBk1bInjvEfPfPfCSAOLjqTxMfY+ega+CbpZQV+WLCcQeh3HCk3YQrkOVfg3TDvZOmNhLAJGm5LG34PxQt/Ss2VShIDv+y0J9/7WulaMRcBAo6/xQ3JSONEbF34JA59Sv2j8302dvqTxIfY+EDDtF1UYxpxgr3tVcQUInI6Jxl/LXscCLKnC04ZVIJ+xjqeNUeDVPPVtSfERTAIQMTp4mSrIuLZMFY/BZKa6SE2gu7QpeCoV87dNLToEHVaWuIyAVf4xCL5AmG29npQUc59T9iIWQHeN9zAIuPwcZ+JLaxo/JGn8C3Tx0QS9Rd2xm49FwK0x/uttPZ7/4lxf3Gm3gNPA+0kq/yL6oThRR0xyixqp4kSF2WI5Aa+ccgIGwEW0dXui7T0eyrbSBQ9Hom4x7e3x3NAaGEkAYxGwHF36DRyzIFAy+o5/k5p1qvyjsir8p9Qv6kgW2SRgSOc7KqjXIPArEbAqXMNeB8tMzV/RhmoTcAkQ83sTni9aWWMWcpdIvElxK530sMbShMvxe2vMcxSIo70XO6vwBiSOkiZ+E5JEa5FV/hvUNLNH/KY32lgKYFfOQgsbTtrU9ElvUnyYCr2wc0YrC3nAkpsEjPMyex2AvTYmlcHKlhPTaAQsa0tPxO/0/BgXHsTZy+Q4AG+88QTKQleZ5FYCBhvPXp8pAjYhJ4RF3oRwnTcpvIl3pud3COG6xdfbJ8BCy5rwBSwAVIKeEO7D4u3Td8gIIFku3TsGAbdVOJ5YCVjShD+z120CrgJZ5W+CZG9ZQhg1cLqkCrfvWCHdf8RvOIdIqpCiEmaVf429ZyxUEmKhTW9SeBJEXJRKfom9D1JiuqMYRHAjex2AaktS+VRxB95qtR4blYBV/lYqTe0Wt0sR95HWawDOb9UmOTAbCBi68o6we3+rmqol2rI31ZdjIcauTIVw7LdXJ2BJE+4sSpkHKhGgnOCXUTNMm4BnFrIqqFR3qy4V2GtWSDH+cQwuBhH6QPqj7niPpPH3otPbejzDWO3Z+0y0Rt2/9mriFVaVRks3f6hJwF5NuNP8XY7VY8d/Bgb72N3lqPu0UkPFnR8ECGmvFOOfsl4z4VUFmUqDjTPVZuu1ZTgWFAnYq4pl5qOSJjxSZAOzIDbrNQAqD9xXrBOpcP0ek4Dxfez19mT7x2VVeLNIwM+ds/qcCUtTxzKl7Ei494cUHQ4K1t8BCJvakmIGRxtoB8p2UU0QTQKWNSFcukl3vEcG8WyCgIlP4RtK14po1dznm/0iq3yAvQ4jkhILXUEQBmOd0Vho6sGmCk+ZBMwaocxZYKU9mQqOhLuquQnKcf6s9nUeesalOryQuJ95DRY21JYaRBgXbq5kYQSd7WkPtmPw/mn1Z4XlTlu3SM/Isuq+v+we7MQJ8b+4hsVBivGnWK9LGn8zJNtFIdWIXVqOGwYLdEU3rLJKkFRhKdV3052/3BtJ0vjbcA8VzKnCV63XYD0ka/yrmORFIh3hsUMXAENir8ta4whbaKoC0/i+ojT1Jfb6eNCmCke3dXuG8Qx8/7IoX5YvCoIq6uSg8t+w/g4YhMC/feJtMMagHmA71HoRsZnKMfBtMb7bep+sCnehX9BvrGpPvH7xfrImvAmpN+3TWEXOhGo25IQwbD1GWa6vNMdLVvku9jpgHImadSkuFKx6/zkN6CKho6UdlxAel1X3D8FKgc1sVd0nyxrfhUEruhrmlkX4jhFtqMJ1YHlRJE34K1QCclRY5I27eTku/LrjJiqBzsMUE/UNiSLf4E2ISRA/VVElRR1ml6b9MJVgJ8T/mKs6JeRuz5VtxV2tJeze39stvky5h4QwJGvuX0Dghp1X0oSbTyy+T2uUL63m2P1bo0ILTD2xuxuEJuTbusVzO4pHCLByOOfTRSUu5iSVv1iK88vRL2294ptyXHhEUvlXqUAoLmxtT4qtLRtb9pI08QBvQvgpJnHJzS8hxLBYmDpLr7a0Xk6Iq8H6ow4VDCZEXyVhVyXgmNOxsekcWRUexvNLu6XKP9Oxsek89Bnq4V3otyXFLWD5KdejO94DgwuMFXXhvK1Vb43xX0Z9Ki9I8Muw6JmOLXJCyHp7ms7Bbo46XlU0FuqbmsEtZWDkI0X55ZLG/7it1/N2sV9ew3tJceEtb4/QgsAGbVH3QTCzpNLwYr94E0IQxhn0nTa27CX3NnV4E8JDtN8N9drW9qTwBQRFoN+TbFrY1i1eRvusyKbLSeEaOSIcy3TR3AMmfsfGpqepbvKmZh0WSLBgomZ/MHHb3Aob6T5vUlTlSHWvF0kTf+DtFl/ExEAb1K/0dkOK29bjubcluMPOFQMjacJzmGCSClNF/jlJE15oX9+0TY6LVIeIs3n7Os8rpeuq8GLHhqZ+WeVXm+3ADtrbLUZwLqPPvL0YiOB2WIWJL3jj4nfNuvS50cYF1KwwIb5htitrwovt65u3SSr/B7Me/KPbej1v4N1hpnny3WhzGcw5b8HCIWv8Y3h3mIy2r296q0jgV7avw/vzz5faTgj4vpdxHqdsqMo/3NYtvoNvLz773x3rPe+ON6iArArf7tjYnIZ6zOiz4nNU4bWODfR3arCC8z4WsbZuMY3FV45Dii684i2qAtt7PC+VjkF0DjQeLKn8m96k+Lq1XzrWN/VJmvArs15r1P09LGLWfsFC6U2KG7FoQBVY6pd1ni0w05VV4Y8d65veldUd/ULHXeOfQyQW2D+39Xi24p4dc4F/CfeYnJWk8jfBHBf9VZwrz3l7PW/DjLMSxzfngB2iPdnEtalLj4cZIjpOignntHULp2MXHa/SHKFY2pN8g5wUz5A03O85qdLugnMXVmes/BC0mKUx1vhRM5QLZTVXL/xw2fWrGz+KZ7DtwRzPmxDapYR4dlu3cCZ9h155RMpKSJOx4rPPNUPhWOu23ODau61bkLxJ/mtt3U2ntyc9R5nXoKLB+Rj3ta9p/DjawP14f2u7xefsVTxnvgffzH7TRMLXYCdtUY7bq3Fz44fK+mVN44farl/8fzB2sNanzgdUy4Dx5L+Lb2lPCktR11oPHFG18ZB7F5b1CzX2SQgyPVb1CqdJ65pKgr7lxX7BfStj4sfMfsE3jugXpWUvEB/mHv6m32b5Hnwn/ka76Ge2DbRb1JzYBGzDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bsx0wAm+N0vCgF8ox4RdmaV/n6UTSLLb+aICfb1u36ENoWSQ/88b570oa/005zn9djvFnwZ9WjolfGasY9fizcB/uRztoD+22JWj7NJo/4O1pWgD3NBpLOOZGuJ5z6b2WtpBREcHZEeLHaMd9fqV8TjCaRx1vkv8xArXLuEcVzy5/b/4sSXOfB08g+swezwUIJ2O2UYyL/X241aEO6iLec1kb8R1tSDH+B8juYHXyoLGRE+KFsrZjPMZT8EzariZ8AWO3cn3ruJxOJgOvKp7s7fF0Wp/vTQqdrVH+a2zd8QJRNeSE+HNJ43+A0Ev0WyxjaYyn+2w5XhzLuPhDSeV/Vil7CJwi4P+MkLa07ihjScM8FccS7p5sW7MacIyHmyB8Kq0FmQhYp/qxIKnCX+FWRtuAz+4UltJ7IRAeAgGUnsmv/OI/O+j7wmWRvc9a4Dp3yn1eo434Dq8ZE0hmDne7U+9vM/IgV2jDLPCFhcvimY+tQISPn5tttMZa98F1ZDoYs43bltF3OeOR5WVB3WXN40XAA/QlXCJRlx2faoW2vdEI/ysnxG3IXNDeK/7QGnRhZ9GRED4laQINlG99NlwJaQxnTRyR/WI88MaFltJ3jzWWt7fqX7jXS4uU4I9j2/L4P/cRWROGT/tHx9jjYI7l4ysqhu+Z1ZBU4RaERkEwOviHIpIg/RuxlbpFvUUVjmbvqQYEoqPO35rRBg0GX2mSUed4o461mCFvykox3UapjhFvqxRup0VdcnTbOk8EkTMkTchY61oL9YNV+dflhLBe1vhApeDv8EeVVOEv3m4RYVFfpg72FdpCzmQ5LhRkVbhj+U3NEQQ8MNuAK5ykCte3JcV1SO49ahuakCvGFotYuR0p4jm8vUcMy5pwi6wJKSNK58g20F/oy1IpEjr6CGOHgr+LmSO2ILpm6WN3AuBy8Bz6HnHMGyMKKQqN2lklsOBYQPCGEd9doe9on8JfOSEgH1O4UjwshEJGxob2Hk8PjdxRbRyw0GnIHMlvxliCs2DbmrVAsHJvUthuhoE1BmPHx9FoChNIW2ElYEowmvAYCEJShVWSKnQiaoOs8T4EwUMsJOvA05Vb5SNg5Wl0B9RXxYslVVgjx/lniu2NIGArwIYiIRuiYJQN+AYk2BburMQ2VwP8V+Wk2F0MG7TjPbuR9E18a1l39ciPJuhOFRduM3L2MpMmIb6BWF7sPSwQwcKbFP9t/aZSv8V4H/XVxjEhIXyV+vhqwuWIpGGE16Fxl2ldGq0DESSj7h+xz5gokM+o1C8MARuBB/kXJhOcz4pi5I7nWCI2opYI95nROcYD+Al7E2J45FiKGMs++Eiz9+wWkFXh18U4x2Z8qzAGx+w07BKI9kCdrccBk4Bp+BZNuLFaugvqWK4JAzRsTnESIMwOgqixdYGToif9rxwX4mh3NAIGaJB3c3cw26bfNvGk1+A+2nrEodICh0Xt5haE5SlFARkL3qibN2NoW9uQVeH3bN1qkFX398xxQjEC1wk6olGydU20J92Lvd3iv+i3F4kYCwctE+CqWLSpnuNL0S+xENE40MKa0iKFWNCT7G8WWJDYscT8Qmgntu5YQJQR2bpZadVjVu8WQGQFSeVfplEeMck3NNOBhaDIOllWbEKH8V9k768EEDCNDZUQ8pXYGhNYXUcQ8EY8R1zB1jWBeEeYMMUohFUJ2KsK7cYEKp/slUK6jgUhIXxKjvE07KqV+FpV9w/ZutXgjTbMk1R+x7di4hihUs9j61YDknpZF4Ed3zQyzK0VEO4gEGCRXaeFxnGukOpkvJBj/LXm/KAcmsr/BkHzKGdSJA5KGEwQvMnADGvLHusqnXnHAiJ6IHzSiLG0yC92K5jJp/AhtJNi/PP0d+T6AWthDgYIJua+g72/EmgwdhrIjn+h2u4LTIqAexs/Lav8VhpIfjQCjgotZZM9KdLQpXJv04iIkGMBbDQC1FsHHZPTq5Vn4xsN7eEmTtaEbBkB05VfrBikvhLaEHu611M63oyXgAEpJvzUuotRFlfjn1v4YPXxqQZkdZQ1/h26A4MDWNekL9OW1uOaHOMfM8+Z9FsTQna0RXw8oNFCK3z3ZDgIZObAWdh6FEG/eDXxB2zd3QJUeFUkYHMlpRcQ2znG/9NkidBp3qQ4VCn4Ngvk6z0FUkGNf04fJbjYZAi4mIFwq5GOhUf404pAArFKBGxGt5wIjLSc/JsjCBg5a8cJGrO5EgHHhKqpYliADa80kcdDwDTuMyU44/lYnJFREHG82LpjAXHNzMWAhpNVdySJa43yF9LImyZxGHPqZ2wbEwENml/hu0cLplgNZmYOloCReZKtO+sha00Hm8Irgy3xYJddaF6XNOGnZWw03fVEg8BHgaQJ1y2/peUFmt3Bkn6ExWQIuKhfvXv5Tc1of0SgcBM2AZcDKh1J5QfN59N/VWEAuma27lhoVd33m4Igg0DdpTStEIhaz5gGgQtlWSAnCpuAq0BShV+aq6WRzcD9kPU64g3LcbE06PScHBNeYSM1sgDbjGx154zBnk2GgAG0i/ZHmxQ2AZdD0pYcgDSu5vPpGVLjt7VEXXuzdUeDFOWPM4VXJlfGyhXkmHCPVTpt5KHylFRsE4VNwBWAD5Fi/MvIrEA/AjttBaFMa0y42yoMKrLbJ7L1JoPJEvB4YBNwOczcTWZ/FI9GD452xKkEKeb+s1VjQZOzs3U0/jvW83ZR2r4jJcsEYRNwBSDvqnn2pZMqLuQrsVMwQ7MOBp10Uf4mtt5kYBPwzBGwFHVfj+eZz4aFU6vK/4StNxqMHMb822Y/UOltbGQfILC+rAn5NpNdp+dtIS1O0grMJuAKkGP8JnNADQkzfzNbB4DpHRInG0IPgxC8CXFgsmZyVuwKAkY2ebbueMCqHmYTAZupU6pB1oTT2no9xrlULU7YOP/sePX6JmAzbC7mBgsuZJCWha0HyCq/yWqNV9y1v8/WGw+qETAyLbJ1xwNoR3ZrAka+H6/lbGuI0Y18OJWATOvW1buowrmYrTdRzCQB039VYVjWhCjsXJGKZTylaEG2Bja/pmBmthFwc9R9UFlFpGsx0qiIclJci4WnaG1Ed962Hs9L7Ll1PKAZFovHKfruqtDL1jEByzDrnKHJ5mLCI6MJNauBJWBzTCWV12SVv4Yds2qlOJbXS5qQso7lbkfAUpy/2BReFXeVrTD3Y+uZkOLC6dbBoOaMMf75qTCTmzECNonmpgp21mMVg1jL25kFBGwWWM1JqnAHbLKRr1dW+UclTXgLdel7GpN12NstvOnt8XQ1hRs4tu2xICXdC83Mh+a7w9uJrWeiZaNrb1njt0Gzgfp4Z5zB25C8bIIYQcDWsUQ+aHa8xihW4kXBb7sNAVNXuZjwH9NMkr78GBY5kDpLKr+lxEIWzeTa4oLE1p0IdgUBo/0yw/9xFrad2UTAsKqiiedQ7milts5YZE2dL56J3L9wS2TbHC8klf+TKbwyTGv516w5nStB0gQFi5/5nphr4GbYemOhGgGPcOIYZ7HabJvvtdsQMDLm0QlZJBiDkN1nwC4ZSv1KhWaPV4VE6T589BSYyc0kAWPVlTR+SIrzP8NxQY65vzLuovLfQO5elvhmCwHDDhkSZUkTHpI14WGarU8TBug74nnqjh3QGxe1sQiPhSHEE94yF3DMA0kTQpgX7Fwxiwd27jH+LKpCKr4nvT8+cdUVS8CUAOnfvG/CYxnjv448yKZMh87l3YqAY8JGKztsGLjz76BIqoDUjRUK/zbODdZdiE6MuJhrD1c3pB8LM0rARSHWZCyPAGkWC7GWRZccYa0HFzratwnR15YUB0uTFWlEN7diF7zOWn8swMsJdtulOQPJtyr003kxYq4YxZxTpXtMYqHqypEJxkfDCALeWSGWupsKsWge3IRQMMX7KJiUlBUpevhUKrgGlsy6apmDAWst9jnjxa4g4D1RjcQSsBWU+CB4styDfkFScbZuNUgx/m9WWwDqX7y+acw5Qx1j6K67Y87gd5zZ2WeMhmoEPOfUSF5VWFXmjoZOUPnXkOR57MK/AqGEdQJSAlH5JycjWQRsAp4aAh5LDyyp/O1lxx86Yd0Jtl4lwJXS2y2WhFfG+/Pb6HwYMUcqFf61Ms4NTgg9Hr015DmefVY12ARMpYItH5Ri/IsdReFVkfgeE+GwDvvicRSv5qn3JncMJiU4qAeq+O+OBZuAZ4aAIWykllfF+6gOV+UzlaKRsEDQBXPRx/Mw/pJqJEofTzE8ufhHzUAMJsFMJGSNTcDUAL3oH1vsBDooMd7H1hsL1EPJwk4ZkkU+wtYbD2wCnhkCBiFJKv+qddIuv4kS5WlsXSvo4q7yW8z7qL28yv+LrTcWJFW4wMr5tdN+5N+BZRdbtxJsAjY6sWSMUVxJRxihjwcwv7MOBtXzxYXUeFZzFjYBzwwBA3T8DaK1TNrRI4pIMeFMq8CzOO4TVkWhz+VEeRSMokrpq2zdSpjzBAwbZ0THMIVXyw1D9glFmjQBE0o5KRSsE5EahajC99i6Y8Em4JkjYBCeofM37kXfSCr/KKy22LompBh/lym8os9KCpPqP0CKCX+zcm5FYdZf2XqVMOcJGMHkypys6RmEn3QEAnS8dTAMV0ThEYej+mSoBJh0Wl3cTAKW4p7lbN2JomJEDpUfmswErBqRo4IhfzXs8ogcFcLxeBPiIBZRti6AQHtWyys6LjH+b2y98aJVFb5nXUDQblu3OFwprC+LKY3IsblyRI5ZS8CIYCFp/GvUl7c4kb1xIb8zzgiIGGkdDEp4IGJNbGbrjgZEj6QmfhbWqigtrWqiN160qu6St5Vlwo5p+F8JLdGWvSV1h1mgOegIoM7WrYaOhHv/ssXKbCPKjzssj6S5W6lhhGUi0xhUcfEEti6L1ljjPpLKp1kDhlbNfT5bF5BVvss6xlhsWlX3hLksE1SanRDKAwNCDRkVrmfrsljGclMT+G4WRW5qh1VhqR/4C9m6swKyJvzKOhB4cSnGvz2aM/xY8KruU8sIuMgSebWJ6fekCL/SKlgzO1OKCb9i604UUsxd9t30HXEGjE58cZBjossM+ldqy2B/FbZuNSA6I+VamG+VNeFatm41SFH+Z1b5g/ke482CIKl8GRtLrfASwn8Wrl5YFqBBjgqL2ns8ZZwRZXk1d6u13kQAwpHpArKDcOhm0iMWxuIg5Ji7jP03v9sbq+6AUw1gu70WzsJoi0bsHJdabcYgrhY/hvQhIFjry1LWo8cz7I3zPwFryN43Ghp9je/z9sAYRLyFroiWDqUdASJOCEEYjLD3slgWFY6QE0KZegGlGG/5bW/cwzt8jvey940Fn8/3XjnhafImhXdYwxNqH5wQH0bYF/a+agCn4k2I91hNAlHo5OsWU21xsW0sPTgNM5MQ/8n2Gfxkvd2ebXKCX+bTfdW/Fd5FCdHlTQqvWncO+k2GeeQzrcmxY0vLGn/RiAUAtsEJoQeB5/Ady6K8x9stvsKOCzX+SAgbigHqJnJUeo8cbPw0zuDtPZ5h6wIGK8CO9c2w037OG3fzmF9ld/oc75WSwtK2pFh2fCl9d1J4ciIclaQJ8+WEeHuVscwhmPtoQRhnDLAP7djQ/CoGp2R1hY4rFhB0cTK93rGp5SHkmGHbsILq9FR+vbfb86ys8vnSRLS0aRY8s71HzMuaEGPbQajXjo3N90ia8AjYyYrtFI3li6v/E8tvar4HeYPYtlhg12hb57lH1vgnQbilEKpM21R4o0EIJzwsx4S7m5PNI0xB6bFDFXoRT1lShZw11nHZexbjK0ua8PTyjS33IkiC2UZ7sh2s2k3epPgwnlf1W4uufpLKP7UcfRPZoVNfFhKPaesR70E/YMzM6ClsG0WB1JCcEB/BLotFtvQxFsD6ip4lrQt6ceGVVb4P34H5UiLeys/JtPV6HvfG+eBYCxfUlB0bmh6HyaWxABSFTxXaNTgc8Wn4F0M2Qr87LjyBeVA6r1a4j2ZTiIuPSHGh4nfD/gFz0dvj+SfevepYdnuMOaPyzy7f1HLvRGQTUw5Eljz1/nbDrG1Dk1HWM6WYauP0f3XAwHxUdQJyBcGAHHljwLqMaMssxWedfLeETnmdbadNE75/2kMdNJ/NqO3ATO+mZppj5/R/duit4wjHImtLT0QuoxOR/+am5hHtlbW9qUVHHih47rRUWMFPuq7pk5g4yLM05nuiH29fpp/+UIeOWNpmG8iNBEIYs89KbbTqyAdkZYdb44KEHE4rx/VNzfrKOyVa5LhwbOljLEAsMTnG/2flZqM9a6EeTcXcQVXnzAYjRQ7yEMEFdazdCk79p/6jnZ51cS/6Y0Sblnbx7jRLSFw8YfzfbdyH8az03R6/5yOyxue/cI+XPoO9v6xgHG5bRuecpAlXs23NGCCda+sWz0bCMqhkpLjYhskgaWIr/Rf/x+8x/hRvUjgHUfbZNqygLohx/hQo/qUovxznObTTGt1RlqmCjHYRL0uKC2fC64lth+oD4+JZYFVkje+o1A7+71UFGdcRs9qb5L82HrtdqGlQFwKwau+I/+N3SLm9qngqOBVpvWuEMQFWbWRYhB+0tf/YtkrvmcB7er5mzSxoxBwTTkefoY1q72O2QbP8JfmvQdhltgHdulcb5zdF+eVtGCN43ASrp44BS+pNCt+imSLZkuDPpd49dAzFNrybOWfMZyAbglfzfFmK8yfhuMK2bwXUP96kp9ieu2IfGuPBL6fzK+7+SiPOyghGkBC+Sr87PsZ3xz3LpbiHfncln3bIemjfqvwXWxOjjGVCkOXIjrFEAgG2LRs2bNiwYcOGDRs2bNiwYcOGDRu7E353wv86fBMLy2PDxp6JX7o+4Vjl6nFcvLh6eJiLlhztuLgh6eh0dTkuavA7LqpHKUm8i3UOcXS6uh2+xo+W/d5Z/xPHLxtj9N5LlgQcPhdMBt/juGjxQfT/+H2VK+LorDfa/2Vj0OFrOKusDRO+huMcq1wBx8UN6xyrGtY5OusVh29xuQHJKtfVjkuWhBy+ej9t68L6L5VdN9FZ/2vH5e5HHatchoYB732ha7PjkiWPOHyLRnrJXbg47vDVd7I/O3yL2xy/4x93+OpHeklhkfHVb3J0uv7h8C36DHu5DD5Xi+Oyxrscl44/YbgNGw5H5+LTHZ2uNCW0avC5TnH46kMOX2Odw+ea7+h0fcXhcz1YNil9roscqxoyjlWulWX3gjAvaviyw3d8HSV6n2ujo7P+p46rWj5IF42LG+Y5fK5vOzrrb3X8vGGe42L3/o5LKwSd87lkR2f9E/RdcB3P7nSd4fC5nnascglGnUM/4Oisv9+xytVI20VbvioqLV/9nY5rmnT6/fT/i49xXO7WHZcs0R0/ZxYzX8Nix2953eGrz49or3Pxtxyrm3VHpyte9jtwvusTjk5X1nFZo+7wjTTyKAPeB+34Fu9UJkUbcw2YeJRAXRspUVWCr/5kx4WLLy/7rbM+7Oh0nWpcb/yoo7N+A20Hv5fVc2FH3RGL2Vd/gqOzfl1ZnQsa2h2++qqZHh2+4/Zy+Or/SYmMxQWLG4zFpPFDjpUr/8fR6brFcfkYux2A771S0B0XuATq0rjKdbPjD6LuuLC+h63quNDVRYn7N24QanlC9M76r9P7fK6R7+9r/Lijs36Lo9M1TBe+asCOf3HDkOPXS/H85xy+nYt3bmOuwNfweUdnvZFnylcfoexgJVxUf7LDt/iyst98rrsdqxa7jb/rT3Z01huRJjvrb6PstAkQ8Koli3b8v/4CR2f9n0r/By5oOJHu8NWA9n2uqlkYKDFeUO+hf2Mn97kOdHyr5YPFBamy3XSna0ORIKOOTte99O+LGraWvTsAlnZVfYruzL+iBPZQmQ/zVBDwhYuvpAtEp0unRLyqoZ2tYsPGSPhcv3L4XEa+oAsXf8Hhq7+RrUKxqt7r6HTd7eh0fctxket79DzsW3x9aSLjLLpqkRFkH+fEC+tX7bjXFXBc0nCrw1d/jePiJesdnfWq45KG8tC6YxFwZ/036C5YDZ2uGxwXNhhnXYOFvtmxqkF1XIjdvwoLDQL+5VLd8TveKCDQC4rfUFav/geOP3pAoNc7LnTd5fitG6y0y3J95wgY3MUq11uOTlcf7Tuw6hcWF1UbNqoCnladrgcdFzckKAFc1BBydNY/7/jJwpEeYiDgVfW3O3yLz6Is5EUuuXTNd8InHb76F6hwC+1AwNTpemAHcbuCjs4l36Hsb6dLc6yqIOwZi4BX1S9zdNZvYn8uobP+DseqxcYuTzmARUdTwj1f+JSjmrklCJiea12/d3TWrzfY6fo/lNWBd9KF9c84frNUL57Vv+i4GsRsYfdBwH8EATeMXPzoGdgk4CoLia/+TGOBqA854JzRWf+649IlQ45fLK4Y6MCGDQMgCrClv2ncx+FrrHX48G89iHCkF0wlFtoEduVV9dc6ftawb6mdTtcmh69+afF6sCTpPf/YTzl89Y86fs7kRhqLgOG00Fl/j2PV4pGspa/+NCoAwvnXIIBbHZecMHZ8NPMMjN0UArFLGvKUffUt4kt1VtV7HFfwuuOCxUb4Jyxuq1zbHBc3QJhlZEUEARvt3EkFbT5Xh2PVEq/jB5/7iCEbcL3pWNWg03pYCC/Bt1qk3BfWP+C4Ave7DC8wcEV/gnDN9ctSHRs2RoAKr+rLg7phwna6NlNCsAKSWt/iv5T9BlDCct1TxlICYHlxpjb+7nFc7GrZca0BZ+Bw2TnyQtepo55xgYtcCx2drsccFy35AVVBXdp4sGOV62eOTtfjJYL41oIPUhYau+VY6HT91XFtyw4p9AX1nY6/NOuUnTV3S/QFrWNRRXXWr3bc0AqC/Q39/yrXt+kOCtb694LuuErUHVc36UX5wHscPleWEiiIHNeN9m4vPtNDidXn+nfJ9/yiJQc4fo3zuKtAuRsbNkYA6hboY9kJcs7C91f8fdWiY+lOxwI7F/SfbOADEICv/nxKpD7XOQ6fa0cAA0NifWkZqw7i9C0+t/T/aoAa6+KGKxydrj9Sfe9FrssdvsU78i1TlnfxjxyXHTvCK2gEwGn8emmX4xdFfTYEXp31VzkublDo7op3h7Btlev3Dp8lYghUXb9xX19Su61yHe+4dMmN9PiAsqr+RsdFrusdFy9C4AFwCJc4LnatKV2/tLGLquHoNZfs+B0fcPgamkrtA7+o/47j4oZg2bfZsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDhg0bNmzYsGHDxhzA/wfEx3Uvs438BgAAAABJRU5ErkJggg==";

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
function parseMeetingTiming(waktu = "4 x 45 JP", jumlahPertemuan = 2, jenjang, jpPerPertemuanInput, polaJpPerPertemuan, meetingNumber) {
  const safeMeetings = Math.max(1, jumlahPertemuan);
  const w = String(waktu || "");
  const menitExplicit = w.match(/(?:@|x|×)\s*(30|35|40|45|50)\s*(?:menit|mnt)/i);
  const jLower = String(jenjang || "").toLowerCase();
  const menitPerJp = menitExplicit ? parseInt(menitExplicit[1], 10) : jLower.includes("sd") ? 35 : jLower.includes("smp") ? 40 : 45;
  let jpPerPertemuan = 0;
  if (Array.isArray(polaJpPerPertemuan) && polaJpPerPertemuan.length > 0 && typeof meetingNumber === "number" && meetingNumber >= 1) {
    const slotJp = Number(polaJpPerPertemuan[(meetingNumber - 1) % polaJpPerPertemuan.length]);
    if (Number.isFinite(slotJp) && slotJp > 0) {
      jpPerPertemuan = Math.min(8, Math.round(slotJp));
    }
  }
  if (!jpPerPertemuan) {
    jpPerPertemuan = Number(jpPerPertemuanInput) || 0;
  }
  if (!jpPerPertemuan) {
    const perMeetMatch = w.match(/[×x]\s*(\d+)\s*JP/i);
    if (perMeetMatch) {
      jpPerPertemuan = parseInt(perMeetMatch[1], 10);
    } else {
      const totalJpMatch = w.match(/(\d+)\s*(?:x\s*\d+\s*)?JP/i) || w.match(/^(\d+)/);
      const totalJp = totalJpMatch ? parseInt(totalJpMatch[1], 10) : safeMeetings * 2;
      jpPerPertemuan = Math.max(1, Math.min(6, Math.round(totalJp / safeMeetings)));
    }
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
  const waktu = formData.waktu || "4 x 45 JP";
  const totalPertemuan = Math.min(16, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
  const isAthirah = formData.formatOutput === "sekolah_format1_iso" || formData.formatOutput === "sekolah_format2_iso" || formData.templateCategory === "sekolah";
  const cellStyle = "border: 1px solid #000000; padding: 6px 8px; font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; vertical-align: top; line-height: 1.35;";
  const headerCellStyle = "border: 1px solid #000000; padding: 6px 8px; background-color: #9CC2E5; font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; color: #000000; text-align: center; vertical-align: middle;";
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
    lkpdPages.push(`
      ${needPageBreak ? '<div class="page-break" style="page-break-before: always; margin-top: 24px;"></div>' : ""}
      <div class="lkpd-pertemuan-container" style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; line-height: 1.35;">
        ${kopHtml}

        <div style="text-align: center; font-family: 'Times New Roman', Times, serif; font-size: 12pt; font-weight: bold; margin: 8px 0 10px 0; line-height: 1.35;">
          <div>LEMBAR KERJA PESERTA DIDIK (LKPD) \u2014 PERTEMUAN KE-${p}</div>
          <div>${namaSekolah}</div>
        </div>

        <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; margin-bottom: 10px;">
          <tbody>
            <tr>
              <td style="${cellStyle} width: 22%; background-color: #f8fafc;"><strong>Satuan Pendidikan</strong></td>
              <td style="${cellStyle} width: 28%;">${namaSekolah}</td>
              <td style="${cellStyle} width: 22%; background-color: #f8fafc;"><strong>Nama Siswa / Kelompok</strong></td>
              <td style="${cellStyle} width: 28%;">....................................................</td>
            </tr>
            <tr>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Mata Pelajaran</strong></td>
              <td style="${cellStyle}">${mapel}</td>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Kelas / Fase / Semester</strong></td>
              <td style="${cellStyle}">${kelas} / ${fase} / ${formData.semester || "Ganjil"}</td>
            </tr>
            <tr>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Materi Pokok (Bab)</strong></td>
              <td style="${cellStyle}"><strong>${topik}</strong></td>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Pertemuan / Alokasi</strong></td>
              <td style="${cellStyle}"><strong>Pertemuan Ke-${p} dari ${totalPertemuan}</strong> (${alokasiPertemuanLabel})</td>
            </tr>
            <tr>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Sub-Fokus Pertemuan ${p}</strong></td>
              <td style="${cellStyle}">${subFokus}</td>
              <td style="${cellStyle} background-color: #f8fafc;"><strong>Model &amp; Program Khas</strong></td>
              <td style="${cellStyle}"><strong>${programKhas}</strong><br/><span style="font-size: 9.5pt;">Model: ${model}</span></td>
            </tr>
          </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; margin-bottom: 10px;">
          <thead>
            <tr>
              <th style="${headerCellStyle} width: 24%;">Komponen LKPD</th>
              <th style="${headerCellStyle} width: 76%;">Uraian Aktivitas &amp; Lembar Kerja Pertemuan Ke-${p}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="${cellStyle} font-weight: bold; text-align: center;">A. Tujuan Pembelajaran &amp; Petunjuk Kerja</td>
              <td style="${cellStyle}">
                <strong>Tujuan Pembelajaran Pertemuan Ke-${p}:</strong><br/>
                ${tujuanItems.length > 0 ? `${tujuanItems[(p - 1) % tujuanItems.length]}<br/><span style="font-size: 10pt; font-style: italic;">Fokus Pertemuan Ke-${p} (Model ${model}): ${subFokus} &amp; unjuk kerja ${programKhas}.</span>` : `Melalui model <strong>${model}</strong>, kegiatan eksplorasi, diskusi kolaboratif, dan unjuk kerja <strong>${programKhas}</strong>, peserta didik mampu menguasai <em>${subFokus.toLowerCase()}</em> pada topik <strong>${topik}</strong> secara bernalar kritis dan bertanggung jawab.`}<br/><br/>
                <strong>Petunjuk Pengerjaan:</strong>
                <ol style="margin: 4px 0 0 18px; padding: 0;">
                  <li>Awali kegiatan dengan berdoa dan membaca pengantar fenomena secara saksama (<span style="color: #0070C0; font-weight: bold;">Berkesadaran / Mindful</span>).</li>
                  <li>Diskusikan permasalahan bersama kelompok dan tuliskan analisis pada kolom yang tersedia (<span style="color: #00B050; font-weight: bold;">Bermakna / Meaningful</span>).</li>
                  <li>Siapkan poin bicara dan tampilkan hasil karya kelompok melalui sesi <strong>${programKhas}</strong> di depan kelas dengan percaya diri (<span style="color: #ED7D31; font-weight: bold;">Menggembirakan / Joyful</span>).</li>
                </ol>
              </td>
            </tr>
            <tr>
              <td style="${cellStyle} font-weight: bold; text-align: center;">
                B. Aktivitas 1:<br/>
                <span style="color: #0070C0;">Memahami &amp; Eksplorasi Konsep</span>
              </td>
              <td style="${cellStyle}">
                <strong>Stimulus Kontekstual Pertemuan Ke-${p}:</strong><br/>
                Amatilah fenomena/kasus nyata di lingkungan sekitar yang berkaitan dengan <strong>${topik}</strong> (fokus: <em>${subFokus}</em>).<br/>
                <strong>1. Identifikasi konsep penting yang kalian temukan dari pengamatan tersebut:</strong>
                <div style="border: 1px dashed #64748b; padding: 14px; margin: 6px 0; min-height: 44px; background-color: #ffffff;">
                  <em>Jawaban / Hasil Pengamatan Kelompok:</em><br/><br/>
                </div>
                <strong>2. Rumuskan 1 pertanyaan kritis yang ingin kelompok kalian pecahkan pada pertemuan ke-${p} ini:</strong>
                <div style="border: 1px dashed #64748b; padding: 12px; margin: 6px 0 2px 0; min-height: 36px; background-color: #ffffff;">
                  <em>Rumusan Pertanyaan Investigasi:</em><br/><br/>
                </div>
              </td>
            </tr>
            <tr>
              <td style="${cellStyle} font-weight: bold; text-align: center;">
                C. Aktivitas 2:<br/>
                <span style="color: #00B050;">Mengaplikasi &amp; Investigasi Masalah</span>
              </td>
              <td style="${cellStyle}">
                <strong>Langkah Pemecahan Masalah / Analisis Data Pertemuan Ke-${p}:</strong><br/>
                Kerjakan soal tantangan dan pemodelan kasus <strong>${topik}</strong> berikut secara sistematis bersama kelompokmu:
                <div style="border: 1px solid #94a3b8; padding: 16px; margin: 6px 0; min-height: 75px; background-color: #ffffff;">
                  <strong>Analisis Langkah demi Langkah &amp; Bukti Pendukung:</strong><br/><br/><br/>
                </div>
                <strong>Simpulan Solusi Kelompok pada Pertemuan Ke-${p}:</strong>
                <div style="border: 1px dashed #64748b; padding: 12px; margin: 6px 0 2px 0; min-height: 38px; background-color: #ffffff;">
                  <em>Simpulan:</em><br/><br/>
                </div>
              </td>
            </tr>
            <tr>
              <td style="${cellStyle} font-weight: bold; text-align: center;">
                D. Aktivitas 3:<br/>
                <span style="color: #ED7D31;">Program Khas: ${programKhas}</span>
              </td>
              <td style="${cellStyle}">
                <strong>Panggung ${programKhas} (Presentasi Lisan &amp; Argumentasi Ilmiah):</strong><br/>
                Susun kerangka bicara (<em>speech outline</em>) berdurasi 2\u20133 menit untuk mempresentasikan temuan kelompokmu di depan kelas:
                <ul style="margin: 4px 0 6px 18px; padding: 0;">
                  <li><strong>Pembuka (Hook &amp; Salam):</strong> ............................................................................................................</li>
                  <li><strong>Inti Argumen / Temuan Utama:</strong> ................................................................................................</li>
                  <li><strong>Penutup &amp; Pesan Spiritualisasi / Nilai Hikmah:</strong> ....................................................................</li>
                </ul>
                <div style="font-size: 10pt; background-color: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 8px;">
                  <strong>Indikator Penilaian ${programKhas}:</strong> (1) Kejelasan artikulasi &amp; intonasi suara, (2) Keruntutan logika materi <em>${topik}</em>, (3) Kontak mata &amp; bahasa tubuh percaya diri, (4) Kesantunan menanggapi pertanyaan audiens.
                </div>
              </td>
            </tr>
            <tr>
              <td style="${cellStyle} font-weight: bold; text-align: center;">E. Latihan Mandiri &amp; Refleksi Diri</td>
              <td style="${cellStyle}">
                <strong>Uji Pemahaman Individu Pertemuan Ke-${p}:</strong>
                <ol style="margin: 4px 0 6px 18px; padding: 0;">
                  <li>Jelaskan dengan bahasamu sendiri konsep inti dari <em>${subFokus}</em> pada materi <strong>${topik}</strong>!</li>
                  <li>Bagaimana penerapan konsep pertemuan ke-${p} ini dalam menyelesaikan persoalan nyata sehari-hari?</li>
                </ol>
                <strong>Refleksi Peserta Didik (<span style="color: #0070C0;">Mindful</span>, <span style="color: #00B050;">Meaningful</span>, <span style="color: #ED7D31;">Joyful</span>):</strong><br/>
                &bull; Hal baru paling bermakna yang saya pahami hari ini: ....................................................................................<br/>
                &bull; Perasaan &amp; keberanian saya saat tampil <strong>${programKhas}</strong> hari ini: [ &nbsp; ] Sangat Percaya Diri &nbsp; [ &nbsp; ] Baik &nbsp; [ &nbsp; ] Perlu Latihan<br/>
                &bull; Nilai Paraf Guru (${namaGuru}): ......................... &nbsp; | &nbsp; Skor LKPD Pertemuan ${p}: ............ / 100
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `);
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
  const waktu = formData.waktu || "4 x 45 JP";
  const jumlahPertemuan = Math.min(16, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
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
            <td style="${tdBase}">${waktu} (${jumlahPertemuan} Pertemuan)</td>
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
  const waktu = formData.waktu || "4 x 45 JP";
  const jumlahPertemuan = Math.min(
    16,
    Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2)
  );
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
            <td style="${tdBase}"><strong>${topik}</strong> (${waktu} / ${jumlahPertemuan} Pertemuan)</td>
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
  const waktu = formData.waktu || "4 x 45 JP";
  const jumlahPertemuan = Math.min(16, Math.max(1, parseInt(String(formData.jumlahPertemuan || "2"), 10) || 2));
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
            <td style="${tdStyle} width: 25%;">${waktu} (${jumlahPertemuan} Pertemuan)</td>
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
    <td style="border:1px solid #cbd5e1; padding:6px;">${formData.waktu} (${formData.jumlahPertemuan} Pertemuan)</td>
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
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td><td>${formData.waktu} (${formData.jumlahPertemuan} Pertemuan)</td></tr>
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
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td><td>${formData.waktu} (${formData.jumlahPertemuan} Pertemuan)</td></tr>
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
    <td>${formData.waktu} (${formData.jumlahPertemuan} Pertemuan)</td>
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
      const totalJp = formData?.totalJp || "108 JP / Tahun";
      const jpPerMinggu = formData?.jpPerMinggu || "3 JP/Minggu";
      const teacher = formData?.teacher || "Budi Santoso, S.Pd., Gr.";
      const nipTeacher = formData?.nipTeacher || "19900101 201903 1 001";
      const cityDate = formData?.cityDate || "Jambi, 14 Juli 2026";
      const principal = formData?.principal || "Dr. Ahmad Fauzi, M.Pd.";
      const nipPrincipal = formData?.nipPrincipal || "19720514 200003 1 002";
      const cpRasional = formData?.cpRasional || "Pada akhir Fase E, peserta didik memiliki kemampuan berbahasa untuk berkomunikasi dan bernalar sesuai dengan tujuan, konteks sosial, akademis, dan dunia kerja.";
      const cpElemen = formData?.cpElemen || `Elemen 1 \u2014 Menyimak: Peserta didik mampu mengevaluasi dan mengkreasi informasi berupa gagasan dari berbagai tipe teks lisan.
Elemen 2 \u2014 Membaca dan Memirsa: Peserta didik mampu mengevaluasi informasi berupa gagasan dari teks deskripsi, laporan, narasi, eksplanasi, eksposisi.
Elemen 3 \u2014 Berbicara dan Mempresentasikan: Peserta didik mampu mengolah dan menyajikan gagasan untuk tujuan pengajuan usul dan solusi.
Elemen 4 \u2014 Menulis: Peserta didik mampu menulis gagasan tertulis secara logis, kritis, dan kreatif.`;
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
- CP Per Elemen: ${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (7 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-CP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B \u2014 RASIONAL MATA PELAJARAN (Tabel 3 kolom: No | Uraian | Deskripsi) -> 1. Pentingnya Mapel, 2. Kaitan dengan 8 Dimensi Profil Lulusan, 3. Orientasi Pembelajaran.
4. BAGIAN C \u2014 TUJUAN MATA PELAJARAN (Tabel 3 kolom: No | Tujuan | Indikator Umum - min 3 tujuan terukur)
5. BAGIAN D \u2014 KARAKTERISTIK MATA PELAJARAN & ELEMEN CP (Tabel 4 kolom: No | Elemen | Deskripsi Elemen | Cakupan Konten Utama - daftar 5-7 topik konkret per elemen)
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
- CP Per Elemen: ${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-TP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B \u2014 PANDUAN KODE TUJUAN PEMBELAJARAN (Sub B1 Format Kode box, Sub B2 Tabel Kode Elemen)
4. BAGIAN C \u2014 DAFTAR TUJUAN PEMBELAJARAN (Tabel 6 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Aspek Kompetensi | Alokasi JP). Buat 8-12 TP berprinsip ABCD, KKO Bloom terukur, diawali "Peserta didik mampu...". Total JP HARUS TEPAT SAMA dengan Alokasi Waktu Total (${totalJp}).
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
- CP Per Elemen: ${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-ATP-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS (Tabel 4 kolom compact)
3. BAGIAN B \u2014 ALUR URUTAN TUJUAN PEMBELAJARAN DALAM SATU FASE (Diagram visual Flexbox kotak kode TP dengan panah \u2192)
4. BAGIAN C \u2014 TABEL ALUR TUJUAN PEMBELAJARAN (Tabel 8 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Materi Pokok | Kompetensi & Variasi | 8 Dimensi Profil Lulusan | Alokasi JP | Semester)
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
- CP Per Elemen: ${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB:
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROTA-${singkatanMapel}-${level.replace(/\s+/g, "")} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS
3. BAGIAN B \u2014 DISTRIBUSI MINGGU EFEKTIF \u2014 KALENDER PENDIDIKAN (Tabel 7 kolom: Sem | Bulan | Minggu Kalender | Tdk Efektif | Efektif | JP | Keterangan).
   PENTING: Gunakan tabel rincian data RME dari guru di atas secara persis untuk ke-12 bulan (Juli-Desember & Januari-Juni)! Subtotal Ganjil, Subtotal Genap, dan Total Keseluruhan harus tepat sama dengan data RME guru.
4. BAGIAN C \u2014 RENCANA PROGRAM TAHUNAN (Tabel 5 kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok | Elemen CP | Alokasi JP | Semester).
   PENTING: Total Alokasi JP TP Semester 1 HARUS TEPAT SAMA dengan JP Efektif Ganjil, dan Semester 2 TEPAT SAMA dengan JP Efektif Genap. Selisih Prota dan RME dijamin 0 JP!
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
- CP Per Elemen: ${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (WAJIB LANGSUNG 2 SEMESTER LENGKAP: SEMESTER 1 GANJIL & SEMESTER 2 GENAP):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROSEM-${singkatanMapel}-${level.replace(/\s+/g, "")}-S1S2 / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A \u2014 IDENTITAS PROGRAM SEMESTER (2 Semester: Ganjil & Genap) & Legenda Warna Sel Matriks (Biru #d0e4f7 = JP Aktif, Merah #ffd6d6 = Libur/MPLS/Ramadhan/Idul Fitri, Kuning #fff3cd = STS/PTS/US, Hijau #d4edda = SAS/SAT/Rapor)
3. BAGIAN B \u2014 TABEL MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI \u2013 DESEMBER):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 1 | JP | Kolom Minggu M1..M5 per Bulan (Juli, Agustus, September, Oktober, November, Desember).
   Sertakan baris STS Ganjil, SAS Ganjil, dan Total Alokasi Semester 1.
4. BAGIAN C \u2014 TABEL MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI \u2013 JUNI):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 2 | JP | Kolom Minggu M1..M5 per Bulan (Januari, Februari, Maret, April, Mei, Juni).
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
- CP Per Elemen: ${cpElemen}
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
