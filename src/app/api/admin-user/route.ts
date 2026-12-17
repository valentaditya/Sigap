import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { hashPassword } from "@/lib/password";
import { bumpSessionVersion, requireFreshRole, toPublicUser } from "@/lib/authz";
import { ROLE_IDS, WILAYAH_IDS, cleanStr, isOneOf } from "@/lib/validation";

// Otorisasi: endpoint ini memakai Service Role (bypass RLS) untuk CRUD tabel
// `users`. WAJIB sesi admin yang diverifikasi ke DB (role, aktif,
// session_version) — bukan role dari browser/localStorage/body.
// proxy.ts juga menolak non-admin di depan sebagai lapis pertama.

// POST /api/admin-user — Tambah user baru
export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin"]);
  if (!gate.ok) return gate.response;
  try {
    const body = await req.json();
    const nama = cleanStr(body.nama, 120);
    const email = cleanStr(body.email, 200)?.toLowerCase() ?? null;
    const role = body.role;

    if (!nama || !email || !isOneOf(ROLE_IDS, role)) {
      return NextResponse.json({ error: "nama, email, dan role (valid) wajib diisi" }, { status: 400 });
    }
    if (body.wilayah && !isOneOf(WILAYAH_IDS, body.wilayah)) {
      return NextResponse.json({ error: "wilayah tidak valid" }, { status: 400 });
    }

    // Password awal = nama lowercase tanpa spasi (perilaku lama dipertahankan),
    // tetapi kini DISIMPAN SEBAGAI HASH.
    const defaultPassword = nama.toLowerCase().replace(/\s+/g, "");
    const hashed = await hashPassword(defaultPassword);

    const { data, error } = await getSupabaseAdmin()
      .from("users")
      .insert({
        nama,
        email,
        role,
        wilayah: body.wilayah || null,
        telepon: cleanStr(body.telepon, 40),
        alamat: cleanStr(body.alamat, 300),
        aktif: body.aktif !== undefined ? Boolean(body.aktif) : true,
        sandi: hashed,
      })
      .select("*")
      .single();

    if (error || !data) {
      const msg = error?.code === "23505" ? "Email sudah terdaftar." : "Gagal menyimpan user.";
      return NextResponse.json({ error: msg }, { status: error?.code === "23505" ? 409 : 500 });
    }

    return NextResponse.json({ success: true, data: toPublicUser(data) });
  } catch {
    return NextResponse.json({ error: "Gagal memproses permintaan." }, { status: 500 });
  }
}

// PATCH /api/admin-user — Update data user
export async function PATCH(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin"]);
  if (!gate.ok) return gate.response;
  try {
    const body = await req.json();
    const id = cleanStr(body.id, 64);
    if (!id) {
      return NextResponse.json({ error: "id wajib diisi" }, { status: 400 });
    }

    const payload: Record<string, unknown> = {};
    if (body.nama !== undefined) payload.nama = cleanStr(body.nama, 120);
    if (body.email !== undefined) payload.email = cleanStr(body.email, 200)?.toLowerCase() ?? null;
    if (body.role !== undefined) {
      if (!isOneOf(ROLE_IDS, body.role)) return NextResponse.json({ error: "role tidak valid" }, { status: 400 });
      payload.role = body.role;
    }
    if (body.wilayah !== undefined) {
      if (body.wilayah && !isOneOf(WILAYAH_IDS, body.wilayah)) {
        return NextResponse.json({ error: "wilayah tidak valid" }, { status: 400 });
      }
      payload.wilayah = body.wilayah || null;
    }
    if (body.telepon !== undefined) payload.telepon = cleanStr(body.telepon, 40);
    if (body.alamat !== undefined) payload.alamat = cleanStr(body.alamat, 300);
    if (body.aktif !== undefined) payload.aktif = Boolean(body.aktif);
    if (body.foto !== undefined) payload.foto = cleanStr(body.foto, 3_000_000);
    if (body.sandi !== undefined) {
      const s = String(body.sandi || "");
      if (s.length < 6) return NextResponse.json({ error: "Password minimal 6 karakter" }, { status: 400 });
      payload.sandi = await hashPassword(s);
    }

    if (Object.keys(payload).length === 0) {
      return NextResponse.json({ error: "Tidak ada data yang diupdate" }, { status: 400 });
    }

    // Cegah admin mengunci diri sendiri.
    if (id === gate.user.id && (payload.aktif === false || (payload.role && payload.role !== "admin"))) {
      return NextResponse.json(
        { error: "Admin tidak dapat menonaktifkan atau menurunkan perannya sendiri." },
        { status: 400 }
      );
    }

    const { error } = await getSupabaseAdmin().from("users").update(payload).eq("id", id);
    if (error) {
      return NextResponse.json({ error: "Gagal memperbarui user." }, { status: 500 });
    }

    // Perubahan hak akses / password → batalkan semua sesi lama user tsb.
    if ("role" in payload || "aktif" in payload || "sandi" in payload || "wilayah" in payload) {
      await bumpSessionVersion(id);
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Gagal memproses permintaan." }, { status: 500 });
  }
}

// DELETE /api/admin-user — Hapus user
export async function DELETE(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin"]);
  if (!gate.ok) return gate.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = cleanStr(searchParams.get("id"), 64);

    if (!id) {
      return NextResponse.json({ error: "id wajib diisi" }, { status: 400 });
    }
    if (id === gate.user.id) {
      return NextResponse.json({ error: "Admin tidak dapat menghapus akunnya sendiri." }, { status: 400 });
    }

    const { error } = await getSupabaseAdmin().from("users").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: "Gagal menghapus user." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Gagal memproses permintaan." }, { status: 500 });
  }
}
