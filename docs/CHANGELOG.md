# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/).

## [Unreleased]

### Fitur Roster Pelajaran Opsional & Sinkronisasi Pembagian JP ke Perangkat → Modul Ajar → LKPD
- **Matriks Roster Pelajaran & Input JP Opsional (`JadwalMengajarView.tsx`, `rosterHelper.ts`, `types.ts`)**: Menambahkan tab **Matriks Roster Pelajaran** (grid Senin–Sabtu & kartu rekap JP/Pertemuan per kelas dan mapel) serta field opsional `jumlahJp`, `jamKe`, dan `menitPerJp` tanpa mewajibkan pengisian. Bila tidak diisi, JP otomatis diestimasi dari rentang jam dan jenjang tanpa menggandakan kelas paralel.
- **Integrasi Roster ke Perangkat Ajar & RME (`GeneratorPerangkatAjarAIView.tsx`, `perangkatSyncHelper.ts`, `kurikulumMerdekaBuilder.ts`, `server.ts`)**: Menambahkan panel opsional **Roster Pelajaran Mingguan** pada Generator Perangkat Ajar untuk menarik jadwal dari menu Jadwal Mengajar atau menyusun sesi harian cepat (termasuk pola tidak seragam seperti `3 JP + 2 JP`). RME, Prota, Prosem, serta prompt AI otomatis menyesuaikan total JP/minggu, estimasi pertemuan per semester, dan pemecahan pertemuan tiap bab.
- **Durasi Dinamis Tiap Pertemuan di Modul Ajar & LKPD (`athirahModulBuilder.ts`, `ModulAjarAIView.tsx`, `GeneratorLkpdAIView.tsx`, `App.tsx`)**: Memperbarui `parseMeetingTiming` dan keempat builder dokumen agar setiap Pertemuan Ke-`p` menghitung durasi JP, menit total, Pembuka, Inti (Memahami–Mengaplikasi–Merefleksi), Penutup, dan tag hari sesuai pola sesi Roster sambil menjaga presisi KOP ISO `015`/`017`.

### Perbaikan Sinkronisasi Penuh 3 Tahap: Perangkat Ajar AI → Modul Ajar AI → Generator LKPD AI
- **Sinkronisasi Dua Arah & Persistensi Pilihan Bab (`perangkatSyncHelper.ts`, `ModulAjarAIView.tsx`, `GeneratorLkpdAIView.tsx`)**: Memperluas `PerangkatAjarSyncData` dan menambahkan `syncModulStateToPerangkat` sehingga pilihan Bab (`selectedBabId`), mode bab manual, jumlah pertemuan, `Model Pembelajaran`, `Program Khas`, serta pilihan kategori/format template (`Standar ISO Sekolah Athirah` vs `Standar Nasional`) yang diatur di Modul Ajar AI langsung terbawa ke Generator LKPD AI (tidak lagi me-reset ke Bab 1 atau mengunci format secara sepihak), sekaligus menyinkronkan perubahan balik ke Modul Ajar.
- **Ekstraksi Tabel HTML AI (`extractBabFromGeneratedDocs`)**: Menambahkan Strategi 1.5 pada `extractSyncDataFromPerangkat` untuk membaca daftar Bab, Tujuan Pembelajaran (TP), semester, dan alokasi JP langsung dari tabel HTML `ATP`/`TP`/`Prota` yang dihasilkan AI, termasuk ketika input `cpElemen` hanya berupa paragraf bebas tanpa penanda `Elemen 1:`.
- **Isolasi Cache & Sync per Akun Guru (`edadmin_active_uid`)**: Mengisolasi penyimpanan `edufutura_perangkat_ajar_sync`, `edufutura_cache_perangkat_v1`, dan `edufutura_cache_modul_v1` berdasarkan UID guru aktif agar tidak saling menimpa pada perangkat bersama.
- **Penerusan Model & TP ke LKPD + Navigasi Alur Berantai (`athirahModulBuilder.ts`, `App.tsx`)**: Menampilkan `Model Pembelajaran` dan butir `Tujuan Pembelajaran` aktif pada tiap pertemuan di `buildPerMeetingLkpdHtml`, serta menambahkan tombol navigasi balik antar tahap (**← Perangkat Ajar**, **← Modul Ajar**, **LKPD per Pertemuan**) dan opsi **Model Pembelajaran** & **Format KOP LKPD** pada `GeneratorLkpdAIView`.

