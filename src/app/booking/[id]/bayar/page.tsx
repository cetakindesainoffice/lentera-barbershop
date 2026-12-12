"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { CheckCircle2, Copy, Upload, AlertTriangle, Clock } from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);

function PaymentPageContent() {
  const params = useParams();
  const bookingId = params.id as string;

  const [booking, setBooking] = useState<any>(null);
  const [payment, setPayment] = useState<any>(null);
  const [account, setAccount] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    const { data: bk } = await supabase
      .from("bookings")
      .select("*, barbers(name), booking_items(*)")
      .eq("id", bookingId)
      .single();

    const { data: pay } = await supabase
      .from("payments")
      .select("*")
      .eq("booking_id", bookingId)
      .single();

    if (bk && pay) {
      setBooking(bk);
      setPayment(pay);

      const { data: acc } = await supabase
        .from("payment_accounts")
        .select("*")
        .eq("payment_type", pay.payment_type)
        .eq("is_active", true)
        .limit(1)
        .single();

      setAccount(acc);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (bookingId) loadData();
  }, [bookingId]);

  const copyNominal = () => {
    if (!payment) return;
    navigator.clipboard.writeText(String(payment.amount));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !payment) return;

    setUploading(true);
    setMessage(null);

    const fileExt = file.name.split(".").pop();
    const filePath = `${bookingId}-${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-proofs")
      .upload(filePath, file, { upsert: true });

    if (uploadError) {
      setMessage("Gagal mengunggah gambar: " + uploadError.message);
      setUploading(false);
      return;
    }

    const { data: urlData } = supabase.storage
      .from("payment-proofs")
      .getPublicUrl(filePath);

    // Update baris payment yang sama (mengubah status pending/rejected -> submitted tanpa mengubah kode unik)
    const { error: updateError } = await supabase
      .from("payments")
      .update({
        proof_url: urlData.publicUrl,
        status: "submitted",
      })
      .eq("id", payment.id);

    await supabase
      .from("bookings")
      .update({ status: "awaiting_verification" })
      .eq("id", bookingId);

    setUploading(false);

    if (updateError) {
      setMessage("Gagal memperbarui status pembayaran.");
    } else {
      setMessage("Bukti pembayaran berhasil dikirim! Kasir sedang memverifikasi.");
      loadData();
    }
  };

  if (loading) {
    return <div className="text-center py-12 text-lentera-leather">Memuat rincian tagihan...</div>;
  }

  if (!booking || !payment) {
    return <div className="text-center py-12 text-lentera-brick">Data booking tidak ditemukan.</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header Status */}
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-lentera-leather">
              Kode Booking: {booking.booking_code}
            </span>
            <h1 className="text-2xl font-bold mt-0.5">Selesaikan Pembayaran</h1>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
              payment.status === "paid"
                ? "bg-lentera-olive/20 text-lentera-olive"
                : payment.status === "rejected"
                ? "bg-lentera-brick/20 text-lentera-brick"
                : "bg-lentera-brass/25 text-lentera-charcoal"
            }`}
          >
            {payment.status === "paid"
              ? "LUNAS & TERKONFIRMASI"
              : payment.status === "submitted"
              ? "MENUNGGU VERIFIKASI KASIR"
              : payment.status === "rejected"
              ? "BUKTI DITOLAK — UNGGAH ULANG"
              : "MENUNGGU PEMBAYARAN"}
          </span>
        </div>

        <div className="mt-4 pt-4 border-t border-lentera-brass/30 grid sm:grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-lentera-leather">Jadwal:</span>{" "}
            <strong>{booking.booking_date} • {booking.start_time.slice(0, 5)} WIB</strong>
          </div>
          <div>
            <span className="text-lentera-leather">Barber:</span>{" "}
            <strong>{booking.barbers?.name}</strong>
          </div>
        </div>
      </div>

      {/* Kotak Nominal Unik Menonjol */}
      {payment.status !== "paid" && (
        <div className="bg-lentera-charcoal text-lentera-ivory rounded-lg p-6 border-2 border-lentera-brass shadow-md text-center space-y-3">
          <p className="text-xs uppercase tracking-widest text-lentera-brass font-semibold">
            Nominal Yang Harus Dibayar
          </p>
          <div className="flex items-center justify-center gap-3">
            <span className="text-3xl sm:text-4xl font-mono font-bold tracking-tight">
              {formatRupiah(payment.amount)}
            </span>
            <button
              type="button"
              onClick={copyNominal}
              className="p-2 rounded bg-lentera-leather hover:bg-lentera-caramel text-lentera-ivory transition"
              title="Salin nominal"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
          {copied && <p className="text-xs text-lentera-brass">Nominal berhasil disalin!</p>}

          <div className="bg-lentera-brick/90 text-lentera-ivory px-4 py-2.5 rounded text-xs sm:text-sm font-semibold max-w-md mx-auto">
            Transfer tepat sesuai nominal ini, termasuk 2 digit terakhir ({String(payment.unique_code).padStart(2, "0")}).
          </div>

          <p className="text-xs text-lentera-cream/75 flex items-center justify-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Slot ditahan selama 30 menit hingga pembayaran dikirim.
          </p>
        </div>
      )}

      {/* Alasan Penolakan (Jika Ditolak Kasir) */}
      {payment.status === "rejected" && (
        <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-4 rounded-lg text-sm flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <strong>Pembayaran sebelumnya ditolak:</strong> {payment.reject_reason}
            <p className="mt-1">Silakan unggah ulang bukti transfer yang benar dengan nominal yang sama di bawah ini.</p>
          </div>
        </div>
      )}

      {/* Instruksi Rekening / QRIS */}
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <h2 className="font-bold text-lg border-b border-lentera-brass/30 pb-2">
          Tujuan Pembayaran ({payment.payment_type === "qris" ? "QRIS Statis" : "Transfer Bank BCA"})
        </h2>

        {payment.payment_type === "bank_transfer" ? (
          <div className="bg-lentera-cream p-4 rounded-lg border border-lentera-brass/50 space-y-1">
            <p className="text-xs text-lentera-leather uppercase">Nomor Rekening BCA</p>
            <p className="text-2xl font-mono font-bold tracking-wider">
              {account?.account_number || "7010369783"}
            </p>
            <p className="text-sm font-medium">a.n. {account?.account_name || "Gerry Afdilah"}</p>
          </div>
        ) : (
          <div className="text-center space-y-3">
            {account?.qris_image_url ? (
              <img
                src={account.qris_image_url}
                alt="QRIS Lentera Barbershop"
                className="max-w-xs mx-auto rounded-lg border border-lentera-brass"
              />
            ) : (
              <div className="p-8 bg-lentera-cream border border-dashed border-lentera-brass rounded-lg text-sm text-lentera-leather">
                Gambar QRIS belum diunggah admin. Silakan gunakan Transfer BCA atau hubungi kasir (082130229780).
              </div>
            )}
            <p className="text-xs text-lentera-leather">
              Scan QRIS di atas melalui m-Banking / e-Wallet lalu masukkan nominal tepat <strong>{formatRupiah(payment.amount)}</strong>.
            </p>
          </div>
        )}

        {/* Unggah Bukti */}
        {payment.status !== "paid" && (
          <div className="pt-3 border-t border-lentera-brass/30 space-y-3">
            <label className="block text-sm font-semibold">
              Unggah Bukti Transfer / Screenshot QRIS
            </label>
            <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-lentera-leather/50 rounded-lg bg-lentera-cream/50 hover:bg-lentera-cream cursor-pointer transition">
              <Upload className="w-6 h-6 text-lentera-leather mb-2" />
              <span className="text-sm font-medium">
                {uploading ? "Mengunggah bukti..." : "Pilih atau Foto Bukti Pembayaran"}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={handleUploadProof}
                className="hidden"
              />
            </label>
            {message && (
              <p className="text-sm font-medium text-lentera-olive">{message}</p>
            )}
          </div>
        )}

        {payment.status === "paid" && (
          <div className="bg-lentera-olive/15 border border-lentera-olive text-lentera-olive p-4 rounded-lg flex items-center gap-3 text-sm font-medium">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              Pembayaran telah diverifikasi kasir! Silakan datang 10 menit sebelum jadwal Anda dengan menunjukkan kode booking <strong>{booking.booking_code}</strong>.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PaymentPage() {
  return (
    <Suspense
      fallback={
        <div className="text-center py-12 text-lentera-leather">
          Memuat rincian tagihan...
        </div>
      }
    >
      <PaymentPageContent />
    </Suspense>
  );
}
