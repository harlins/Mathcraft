import type { LookName } from './models';

export type Speaker = 'nara' | 'runa' | LookName;
export interface Line {
  who: Speaker;
  text: string;
}

export const NAMES: Partial<Record<Speaker, string>> = {
  nara: 'Nara', runa: 'Kak Runa', bosAkar: 'Mbah Akar', bosGeode: 'Ratu Geode', bosTungku: 'Raja Tungku', bosKulkas: 'Jenderal Beku', bosNol: 'Sang Nol',
};

export interface Chapter {
  title: string;
  place: string;
  /** Kata di menu pilih stage. */
  word: string;
  intro: Line[];
  outro: Line[];
}

export const CHAPTERS: Chapter[] = [
  {
    title: 'Kebun Kabut', place: 'Negeri Kotak, jam berapa pun boleh', word: 'KEBUN',
    intro: [
      { who: 'nara', text: 'Kak Runa! Semua angka hilang! Jamku cuma bilang "sekarang".' },
      { who: 'runa', text: 'Gawat. Tadi tukang bakso bilang harganya "ya segitu". Aku bayar "ya segini". Kami berdua menangis.' },
      { who: 'nara', text: 'Siapa pencurinya?' },
      { who: 'runa', text: 'Sang Nol. Dia ngambek, lalu mengubah semua angka jadi soal di kepala monster. Ini papan tulis ajaib. Jawab soalnya, angkanya pulang!' },
      { who: 'nara', text: 'Jadi aku menyelamatkan dunia pakai PR matematika?' },
      { who: 'runa', text: 'Jangan bilang siapa-siapa. Nanti gurumu bangga.' },
    ],
    outro: [
      { who: 'bosAkar', text: 'Ampun! Mbah cuma kesal. Umur Mbah hilang, jadi kue ulang tahunnya tidak datang-datang.' },
      { who: 'nara', text: 'Mbah ini akar apa, sih? Kok badannya kotak?' },
      { who: 'bosAkar', text: 'Akar kuadrat, Nak.' },
      { who: 'runa', text: 'Nanti kalau sudah besar kamu ketawa. Ayo, jejak Sang Nol masuk ke gua.' },
    ],
  },
  {
    title: 'Gua Kristal', place: 'Lantai bawah, liftnya rusak', word: 'GUA',
    intro: [
      { who: 'nara', text: 'Halooo!' },
      { who: 'runa', text: 'Jangan teriak. Gema di sini suka menjawab, dan jawabannya sering salah.' },
      { who: 'nara', text: 'Dua tambah dua?' },
      { who: 'runa', text: '...Katanya "nanti saya cek dulu". Persis kantor kelurahan.' },
    ],
    outro: [
      { who: 'bosGeode', text: 'Aku ini kristal seratus karat! Tapi sejak angkanya hilang, orang cuma bilang aku... karatan.' },
      { who: 'nara', text: 'Ini angkanya kukembalikan, Ratu. Seratus karat lagi!' },
      { who: 'bosGeode', text: 'Anak baik. Sang Nol lari ke Kawah Bara. Pakai sandal, lantainya lava.' },
      { who: 'nara', text: 'Aku sudah latihan main itu di sofa seumur hidupku.' },
    ],
  },
  {
    title: 'Kawah Bara', place: 'Dapur Raja, ventilasi kurang', word: 'KAWAH',
    intro: [
      { who: 'runa', text: 'Di sini Raja Tungku memasak. Tanpa angka, semua resepnya jadi "secukupnya".' },
      { who: 'nara', text: 'Ibuku juga begitu, dan masakannya enak.' },
      { who: 'runa', text: 'Ibumu tidak memasukkan garam secukupnya satu gerobak.' },
      { who: 'nara', text: 'Kak, ada ceret jalan sendiri. Dia kelihatan mendidih.' },
      { who: 'runa', text: 'Belum minum kopi. Aku paham perasaannya.' },
    ],
    outro: [
      { who: 'bosTungku', text: 'Dua sendok! Ternyata DUA SENDOK! Tiga hari ini aku pakai dua sekop!' },
      { who: 'nara', text: 'Pantas monsternya haus semua.' },
      { who: 'bosTungku', text: 'Sang Nol kabur lewat pintu itu. Awas, di baliknya dingin sekali.' },
      { who: 'runa', text: 'Dari kompor langsung ke kulkas. Kata ibuku, ini cara cepat masuk angin.' },
    ],
  },
  {
    title: 'Kutub Kulkas', place: 'Rak kedua, di belakang acar', word: 'KULKAS',
    intro: [
      { who: 'nara', text: 'Kita di dalam kulkas raksasa? Wah, ada kaleng biskuit!' },
      { who: 'runa', text: 'Jangan berharap. Isinya benang jahit. Selalu benang jahit.' },
      { who: 'nara', text: 'Kalau kotak es krim itu?' },
      { who: 'runa', text: 'Ikan beku. Nara, hari ini kamu belajar dua hal: berhitung, dan dikecewakan.' },
      { who: 'nara', text: 'Kak... kotak bekalnya barusan melirik aku.' },
    ],
    outro: [
      { who: 'bosKulkas', text: 'Lapor! Tanggal kedaluwarsa hilang semua! Rendang di pojok itu sudah menuntut hak pilih!' },
      { who: 'nara', text: 'Ini tanggalnya, Jenderal. Rendangnya... lebih tua dari aku.' },
      { who: 'bosKulkas', text: 'Pantas dia memanggilku "Dik". Naiklah tangga awan ke Pulau Langit. Anak tangganya seribu.' },
      { who: 'runa', text: 'Seribu? Tolong angkanya disembunyikan lagi. Aku lebih suka waktu tidak tahu.' },
    ],
  },
  {
    title: 'Pulau Langit', place: 'Kantor Pusat Angka', word: 'LANGIT',
    intro: [
      { who: 'nara', text: 'Kenapa jam-jam di sini lari semua?' },
      { who: 'runa', text: 'Telat rapat. Rapatnya membahas kenapa semua orang telat rapat.' },
      { who: 'nara', text: 'Itu kan bisa lewat pesan saja.' },
      { who: 'runa', text: 'Nara, kamu baru delapan tahun dan sudah lebih bijak dari seluruh kantor.' },
    ],
    outro: [
      { who: 'bosNol', text: 'Huaaa! Semua angka punya nilai. Aku? Nol! Diajak menjumlah pun tidak ada bedanya!' },
      { who: 'nara', text: 'Coba berdiri di belakang angka satu.' },
      { who: 'bosNol', text: '...Sepuluh? Geser lagi. SERATUS? Aku... aku sehebat ini?' },
      { who: 'runa', text: 'Hebat sekali. Tapi tolong jangan berdiri di belakang angka tagihan listrikku.' },
    ],
  },
];

export const ENDING: Line[] = [
  { who: 'runa', text: 'Semua angka sudah pulang. Jam berdetak, kue Mbah Akar datang, lilinnya tiga ratus dua belas.' },
  { who: 'nara', text: 'Terus monster-monsternya kenapa tidur semua?' },
  { who: 'runa', text: 'Tadi mereka menghitung domba. Akhirnya bisa.' },
  { who: 'nara', text: 'Kak, sekarang aku boleh main?' },
  { who: 'runa', text: 'Boleh, lima menit lagi. Dan sekarang, lima menit itu benar-benar lima menit.' },
  { who: 'nara', text: '...Aku kangen Sang Nol.' },
];

export const BOSS_QUOTES: Record<string, string> = {
  bosAkar: 'Umurku berapa? Jawab! Mbah juga penasaran!',
  bosGeode: 'Fotoku harus dari kiri. Itu sisi mahalku!',
  bosTungku: 'Kamu kelihatan kurang garam. SECUKUPNYA!',
  bosKulkas: 'Tutup pintunya! Listrik mahal!',
  bosNol: 'Rapat dimulai! Agendanya: kamu kalah!',
};