### Optimalisasi Performa Bundle, PWA Offline, Scanner QR & Unit Tests
- **Penghapusan Bloat Bundle Awal & Peringatan Vite**: Memisahkan `categorizeJenisPenilaian` dan `hitungNilaiAkhirSiswa` ke `src/utils/penilaianHelper.ts` (dengan re-ekspor tetap di `InputPenilaianView.tsx`), mengonversi pemuatan library `xlsx` (`InputPenilaianView`, `RankingSiswaDashboard`, `KelolaSiswaView`) dan `jsqr` (`InputAbsensiView`) menjadi *dynamic on-demand import*, serta menjadikan `WelcomeGuideModal` dan `RincianNilaiSiswaModal` di `App.tsx` dimuat lazy.
- **Dukungan PWA (*Installable App*) & Logo Lokal**: Menambahkan `public/manifest.webmanifest` dan Service Worker aman `public/sw.js` (*network-first* untuk navigasi, *stale-while-revalidate* untuk aset versi, tanpa menyentuh `/api/*`), serta memindahkan default logo sekolah ke aset lokal `/logo-athirah.png`.
- **Peningkatan UX Scan QR Presensi (`InputAbsensiView.tsx`)**: Menambahkan *cooldown* anti-duplikat scan `3 detik` per siswa agar tidak menulis berulang ke Firestore, konfirmasi audio *beep* Web Audio API, getaran perangkat, dan kartu status siswa terakhir yang berhasil di-scan.
- **Unit Test Otomatis & Kebersihan Source Control**: Menambahkan `tests/core.test.ts` (`npm test` berbasis `tsx --test` + `node:test`) untuk menguji rumus Nilai Akhir 50/35/15, template Athirah ISO 015/017, dan Prosem 2 semester, mengintegrasikannya ke `.github/workflows/ci.yml`, serta menambahkan `graphify-out/cache/` ke `.gitignore`.

### Skalabilitas AI Multi-Guru (BYOK & Smart Queue) + Migrasi Firebase
- **Kunci API Gemini Pribadi per Guru (BYOK)**: Menambahkan pengaturan opsional `Kunci API Gemini Pribadi` pada `PengaturanView` yang disimpan lokal per UID di browser (`edufutura_gemini_key_{uid}`) tanpa dikirim ke Firestore maupun ekspor JSON, serta disisipkan otomatis via header `X-User-Gemini-Key` di `installApiAuthInterceptor()`.
- **Load-Balancing Multi-Model & Antrean Cerdas (`server.ts`)**: Memperbarui panggilan AI ke Interactions API (`client.interactions.create` dengan `store: false`), memakai pool model aktif (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) dengan rotasi *round-robin*, pembatas konkurensi in-memory per kunci, *jittered backoff*, *fallback* otomatis kunci pribadi ke kunci server, serta penyesuaian timeout endpoint hingga 45 detik.
- **Konfigurasi Proyek Firebase Baru (`edufutura-e4312`)**: Menghubungkan `firebase-applet-config.json` ke proyek Firebase `edufutura-e4312` (`(default)`, Jakarta) dan menambahkan `ahmadrifkyridha03@gmail.com` pada allowlist Superadmin di `firebase.ts` dan `firestore.rules`.

