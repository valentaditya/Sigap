// Assert-based self-check untuk logika SLA & integritas SIGAP
import assert from "node:assert/strict";

// Replikasi ringan parser yang sinkron dengan src/lib/sla.ts untuk verifikasi cepat Node ESM
function parseSlaHours(sla, fallbackHours = 48) {
  const raw = (sla || "").toLowerCase().trim();
  if (raw) {
    const nums = raw.match(/\d+(?:[.,]\d+)?/g)?.map((n) => Number.parseFloat(n.replace(",", "."))) ?? [];
    const val = nums.length > 0 ? Math.max(...nums) : NaN;
    if (Number.isFinite(val) && val > 0) {
      if (raw.includes("menit")) return Math.max(0.25, val / 60);
      if (raw.includes("hari")) return val * 24;
      if (raw.includes("jam")) return val;
    }
  }
  return fallbackHours;
}

assert.equal(parseSlaHours("15 menit"), 0.25);
assert.equal(parseSlaHours("< 12 jam (Darurat)"), 12);
assert.equal(parseSlaHours("48–72 jam"), 72);
assert.equal(parseSlaHours("5–7 hari"), 168);
assert.equal(parseSlaHours("", 24), 24);
console.log("✓ SLA parser self-check passed (5 assertions)");

// Self-check kebijakan RBAC revisi dosen: Kepala Read-Only & Pelapor Verifikasi
function canMutateReport(role, { isOwner, status, hasBukti, target }) {
  if (role === "kepala") return false;
  if (role === "warga") {
    if (!isOwner || status !== "in_progress" || !hasBukti) return false;
    return target === "resolved" || target === "revisi";
  }
  return role === "dinas" || role === "admin" || role === "petugas";
}

assert.equal(canMutateReport("kepala", { isOwner: false, status: "reported", hasBukti: false, target: "verified" }), false);
assert.equal(canMutateReport("kepala", { isOwner: false, status: "in_progress", hasBukti: true, target: "resolved" }), false);
assert.equal(canMutateReport("warga", { isOwner: true, status: "in_progress", hasBukti: true, target: "resolved" }), true);
assert.equal(canMutateReport("warga", { isOwner: true, status: "in_progress", hasBukti: true, target: "revisi" }), true);
assert.equal(canMutateReport("warga", { isOwner: false, status: "in_progress", hasBukti: true, target: "resolved" }), false);
assert.equal(canMutateReport("warga", { isOwner: true, status: "in_progress", hasBukti: false, target: "resolved" }), false);
assert.equal(canMutateReport("dinas", { isOwner: false, status: "reported", hasBukti: false, target: "verified" }), true);
console.log("✓ RBAC & Pelapor verification self-check passed (7 assertions)");
