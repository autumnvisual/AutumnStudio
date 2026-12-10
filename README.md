# Autumn Studio

Website toko statis (GitHub Pages). Produk disinkronkan otomatis dari **Etsy** dan/atau **Gumroad** setiap 6 jam lewat GitHub Actions. Tombol checkout mengarah langsung ke Gumroad atau Etsy.

## Sync produk dari AuTuMN HQ (cara utama)

Produk, foto, harga (dikonversi ke USD), kategori (Shop Sections), ulasan, dan statistik toko dikirim ke website langsung dari **AuTuMN HQ**, memakai kredensial Etsy/Gumroad yang sudah ada di HQ.

1. Buat token GitHub: github.com → Settings → Developer settings → **Fine-grained tokens** → Generate new token.
   - Repository access: **Only select repositories** → `AutumnStudio`
   - Permissions → Repository → **Contents: Read and write**
2. Buka HQ → **CORE → Pusat Kontrol → tab 🌐 Website**:
   - Toko sumber: **AuTuMN VISUAL**
   - Repository: `autumnvisual/AutumnStudio`
   - Tempel token → **Tes koneksi** → **⇄ Sync website sekarang**
3. Opsional: centang **Sync otomatis setiap N jam** (berjalan selama HQ terbuka).

Workflow GitHub Actions di `.github/workflows` hanya cadangan manual.

## Setup sekali saja (cara lama via GitHub Actions)

1. **Upload folder ini ke repository GitHub** (misal `autumnstudio`).
2. Di repository: **Settings → Secrets and variables → Actions → Secrets**, tambahkan yang Anda pakai:
   - **Etsy**: `ETSY_API_KEY` (Keystring) dan `ETSY_SHARED_SECRET`. Dapatkan di https://www.etsy.com/developers/your-apps → *Create a new app*.
   - **Gumroad**: `GUMROAD_ACCESS_TOKEN`. Dapatkan di Gumroad → *Settings → Advanced → Applications* → buat aplikasi → *Generate access token*.
   - Toko Etsy sudah diset ke `autumnvisualplans`. Untuk mengganti, tambahkan variable `ETSY_SHOP` di tab *Variables*.
3. **Settings → Pages** → Source: *Deploy from a branch* → `main` / `(root)`.
4. **Actions → Sync products → Run workflow** untuk sinkron pertama kali.

## Akun pengunjung (Firebase) — wajib untuk keranjang & favorit

Pengunjung harus login untuk menambah ke keranjang atau menyukai produk. Keranjang dan favorit tersimpan di akun mereka (bisa dibuka dari HP atau laptop). Gratis untuk toko kecil.

1. Buka https://console.firebase.google.com → **Add project** (misal `autumn-studio`). Google Analytics boleh dimatikan.
2. **Build → Authentication → Get started** → tab *Sign-in method*: aktifkan **Email/Password** dan **Google**.
3. **Authentication → Settings → Authorized domains** → tambahkan `NAMA-ANDA.github.io` (dan domain sendiri kalau ada).
4. **Build → Firestore Database → Create database** → mode *production* → pilih lokasi terdekat.
5. Tab **Rules** di Firestore, ganti isinya dengan ini lalu **Publish** (setiap user hanya bisa membaca/mengubah datanya sendiri):
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{db}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
6. **Project settings (⚙️) → Your apps → ikon `</>` (Web)** → daftarkan app → salin `apiKey`, `authDomain`, `projectId`, `appId` ke `assets/firebase-config.js`.

Selama `apiKey` kosong, tombol akun menampilkan "Accounts coming soon" dan pengunjung tetap bisa membeli lewat **Buy now**.

## Checkout Etsy + Gumroad
- Produk dengan judul **sama persis** di Etsy dan Gumroad digabung jadi satu kartu: tombol **Buy now** (Gumroad) dan **Alternative checkout** (Etsy).
- Produk yang hanya ada di salah satu toko tetap tampil dengan satu tombol **Buy now**.
- Kalau judulnya berbeda, hubungkan manual di `data/links.json`:
  ```json
  { "1234567890": "https://autumnstudio.gumroad.com/l/abcd" }
  ```
  (angka = ID listing Etsy, terlihat di URL `etsy.com/listing/1234567890/...`)

## File
- `index.html`, `assets/` — halaman toko dan logo
- `scripts/sync-products.mjs` — mengambil produk dari Etsy API v3 dan Gumroad API
- `data/products.json` — hasil sync (jangan edit manual, akan ditimpa)