### Finalisasi UI Profesional (`emil-design-eng`), Perbaikan Arsitektur Navigasi & Keamanan
- **Sistem Motion & Design Engineering (`src/index.css`)**: Menambahkan kurva easing `--ease-out-strong`, `--ease-drawer`, umpan balik tekan tombol `:active { transform: scale(0.97) }`, animasi natural untuk popover/modal/sheet (tanpa `scale(0)`), gating efek hover ke `@media (hover: hover) and (pointer: fine)`, dan dukungan penuh `@media (prefers-reduced-motion: reduce)` sambil menjaga isolasi kertas dokumen cetak (`.document-preview-sheet` & `.iso-kop-table`).
- **Penghapusan Navigasi Bertumpuk Desktop & Pengamanan Reset DB**: Menjadikan `Sidebar` tampil permanen pada layar desktop (`≥1024px`), menyembunyikan Sub-Header Pill Navigation Bar dan Bottom Navigation Bar hanya di mobile/tablet (`lg:hidden`), serta memindahkan akses `Hapus Isi Database` keluar dari sidebar utama ke Zona Bahaya di `PengaturanView`.
- **Pencarian Cepat & Command Palette Global (`Ctrl+K`)**: Menambahkan `CommandPaletteModal.tsx` (0ms instant keyboard UX) untuk navigasi menu cepat dan pencarian nama/NISN/kelas siswa yang langsung membuka `RincianNilaiSiswaModal` lintas halaman.
- **Peningkatan Kesiapan Kerja, Persistensi AI & Unduh Paket Lengkap**: Menambahkan Strip Kesiapan Kerja (`0/4 siap`) di `DashboardView`, cache `localStorage` lintas tab pada `GeneratorPerangkatAjarAIView`, `ModulAjarAIView`, dan `AsistenGuruAIView` (beserta tombol *Reset Chat*), tombol **Paket Lengkap (.doc)** pada Generator Perangkat Ajar, dan pembersihan gaya Cyber HUD/ungu ke sistem permukaan netral + deep teal (`#0d7480`) serta GPU `scaleX` progress bar pada `AiProgressStepper`.
- **Perbaikan Keamanan & Logika Akademik**: Menghapus bypass passkey lokal Superadmin dari `firebase.ts`, `LoginView.tsx`, dan `SuperadminView.tsx` (kini wajib via Firebase Auth Google/Email), memperbaiki filter semester di `PusatLaporanView` & `CetakRaportView` agar bekerja lintas tahun ajaran, menyelaraskan `CetakRaportView` ke `hitungNilaiAkhirSiswa`, menyamakan ambang KKM ke `70` di `RankingSiswaDashboard` & `AnalisisPerkembanganSiswa`, serta menonaktifkan grafik simulasi default ketika nilai riil masih kosong.

### Pembersihan Fitur Tumpang Tindih, Endpoint Mati & Dependensi Tak Terpakai
- **Penghapusan Menu & Komponen Tumpang Tindih/Eksternal**: Menghapus `DownloadPerangkatAjarView` (iframe eksternal), `GeneratorAILainnyaView` (tautan eksternal Blogspot), dan `PerangkatAjarKBCView` + `serverKbcBuilder.ts` (1.180+ baris duplikat; fitur KBC tetap tersedia terintegrasi melalui opsi `kemenag_kbc` pada `ModulAjarAIView`).
- **Penghapusan Pembungkus 3D & Label Sci-Fi**: Menghapus direktori `src/components/3d/` (`HeroHologramOrb`, `Card3DTilt`, `HoloScanningMesh`) serta mengganti overlay kamera absensi QR dengan bingkai bidik statis yang bersih.
- **Perapian Navigasi, Opsi Pertemuan & Konfigurasi**: Menghilangkan duplikasi tab `raport` di `AKADEMIK_ITEMS`, menghapus tautan eksternal *Gemini Shared Prompt* dari `GeneratorLkpdAIView`, menyamakan batas opsi pertemuan di `ModulAjarAIView` dan `GeneratorLkpdAIView` menjadi 1–16 pertemuan, memperbaiki label tombol `"Isi Contoh Matematika"`, serta membersihkan teks usang pada `DEFAULT_CONFIG` (`App.tsx`) dan `PengaturanView`.
- **Pembersihan Backend & Dependensi**: Menghapus endpoint mati (`/api/auth/login`, `/api/auth/verify`, `/api/ai/generate-ppt-*`, `/api/ai/generate-perangkat-ajar-kbc`) di `server.ts`, menghapus variabel `AUTH_USERNAME`/`AUTH_PASSWORD` di `render.yaml`, menghapus chunk `vendor-three` di `vite.config.ts`, serta menghapus paket tak terpakai (`three`, `@types/three`, `motion`, `pptxgenjs`, `autoprefixer`) dari `package.json`.

