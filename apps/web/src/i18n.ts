import { signal } from '@preact/signals';

const id = {
  createRoom: 'Buat ruangan',
  codeLabel: 'Kode ruangan',
  join: 'Masuk',
  room: 'Ruangan',
  roll: 'Lempar dadu',
  nameLabel: 'Nama panggilan',
  addBot: 'Tambah bot',
  start: 'Mulai main',
  ready: 'Siap',
  connecting: 'Menyambung…',
  badCode: 'Kode terdiri dari 5 huruf atau angka. Periksa lagi.',
  notFound: 'Ruangan tidak ditemukan. Periksa kodenya atau buat ruangan baru.',
  lost: 'Sambungan terputus. Masuk lagi dengan kode yang sama.',
  badName: 'Nama harus 2 sampai 16 huruf atau angka.',
  roomFull: 'Ruangan ini sudah penuh. Minta kode lain atau buat ruangan baru.',
  matchStarted: 'Permainan di ruangan ini sudah dimulai. Tunggu sampai selesai atau buat ruangan baru.',
  replaced: 'Kamu masuk dari tab atau perangkat lain. Lanjutkan di sana.',
  removed: 'Kamu sudah keluar dari ruangan ini.',
  createFailed: 'Ruangan belum bisa dibuat. Coba lagi sebentar.',
  loadingBoard: 'Menata papan',
  loadingBuildings: 'Membangun warung',
  loadingTokens: 'Menyiapkan bidak',
  loadingSurroundings: 'Menyeduh kopi',
  missing: 'Sebagian gambar belum termuat, jadi ada bentuk sementara. Periksa sambungan internet, lalu coba lagi.',
  failed: 'Papan 3D belum bisa dimuat. Periksa sambungan internet, lalu coba lagi.',
  retry: 'Coba lagi',
  noWebglTitle: 'Papan 3D tidak bisa tampil',
  noWebglHelp: 'Juragan perlu WebGL 2. Perbarui browser ini, nyalakan akselerasi perangkat keras di pengaturannya, atau buka lewat Chrome, Edge, Firefox, atau Safari versi baru.',
};

export type TextKey = keyof typeof id;

const en: Record<TextKey, string> = {
  createRoom: 'Create room',
  codeLabel: 'Room code',
  join: 'Join',
  room: 'Room',
  roll: 'Roll dice',
  nameLabel: 'Nickname',
  addBot: 'Add a bot',
  start: 'Start the match',
  ready: 'Ready',
  connecting: 'Connecting…',
  badCode: 'A code has 5 letters or digits. Check it again.',
  notFound: 'Room not found. Check the code or create a new room.',
  lost: 'Connection lost. Join again with the same code.',
  badName: 'A nickname has 2 to 16 letters or digits.',
  roomFull: 'This room is full. Ask for another code or create a new room.',
  matchStarted: 'The match in this room has started. Wait until it ends or create a new room.',
  replaced: 'You joined from another tab or device. Continue there.',
  removed: 'You left this room.',
  createFailed: 'The room could not be created. Try again in a moment.',
  loadingBoard: 'Setting out the board',
  loadingBuildings: 'Building the warung',
  loadingTokens: 'Getting the tokens ready',
  loadingSurroundings: 'Brewing coffee',
  missing: 'Some pictures did not load, so there are plain shapes in their place. Check the internet connection, then try again.',
  failed: 'The 3D board could not be loaded. Check the internet connection, then try again.',
  retry: 'Try again',
  noWebglTitle: 'The 3D board cannot be shown',
  noWebglHelp: 'Juragan needs WebGL 2. Update this browser, turn on hardware acceleration in its settings, or use a recent Chrome, Edge, Firefox or Safari.',
};

const dictionary = { id, en };

/** Switched from Settings in phase 06. */
export const language = signal<keyof typeof dictionary>('id');

export const t = (key: TextKey): string => dictionary[language.value][key];
