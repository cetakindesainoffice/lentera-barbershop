"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, ClipboardList, ShieldAlert, RefreshCw } from "lucide-react";

const formatRupiah = (amount: unknown) => {
  const num = Number(amount);
  if (Number.isNaN(num)) return "-";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
};

const formatActionLabel = (action?: string) => {
  switch (action) {
    case "RESCHEDULE_BOOKING":
      return "Jadwal Ulang Booking";
    case "CASH_PAID":
      return "Pelunasan Tunai (Cash)";
    case "APPROVE_PAYMENT":
      return "Persetujuan Pembayaran";
    case "REJECT_PAYMENT":
      return "Penolakan Pembayaran";
    case "UPDATE_PAYMENT_ACCOUNT":
      return "Perubahan Rekening / QRIS";
    default:
      return action || "Aktivitas Sistem";
  }
};

const formatPaymentMethod = (method?: string) => {
  if (!method) return "-";
  if (method === "bank_transfer") return "Transfer Bank BCA";
  if (method === "qris") return "QRIS";
  if (method === "cash") return "Tunai";
  return method;
};

export default function AuditLogPage() {
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [logs, setLogs] = useState<any[]>([]);
  const [barberMap, setBarberMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function checkAuth() {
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
    checkAuth();
  }, []);

  const loadLogs = async () => {
    setLoading(true);
    const [logRes, brbRes] = await Promise.all([
      supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("barbers").select("id, name"),
    ]);

    if (brbRes.data) {
      const map: Record<string, string> = {};
      for (const b of brbRes.data) {
        map[b.id] = b.name;
      }
      setBarberMap(map);
    }

    if (!logRes.error && Array.isArray(logRes.data)) {
      setLogs(logRes.data);
    } else {
      setLogs([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (sessionUser && profile?.role === "admin") {
      loadLogs();
    }
  }, [sessionUser, profile]);

  const getBarberLabel = (barberId?: string) => {
    if (!barberId) return "-";
    return barberMap[barberId] || barberId;
  };

  const renderReadableDetail = (entry: any) => {
    const action = entry.action;
    const oldD = entry.old_data || {};
    const newD = entry.new_data || {};

    if (action === "RESCHEDULE_BOOKING") {
      return (
        <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
          <div className="bg-lentera-ivory p-2.5 rounded border border-lentera-brass/30 space-y-1">
            <div className="font-semibold text-lentera-leather">Jadwal Sebelumnya</div>
            <div>
              Tanggal: <span className="font-mono">{oldD.booking_date || "-"}</span>
            </div>
            <div>
              Jam:{" "}
              <span className="font-mono">
                {String(oldD.start_time || "").slice(0, 5)} – {String(oldD.end_time || "").slice(0, 5)}
              </span>
            </div>
            <div className="text-[11px] text-lentera-leather">
              Barber: <strong>{getBarberLabel(oldD.barber_id)}</strong>
            </div>
          </div>

          <div className="bg-lentera-ivory p-2.5 rounded border border-lentera-olive/40 space-y-1">
            <div className="font-semibold text-lentera-olive">Jadwal Baru</div>
            <div>
              Tanggal: <span className="font-mono">{newD.booking_date || "-"}</span>
            </div>
            <div>
              Jam:{" "}
              <span className="font-mono font-bold">
                {String(newD.start_time || "").slice(0, 5)} – {String(newD.end_time || "").slice(0, 5)}
              </span>
            </div>
            <div className="text-[11px] text-lentera-leather">
              Barber: <strong>{getBarberLabel(newD.barber_id)}</strong>
            </div>
          </div>
        </div>
      );
    }

    if (action === "CASH_PAID") {
      const amount = newD.amount ?? newD.amount_received ?? oldD.amount;
      const code = newD.booking_code || oldD.booking_code;
      return (
        <div className="bg-lentera-ivory p-3 rounded border border-lentera-brass/30 space-y-1">
          <div>
            Pembayaran tunai ditandai <strong>LUNAS</strong>.
          </div>
          {code && (
            <div>
              Kode Booking: <span className="font-mono font-semibold">{code}</span>
            </div>
          )}
          {amount !== undefined && (
            <div>
              Nominal Diterima: <strong className="text-lentera-olive">{formatRupiah(amount)}</strong>
            </div>
          )}
        </div>
      );
    }

    if (action === "APPROVE_PAYMENT" || action === "REJECT_PAYMENT") {
      const isApproved = action === "APPROVE_PAYMENT";
      const amount = newD.amount_received ?? newD.amount ?? oldD.amount;
      const reasonOrNote = newD.note_or_reason || newD.cashier_note || newD.reject_reason || newD.note;
      const method = formatPaymentMethod(newD.payment_type || oldD.payment_type);

      return (
        <div
          className={`bg-lentera-ivory p-3 rounded border space-y-1 ${
            isApproved ? "border-lentera-olive/40" : "border-lentera-brick/40"
          }`}
        >
          <div>
            Bukti pembayaran{" "}
            <strong className={isApproved ? "text-lentera-olive" : "text-lentera-brick"}>
              {isApproved ? "DISETUJUI (LUNAS)" : "DITOLAK"}
            </strong>
            {method !== "-" && (
              <span>
                {" "}
                via <strong>{method}</strong>
              </span>
            )}
            .
          </div>
          {amount !== undefined && (
            <div>
              Nominal: <strong>{formatRupiah(amount)}</strong>
            </div>
          )}
          {reasonOrNote && (
            <div className="text-lentera-leather">
              Catatan / Alasan: <span>{reasonOrNote}</span>
            </div>
          )}
        </div>
      );
    }

    if (action === "UPDATE_PAYMENT_ACCOUNT") {
      const accType = formatPaymentMethod(newD.payment_type || oldD.payment_type);
      const oldName = oldD.account_name ?? "-";
      const newName = newD.account_name ?? "-";
      const oldNum = oldD.account_number ?? "-";
      const newNum = newD.account_number ?? "-";
      const qrisChanged =
        (oldD.qris_image_url || "") !== (newD.qris_image_url || "");

      return (
        <div className="bg-lentera-ivory p-3 rounded border border-lentera-brass/30 space-y-1.5">
          <div>
            Pengaturan metode pembayaran <strong>{accType}</strong> diperbarui.
          </div>
          {(oldName !== "-" || newName !== "-") && (
            <div>
              Nama Akun: <span className="line-through text-lentera-leather">{oldName}</span> →{" "}
              <strong>{newName}</strong>
            </div>
          )}
          {(oldNum !== "-" || newNum !== "-") && (
            <div>
              No. Rekening: <span className="font-mono text-lentera-leather">{oldNum}</span> →{" "}
              <span className="font-mono font-bold">{newNum}</span>
            </div>
          )}
          {qrisChanged && (
            <div className="text-lentera-olive font-semibold">
              Gambar QRIS diperbarui.
            </div>
          )}
        </div>
      );
    }

    // Fallback ringkas untuk aksi lain
    const pairs = Object.entries(newD).filter(([, v]) => v !== null && v !== undefined && v !== "");
    if (pairs.length > 0) {
      return (
        <div className="bg-lentera-ivory p-2.5 rounded border border-lentera-brass/30 space-y-1">
          {pairs.map(([k, v]) => (
            <div key={k}>
              <span className="text-lentera-leather">{k}:</span>{" "}
              <span className="font-mono">{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
            </div>
          ))}
        </div>
      );
    }

    return null;
  };

  if (authLoading) {
    return <div className="text-center py-12 text-lentera-leather">Memuat audit log...</div>;
  }

  if (!sessionUser || profile?.role !== "admin") {
    return (
      <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-6 rounded-lg text-center space-y-3">
        <ShieldAlert className="w-8 h-8 mx-auto" />
        <p className="font-bold">Khusus Akun Admin</p>
        <p className="text-sm">Silakan login menggunakan akun Admin untuk melihat riwayat audit sistem.</p>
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
            Jejak Aktivitas Sistem
          </span>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-lentera-leather" />
            Audit Log
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            className="px-3.5 py-2 rounded bg-lentera-cream border border-lentera-brass/60 hover:border-lentera-leather text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
          <Link
            href="/admin"
            className="px-3.5 py-2 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Admin
          </Link>
        </div>
      </div>

      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-3">
        {loading ? (
          <p className="text-sm text-lentera-leather">Memuat catatan audit...</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-lentera-leather italic">Belum ada catatan audit log yang tersimpan.</p>
        ) : (
          <div className="space-y-2.5">
            {logs.map((entry, i) => (
              <div
                key={entry.id || i}
                className="bg-lentera-cream/80 border border-lentera-brass/50 rounded-lg p-4 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-lentera-charcoal bg-lentera-ivory px-2.5 py-1 rounded border border-lentera-brass/40">
                    {formatActionLabel(entry.action)}
                  </span>
                  <span className="text-[11px] text-lentera-leather font-mono">
                    {entry.created_at ? new Date(entry.created_at).toLocaleString("id-ID") : "-"}
                  </span>
                </div>

                <div className="text-lentera-leather">
                  Data: <strong>{entry.table_name || "-"}</strong> • ID Referensi:{" "}
                  <span className="font-mono">{entry.record_id || "-"}</span>
                </div>

                {renderReadableDetail(entry)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}