### Perbaikan Kegiatan Pembuka Bernomor, Prosem 2 Semester, Pratinjau Perangkat Ajar & Mode Gelap
- **Struktur 5 Poin Bernomor Kegiatan Pembuka & Penomoran Seluruh Kegiatan**: Memperbarui Kegiatan Pembuka di setiap pertemuan menjadi 5 butir bernomor (`1.` Salam & Doa `[PM: Mindful]`, `2.` Presensi & Cek Kondisi Emosional/Emoticon `[PM: Joyful]`, `3.` Penyampaian TP & Alur Kegiatan, `4.` Motivasi Kegunaan Praktis di Dunia Nyata `[PM: Meaningful]`, `5.` Apersepsi Keterkaitan Materi Sebelumnya), serta memberikan nomor urut eksplisit (`1.`, `2.`, `3.`, dst.) pada seluruh Kegiatan Pembuka, Inti (Memahami, Mengaplikasi, Merefleksi), dan Penutup.
- **Generator Prosem Langsung 2 Semester Lengkap**: Memperbarui `kurikulumMerdekaBuilder.ts`, `serverKbcBuilder.ts`, dan prompt AI pada `server.ts` agar pembuatan Program Semester (Prosem) langsung menampilkan matriks **Semester 1 (Ganjil: Juli–Desember)** dan **Semester 2 (Genap: Januari–Juni)** secara utuh dalam satu dokumen.
- **Keselarasan Pratinjau (Preview) dengan Hasil Output Cetak/Word**: Memperbaiki `sanitizeHtml.ts` (`FORCE_BODY: true` & scoping `body` ke `.document-preview-sheet`), menambahkan aturan `.document-preview-sheet` di `src/index.css`, serta memperbarui pratinjau RME secara reaktif sehingga tampilan pratinjau di layar 100% identik dengan hasil cetak PDF (A4) maupun unduhan Word (`.doc`).
- **Perbaikan Tampilan Dark Mode (Tailwind CSS v4)**: Menambahkan `@custom-variant dark (&:where(.dark, .dark *));` dan `color-scheme: dark` pada `src/index.css` sehingga seluruh komponen, kartu, input formulir, dan pratinjau dokumen tampil kontras, rapi, dan konsisten pada mode gelap maupun terang.

### Pembaruan Desain UI (`design-taste-frontend`)
- **Sistem Warna Terpadu (`cool-white-slate` & `blue-black-slate`)**: Mengganti seluruh aksen gradien ungu/violet/neon di aplikasi dengan permukaan netral (`#f7f9fa` terang / `#0a0d14` gelap) dan satu warna aksen deep teal (`#0d7480` / `#14b8a6`) untuk CTA, fokus, status aktif, dan elemen interaktif.
- **Pembersihan Elemen Dekoratif & Jargon Sci-Fi**: Menghapus WebGL orb hologram (`HeroHologramOrb`) dari Dashboard & Asisten Guru AI, menonaktifkan efek 3D mouse-tilt di `Card3DTilt`, menghapus `cyber-grid`, bola blur ambient, garis laser pemindai, serta mengganti label bergaya fiksi ilmiah (`NEURAL OS`, `ORBITAL CORE`, `CORE_ENGINE: OPTIMAL`, `PRO 3D`) dengan label Bahasa Indonesia yang lugas.
- **Hierarki Dashboard & Aksesibilitas**: Merapikan Dashboard menjadi ringkasan kerja nyata (CTA utama Buat Modul Ajar & Input Penilaian + Jadwal Mengajar Terdekat + 4 KPI `tabular-nums` + akses cepat 2 tingkat), menambahkan `lang="id"`, viewport yang dapat di-zoom, tautan *skip-to-content*, outline `:focus-visible`, dan target sentuh minimal 44px pada navigasi mobile.
- **Isolasi Dokumen Cetak Tetap Terjaga**: Seluruh gaya pratinjau dan cetak dokumen resmi Athirah ISO 015/017 (Arial 8pt kop, Times New Roman 11pt isi, `#9CC2E5`) dipertahankan tanpa perubahan.

