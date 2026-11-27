// Aturan membership FREE dan PRO. Fungsi murni: tidak menyentuh database.
export const PLAN_LIMITS = { FREE: 3, PRO: 200 };
export const DEFAULT_PRO_DAYS = 30;

// Paket efektif: PRO hanya berlaku jika belum melewati tanggal berakhir.
// PRO tanpa tanggal berakhir berlaku sampai dicabut admin.
export function effectivePlan(plan, expiresAt, now = new Date()) {
  if (plan !== 'PRO') return 'FREE';
  if (!expiresAt) return 'PRO';
  return new Date(expiresAt) > now ? 'PRO' : 'FREE';
}

export function projectLimit(plan) {
  return PLAN_LIMITS[plan] ?? PLAN_LIMITS.FREE;
}

// Daftar admin dari ADMIN_EMAILS (dipisah koma). Perbandingan tidak peka huruf besar.
export function isAdminEmail(email, env = process.env) {
  if (!email) return false;
  const list = String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(String(email).toLowerCase());
}

// Masa aktif dalam hari: bilangan bulat 1 sampai 365. Mengembalikan null jika tidak valid.
export function parseDays(value) {
  const n = value === undefined || value === null || value === '' ? DEFAULT_PRO_DAYS : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : null;
}
