// Wording for product, stock and store operations. Local reviewers must confirm it before launch.
export type Lang = 'id' | 'ms' | 'en'
type Entry = readonly [id: string, ms: string, en: string]

const entries = {
  'nav.fragrances': ['Parfum', 'Minyak wangi', 'Fragrances'],
  'nav.studio': ['Pengembangan produk', 'Pembangunan produk', 'Product development'],
  'nav.partners': ['Merek mitra', 'Jenama rakan niaga', 'Partner brands'],
  'nav.marketFiles': ['Berkas pasar', 'Fail pasaran', 'Market files'],
  'nav.lots': ['Lot stok', 'Lot stok', 'Stock lots'],
  'nav.kits': ['Set sampel', 'Set sampel', 'Discovery sets'],
  'nav.priceBooks': ['Daftar harga', 'Senarai harga', 'Price books'],
  'nav.orders': ['Pesanan', 'Pesanan', 'Orders'],
  'nav.till': ['Kasir', 'Kaunter bayaran', 'Till'],
  'nav.tenders': ['Pembayaran', 'Bayaran', 'Payments'],
  'nav.parcels': ['Paket', 'Bungkusan', 'Parcels'],
  'nav.cases': ['Retur dan keluhan', 'Pemulangan dan aduan', 'Returns and complaints'],
  'nav.visits': ['Kunjungan butik', 'Lawatan butik', 'Boutique visits'],

  'stock.received': ['Diterima', 'Diterima', 'Received'],
  'stock.released': ['Siap dijual', 'Sedia dijual', 'Released for sale'],
  'stock.reserved': ['Dipesan', 'Ditempah', 'Reserved'],
  'stock.transit': ['Dalam perjalanan', 'Dalam transit', 'In transit'],
  'stock.quarantine': ['Dikarantina', 'Dikuarantin', 'Quarantined'],
  'stock.damaged': ['Rusak', 'Rosak', 'Damaged'],
  'stock.tester': ['Tester', 'Penguji', 'Tester'],
  'stock.consumed': ['Terpakai', 'Telah digunakan', 'Used'],
  'stock.recalled': ['Ditarik', 'Ditarik balik', 'Recalled'],
  'stock.hold': ['Stok ditahan', 'Stok ditahan', 'Stock on hold'],
  'stock.unknown': ['Stok belum dapat dikonfirmasi', 'Stok belum dapat disahkan', 'Stock is unconfirmed'],

  'scan.label': ['Pindai atau ketik kode', 'Imbas atau taip kod', 'Scan or type a code'],
  'scan.EMPTY': ['Masukkan kode.', 'Masukkan kod.', 'Enter a code.'],
  'scan.CHARACTERS': ['Kode berisi karakter yang tidak dikenal. Pindai lagi.', 'Kod mengandungi aksara yang tidak dikenali. Imbas semula.', 'The code has characters we don’t recognise. Scan again.'],
  'scan.LENGTH': ['Kode terlalu panjang. Pindai lagi.', 'Kod terlalu panjang. Imbas semula.', 'The code is too long. Scan again.'],
  'scan.CHECK_DIGIT': ['Barcode tidak terbaca dengan benar. Pindai lagi.', 'Kod bar tidak dibaca dengan betul. Imbas semula.', 'The barcode didn’t read correctly. Scan again.'],

  'amount.EMPTY': ['Masukkan jumlah.', 'Masukkan amaun.', 'Enter an amount.'],
  'amount.FORMAT.IDR': ['Tulis dalam rupiah penuh, misalnya 389.000.', 'Tulis dalam rupiah penuh, contohnya 389.000.', 'Use whole rupiah, for example 389.000.'],
  'amount.FORMAT.MYR': ['Tulis dalam ringgit, misalnya 119.00.', 'Tulis dalam ringgit, contohnya 119.00.', 'Use ringgit and sen, for example 119.00.'],
  'amount.RANGE': ['Jumlah terlalu besar.', 'Amaun terlalu besar.', 'The amount is too large.'],

  'till.open': ['Buka shift', 'Buka syif', 'Open shift'],
  'till.close': ['Tutup shift', 'Tutup syif', 'Close shift'],
  'till.float': ['Uang kas awal', 'Wang apungan', 'Opening float'],
  'till.count': ['Hitung uang tunai', 'Kira wang tunai', 'Count cash'],
  'till.variance': ['Selisih kas', 'Perbezaan tunai', 'Cash difference'],
  'till.varianceReview': ['Selisih ini perlu diperiksa supervisor.', 'Perbezaan ini perlu disemak penyelia.', 'A supervisor needs to review this difference.'],
  'till.suspend': ['Simpan sementara', 'Simpan sementara', 'Hold basket'],
  'till.testerScan': ['Ini tester dan tidak dapat dijual.', 'Ini penguji dan tidak boleh dijual.', 'This is a tester and can’t be sold.'],

  'payment.review': ['Pembayaran sedang diperiksa', 'Bayaran sedang disemak', 'Payment under review'],
  'payment.screenshot': ['Tangkapan layar bukan bukti pembayaran. Periksa di akun penyedia.', 'Tangkapan skrin bukan bukti bayaran. Semak dalam akaun penyedia.', 'A screenshot isn’t proof of payment. Check the provider account.'],
  'payment.refundPending': ['Pengembalian dana menunggu konfirmasi penyedia', 'Bayaran balik menunggu pengesahan penyedia', 'Refund waiting for provider confirmation'],

  'parcel.labelled': ['Label dibuat, belum dikirim', 'Label dibuat, belum dihantar', 'Label created, not sent yet'],
  'parcel.accepted': ['Diterima kurir', 'Diterima kurier', 'Accepted by carrier'],
  'parcel.noLane': ['Tidak ada layanan kirim yang disetujui untuk rute ini.', 'Tiada perkhidmatan penghantaran yang diluluskan untuk laluan ini.', 'No approved delivery service covers this route.'],
  'parcel.collect': ['Ambil di toko', 'Ambil di kedai', 'Collect in store'],

  'action.save': ['Simpan', 'Simpan', 'Save'],
  'action.cancel': ['Batal', 'Batal', 'Cancel'],
  'action.retry': ['Coba lagi', 'Cuba lagi', 'Try again'],
  'action.approve': ['Setujui', 'Luluskan', 'Approve'],
  'action.reject': ['Tolak', 'Tolak', 'Reject'],
  'field.reason': ['Alasan', 'Sebab', 'Reason'],
  'field.quantity': ['Jumlah unit', 'Bilangan unit', 'Units'],
} as const satisfies Record<string, Entry>

export type CopyKey = keyof typeof entries
export const copyKeys = Object.keys(entries) as CopyKey[]
const column = {id: 0, ms: 1, en: 2} as const
export const copy = (key: CopyKey, lang: Lang): string => entries[key][column[lang]]