### Perbaikan Modul Ajar & Perangkat Ajar
- **Kegiatan Pembelajaran Lengkap per Pertemuan**: Mengubah seluruh format Modul Ajar (Athirah 015 Format 1, Format 2, Template Bawaan Nasional, KBC, dan prompt AI) agar setiap pertemuan memuat uraian operasional detail **Kegiatan Pembuka** (4 poin lengkap), **Kegiatan Inti** (12 poin terstruktur mengikuti sintaks model pembelajaran pilihan guru, fase Memahami–Mengaplikasi–Merefleksi, LKPD, dan Program Khas Public Speaking), serta **Kegiatan Penutup** (4 poin lengkap) dengan alokasi menit dinamis.
- **Sinkronisasi Akurat Jumlah Pertemuan & Alokasi Waktu**: `perangkatSyncHelper.ts` kini menghitung alokasi JP dan jumlah pertemuan setiap bab secara proporsional dari RME (100% intrakurikuler) dan Prota/ATP hingga 12 pertemuan, bukan hardcoded 2 pertemuan.
- **Penghapusan Kegiatan P5**: Menghapus alokasi 25% P5, kategori `Karakter/P5`, dan referensi Projek P5 dari RME, Prota, Modul Ajar, dan prompt AI; beralih penuh ke 100% intrakurikuler dan 8 Dimensi Profil Lulusan.
- **Perbaikan Bug Modul Ajar**: Memperbaiki bug hilangnya Lampiran 017 & LKPD pada Format 2 ketika tanda tangan dinonaktifkan, perbaikan deteksi kop ISO LKPD untuk template nasional, penambahan checkbox Lampiran 017 untuk Format 2, dan dukungan tipe `"sekolah_format2_iso"` serta `semester` di `ModulFormState`.

### Keamanan (Security Hardening)
- **Pengerasan Firestore Rules**: Mengisolasi data tiap guru ke `users/{userId}` dengan verifikasi kepemilikan ketat, allowlist superadmin ber-email terverifikasi, validasi skema profil, dan menutup seluruh koleksi root publik lama.
- **Penghapusan Kredensial Default**: Menghapus password default `123456` dan username default dari `.env.example`, `render.yaml`, dan `server.ts`.
- **Penghapusan Passkey Client-Side Superadmin**: Menghapus bypass passkey di browser; Superadmin kini wajib login melalui Firebase Auth (Google / Email) dengan verifikasi otoritas di Firestore rules.
- **Pembersihan Password Plaintext Pengaturan**: Menghapus field password dari UI Pengaturan dan membersihkannya otomatis via `deleteField()` saat sinkronisasi profil.
- **Rate Limiting & Token Interceptor API AI**: Menambahkan interceptor client yang menyematkan Firebase ID token pada pemanggilan `/api/*` serta rate limiter in-memory pada `server.ts` (30 req/menit per pemanggil).
- **Sanitasi HTML Output AI**: Mencegah kerentanan XSS dengan sanitasi DOMPurify pada seluruh penampil dokumen AI (`ModulAjar`, `Lkpd`, `PerangkatAjar`, `PerangkatKBC`).

### Peningkatan & Pemeliharaan
- Menambahkan **GitHub Actions CI Workflow** (`.github/workflows/ci.yml`) untuk verifikasi otomatis tipe data (`npm run lint`) dan build produksi (`npm run build`).
- Mengubah nama paket di `package.json` dari `react-example` menjadi `edufutura-ai` v1.0.0.
- Menambahkan dukungan konfigurasi urutan model Gemini via environment variable `GEMINI_MODEL_CANDIDATES`.
- Mode Tamu secara eksplisit diisolasi ke localStorage tanpa memicu error permission pada Cloud Firestore.

## [2026-11-04]

### Ditambahkan
- Template Modul Ajar Athirah **Format 2** (`sekolah_format2_iso`, tabel 4 kolom × 5 baris) dengan baris Deskripsi Integrasi Program Khas **Public Speaking**.
- Kolom **Nilai Tambah (+)** di cetak Leger (PDF/`.xls`), ekspor `.xlsx`, dan Rincian Nilai Siswa.
- Pengisian otomatis kelas & mapel dari Firestore di Modul Ajar, LKPD, dan Generator Perangkat Ajar.
- Tautan "Buat LKPD" dari Modul Ajar (`onNavigateToLkpd`).

### Diperbaiki
- Nama mapel dibaca dari `namaMapel` (sebelumnya `nama`, menyebabkan chip mapel kosong).
- Nilai Tambah tergandakan saat menyimpan Master Input setelah input di tab Nilai Tambah.
- Reset/kosongkan Nilai Tambah kini menghapus dokumen lama di Firestore.
- Nilai Tambah tidak lagi dihitung sebagai nilai ujian 0–100 di Dashboard, Pusat Laporan, Analisis Perkembangan, dan Ranking.
- Format 1: angka aktivitas 1/2/3 di baris 11–13 kini tersusun vertikal sesuai docx 015.
- Tabel Lampiran 017 memakai 11pt (sebelumnya 10pt).
- `/api/ai/generate-modul` tidak lagi gagal untuk template Athirah saat `GEMINI_API_KEY` kosong.

