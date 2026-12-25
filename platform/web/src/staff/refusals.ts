// One plain sentence for each refusal the server can send, in Indonesian, Malay and English.
// Records that can't be found share one sentence (err.gone), so only codes with a cause of their own are listed.
import type { Pack } from '../lib/lang.ts'
export const refusals: Pack = Object.fromEntries(Object.entries({
  gone: ['Data ini tidak ada, sudah selesai, atau di luar akses Anda. Muat ulang.', 'Data ini tiada, sudah selesai atau di luar akses anda. Muat semula.', 'This record does not exist, is already finished, or is outside your access. Reload.'],
  ASK_AGAIN: ['Alamat ini sudah pernah dibuka. Minta lagi.', 'Alamat ini sudah pernah dibuka. Minta sekali lagi.', 'This address was already shown once. Ask for it again.'],
  DOCUMENTS: ['Mutu harus lulus dan minimal satu dokumen dicantumkan.', 'Mutu mesti lulus dan sekurang-kurangnya satu dokumen disenaraikan.', 'Quality has to pass and at least one document has to be listed.'],
  PARCEL_DOCUMENTS: ['Tulis dokumen pengiriman yang disertakan.', 'Tulis dokumen penghantaran yang disertakan.', 'Name the shipping documents that go with the parcel.'],
  QUIET_HOURS: ['Pengingat hanya disiapkan antara pukul 09.00 dan 20.00.', 'Peringatan hanya disediakan antara 9.00 pagi dan 8.00 malam.', 'Reminders are prepared only between 9 am and 8 pm.'],
  CAMPAIGN_NOT_STARTED: ['Kampanye ini belum mulai.', 'Kempen ini belum bermula.', 'This campaign has not started yet.'],
  COMPANY_ONLY: ['Angka ini mencakup seluruh perusahaan. Peran Anda dibatasi pada toko tertentu.', 'Angka ini merangkumi seluruh syarikat. Peranan anda dihadkan kepada kedai tertentu.', 'These figures cover the whole company. Your role is limited to certain stores.'],
  CHANNEL: ['Saluran ini tidak dikenal.', 'Saluran ini tidak dikenali.', 'This sales channel is not known.'],
  // Selling
  TAX_REVIEW: ['Aturan pajak untuk barang ini belum disetujui bagian keuangan.', 'Peraturan cukai barang ini belum diluluskan oleh kewangan.', 'Finance has not approved a tax rule for this item.'],
  KIND_NOT_SELLABLE: ['Jenis barang ini tidak dijual.', 'Jenis barang ini tidak dijual.', 'This kind of item is not for sale.'],
  NOT_AVAILABLE: ['Tidak tersedia sekarang.', 'Tidak tersedia sekarang.', 'Not available right now.'],
  DOSSIER_BLOCKED: ['Izin edar barang ini sedang ditangguhkan. Jangan diserahkan.', 'Kelulusan edaran barang ini sedang digantung. Jangan serahkan.', 'The market dossier for this item is suspended. Do not hand it over.'],
  EXCHANGED: ['Barang ini sudah ditukar.', 'Barang ini sudah ditukar.', 'This item was already exchanged.'],
  ASK_STORE: ['Tanyakan ketersediaan ke toko.', 'Tanya kedai tentang ketersediaan.', 'Ask the store about availability.'],
  AMOUNT: ['Jumlah tidak cocok atau tidak sah.', 'Jumlah tidak sepadan atau tidak sah.', 'The amount does not match or is not valid.'],
  PAYMENT_ROUTE: ['Cara bayar ini belum aktif di pasar ini.', 'Cara bayaran ini belum aktif di pasaran ini.', 'This payment method is not active in this market.'],
  PAYMENT_UNRESOLVED: ['Ada pembayaran yang belum pasti. Selesaikan dulu.', 'Ada bayaran yang belum pasti. Selesaikan dahulu.', 'A payment is still unconfirmed. Settle it first.'],
  REFUND_PENDING: ['Pengembalian dana masih berjalan.', 'Bayaran balik masih berjalan.', 'A refund is still in progress.'],
  ORDER_CHANGED: ['Pesanan berubah. Muat ulang.', 'Pesanan berubah. Muat semula.', 'The order changed. Reload.'],
  // Till
  CASH_SHORT: ['Uang tunai di laci tidak cukup.', 'Wang tunai dalam laci tidak mencukupi.', 'There is not enough cash in the drawer.'],
  LANE_LIMIT: ['Paket melebihi batas ukuran atau jumlah jalur kurir ini.', 'Bungkusan melebihi had saiz atau bilangan laluan kurier ini.', 'The parcel is over the size or unit limit of this carrier lane.'],
  // Stock
  BELOW_MINIMUM: ['Jumlah di bawah pembelian minimum.', 'Jumlah di bawah pesanan minimum.', 'The quantity is below the minimum.'],
  SCHEDULE: ['Jumlah pada jadwal tidak sama dengan jumlah yang dipesan.', 'Jumlah dalam jadual tidak sama dengan jumlah yang dipesan.', 'The scheduled units do not add up to the units ordered.'],
  DUPLICATE_LINE: ['Setiap barang hanya boleh ditulis satu kali.', 'Setiap barang hanya boleh ditulis sekali.', 'Each item may be listed only once.'],
  BELOW_RECEIVED: ['Barang yang sudah diterima tidak bisa dikurangi dari pesanan.', 'Barang yang sudah diterima tidak boleh dikurangkan daripada pesanan.', 'Goods already received cannot be taken off the order.'],
  SUPPLIER_CHANGED: ['Pemasok pada pesanan ini tidak bisa diganti. Buat pesanan baru.', 'Pembekal pesanan ini tidak boleh ditukar. Buat pesanan baharu.', 'The supplier of this order cannot be changed. Create a new order.'],
  COMMISSION: ['Isi komisi hanya untuk persentase penjualan.', 'Isi komisen hanya untuk peratusan jualan.', 'Enter a commission for a share of the sale, and only then.'],
  RETURN_WINDOW: ['Batas waktu pengembalian ke pemasok sudah lewat.', 'Tempoh pemulangan kepada pembekal sudah tamat.', 'The time for returning this to the supplier has passed.'],
  ALLOCATED: ['Stok ini sudah dijanjikan untuk pesanan lain.', 'Stok ini sudah diperuntukkan untuk pesanan lain.', 'This stock is promised to another order.'],
  LOT_HELD: ['Lot ini ditahan. Pisahkan dan hubungi bagian keamanan produk.', 'Lot ini ditahan. Asingkan dan hubungi bahagian keselamatan produk.', 'This lot is on hold. Set it aside and tell product safety.'],
  PICK_CHANGED: ['Daftar ambil berubah. Muat ulang.', 'Senarai ambil berubah. Muat semula.', 'The pick list changed. Reload.'],
  PICKUP_CODE: ['Kode ambil salah.', 'Kod ambilan salah.', 'Wrong pickup code.'], 
  NO_DELIVERY: ['Alamat ini di luar jangkauan pengiriman.', 'Alamat ini di luar kawasan penghantaran.', 'We cannot deliver to this address.'],
  // Products and making
  SOURCE_NOT_APPROVED: ['Sumber merek ini belum disetujui.', 'Sumber jenama ini belum diluluskan.', 'This brand source is not approved.'], MARKETPLACE_SOURCE: ['Barang dari marketplace tidak bisa menjadi sumber stok.', 'Barang daripada marketplace tidak boleh menjadi sumber stok.', 'Marketplace goods cannot be a stock source.'],
  MARKET_MISMATCH: ['Data ini milik pasar lain.', 'Data ini milik pasaran lain.', 'This belongs to the other market.'], IMAGERY: ['Belum ada gambar dengan hak pakai yang disetujui.', 'Belum ada gambar dengan hak guna yang diluluskan.', 'No image with approved rights yet.'],
  COMPONENT_KIND: ['Set hanya berisi vial dan kemasan.', 'Set hanya mengandungi vial dan pembungkusan.', 'A set holds vials and packaging only.'], BOOKING: ['Jadwal ini tidak bisa diubah lagi.', 'Janji temu ini tidak boleh diubah lagi.', 'This booking can no longer change.'], PAST: ['Pilih waktu yang akan datang.', 'Pilih masa akan datang.', 'Choose a time in the future.'],
  // What a reviewed record needs before it can move on
  AUTHENTICITY: ['Kemasan harus dinyatakan cocok sebelum disetujui.', 'Pembungkusan mesti dinyatakan sepadan sebelum diluluskan.', 'The packaging has to be marked as matching before approval.'],
  CARRIER_ACCEPTANCE: ['Kurir belum menyatakan menerima barang ini.', 'Kurier belum menyatakan menerima barang ini.', 'The carrier has not confirmed that it accepts these goods.'],
  EVALUATION: ['Uji aroma harus lulus dulu.', 'Ujian wangian mesti lulus dahulu.', 'The scent evaluation has to pass first.'],
  HALAL_EVIDENCE: ['Isi nomor sertifikat halal, atau pilih status lain.', 'Isi nombor sijil halal, atau pilih status lain.', 'Enter the halal certificate number, or choose another status.'],
  INTEGRATION_PATH: ['Cara integrasi resminya belum dipastikan.', 'Cara integrasi rasminya belum disahkan.', 'The official integration route is not confirmed yet.'],
  LABEL_APPROVAL: ['Pelanggan harus menyetujui contoh, dan peringatan harus tetap terlihat.', 'Pelanggan mesti meluluskan contoh, dan amaran mesti kekal kelihatan.', 'The customer has to approve the proof, and the warning has to stay visible.'],
  LABEL_CHARACTERS: ['Pakai huruf, angka, spasi, atau tanda . , & \' - saja, maksimal 24.', 'Guna huruf, angka, ruang atau tanda . , & \' - sahaja, maksimum 24.', 'Use only letters, numbers, spaces or . , & \' -, up to 24.'],
  PACKAGING_REVIEW: ['Kemasan ini belum ditinjau.', 'Pembungkusan ini belum disemak.', 'This carton has not been reviewed.'],
  REFILL_EVIDENCE: ['Perlu izin produsen, uji keamanan, dan minimal satu bukti.', 'Perlu kebenaran pengeluar, ujian keselamatan dan sekurang-kurangnya satu bukti.', 'It needs the manufacturer\'s permission, a safety assessment and at least one piece of evidence.'],
  // Channels
  CONNECTION_DISABLED: ['Koneksi toko ini dimatikan.', 'Sambungan kedai ini dimatikan.', 'This shop connection is switched off.'], CONNECTION_PAUSED: ['Koneksi toko ini dijeda.', 'Sambungan kedai ini dijeda.', 'This shop connection is paused.'], CONTRACT_EVIDENCE: ['Belum ada bukti kontrak API resmi.', 'Belum ada bukti kontrak API rasmi.', 'There is no evidence of the official API contract yet.'], GRANT: ['Penjual belum memberi izin resmi.', 'Penjual belum memberi kebenaran rasmi.', 'The seller has not granted access.'], GRANT_EXPIRED: ['Izin penjual sudah habis. Hubungkan lagi.', 'Kebenaran penjual sudah tamat. Sambung semula.', 'The seller’s grant has expired. Connect again.'], OPERATION_NOT_GRANTED: ['Izin penjual tidak mencakup tindakan ini.', 'Kebenaran penjual tidak meliputi tindakan ini.', 'The seller’s grant does not cover this.'], MODE_ORDER: ['Naikkan mode koneksi satu tahap setiap kali.', 'Naikkan mod sambungan satu peringkat setiap kali.', 'Raise the connection one step at a time.'], SHOP_MISMATCH: ['Toko di kiriman ini bukan toko yang terhubung.', 'Kedai dalam kiriman ini bukan kedai yang disambungkan.', 'This came from a different shop than the one connected.'], UNMAPPED: ['Barang marketplace belum dipasangkan.', 'Barang marketplace belum dipadankan.', 'The marketplace item is not matched yet.'], OVERSELL: ['Stok yang dijual melebihi stok nyata.', 'Stok dijual melebihi stok sebenar.', 'More was sold than is in stock.'], CONSENT: ['Pelanggan belum setuju untuk saluran ini.', 'Pelanggan belum bersetuju untuk saluran ini.', 'The customer has not agreed to this channel.'], CONTACT: ['Isi email atau nomor telepon yang benar.', 'Isi e-mel atau nombor telefon yang betul.', 'Give a valid email or phone number.'], 
  // Money
  OPEN_OBLIGATIONS: ['Masih ada kewajiban terbuka.', 'Masih ada kewajipan terbuka.', 'Some obligations are still open.'], CURRENCY: ['Mata uang tidak cocok dengan pasar.', 'Mata wang tidak sepadan dengan pasaran.', 'The currency does not match the market.'], 
  // System
  ARCHIVE_AWAY: ['Database kedua tidak terhubung.', 'Pangkalan data kedua tidak bersambung.', 'The second database is not connected.'], ARCHIVE_DAMAGED: ['Satu paket catatan lama rusak. Hubungi admin.', 'Satu pakej rekod lama rosak. Hubungi pentadbir.', 'A pack of old records is damaged. Tell the administrator.'], ARCHIVE_CHANGED: ['Catatan berubah saat dipindahkan. Tidak ada yang dihapus.', 'Rekod berubah semasa dipindahkan. Tiada apa yang dipadam.', 'A record changed during the move. Nothing was removed.'],
  TAKEN: ['Pilih yang lain. Nama atau toko ini tidak bisa dipakai.', 'Pilih yang lain. Nama atau kedai ini tidak boleh digunakan.', 'Choose another. This name or shop cannot be used.'], INVARIANT: ['Nilai ini melanggar aturan data.', 'Nilai ini melanggar peraturan data.', 'That value breaks a data rule.'], 
  APPROVAL_CHANGED: ['Isi permintaan berubah. Minta persetujuan lagi.', 'Kandungan permintaan berubah. Minta kelulusan semula.', 'The request changed. Ask for approval again.'], NOT_READY: ['Belum siap. Selesaikan syaratnya dulu.', 'Belum sedia. Selesaikan syaratnya dahulu.', 'Not ready. Finish what it needs first.'], READ_ONLY: ['Sistem sedang hanya baca.', 'Sistem kini baca sahaja.', 'The system is read-only for now.'], TOO_LARGE: ['Terlalu besar. Kirim lebih sedikit.', 'Terlalu besar. Hantar lebih sedikit.', 'Too large. Send less at a time.'], PAUSE_BULK: ['Pekerjaan massal dijeda agar tetap dalam batas gratis.', 'Kerja pukal dijeda supaya kekal dalam had percuma.', 'Bulk work is paused to stay inside the free limits.'], ALREADY_IMPORTED: ['Berkas ini sudah diimpor.', 'Fail ini sudah diimport.', 'This file was already imported.'], SCHEMA: ['Kolom berkas tidak sesuai.', 'Lajur fail tidak sepadan.', 'The file’s columns do not match.'], 
} satisfies Record<string, [string, string, string]>).map(([k, v]) => ['err.' + k, v]))
