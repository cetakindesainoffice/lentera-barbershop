"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  ArrowLeft,
  Upload,
  Save,
  Plus,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  CalendarOff,
  Scissors,
  Users,
  Wallet,
  BarChart3,
  ClipboardList,
  User,
} from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);

export default function AdminPage() {
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [barbers, setBarbers] = useState<any[]>([]);
  const [closures, setClosures] = useState<any[]>([]);

  const [uploadingQris, setUploadingQris] = useState(false);
  const [uploadingBarberId, setUploadingBarberId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Form Layanan Baru
  const [newSrvName, setNewSrvName] = useState("");
  const [newSrvPrice, setNewSrvPrice] = useState("");
  const [newSrvDuration, setNewSrvDuration] = useState("60");

  // Form Tanggal Tutup Baru
  const [closureDate, setClosureDate] = useState("");
  const [closureReason, setClosureReason] = useState("");

  useEffect(() => {
    async function init() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setSessionUser(session.user);
        const { data: prof } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", session.user.id)
          .maybeSingle();
        setProfile(prof);
      }
      setAuthLoading(false);
    }
    init();
  }, []);

  const loadAdminData = async () => {
    const [accRes, srvRes, brbRes, clsRes] = await Promise.all([
      supabase.from("payment_accounts").select("*").order("payment_type"),
      supabase.from("services").select("*").order("price", { ascending: false }),
      supabase.from("barbers").select("*").order("name"),
      supabase.from("shop_closures").select("*").order("closed_date", { ascending: true }),
    ]);

    if (accRes.data) setPaymentAccounts(accRes.data);
    if (srvRes.data) setServices(srvRes.data);
    if (brbRes.data) setBarbers(brbRes.data);
    if (clsRes.data) setClosures(clsRes.data);
  };

  useEffect(() => {
    if (sessionUser && profile?.role === "admin") {
      loadAdminData();
    }
  }, [sessionUser, profile]);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  // Unggah Gambar QRIS ke bucket public-assets
  const handleQrisUpload = async (acc: any, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !sessionUser) return;

    setUploadingQris(true);
    const ext = file.name.split(".").pop();
    const path = `qris-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from("public-assets")
      .upload(path, file, { upsert: true });

    if (upErr) {
      alert("Gagal mengunggah QRIS: " + upErr.message);
      setUploadingQris(false);
      return;
    }

    const { data: pubUrl } = supabase.storage.from("public-assets").getPublicUrl(path);

    const { error: rpcErr } = await supabase.rpc("update_payment_account_audited", {
      p_account_id: acc.id,
      p_account_name: acc.account_name,
      p_account_number: acc.account_number,
      p_qris_image_url: pubUrl.publicUrl,
      p_actor_id: sessionUser.id,
    });

    setUploadingQris(false);
    if (rpcErr) {
      alert("Gagal menyimpan URL QRIS: " + rpcErr.message);
    } else {
      notify("Gambar QRIS berhasil diperbarui & dicatat ke audit log.");
      loadAdminData();
    }
  };

  // Simpan perubahan rekening
  const handleSaveAccount = async (acc: any) => {
    if (!sessionUser) return;
    const { error } = await supabase.rpc("update_payment_account_audited", {
      p_account_id: acc.id,
      p_account_name: acc.account_name,
      p_account_number: acc.account_number,
      p_qris_image_url: acc.qris_image_url,
      p_actor_id: sessionUser.id,
    });

    if (error) {
      alert("Gagal menyimpan rekening: " + error.message);
    } else {
      notify("Pengaturan rekening pembayaran tersimpan.");
      loadAdminData();
    }
  };

  // Tambah layanan baru
  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSrvName.trim() || !newSrvPrice) return;

    const { error } = await supabase.from("services").insert({
      name: newSrvName.trim(),
      price: Number(newSrvPrice),
      duration_minutes: Number(newSrvDuration),
      is_active: true,
    });

    if (error) {
      alert("Gagal menambah layanan: " + error.message);
    } else {
      setNewSrvName("");
      setNewSrvPrice("");
      setNewSrvDuration("60");
      notify("Layanan baru berhasil ditambahkan.");
      loadAdminData();
    }
  };

  // Update harga atau status layanan
  const handleUpdateService = async (srv: any) => {
    const { error } = await supabase
      .from("services")
      .update({ price: Number(srv.price), is_active: srv.is_active })
      .eq("id", srv.id);

    if (error) {
      alert("Gagal memperbarui layanan: " + error.message);
    } else {
      notify(`Layanan "${srv.name}" diperbarui.`);
      loadAdminData();
    }
  };

  // Unggah Foto Barber ke bucket public-assets
  const handleBarberPhotoUpload = async (idx: number, brb: any, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingBarberId(brb.id);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `barbers/${brb.id}-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from("public-assets")
      .upload(path, file, { upsert: true });

    setUploadingBarberId(null);
    if (upErr) {
      alert("Gagal mengunggah foto barber: " + upErr.message);
      return;
    }

    const { data: pubUrl } = supabase.storage.from("public-assets").getPublicUrl(path);
    const copy = [...barbers];
    copy[idx] = { ...brb, photo_url: pubUrl.publicUrl };
    setBarbers(copy);
    notify("Foto barber terunggah. Klik 'Simpan' untuk menyimpan perubahan profil.");
  };

  // Update profil barber (foto, nama, umur, gender, pengalaman tahun)
  const handleUpdateBarberProfile = async (brb: any) => {
    const parsedAge = brb.age === "" || brb.age === null || brb.age === undefined ? null : Number(brb.age);
    const parsedExp =
      brb.experience_years === "" || brb.experience_years === null || brb.experience_years === undefined
        ? 1
        : Math.max(0, Number(brb.experience_years));

    const { error } = await supabase
      .from("barbers")
      .update({
        name: brb.name,
        photo_url: brb.photo_url || null,
        age: parsedAge,
        gender: brb.gender || "Laki-laki",
        experience_years: parsedExp,
        is_active: brb.is_active,
      })
      .eq("id", brb.id);

    if (error) {
      alert("Gagal memperbarui profil barber: " + error.message);
    } else {
      notify(`Profil barber "${brb.name}" berhasil disimpan.`);
      loadAdminData();
    }
  };

  // Tambah tanggal tutup / tanggal merah
  const handleAddClosure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closureDate || !closureReason.trim() || !sessionUser) return;

    const { error } = await supabase.from("shop_closures").insert({
      closed_date: closureDate,
      reason: closureReason.trim(),
      created_by: sessionUser.id,
    });

    if (error) {
      alert("Gagal menambah tanggal tutup: " + error.message);
    } else {
      setClosureDate("");
      setClosureReason("");
      notify("Tanggal tutup toko berhasil ditambahkan.");
      loadAdminData();
    }
  };

  const handleDeleteClosure = async (dateStr: string) => {
    await supabase.from("shop_closures").delete().eq("closed_date", dateStr);
    notify("Tanggal tutup dihapus.");
    loadAdminData();
  };

  if (authLoading) {
    return <div className="text-center py-12 text-lentera-leather">Memuat panel admin...</div>;
  }

  if (!sessionUser || profile?.role !== "admin") {
    return (
      <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-6 rounded-lg text-center space-y-3">
        <ShieldAlert className="w-8 h-8 mx-auto" />
        <p className="font-bold">Khusus Akun Admin</p>
        <p className="text-sm">Silakan login menggunakan akun Admin di halaman Panel Staf terlebih dahulu.</p>
        <Link href="/kasir" className="inline-block px-4 py-2 bg-lentera-charcoal text-lentera-ivory rounded text-xs">
          Ke Halaman Login Staf
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-lentera-leather font-semibold">
            Pengaturan Utama • {profile.full_name}
          </span>
          <h1 className="text-2xl font-bold">Panel Admin Lentera Barbershop</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/audit"
            className="px-3.5 py-2 rounded border border-lentera-brass text-lentera-charcoal hover:bg-lentera-cream text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <ClipboardList className="w-4 h-4" />
            Audit Log
          </Link>
          <Link
            href="/admin/laporan"
            className="px-3.5 py-2 rounded bg-lentera-charcoal text-lentera-ivory hover:bg-lentera-leather text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <BarChart3 className="w-4 h-4" />
            Laporan Bulanan
          </Link>
          <Link
            href="/kasir"
            className="px-3.5 py-2 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Panel Kasir
          </Link>
        </div>
      </div>

      {statusMsg && (
        <div className="bg-lentera-olive/15 border border-lentera-olive text-lentera-olive px-4 py-3 rounded-lg text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* 1. REKENING BCA & QRIS STATIS */}
      <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <h2 className="text-lg font-bold flex items-center gap-2 border-b border-lentera-brass/30 pb-2">
          <Wallet className="w-5 h-5 text-lentera-leather" />
          Rekening Transfer & QRIS Statis
        </h2>

        <div className="space-y-4">
          {paymentAccounts.map((acc, idx) => (
            <div key={acc.id} className="bg-lentera-cream p-4 rounded-lg border border-lentera-brass/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm uppercase">
                  {acc.payment_type === "qris" ? "QRIS Statis" : "Transfer Bank BCA"}
                </span>
                <button
                  onClick={() => handleSaveAccount(acc)}
                  className="px-3 py-1.5 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-semibold flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" />
                  Simpan
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-lentera-leather mb-1">Nama Akun / Label</label>
                  <input
                    type="text"
                    value={acc.account_name || ""}
                    onChange={(e) => {
                      const copy = [...paymentAccounts];
                      copy[idx] = { ...acc, account_name: e.target.value };
                      setPaymentAccounts(copy);
                    }}
                    className="w-full px-3 py-2 rounded bg-lentera-ivory border border-lentera-brass/60 text-sm"
                  />
                </div>

                {acc.payment_type === "bank_transfer" && (
                  <div>
                    <label className="block text-[11px] font-semibold text-lentera-leather mb-1">Nomor Rekening</label>
                    <input
                      type="text"
                      value={acc.account_number || ""}
                      onChange={(e) => {
                        const copy = [...paymentAccounts];
                        copy[idx] = { ...acc, account_number: e.target.value };
                        setPaymentAccounts(copy);
                      }}
                      className="w-full px-3 py-2 rounded bg-lentera-ivory border border-lentera-brass/60 text-sm font-mono"
                    />
                  </div>
                )}
              </div>

              {acc.payment_type === "qris" && (
                <div className="pt-2 flex flex-wrap items-center gap-4">
                  {acc.qris_image_url && (
                    <img
                      src={acc.qris_image_url}
                      alt="Preview QRIS"
                      className="w-28 h-28 object-contain rounded border border-lentera-brass bg-white p-1"
                    />
                  )}
                  <label className="px-4 py-2.5 rounded border border-dashed border-lentera-leather bg-lentera-ivory hover:bg-lentera-cream text-xs font-semibold flex items-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4 text-lentera-leather" />
                    <span>{uploadingQris ? "Mengunggah..." : "Unggah Gambar QRIS Baru"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingQris}
                      onChange={(e) => handleQrisUpload(acc, e)}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 2. KELOLA 5 BARBER & PROFIL */}
      <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <h2 className="text-lg font-bold flex items-center gap-2 border-b border-lentera-brass/30 pb-2">
          <Users className="w-5 h-5 text-lentera-leather" />
          Daftar & Profil Barber (5 Barber)
        </h2>

        <div className="space-y-3">
          {barbers.map((brb, idx) => (
            <div
              key={brb.id}
              className="bg-lentera-cream p-3.5 rounded-lg border border-lentera-brass/40 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-lg overflow-hidden border border-lentera-brass bg-lentera-ivory shrink-0 flex items-center justify-center">
                    {brb.photo_url ? (
                      <img
                        src={brb.photo_url}
                        alt={brb.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-6 h-6 text-lentera-leather" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-lentera-charcoal">{brb.name}</div>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-lentera-leather bg-lentera-ivory hover:bg-lentera-cream text-[11px] font-semibold cursor-pointer transition">
                      <Upload className="w-3 h-3 text-lentera-leather" />
                      <span>{uploadingBarberId === brb.id ? "Mengunggah..." : "Upload Foto"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBarberId === brb.id}
                        onChange={(e) => handleBarberPhotoUpload(idx, brb, e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={brb.is_active}
                      onChange={(e) => {
                        const copy = [...barbers];
                        copy[idx] = { ...brb, is_active: e.target.checked };
                        setBarbers(copy);
                      }}
                    />
                    Aktif
                  </label>
                  <button
                    type="button"
                    onClick={() => handleUpdateBarberProfile(brb)}
                    className="px-3 py-1.5 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-semibold"
                  >
                    Simpan
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-2.5 pt-2 border-t border-lentera-brass/30 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-lentera-leather mb-1">
                    Nama Barber
                  </label>
                  <input
                    type="text"
                    value={brb.name || ""}
                    onChange={(e) => {
                      const copy = [...barbers];
                      copy[idx] = { ...brb, name: e.target.value };
                      setBarbers(copy);
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-xs font-medium"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-lentera-leather mb-1">
                    Umur (Tahun)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={80}
                    placeholder="Contoh: 24"
                    value={brb.age ?? ""}
                    onChange={(e) => {
                      const copy = [...barbers];
                      copy[idx] = { ...brb, age: e.target.value };
                      setBarbers(copy);
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-lentera-leather mb-1">
                    Gender
                  </label>
                  <select
                    value={brb.gender || "Laki-laki"}
                    onChange={(e) => {
                      const copy = [...barbers];
                      copy[idx] = { ...brb, gender: e.target.value };
                      setBarbers(copy);
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-xs"
                  >
                    <option value="Laki-laki">Laki-laki</option>
                    <option value="Perempuan">Perempuan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-lentera-leather mb-1">
                    Pengalaman (Tahun)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    placeholder="Contoh: 1"
                    value={brb.experience_years ?? 1}
                    onChange={(e) => {
                      const copy = [...barbers];
                      copy[idx] = { ...brb, experience_years: e.target.value };
                      setBarbers(copy);
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. KELOLA LAYANAN & HARGA */}
      <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <h2 className="text-lg font-bold flex items-center gap-2 border-b border-lentera-brass/30 pb-2">
          <Scissors className="w-5 h-5 text-lentera-leather" />
          Layanan & Harga
        </h2>

        <div className="space-y-2.5">
          {services.map((srv, idx) => (
            <div key={srv.id} className="flex flex-wrap items-center justify-between gap-2 bg-lentera-cream p-3 rounded-lg border border-lentera-brass/40 text-sm">
              <div>
                <div className="font-bold">{srv.name}</div>
                <div className="text-xs text-lentera-leather">Durasi: {srv.duration_minutes} menit</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="500"
                  value={srv.price}
                  onChange={(e) => {
                    const copy = [...services];
                    copy[idx] = { ...srv, price: e.target.value };
                    setServices(copy);
                  }}
                  className="w-32 px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-sm font-mono"
                />
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={srv.is_active}
                    onChange={(e) => {
                      const copy = [...services];
                      copy[idx] = { ...srv, is_active: e.target.checked };
                      setServices(copy);
                    }}
                  />
                  Aktif
                </label>
                <button
                  onClick={() => handleUpdateService(srv)}
                  className="px-3 py-1.5 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-semibold"
                >
                  Update
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddService} className="pt-3 border-t border-lentera-brass/30 grid sm:grid-cols-4 gap-2">
          <input
            type="text"
            required
            placeholder="Nama layanan baru"
            value={newSrvName}
            onChange={(e) => setNewSrvName(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
          />
          <input
            type="number"
            required
            placeholder="Harga (Rp)"
            value={newSrvPrice}
            onChange={(e) => setNewSrvPrice(e.target.value)}
            className="px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
          />
          <div className="flex gap-1.5">
            <select
              value={newSrvDuration}
              onChange={(e) => setNewSrvDuration(e.target.value)}
              className="px-2 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
            >
              <option value="30">30m</option>
              <option value="60">60m</option>
              <option value="90">90m</option>
              <option value="120">120m</option>
              <option value="180">180m</option>
            </select>
            <button
              type="submit"
              className="flex-1 px-3 py-2 rounded bg-lentera-leather text-lentera-ivory text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
          </div>
        </form>
      </section>

      {/* 4. TANGGAL MERAH & HARI TUTUP MENDADAK */}
      <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <h2 className="text-lg font-bold flex items-center gap-2 border-b border-lentera-brass/30 pb-2">
          <CalendarOff className="w-5 h-5 text-lentera-brick" />
          Tanggal Merah & Hari Tutup Toko
        </h2>
        <p className="text-xs text-lentera-leather">
          Hari Selasa sudah libur tetap otomatis. Tambahkan tanggal merah nasional atau hari tutup mendadak di bawah ini:
        </p>

        <form onSubmit={handleAddClosure} className="flex flex-wrap gap-2">
          <input
            type="date"
            required
            value={closureDate}
            onChange={(e) => setClosureDate(e.target.value)}
            className="px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
          />
          <input
            type="text"
            required
            placeholder="Keterangan (misal: Tahun Baru / Libur Mendadak)"
            value={closureReason}
            onChange={(e) => setClosureReason(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded bg-lentera-brick text-lentera-ivory text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Tutup Tanggal
          </button>
        </form>

        <div className="space-y-2">
          {closures.length === 0 ? (
            <p className="text-xs text-lentera-leather italic">Belum ada tanggal tutup tambahan yang terdaftar.</p>
          ) : (
            closures.map((c) => (
              <div key={c.closed_date} className="flex items-center justify-between bg-lentera-cream px-3.5 py-2 rounded border border-lentera-brass/40 text-xs">
                <div>
                  <span className="font-mono font-bold">{c.closed_date}</span> — <span>{c.reason}</span>
                </div>
                <button
                  onClick={() => handleDeleteClosure(c.closed_date)}
                  className="text-lentera-brick hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}