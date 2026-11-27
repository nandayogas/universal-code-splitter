// Katalog fitur dan aturan akses FREE/PRO. Fungsi murni: tidak menyentuh database.
// Satu-satunya sumber kebenaran: halaman Upgrade, endpoint /api/membership, dan gate backend memakai file ini.

// status: 'available' = sudah berfungsi di aplikasi ini; 'coming_soon' = belum dibuat.
// plan: paket minimum yang boleh memakainya.
export const FEATURES = [
  { id: 'basic_splitter', name: 'Basic Code Splitter', plan: 'FREE', status: 'available' },
  { id: 'basic_editor', name: 'Editor dan pratinjau dasar', plan: 'FREE', status: 'available' },
  { id: 'zip_export', name: 'Ekspor dan impor ZIP', plan: 'FREE', status: 'available' },
  { id: 'project_storage', name: 'Penyimpanan proyek', plan: 'FREE', status: 'available' },
  { id: 'github_push', name: 'GitHub: hubungkan dan push', plan: 'FREE', status: 'available' },
  { id: 'advanced_splitter', name: 'Advanced Code Splitter', plan: 'PRO', status: 'coming_soon' },
  { id: 'app_builder', name: 'App Builder', plan: 'PRO', status: 'coming_soon' },
  { id: 'workspace_designer', name: 'Custom Workspace Designer', plan: 'PRO', status: 'coming_soon' },
  { id: 'code_dna', name: 'CODE DNA', plan: 'PRO', status: 'coming_soon' },
  { id: 'project_explorer', name: 'Interactive Project Explorer', plan: 'PRO', status: 'coming_soon' },
  { id: 'web_crawler', name: 'Web Crawler Studio', plan: 'PRO', status: 'coming_soon' },
  { id: 'dev_tools', name: 'Advanced Developer Tools', plan: 'PRO', status: 'coming_soon' },
  { id: 'github_advanced', name: 'GitHub Advanced (pull, sync)', plan: 'PRO', status: 'coming_soon' },
  { id: 'advanced_export', name: 'Advanced Export', plan: 'PRO', status: 'coming_soon' },
  { id: 'cloud_backup', name: 'Cloud Backup dan Sync', plan: 'PRO', status: 'coming_soon' },
];

const BY_ID = new Map(FEATURES.map((f) => [f.id, f]));

export function getFeature(id) {
  return BY_ID.get(id) ?? null;
}

// Memutuskan apakah paket boleh memakai fitur. Mengembalikan alasan yang jelas agar bisa dikirim ke UI.
// code: 'OK' | 'UNKNOWN_FEATURE' | 'PRO_REQUIRED' | 'COMING_SOON'
export function checkFeature(plan, featureId) {
  const f = getFeature(featureId);
  if (!f) return { allowed: false, code: 'UNKNOWN_FEATURE', message: 'Fitur tidak dikenal.' };
  if (f.plan === 'PRO' && plan !== 'PRO') {
    return { allowed: false, code: 'PRO_REQUIRED', message: `${f.name} hanya untuk paket PRO.`, feature: f };
  }
  if (f.status !== 'available') {
    return { allowed: false, code: 'COMING_SOON', message: `${f.name} belum tersedia (segera hadir).`, feature: f };
  }
  return { allowed: true, code: 'OK', message: '', feature: f };
}

// Sisa hari paket PRO (dibulatkan ke atas). null jika tidak berlaku: bukan PRO, atau PRO tanpa tanggal berakhir.
export function daysLeft(plan, expiresAt, now = new Date()) {
  if (plan !== 'PRO' || !expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

// Pemakaian terhadap batas. percent dibatasi 0..100 untuk bilah progres.
export function usageOf(used, limit) {
  const u = Math.max(0, Number(used) || 0);
  const l = Math.max(1, Number(limit) || 1);
  return { used: u, limit: l, percent: Math.min(100, Math.round((u / l) * 100)), full: u >= l };
}
