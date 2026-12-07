import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { buildKurikulumMerdekaDocument } from "./src/utils/kurikulumMerdekaBuilder";
import {
  formatCpElemenForPrompt,
  formatUpstreamReferenceForPrompt,
  validateGeneratedPerangkatHtml
} from "./src/utils/perangkatCurriculumHelper";
import {
  buildExactAthirahModulHtml,
  buildCompleteModulAjarHtml,
  buildPerMeetingLkpdHtml,
  formatModulAlokasiDisplay
} from "./src/utils/athirahModulBuilder";
import { MAX_MEETINGS_PER_BAB } from "./src/utils/rosterHelper";

dotenv.config();

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  const extractPersonalGeminiKey = (req: express.Request): string => {
    const raw = String(req.headers["x-user-gemini-key"] || "").trim();
    return raw.length >= 20 && raw.length <= 200 && /^[\w-]+$/.test(raw) ? raw : "";
  };

  // Normalisasi path jika Vercel Serverless Function melakukan rewrite
  app.use((req, _res, next) => {
    if (req.url.startsWith("/api/index/")) {
      req.url = req.url.replace("/api/index/", "/api/");
    } else if (req.url.startsWith("/index/")) {
      req.url = req.url.replace("/index/", "/api/");
    } else if (req.url === "/api/index" || req.url === "/index" || req.url === "/api/index.js" || req.url.startsWith("/api/index.js")) {
      req.url = req.originalUrl || req.url;
    }
    next();
  });

  // In-memory Rate Limiting per pemanggil (kunci pribadi / token Auth / IP) untuk endpoint /api/ai/*
  const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
  const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 menit
  const RATE_LIMIT_MAX_REQUESTS = Number(process.env.AI_RATE_LIMIT_MAX) || 30; // 30 req/menit kuota bersama

  app.use(["/api/ai", "/ai"], (req, res, next) => {
    // Lewati GET / OPTIONS jika ada
    if (req.method === "GET" || req.method === "OPTIONS") return next();

    const personalKey = extractPersonalGeminiKey(req);
    const authHeader = String(req.headers["authorization"] || "");
    const clientId = personalKey
      ? `ukey_${personalKey.slice(-16)}`
      : authHeader
        ? `auth_${authHeader.slice(-24)}`
        : `ip_${req.ip || req.socket.remoteAddress || "caller"}`;
    const maxAllowedRequests = personalKey ? Math.max(RATE_LIMIT_MAX_REQUESTS, 60) : RATE_LIMIT_MAX_REQUESTS;
    const now = Date.now();
    const clientData = rateLimitMap.get(clientId);

    if (!clientData || now > clientData.resetAt) {
      rateLimitMap.set(clientId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return next();
    }

    if (clientData.count >= maxAllowedRequests) {
      const waitSeconds = Math.ceil((clientData.resetAt - now) / 1000);
      return res.status(429).json({
        status: "error",
        code: "RATE_LIMIT_EXCEEDED",
        message: `Terlalu banyak permintaan generasi AI dalam waktu singkat. Mohon tunggu ${waitSeconds} detik sebelum mencoba kembali.`
      });
    }

    clientData.count += 1;
    next();
  });

  // Concurrency semaphore per API key + round-robin multi-model load balancing
  interface ConcurrencyBucket {
    active: number;
    waiters: Array<() => void>;
  }
  const concurrencyBuckets = new Map<string, ConcurrencyBucket>();
  const DEFAULT_GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
  ];
  let modelRotationCursor = 0;

  const createGeminiClient = (apiKey: string) =>
    new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });

  const acquireConcurrencySlot = async (
    bucketKey: string,
    maxConcurrent: number,
    queueTimeoutMs = 25000
  ): Promise<() => void> => {
    let bucket = concurrencyBuckets.get(bucketKey);
    if (!bucket) {
      bucket = { active: 0, waiters: [] };
      concurrencyBuckets.set(bucketKey, bucket);
    }

    if (bucket.active < maxConcurrent) {
      bucket.active += 1;
    } else {
      await new Promise<void>((resolve, reject) => {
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
          const idx = bucket!.waiters.indexOf(onGrant);
          if (idx >= 0) bucket!.waiters.splice(idx, 1);
          reject(new Error("Antrean permintaan AI penuh sementara. Silakan ulangi sesaat lagi."));
        }, queueTimeoutMs);
        bucket!.waiters.push(onGrant);
      });
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const nextWaiter = bucket!.waiters.shift();
      if (nextWaiter) {
        // Serahkan slot langsung ke waiter berikutnya agar kapasitas tetap terjaga
        nextWaiter();
      } else {
        bucket!.active = Math.max(0, bucket!.active - 1);
        if (bucket!.active === 0) {
          concurrencyBuckets.delete(bucketKey);
        }
      }
    };
  };

  /**
   * Memanggil Gemini Interactions API (stateless store: false) dengan distribusi model
   * round-robin, antrean konkurensi per kunci, retry backoff, dan dukungan BYOK guru.
   */
  const generateAiText = async (req: express.Request, promptText: string): Promise<string> => {
    const personalKey = extractPersonalGeminiKey(req);
    const serverKey = (process.env.GEMINI_API_KEY || "").trim();

    const clientEntries: Array<{ apiKey: string; slotKey: string; maxConc: number }> = [];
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

    const envModels = process.env.GEMINI_MODEL_CANDIDATES
      ? process.env.GEMINI_MODEL_CANDIDATES.split(",").map((m) => m.trim()).filter(Boolean)
      : [];
    const baseModels = envModels.length > 0 ? envModels : DEFAULT_GEMINI_MODELS;
    const startIdx = modelRotationCursor % baseModels.length;
    modelRotationCursor = (modelRotationCursor + 1) % 1000000;
    const rotatedModels = baseModels.map((_, i) => baseModels[(startIdx + i) % baseModels.length]);

    let lastError: any = null;

    for (const entry of clientEntries) {
      const release = await acquireConcurrencySlot(entry.slotKey, entry.maxConc);
      try {
        const ai = createGeminiClient(entry.apiKey);
        const unavailableModels = new Set<string>();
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
            } catch (err: any) {
              lastError = err;
              const status = err?.status || err?.code || err?.error?.code;
              const errMsg = String(err?.message || err || "");

              const isAuthError =
                status === 401 ||
                status === 403 ||
                /401|403|UNAUTHENTICATED|PERMISSION_DENIED|ACCESS_TOKEN_TYPE_UNSUPPORTED|API key not valid|API_KEY_INVALID/i.test(errMsg);

              if (isAuthError) {
                keyRejected = true;
                break;
              }

              const isModelNotFound =
                status === 404 ||
                /404|not found|is not supported/i.test(errMsg);

              if (isModelNotFound) {
                unavailableModels.add(modelCandidate);
                continue;
              }

              const isTransient =
                status === 429 ||
                status === 503 ||
                status === 500 ||
                /429|503|UNAVAILABLE|high demand|resource exhausted|Quota exceeded|RESOURCE_EXHAUSTED|rate-limits/i.test(errMsg);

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

  // Health check API
  app.get(["/api/health", "/health"], (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // API 1: Generate AI Modul Ajar
  app.post(["/api/ai/generate-modul", "/ai/generate-modul"], async (req, res) => {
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
      const tanggalTtd = formData.tanggalTtd || new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

      const metodeText = formData.metode && formData.metode.trim() 
        ? formData.metode.trim() 
        : "Diskusi kelompok, tanya jawab interaktif, penugasan studi kasus, presentasi, dan refleksi terbimbing";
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
5. DILARANG KERAS MENYINGKAT PENJELASAN ATAU MENULIS SATU KALIMAT SAJA PADA KEGIATAN PEMBELAJARAN. Pada SETIAP PERTEMUAN (Pertemuan 1 s.d. ${formData.jumlahPertemuan || '2'}), WAJIB jabarkan secara LENGKAP, OPERASIONAL, DIBERI NOMOR URUT (1., 2., 3., dst. pada setiap butir kegiatan), dan BERBEDA SUB-FOKUS ANTAR PERTEMUAN dalam 3 bagian terpisah:
   a) Kegiatan Pembuka / Pendahuluan: WAJIB memuat 5 poin bernomor (1. s.d. 5.) dengan struktur persis seperti berikut:
      1. Guru mengucapkan salam yang hangat dan memimpin doa bersama untuk mengawali kegiatan. [PM: Mindful]
      2. Guru mengecek kehadiran siswa dan menanyakan kondisi emosional mereka (misal: dengan emoticon). [PM: Joyful]
      3. Guru menyampaikan Tujuan Pembelajaran (TP) dan alur kegiatan yang akan dilakukan.
      4. Motivasi: Guru memaparkan kegunaan praktis mempelajari '${formData.topik || 'Materi Pokok'}' di dunia nyata. [PM: Meaningful]
      5. Apersepsi: Guru mengaitkan materi pertemuan sebelumnya (atau pengetahuan awal siswa) dengan topik '${formData.topik || 'Materi Pokok'}'.
   b) Kegiatan Inti: WAJIB diberi nomor urut (1., 2., 3., 4., 5., 6., dst.), minimal 6 poin penjelasan lengkap mengikuti sintaks model pembelajaran ${formData.model || 'PBL'}, fase Memahami–Mengaplikasi–Merefleksi [PM: Mindful / Meaningful / Joyful], diferensiasi belajar, pengerjaan LKPD Pertemuan Ke-p, serta integrasi Program Khas ${formData.programKhas || 'Public Speaking'}.
   c) Kegiatan Penutup: WAJIB diberi nomor urut (1., 2., 3., 4.), minimal 4 poin penjelasan lengkap meliputi penyimpulan mandiri [PM: Meaningful], refleksi metakognitif guru & siswa [PM: Mindful], tindak lanjut/informasi pertemuan berikutnya [PM: Meaningful], serta doa & salam penutup [PM: Joyful].
6. DILARANG MENCANTUMKAN KEGIATAN P5 (Projek Penguatan Profil Pelajar Pancasila). Fokuskan penuh pada pembelajaran intrakurikuler, 8 Dimensi Profil Lulusan (Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi), dan Program Khas ${formData.programKhas || 'Public Speaking'}.
7. ${sertakanKop ? `Sertakan Kop Satuan Pendidikan Resmi di bagian atas:
<div style="text-align:center; border-bottom:3px double #000000; padding-bottom:10px; margin-bottom:20px;">
  <h3 style="margin:0; font-size:12pt; text-transform:uppercase; font-weight:bold; letter-spacing:0.5px;">${pemerintah}</h3>
  <h2 style="margin:2px 0; font-size:14pt; text-transform:uppercase; font-weight:bold; letter-spacing:1px; color:#1a3a5c;">${namaSekolah}</h2>
  <p style="margin:0; font-size:9.5pt; color:#475569;">${alamatSekolah}</p>
</div>` : ''}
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
</table>` : ''}
`;

      const docNumberIso = formData.docNumberIso || "015/F/KUR/00/IX/2025";
      const kepemimpinan = formData.kepemimpinan || "Kalla Core Values & Kepemimpinan Athirah: Ikhlas, Cepat, Cerdas, Keras";
      const spiritualisasi = formData.spiritualisasi || "";
      const sertakanLampiran017 = formData.sertakanLampiran017 !== false;

      let systemPrompt = "";
      let formatTemplate = "";

      if (formatOutput === "sekolah_format1_iso" || formatOutput === "sekolah_format2_iso") {
        // Format Resmi Sekolah Islam Athirah (015 & 017) ditangani secara deterministik oleh buildCompleteModulAjarHtml di bawah
        systemPrompt = "";
        formatTemplate = "";
      } else if (formatOutput === "ringkas_1lembar") {
        // Format Ringkas 1-2 Lembar (Esensial)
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
(WAJIB jabarkan secara lengkap dan operasional untuk seluruh ${formData.jumlahPertemuan} pertemuan — Pertemuan 1 s.d. ${formData.jumlahPertemuan}. Setiap pertemuan wajib memuat: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti dengan sintak ${formData.model} & Program Khas ${formData.programKhas || 'Public Speaking'} minimal 6 poin penjelasan lengkap, 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN menulis satu kalimat singkat saja, dan DILARANG menyertakan kegiatan P5).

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
        // Format Kurikulum Berbasis Cinta (KBC & PPRA)
        systemPrompt = `Anda adalah Ahli Kurikulum Kementerian Agama RI dan Pengembang Modul Ajar Kurikulum Berbasis Cinta (KBC). Susunlah Modul Ajar yang mengintegrasikan Panca Cinta Kemenag serta 10 Nilai Profil Pelajar Rahmatan lil 'Alamin (PPRA: Ta'addub, Qudwah, Muwaṭanah, Tawassuṭ, Tawāzun, I'tidāl, Musāwah, Syūrā, Tasāmuh, Tathawwur wa Ibtikār).
Struktur Modul KBC:
1. INFORMASI UMUM (Identitas, Kompetensi Awal, Panca Cinta & Nilai PPRA, Sarpras, Target Peserta Didik).
2. KOMPONEN INTI (Tujuan Pembelajaran Berbasis Nilai, Pemahaman Bermakna, Pertanyaan Pemantik, Kegiatan Pembelajaran Berdiferensiasi & Penuh Kasih Sayang per Pertemuan).
3. ASESMEN & REFLEKSI (Asesmen Kognitif, Non-Kognitif, Karakter PPRA).
${sertakanLkpd ? '4. LAMPIRAN (LKPD Siswa Penuh Nilai KBC, Rubrik Karakter, Glosarium).' : ''}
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
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Topik / Materi</td><td>${formData.topik} ${formData.subTopik ? `(${formData.subTopik})` : ''}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Alokasi Waktu</td><td>${waktuLabelForPrompt}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Model & Metode</td><td>${formData.model} — ${metodeText}</td></tr>
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Integrasi KBC & PPRA</td><td>Panca Cinta Kemenag & Nilai PPRA (Ta'addub, Qudwah, Tawassuṭ, Syūrā, dll)</td></tr>
</table>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px;">B. KOMPONEN INTI</h2>
<h3>1. Tujuan Pembelajaran</h3>
<p>Tujuan pembelajaran yang mengintegrasikan kompetensi kognitif/keterampilan dan internalisasi nilai kasih sayang.</p>
<h3>2. Pemahaman Bermakna</h3>
<h3>3. Pertanyaan Pemantik Berorientasi Hikmah</h3>
<h3>4. Kegiatan Pembelajaran Bermakna per Pertemuan (Pertemuan 1 sampai ${formData.jumlahPertemuan})</h3>
(WAJIB jabarkan secara detail setiap pertemuan dari Pertemuan 1 s.d. ${formData.jumlahPertemuan} dengan sub-fokus materi berbeda. Setiap pertemuan WAJIB memuat Kegiatan Pembuka minimal 4 poin lengkap, Kegiatan Inti minimal 6 poin lengkap sesuai sintak ${formData.model} & praktik ${formData.programKhas || 'Public Speaking'}, serta Kegiatan Penutup minimal 4 poin lengkap. DILARANG menyingkat jadi 1 kalimat dan DILARANG memasukkan kegiatan P5).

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
` : ''}
`;
      } else if (formatOutput === "deep_learning") {
        // Format Deep Learning Pro (Mindful, Meaningful, Joyful)
        systemPrompt = `Anda adalah Ahli Kurikulum dan Desain Pembelajaran Mendalam (Deep Learning Specialist).
Susunlah MODUL AJAR DEEP LEARNING (PEMBELAJARAN MENDALAM) yang komprehensif, berbasis 3 Dimensi Utama:
- Mindful Learning (Olah Pikir: Kesadaran Penuh, Fokus, Berpikir Kritis).
- Meaningful Learning (Olah Rasa: Relevansi Kontekstual, Makna Kehidupan Nyata).
- Joyful Learning (Olah Karsa: Menggembirakan, Menyenangkan, Kolaboratif, Produktif).

Setiap tahapan pembelajaran mengintegrasikan 3 Fase:
1. Memahami (Concept Acquisition)
2. Mengaplikasi (Contextual Application)
3. Merefleksi (Metacognitive Reflection)
${sertakanLkpd ? 'Wajib sertakan LKPD Interaktif dan rubrik evaluasi siap pakai.' : ''}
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
  <tr><td style="font-weight:bold; background-color:#f8fafc;">Topik & Sub-Topik</td><td>${formData.topik} ${formData.subTopik ? `- ${formData.subTopik}` : ''}</td></tr>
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
<p><em>(WAJIB uraikan secara mendalam dan operasional per pertemuan dari Pertemuan 1 sampai ${formData.jumlahPertemuan} dengan sub-fokus materi berjenjang. Setiap pertemuan WAJIB terdiri dari: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti meliputi Fase Memahami, Fase Mengaplikasi dengan sintak ${formData.model} & unjuk kerja ${formData.programKhas || 'Public Speaking'}, serta Fase Merefleksi minimal 6 poin penjelasan lengkap, dan 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN menulis satu kalimat singkat saja dan DILARANG mencantumkan kegiatan P5).</em></p>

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
` : ''}
`;
      } else {
        // Format Standar Kurikulum Merdeka (Lengkap & Resmi Kemendikbudristek)
        systemPrompt = `Anda adalah Ahli Kurikulum Nasional Indonesia dan Pengembang Perangkat Ajar Resmi Kurikulum Merdeka.
Susunlah MODUL AJAR KURIKULUM MERDEKA LENGKAP & RESMI yang berstandar nasional sesuai Panduan Pembelajaran dan Asesmen (PPA) Kemendikbudristek RI.
Modul Ajar harus memuat 3 Bagian Utama yang lengkap dan berbobot:
BAGIAN I: INFORMASI UMUM
- Identitas Modul (Penyusun, NIP, Satuan Pendidikan, Tahun Ajaran, Jenjang/Fase/Kelas, Alokasi Waktu).
- Kompetensi Awal.
- 8 Dimensi Profil Lulusan (Keimanan & Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi). TANPA kegiatan P5.
- Program Khas Sekolah: ${formData.programKhas || 'Public Speaking'}.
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
  a. Kegiatan Pembuka / Pendahuluan (minimal 4 poin penjelasan lengkap: Orientasi & Doa/Mindful, Asesmen Awal/Reviu Pertemuan Sebelumnya, Apersepsi Kontekstual & Pertanyaan Pemantik, Penyampaian Tujuan & Target ${formData.programKhas || 'Public Speaking'}).
  b. Kegiatan Inti (minimal 6 poin penjelasan lengkap mengikuti sintak Model ${formData.model}, tahap Memahami–Mengaplikasi–Merefleksi, Diferensiasi Pembelajaran, pengerjaan LKPD Pertemuan Ke-p, dan Unjuk Kerja ${formData.programKhas || 'Public Speaking'}).
  c. Kegiatan Penutup (minimal 4 poin penjelasan lengkap: Penyimpulan Mandiri, Refleksi Metakognitif Guru & Siswa, Umpan Balik & Tindak Lanjut Pertemuan Berikutnya, Doa & Salam Penutup).
- Asesmen Pembelajaran (Diagnostik, Formatif, Sumatif) disertai tabel rubrik.
- Pengayaan dan Remedial.
- Refleksi Guru dan Peserta Didik.

${sertakanLkpd ? `BAGIAN III: LAMPIRAN
- Lembar Kerja Peserta Didik (LKPD) Siap Pakai secara utuh.
- Bahan Bacaan Pendidik dan Peserta Didik.
- Glosarium Istilah Penting.
- Daftar Pustaka.` : ''}

${commonRules}`;

        formatTemplate = `
<h1 style="text-align:center; font-size:15pt; font-weight:bold; margin-bottom:14px; color:#1a3a5c;">MODUL AJAR KURIKULUM MERDEKA</h1>
<p style="text-align:center; font-size:10.5pt; color:#475569; margin-top:-8px; margin-bottom:16px;">Dokumen Perencanaan Pembelajaran Berpusat pada Peserta Didik</p>

<h2 style="font-size:12pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:3px; margin-top:16px;">I. INFORMASI UMUM</h2>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
  <tr>
    <td style="font-weight:bold; width:30%; background-color:#f8fafc;">Nama Penyusun</td>
    <td>${namaGuru} ${nipGuru !== '-' ? `(NIP: ${nipGuru})` : ''}</td>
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
    <td>${formData.topik} ${formData.subTopik ? `(${formData.subTopik})` : ''}</td>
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
    <td><strong>${formData.programKhas || 'Public Speaking'}</strong></td>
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
(WAJIB jabarkan secara lengkap, detail, dan terstruktur untuk setiap pertemuan dari Pertemuan 1 sampai ${formData.jumlahPertemuan} dengan sub-fokus materi yang progresif. Setiap pertemuan WAJIB memiliki: 1. Kegiatan Pembuka minimal 4 poin penjelasan lengkap, 2. Kegiatan Inti sesuai sintak model ${formData.model} & praktik ${formData.programKhas || 'Public Speaking'} minimal 6 poin penjelasan lengkap, dan 3. Kegiatan Penutup minimal 4 poin penjelasan lengkap. JANGAN disingkat menjadi satu kalimat dan DILARANG memasukkan kegiatan P5).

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
` : ''}
`;
      }

      const userPrompt = `DATA MODUL AJAR (CAKUPAN 1 BAB UTUH DARI AWAL HINGGA AKHIR PERTEMUAN):
- Format Dokumen yang Diminta: ${formatOutput}
- Nama Guru: ${namaGuru} (NIP: ${nipGuru})
- Satuan Pendidikan: ${namaSekolah} (${alamatSekolah})
- Pemerintah / Dinas: ${pemerintah}
- Tahun Ajaran: ${formData.tahunAjaran || '2026/2027'}
- Jenjang: ${formData.jenjang || 'SMP'}
- Fase: ${formData.fase || 'Fase D (Kelas 7-9)'}
- Kelas: ${formData.kelas || 'VII'}
- Alokasi Waktu: ${formData.waktu || '4 x 45 JP'}${formData.rosterRingkasan ? `\n- Pola Roster Mingguan: ${formData.rosterRingkasan}` : ''}${Array.isArray(formData.polaJpPerPertemuan) && formData.polaJpPerPertemuan.length > 0 ? `\n- Pembagian JP Tiap Pertemuan Berurutan: ${formData.polaJpPerPertemuan.map((jp: number, i: number) => `Pertemuan ${i + 1} (${jp} JP)`).join(', ')}` : ''}
- Mata Pelajaran: ${formData.mataPelajaran || 'Umum'}
- Bab / Topik Utama (1 Bab Penuh): ${formData.topik || 'Topik Pembelajaran'}
- Jumlah Pertemuan Bab: ${formData.jumlahPertemuan || '2'} Pertemuan (Jelaskan seluruh pertemuan 1 s.d. ${formData.jumlahPertemuan || '2'} secara berurutan dan mendalam dari awal hingga penuntasan bab)
- Model Pembelajaran: ${formData.model || 'Problem Based Learning (PBL)'}
- Metode Pembelajaran: ${metodeText}
- Tujuan Pembelajaran (TP) Bab: ${formData.tujuan || 'Siswa dapat menganalisis dan menerapkan konsep materi bab secara kritis, mandiri, dan bermakna.'}
- Karakteristik Murid: ${formData.karakteristik || 'Heterogen, siap belajar aktif.'}

INSTRUKSI KHUSUS CAKUPAN 1 BAB PENUH:
- Modul Ajar ini mencakup 1 Bab penuh dari awal sampai akhir materi sesuai alokasi waktu perangkat ajar (${formData.waktu || '4 x 45 JP'}, ${formData.jumlahPertemuan || '2'} Pertemuan).
- Seluruh pertemuan (Pertemuan 1 s.d. ${formData.jumlahPertemuan || '2'}) WAJIB dijabarkan lengkap, operasional, dan detail — BUKAN satu kalimat ringkas. Setiap pertemuan wajib memuat Kegiatan Pembuka (min. 4 poin lengkap), Kegiatan Inti (min. 6 poin lengkap sesuai sintaks model ${formData.model || 'PBL'}, prinsip Mindful-Meaningful-Joyful, dan Program Khas ${formData.programKhas || 'Public Speaking'}), serta Kegiatan Penutup (min. 4 poin lengkap).
- DILARANG menyertakan kegiatan P5 / Projek Penguatan Profil Pelajar Pancasila. Gunakan 8 Dimensi Profil Lulusan.
- Lengkapi dengan asesmen formatif berkala dan asesmen sumatif penutup bab.

FORMAT WAJIB LAYOUT HTML:
${formatTemplate}`;

      let text = "";
      if (formatOutput === "sekolah_format1_iso" || formatOutput === "sekolah_format2_iso" || formData.templateCategory === "sekolah") {
        // Gunakan secara presisi 100% template 015 Formulir-Modul Ajar.docx (Format 1 / Format 2) & 017 Formulir-Lampiran Asesmen dalam MA.docx + LKPD tiap pertemuan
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
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("AI generation timed out after 45s")), 45000)
          );
          const rawGenerated = await Promise.race([
            generateAiText(req, `${systemPrompt}\n\n${userPrompt}`),
            timeoutPromise
          ]);

          text = (rawGenerated || "")
            .replace(/```[a-zA-Z]*\n?/g, "")
            .replace(/```/g, "")
            .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
            .replace(/\*(.*?)\*/g, "<em>$1</em>")
            .replace(/^#+\s*(.*?)$/gm, "<h3>$1</h3>")
            .replace(/`/g, "")
            .trim();

          if (sertakanLkpd && !text.includes("lkpd-pertemuan-container")) {
            text += buildPerMeetingLkpdHtml({
              ...formData,
              namaSekolah,
              namaGuru,
              programKhas: formData.programKhas || "Public Speaking"
            });
          }
        } catch (aiErr: any) {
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
    } catch (error: any) {
      console.warn("Fallback notice in generate-modul:", error?.message || error);
      const fallbackHtml = buildCompleteModulAjarHtml({
        ...(req.body || {}),
        programKhas: req.body?.programKhas || "Public Speaking"
      });
      res.json({ status: "success", html: fallbackHtml });
    }
  });

  // API 1B: Generate LKPD Setiap Pertemuan
  app.post(["/api/ai/generate-lkpd", "/ai/generate-lkpd"], (req, res) => {
    try {
      const formData = req.body || {};
      const targetMeeting = formData.selectedMeeting || formData.pertemuanTarget;
      const html = buildPerMeetingLkpdHtml(
        {
          ...formData,
          programKhas: formData.programKhas || "Public Speaking"
        },
        {
          selectedMeeting: targetMeeting ? Number(targetMeeting) : undefined,
          standalone: true
        }
      );
      res.json({ status: "success", html });
    } catch (err: any) {
      res.status(500).json({ status: "error", message: err?.message || "Gagal menyusun LKPD per pertemuan." });
    }
  });

  // API 2: AI Asisten Chatbot Guru
  app.post(["/api/ai/chat-asisten", "/ai/chat-asisten"], async (req, res) => {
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

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AI generation timed out after 35s")), 35000)
      );
      const generatedReply = await Promise.race([
        generateAiText(req, `${systemPrompt}\n\nPertanyaan/Permintaan Guru:\n${message}`),
        timeoutPromise
      ]);

      const rawText = generatedReply || "Maaf, saya tidak dapat merespons saat ini.";
      const cleanReply = rawText
        .replace(/```[a-zA-Z]*\n?/g, "")
        .replace(/```/g, "")
        .replace(/^`+|`+$/g, "")
        .trim();

      res.json({ status: "success", reply: cleanReply });
    } catch (error: any) {
      console.warn("Notice in chat assistant:", error?.message || error);
      res.json({
        status: "success",
        reply: "Halo Bapak/Ibu Guru! Asisten AI siap mendampingi perencanaan pengajaran Anda. Sistem saat ini beroperasi dalam mode asistensi cerdas standar. Untuk mengaktifkan generasi komprehensif real-time via model Gemini terbaru, pastikan API Key aktif terhubung di setelan Google AI Studio. Silakan gunakan menu Perangkat Ajar & KBC untuk membuat modul ajar dan administrasi resmi siap cetak!"
      });
    }
  });

  // API 6: Generator Perangkat Ajar AI (Analisis CP, TP, ATP, Prota, Prosem, KKTP)
  app.post(["/api/ai/generate-perangkat-ajar", "/ai/generate-perangkat-ajar"], async (req, res) => {
    try {
      const { docType, formData } = req.body || {};

      const schoolName = formData?.school || "SMA Negeri 1 Jambi";
      const subject = formData?.subject || "Bahasa Indonesia";
      const singkatanMapel = formData?.singkatanMapel || "BI";
      const level = formData?.level || "Fase E / Kelas X";
      const year = formData?.year || "2026/2027";
      const rmeSummary = formData?.rme?.summary;
      const totalJp =
        Number(rmeSummary?.totalJp) > 0
          ? `${rmeSummary.totalJp} JP / Tahun${
              Number(rmeSummary?.jpGanjil) > 0 && Number(rmeSummary?.jpGenap) > 0
                ? ` (${rmeSummary.jpGanjil} JP Sem 1, ${rmeSummary.jpGenap} JP Sem 2)`
                : ""
            }`
          : formData?.totalJp || "108 JP / Tahun";
      const jpPerMinggu = formData?.jpPerMinggu || "3 JP/Minggu";
      const teacher = formData?.teacher || "Budi Santoso, S.Pd., Gr.";
      const nipTeacher = formData?.nipTeacher || "19900101 201903 1 001";
      const cityDate = formData?.cityDate || "Jambi, 14 Juli 2026";
      const principal = formData?.principal || "Dr. Ahmad Fauzi, M.Pd.";
      const nipPrincipal = formData?.nipPrincipal || "19720514 200003 1 002";

      const cpRasional = formData?.cpRasional || "Pada akhir Fase E, peserta didik memiliki kemampuan berbahasa untuk berkomunikasi dan bernalar sesuai dengan tujuan, konteks sosial, akademis, dan dunia kerja.";
      const cpElemen = formatCpElemenForPrompt(formData?.cpElemen, subject);
      const upstreamReferenceBlock = formatUpstreamReferenceForPrompt(formData?.upstreamReference);

      // Ekstraksi Instruksi Khusus / Urutan Materi dari Guru / Sekolah
      const customInstructions = (formData?.customInstructions || formData?.instruksiKhusus || "").trim();
      const customInstructionBlock = customInstructions
        ? `
[INSTRUKSI KHUSUS & URUTAN MATERI DARI GURU / SEKOLAH — WAJIB DIIKUTI SECARA KETAT]:
Guru / Satuan Pendidikan menetapkan daftar urutan materi, bab, alur semester, atau instruksi khusus sebagai berikut:
"""
${customInstructions}
"""
PERINGATAN SANGAT PENTING:
1. Seluruh Tujuan Pembelajaran (TP), Alur Tujuan Pembelajaran (ATP), Pemetaan Bab, Program Tahunan (PROTA), Program Semester (PROSEM), dan Kriteria Ketercapaian (KKTP) WAJIB disusun dengan PRIORITAS TERTINGGI mengikuti daftar urutan materi dan instruksi khusus di atas!
2. Jangan mengganti, mengacak, atau membuang materi yang secara eksplisit telah dicantumkan oleh guru di atas!
`
        : "";

      // Ekstraksi data RME & Kalender Pendidikan
      const rmeData = formData?.rme;
      let rmeContext = "";
      if (rmeData) {
        const ganjilStr = (rmeData.ganjil || []).map((m: any, i: number) => `  * ${m.month}: ${m.totalWeeks} pekan total, ${m.nonEffective} tidak efektif, ${m.effective} pekan efektif (Catatan: ${m.note || '-'})`).join("\n");
        const genapStr = (rmeData.genap || []).map((m: any, i: number) => `  * ${m.month}: ${m.totalWeeks} pekan total, ${m.nonEffective} tidak efektif, ${m.effective} pekan efektif (Catatan: ${m.note || '-'})`).join("\n");
        const agendaStr = (rmeData.agenda || []).map((a: any, i: number) => `  * [Sem ${a.semester || 'Semua'}] ${a.kegiatan} (${a.waktu || '-'}) [${a.kategori || 'Kurikuler'}]`).join("\n");
        const sm = rmeData.summary || {};

        rmeContext = `
[REFERENSI RESMI RENCANA MINGGU EFEKTIF (RME) & KALENDER PENDIDIKAN DARI SEKOLAH]:
- Beban Mengajar Mingguan: ${jpPerMinggu}${sm.rosterRingkasan ? `\n- Pola Roster Tatap Muka per Pekan: ${sm.rosterRingkasan}${sm.totalPertemuanTahunan ? ` (Total ~${sm.totalPertemuanTahunan} Pertemuan/Tahun)` : ''}` : ''}
- Semester Ganjil: ${sm.pekanGanjil || 20} Pekan Efektif (${sm.jpGanjil || 60} JP)
${ganjilStr}

- Semester Genap: ${sm.pekanGenap || 18} Pekan Efektif (${sm.jpGenap || 54} JP)
${genapStr}

- Total Pekan Efektif Tahunan: ${sm.totalPekan || 38} Pekan Efektif (${sm.totalJp || 114} JP)
  * Alokasi Tatap Muka Intrakurikuler Penuh (100%): ${sm.jpIntrakurikuler || sm.totalJp || 114} JP (TANPA alokasi P5)

- Agenda Utama Kalender Pendidikan Sekolah:
${agendaStr}
- Catatan Pedoman Kalender: ${rmeData.catatanKalender || 'Sesuai Kalender Dinas Pendidikan dan Kebijakan Sekolah.'}
`;
      }

      const generalRules = `
KETENTUAN UTAMA GENERASI HTML ADMINISTRASI:
1. SANGAT PENTING - TANPA LOGO / GAMBAR: Kop Sekolah HANYA berisi teks nama dinas/pemerintah, nama sekolah, alamat, dan garis tebal pembatas. DILARANG MENAMBAHKAN TAG <img>, PLACEHOLDER [LOGO], ATAU GAMBAR APAPUN.
2. TANDA TANGAN SEJAJAR DALAM TABEL TAK TERLIHAT: Bagian tanda tangan penutup Kepala Sekolah (kiri/kanan) dan Guru Mata Pelajaran (kiri/kanan) HARUS disusun sejajar dalam 1 baris menggunakan TABEL HTML 2 KOLOM TANPA BORDER (\`<table style="width:100%; border:none; margin-top:30px;"><tr><td style="border:none; text-align:center; width:50%;">... TTD Kepsek ...</td><td style="border:none; text-align:center; width:50%;">... TTD Guru ...</td></tr></table>\`).
3. DILARANG MENAMPILKAN TEKS/TOMBOL "Cetak Dokumen" atau "🖨️ Cetak" DI DALAM ISI DOKUMEN HTML.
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
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-RME-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS SATUAN PENDIDIKAN & PROGRAM (Tabel 2 Kolom)
3. BAGIAN B — ANALISIS MINGGU EFEKTIF SEMESTER GANJIL (Tabel 6 kolom: No | Nama Bulan | Jumlah Minggu | Minggu Tdk Efektif | Minggu Efektif | Keterangan / Agenda Kegiatan Sekolah) beserta baris Total Jumlah Semester Ganjil.
4. BAGIAN C — ANALISIS MINGGU EFEKTIF SEMESTER GENAP (Tabel 6 kolom: No | Nama Bulan | Jumlah Minggu | Minggu Tdk Efektif | Minggu Efektif | Keterangan / Agenda Kegiatan Sekolah) beserta baris Total Jumlah Semester Genap.
5. BAGIAN D — REKAPITULASI RENCANA PEKAN EFEKTIF (RPE) & DISTRIBUSI JAM PELAJARAN (Tabel ringkasan: Pekan Efektif Ganjil, Pekan Efektif Genap, Total Pekan Tahunan, Total Jam Pelajaran Intrakurikuler 100% — TANPA pemotongan P5).
6. BAGIAN E — MATRIKS AGENDA UTAMA KALENDER PENDIDIKAN SEKOLAH (Tabel 5 kolom: No | Agenda / Kegiatan Sekolah | Rentang Waktu / Tanggal | Semester | Kategori).
7. Catatan Pedoman Kalender Pendidikan Sekolah.
8. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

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
- CP Per Elemen (Sudah Dinormalisasi — 1 Nama Elemen + Deskripsi = 1 Elemen Utuh):
${cpElemen}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (7 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-CP-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B — RASIONAL MATA PELAJARAN (Tabel 3 kolom: No | Uraian | Deskripsi) -> 1. Pentingnya Mapel, 2. Kaitan dengan 8 Dimensi Profil Lulusan, 3. Orientasi Pembelajaran.
4. BAGIAN C — TUJUAN MATA PELAJARAN (Tabel 3 kolom: No | Tujuan | Indikator Umum - min 3 tujuan terukur)
5. BAGIAN D — KARAKTERISTIK MATA PELAJARAN & ELEMEN CP (Tabel 5 kolom: No | Kode | Elemen | Deskripsi Elemen | Cakupan Konten Utama — WAJIB tepat sama jumlah elemennya dengan daftar CP Per Elemen di atas; JANGAN memecah nama elemen dan deskripsinya ke baris berbeda!)
6. BAGIAN E — CAPAIAN PEMBELAJARAN FASE (Tabel 4 kolom: Fase | Capaian Pembelajaran | Kompetensi Kunci | Konten / Materi Pokok)
7. BAGIAN F — PENJABARAN KATA KERJA OPERASIONAL (KKO) PER ELEMEN (Tabel 3 kolom: No | Elemen | KKO & Arah Tujuan Pembelajaran)
8. BAGIAN G — KETERKAITAN DENGAN 8 DIMENSI PROFIL LULUSAN (Tabel 4 kolom: No | Dimensi Profil Lulusan | Elemen Terkait | Relevansi ✔)
9. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TANPA BORDER.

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
- CP Per Elemen (Sudah Dinormalisasi — 1 Nama Elemen + Deskripsi = 1 Kode):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-TP-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS (Tabel 2 Kolom)
3. BAGIAN B — PANDUAN KODE TUJUAN PEMBELAJARAN (Sub B1 Format Kode box, Sub B2 Tabel Kode Elemen — WAJIB tepat sama jumlahnya dengan daftar Elemen CP di atas, jangan memecah nama dan deskripsi elemen!)
4. BAGIAN C — DAFTAR TUJUAN PEMBELAJARAN (Tabel 7 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Materi Pokok | Alokasi JP | Semester). Buat 8-12 TP/Materi Pokok proporsional (masing-masing sekitar 6-18 JP agar realistis saat disusun menjadi Modul Ajar, bukan menumpuk 30-50 JP dalam satu materi), berprinsip ABCD, KKO Bloom terukur, diawali "Peserta didik mampu...". Total JP Semester 1 HARUS TEPAT SAMA dengan JP Efektif Ganjil RME, Total JP Semester 2 HARUS TEPAT SAMA dengan JP Efektif Genap RME, dan Total Keseluruhan HARUS TEPAT SAMA dengan Alokasi Waktu Total (${totalJp}).
5. BAGIAN D — REKAPITULASI ALOKASI WAKTU PER ELEMEN (Tabel 5 kolom: No | Elemen CP | Jumlah TP | Total JP | Persentase)
6. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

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
- CP Per Elemen (Sudah Dinormalisasi — 1 Nama Elemen + Deskripsi = 1 Kode):
${cpElemen}
${upstreamReferenceBlock}
${customInstructionBlock}
${rmeContext}

STRUKTUR DOKUMEN HTML WAJIB (4 Bagian Wajib):
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-ATP-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS (Tabel 4 kolom compact)
3. BAGIAN B — ALUR URUTAN TUJUAN PEMBELAJARAN DALAM SATU FASE (Diagram visual Flexbox kotak kode TP dengan panah →)
4. BAGIAN C — TABEL ALUR TUJUAN PEMBELAJARAN (Tabel 9 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran | Materi Pokok | Kompetensi & Variasi | 8 Dimensi Profil Lulusan | Alokasi JP | Semester). WAJIB mengikuti persis daftar Kode TP, Materi Pokok, dan Alokasi JP dari dokumen TP sebelumnya (bila ada), serta memastikan Total JP Sem 1 = JP Efektif Ganjil dan Sem 2 = JP Efektif Genap.
5. BAGIAN D — REKAPITULASI ALOKASI WAKTU (Tabel 6 kolom: No | Elemen CP | Jumlah TP | JP Sem 1 | JP Sem 2 | Total JP | Keterangan)
6. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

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
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROTA-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS
3. BAGIAN B — DISTRIBUSI MINGGU EFEKTIF — KALENDER PENDIDIKAN (Tabel 7 kolom: Sem | Bulan | Minggu Kalender | Tdk Efektif | Efektif | JP | Keterangan).
   PENTING: Gunakan tabel rincian data RME dari guru di atas secara persis untuk ke-12 bulan (Juli-Desember & Januari-Juni)! Subtotal Ganjil, Subtotal Genap, dan Total Keseluruhan harus tepat sama dengan data RME guru.
4. BAGIAN C — RENCANA PROGRAM TAHUNAN (Tabel 6 kolom: No | Kode TP | Elemen CP | Tujuan Pembelajaran & Materi Pokok | Alokasi JP | Semester).
   PENTING: WAJIB menyalin PERSIS daftar Kode TP, Elemen CP, Materi Pokok, Tujuan Pembelajaran, Semester, dan Alokasi JP dari dokumen ATP / TP sebelumnya (lihat blok REFERENSI WAJIB di atas)! Jangan mengubah jumlah baris atau menggabungkan materi menjadi blok JP besar. Total Alokasi JP Semester 1 HARUS TEPAT SAMA dengan JP Efektif Ganjil, dan Semester 2 TEPAT SAMA dengan JP Efektif Genap. Selisih Prota dan RME dijamin 0 JP!
5. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- DILARANG MENAMPILKAN TOMBOL/TEKS "Cetak Dokumen" atau "🖨️ Cetak" DI DALAM ISI HTML.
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
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-PROSEM-${singkatanMapel}-${level.replace(/\s+/g, '')}-S1S2 / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. BAGIAN A — IDENTITAS PROGRAM SEMESTER (2 Semester: Ganjil & Genap) & Legenda Warna Sel Matriks (Biru #d0e4f7 = JP Aktif, Merah #ffd6d6 = Libur/MPLS/Ramadhan/Idul Fitri, Kuning #fff3cd = STS/PTS/US, Hijau #d4edda = SAS/SAT/Rapor)
3. BAGIAN B — TABEL MATRIKS PROGRAM SEMESTER 1 (GANJIL: JULI – DESEMBER):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 1 | JP | Kolom Minggu M1..M5 per Bulan (Juli, Agustus, September, Oktober, November, Desember — jumlah minggu per bulan WAJIB sesuai tabel RME).
   WAJIB menyalin persis Kode TP, Materi Pokok, dan Alokasi JP Semester 1 dari PROTA / ATP sebelumnya! Jumlah angka JP biru pada setiap baris WAJIB sama persis dengan kolom JP baris tersebut!
   Sertakan baris STS Ganjil, SAS Ganjil, dan Total Alokasi Semester 1.
4. BAGIAN C — TABEL MATRIKS PROGRAM SEMESTER 2 (GENAP: JANUARI – JUNI):
   Kolom: No | Kode TP | Tujuan Pembelajaran & Materi Pokok Semester 2 | JP | Kolom Minggu M1..M5 per Bulan (Januari, Februari, Maret, April, Mei, Juni — jumlah minggu per bulan WAJIB sesuai tabel RME).
   WAJIB menyalin persis Kode TP, Materi Pokok, dan Alokasi JP Semester 2 dari PROTA / ATP sebelumnya! Jumlah angka JP biru pada setiap baris WAJIB sama persis dengan kolom JP baris tersebut!
   Sertakan baris Libur Awal Ramadhan, STS Genap, Libur Idul Fitri, Sumatif Akhir Tahun (SAT/ASAT), dan Total Alokasi Semester 2.
   PENTING: JANGAN HANYA MEMBUAT 1 SEMESTER SAJA! WAJIB BUAT KEDUA TABEL (SEMESTER 1 DAN SEMESTER 2) SECARA LENGKAP!
   PENTING: SEMUA KEPALA KOLOM TABEL (TH) HARUS DIBERI STYLING INLINE: style="background-color:#1a3a5c; color:#ffffff; font-weight:bold; text-align:center;" AGAR TERLIHAT KONTRAST DI WORD DAN BROWSER!
5. Catatan Keterangan Bulan Tidak Efektif & Asesmen
6. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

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
1. Kop Sekolah (TANPA LOGO) & Nomor Dokumen: No. Dok: ADM-KKTP-${singkatanMapel}-${level.replace(/\s+/g, '')} / Rev: 00 / Tgl: ${year.slice(0, 4)}
2. Kotak Dasar Hukum Permendikbudristek No. 21 Tahun 2022 & BAGIAN A — IDENTITAS
3. BAGIAN A — DESKRIPSI LEVEL CAPAIAN (Tabel 5 kolom: Level | Skor | Deskripsi Umum | Tindak Lanjut | Rentang Nilai | Predikat - Level 1 Mulai Berkembang 0-55, Level 2 Layak ✓ KKTP 56-70, Level 3 Cakap 71-85, Level 4 Mahir 86-100)
4. BAGIAN B — RUBRIK KKTP PER TUJUAN PEMBELAJARAN (Tabel 9 kolom: No | Kode TP | Tujuan Pembelajaran | IKTP Indikator Ketercapaian | Sub-kolom 4 Level: Mulai Berkembang (1), Layak (2) ✓ KKTP, Cakap (3), Mahir (4)). Buat deskriptor berjenjang yang jelas, kuantitatif/kualitatif untuk setiap TP.
5. Kotak Catatan Penting Ambang Batas Minimal Ketuntasan
6. BAGIAN PENUTUP — TANDA TANGAN SEJAJAR KEPSEK & GURU DENGAN TABEL TAK TERLIHAT (BORDER 0).

KETENTUAN LAYOUT HTML:
- Hasilkan MURNI KODE HTML tanpa markdown fence.
- SANGAT PENTING: DILARANG MEMASUKKAN LOGO / GAMBAR DI HEADER KOP.
- Gunakan LANDSCAPE A4 di @media print { @page { size: A4 landscape; margin: 1.2cm; } }. Warna header #1a3a5c.`;
      } else {
        // Default prompt for generate overview / all
        docPrompt = `Buatkan Dokumen Analisis Capaian Pembelajaran (CP) dan Administrasi Perangkat Ajar Kurikulum Merdeka untuk sekolah ${schoolName}, mapel ${subject}, ${level}, tahun ${year}, guru ${teacher}. ${customInstructionBlock} Hasilkan MURNI HTML lengkap dengan Kop Sekolah, Tabel Rapi, dan Tanda Tangan Penutup.`;
      }

      let htmlOutput = "";
      try {
        // Set a 45-second timeout race within Vercel 60s function budget
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("AI generation timed out after 45s")), 45000)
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
      } catch (aiErr: any) {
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
    } catch (err: any) {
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
      } catch (fallbackErr: any) {
        res.status(500).json({
          status: "error",
          message: err?.message || "Terjadi kesalahan saat memproses Perangkat Ajar AI."
        });
      }
    }
  });

  return app;
}

export async function startServer() {
  const app = createApiApp();
  const PORT = Number(process.env.PORT) || 3000;

  // Vite middleware setup
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server EdAdmin Pro running on http://0.0.0.0:${PORT}`);
  });

  return app;
}

// Auto start only when this file is directly executed (node server.ts or tsx server.ts)
// and never in Vercel / serverless runtime
const isServerless = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.NOW_REGION ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.LAMBDA_TASK_ROOT
);

const isDirectExecution = Boolean(
  process.argv[1]?.endsWith("server.ts") ||
  process.argv[1]?.endsWith("server.cjs") ||
  process.argv[1]?.endsWith("server.js")
);

if (!isServerless && isDirectExecution) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}
