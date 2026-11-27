import { db, schema } from './db.js';

// Tipe yang boleh dikirim dari browser. Tipe lain hanya dicatat oleh server setelah aksi berhasil.
export const CLIENT_TYPES = ['split', 'download'];

// Pencatatan best-effort: kegagalan mencatat tidak boleh menggagalkan aksi utama.
export async function logActivity(userId, type, title, detail = {}) {
  try {
    await schema();
    const safe = JSON.stringify(detail).length > 2000 ? {} : detail;
    await db()`INSERT INTO activity_logs (user_id, type, title, detail)
      VALUES (${userId}, ${type}, ${String(title).slice(0, 200)}, ${JSON.stringify(safe)}::jsonb)`;
  } catch (e) {
    console.error('Gagal mencatat aktivitas:', e);
  }
}
