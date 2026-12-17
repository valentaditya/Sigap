// Escape teks sebelum disisipkan ke string HTML (popup Leaflet, innerHTML).
// Judul, alamat, nama pelapor, dsb. adalah input bebas (termasuk dari tamu):
// tanpa escape, laporan berjudul `<img src=x onerror=...>` akan menjalankan
// skrip di browser setiap orang yang membuka peta (stored XSS).
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** URL gambar yang aman untuk atribut src: hanya https:, blob:, atau data:image/. */
export function urlGambarAman(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (/^https:\/\//i.test(s) || /^blob:/i.test(s) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return esc(s);
  return null;
}
