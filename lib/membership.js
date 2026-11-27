import { db, schema } from './db.js';

// Mencatat perubahan paket. Kegagalan pencatatan tidak menggagalkan aksi admin.
export async function logMembership(actorId, userId, type, note) {
  try {
    await schema();
    await db()`INSERT INTO membership_events (user_id, actor_id, type, note)
      VALUES (${userId}, ${actorId}, ${type}, ${note})`;
  } catch (e) {
    console.error('Gagal mencatat membership:', e);
  }
}
