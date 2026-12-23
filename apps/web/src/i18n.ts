import { signal } from '@preact/signals';

const id = {
  createRoom: 'Buat ruangan',
  codeLabel: 'Kode ruangan',
  join: 'Masuk',
  room: 'Ruangan',
  roll: 'Lempar dadu',
  noRoll: 'Belum ada lemparan di ruangan ini.',
  rollNumber: 'Lemparan ke-',
  connecting: 'Menyambung…',
  badCode: 'Kode terdiri dari 5 huruf atau angka. Periksa lagi.',
  notFound: 'Ruangan tidak ditemukan. Periksa kodenya atau buat ruangan baru.',
  lost: 'Sambungan terputus. Masuk lagi dengan kode yang sama.',
  createFailed: 'Ruangan belum bisa dibuat. Coba lagi sebentar.',
};

export type TextKey = keyof typeof id;

const en: Record<TextKey, string> = {
  createRoom: 'Create room',
  codeLabel: 'Room code',
  join: 'Join',
  room: 'Room',
  roll: 'Roll dice',
  noRoll: 'No rolls in this room yet.',
  rollNumber: 'Roll number ',
  connecting: 'Connecting…',
  badCode: 'A code has 5 letters or digits. Check it again.',
  notFound: 'Room not found. Check the code or create a new room.',
  lost: 'Connection lost. Join again with the same code.',
  createFailed: 'The room could not be created. Try again in a moment.',
};

const dictionary = { id, en };

/** Switched from Settings in phase 06. */
export const language = signal<keyof typeof dictionary>('id');

export const t = (key: TextKey): string => dictionary[language.value][key];
