"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  Calendar,
  Clock,
  Scissors,
  User,
  CheckCircle2,
  Sparkles,
  Tag,
  Upload,
  AlertCircle,
  Search,
  Wallet,
} from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

const extractSlotTime = (slot: any): string => {
  const raw = slot?.slot_time || slot?.start_time || slot?.time || "";
  return String(raw).trim();
};

const timeToMinutes = (timeStr: string): number => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
};

const normalizeTimeWithSeconds = (timeStr: string): string => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return timeStr;
  return `${match[1].padStart(2, "0")}:${match[2].padStart(2, "0")}:${(match[3] || "00").padStart(2, "0")}`;
};

const isSlotValidForDuration = (startTimeStr: string, durationMinutes: number): boolean => {
  const startMin = timeToMinutes(startTimeStr);
  if (startMin < 0) return false;
  const endMin = startMin + durationMinutes;

  const shopCloseMin = 20 * 60; // 20:00
  const break1Start = 12 * 60; // 12:00
  const break1End = 13 * 60;   // 13:00
  const break2Start = 18 * 60; // 18:00
  const break2End = 19 * 60;   // 19:00

  if (endMin > shopCloseMin) return false;
  if (startMin < break1End && endMin > break1Start) return false;
  if (startMin < break2End && endMin > break2Start) return false;

  return true;
};

const roundToStep = (value: number, step: number) => {
  if (!step || step <= 0) return Math.round(value);
  return Math.round(value / step) * step;
};

export default function BookingPage() {
  const [services, setServices] = useState<any[]>([]);
  const [barbers, setBarbers] = useState<any[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [bundles, setBundles] = useState<any[]>([]);
  const [closures, setClosures] = useState<Record<string, string>>({});
  const [roundingStep, setRoundingStep] = useState<number>(500);
  const [loadingMaster, setLoadingMaster] = useState(true);

  // Pilihan Pelanggan
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedBarberId, setSelectedBarberId] = useState<string>("ANY");
  const [bookingDate, setBookingDate] = useState<string>("");
  const [availableSlots, setAvailableSlots] = useState<any[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string>("");

  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [paymentType, setPaymentType] = useState<"qris" | "bank_transfer" | "cash">("qris");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // State Booking Aktif (hasil create_booking atau hasil pencarian kode booking)
  const [activeBooking, setActiveBooking] = useState<any>(null);
  const [activePayment, setActivePayment] = useState<any>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofMessage, setProofMessage] = useState<string | null>(null);

  // Cek Status / Unggah Ulang via Kode Booking
  const [lookupCode, setLookupCode] = useState("");
  const [lookingUp, setLookingUp] = useState(false);

  useEffect(() => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate()
    ).padStart(2, "0")}`;
    setBookingDate(todayStr);

    async function loadMaster() {
      setLoadingMaster(true);
      const [srvRes, brbRes, accRes, bndRes, clsRes, setRes] = await Promise.all([
        supabase.from("services").select("*").eq("is_active", true).order("price", { ascending: false }),
        supabase.from("barbers").select("*").eq("is_active", true).order("name"),
        supabase.from("payment_accounts").select("*"),
        supabase
          .from("service_bundles")
          .select("*, service_bundle_items(service_id)")
          .eq("is_active", true),
        supabase.from("shop_closures").select("closed_date, reason"),
        supabase
          .from("app_settings")
          .select("key, value")
          .eq("key", "discount_rounding_step")
          .maybeSingle(),
      ]);

      if (srvRes.data) setServices(srvRes.data);
      if (brbRes.data) setBarbers(brbRes.data);
      if (accRes.data) setPaymentAccounts(accRes.data);
      if (bndRes.data) setBundles(bndRes.data);

      if (clsRes.data) {
        const clsMap: Record<string, string> = {};
        for (const c of clsRes.data) {
          clsMap[c.closed_date] = c.reason;
        }
        setClosures(clsMap);
      }

      if (setRes.data?.value) {
        const parsed = Number(setRes.data.value);
        if (!Number.isNaN(parsed) && parsed > 0) setRoundingStep(parsed);
      }

      setLoadingMaster(false);
    }

    loadMaster();
  }, []);

  // Cek apakah tanggal adalah Selasa atau tanggal merah di shop_closures
  const closedReason = useMemo(() => {
    if (!bookingDate) return null;
    if (closures[bookingDate]) {
      return `Toko tutup pada tanggal ini (${closures[bookingDate]}). Silakan pilih tanggal lain.`;
    }
    const [y, m, d] = bookingDate.split("-").map(Number);
    if (y && m && d) {
      const dt = new Date(y, m - 1, d);
      if (dt.getDay() === 2) {
        return "Toko libur rutin setiap hari Selasa. Silakan pilih hari Rabu – Senin.";
      }
    }
    return null;
  }, [bookingDate, closures]);

  // Kalkulasi Subtotal, Diskon Paket (Bagian 18.2), dan Total
  const pricingSummary = useMemo(() => {
    const selectedServices = services.filter((s) => selectedServiceIds.includes(s.id));
    const subtotal = selectedServices.reduce((sum, s) => sum + Number(s.price || 0), 0);
    const totalDuration = selectedServices.reduce((sum, s) => sum + Number(s.duration_minutes || 0), 0);

    let bestDiscount = 0;
    let appliedLabel: string | null = null;

    // 1. Cek aturan dari tabel service_bundles
    for (const b of bundles) {
      const reqIds: string[] = (b.service_bundle_items || []).map((i: any) => i.service_id);
      if (reqIds.length > 0 && reqIds.every((id) => selectedServiceIds.includes(id))) {
        const bundleSubtotal = selectedServices
          .filter((s) => reqIds.includes(s.id))
          .reduce((sum, s) => sum + Number(s.price || 0), 0);
        const pct = Number(b.discount_percent || 5);
        const rawDisc = (bundleSubtotal * pct) / 100;
        const roundedDisc = roundToStep(rawDisc, roundingStep);
        if (roundedDisc > bestDiscount) {
          bestDiscount = roundedDisc;
          appliedLabel = `${b.name}, hemat ${pct}%`;
        }
      }
    }

    // 2. Fallback berbasis nama layanan jika service_bundle_items belum ter-join
    if (bestDiscount === 0) {
      const haircut = selectedServices.find((s) =>
        String(s.name).toLowerCase().includes("potong rambut")
      );
      const creambath = selectedServices.find((s) =>
        String(s.name).toLowerCase().includes("creambath")
      );
      if (haircut && creambath) {
        const pairSum = Number(haircut.price || 0) + Number(creambath.price || 0);
        bestDiscount = roundToStep(pairSum * 0.05, roundingStep);
        appliedLabel = "Paket Potong Rambut & Styling + Creambath, hemat 5%";
      }
    }

    const total = Math.max(0, subtotal - bestDiscount);
    return {
      subtotal,
      discountAmount: bestDiscount,
      discountLabel: appliedLabel,
      total,
      totalDuration,
    };
  }, [services, selectedServiceIds, bundles, roundingStep]);

  // Ambil slot tersedia saat tanggal / durasi / barber berubah
  useEffect(() => {
    async function fetchSlots() {
      if (!bookingDate || closedReason || pricingSummary.totalDuration <= 0) {
        setAvailableSlots([]);
        setSelectedTime("");
        return;
      }

      setLoadingSlots(true);
      setSelectedTime("");

      const { data, error } = await supabase.rpc("get_available_slots", {
        p_date: bookingDate,
        p_duration_minutes: pricingSummary.totalDuration,
        p_barber_id: selectedBarberId === "ANY" ? null : selectedBarberId,
      });

      if (!error && Array.isArray(data)) {
        const now = new Date();
        const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
          now.getDate()
        ).padStart(2, "0")}`;
        const nowMinutes = now.getHours() * 60 + now.getMinutes();

        const seenMins = new Set<number>();
        const filtered = data.filter((slot) => {
          const t = extractSlotTime(slot);
          if (!t) return false;
          const mins = timeToMinutes(t);
          if (mins < 0) return false;
          if (!isSlotValidForDuration(t, pricingSummary.totalDuration)) return false;
          if (bookingDate === todayLocal && mins <= nowMinutes) return false;
          if (seenMins.has(mins)) return false;
          seenMins.add(mins);
          return true;
        });

        setAvailableSlots(filtered);
      } else {
        setAvailableSlots([]);
      }

      setLoadingSlots(false);
    }

    fetchSlots();
  }, [bookingDate, closedReason, pricingSummary.totalDuration, selectedBarberId]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Muat detail booking + payment lengkap
  const refreshBookingDetail = async (bookingId: string) => {
    const { data: bk } = await supabase
      .from("bookings")
      .select("*, barbers(name), booking_items(*), payments(*)")
      .eq("id", bookingId)
      .maybeSingle();

    if (bk) {
      setActiveBooking(bk);
      const pay = Array.isArray(bk.payments) ? bk.payments[0] : bk.payments;
      setActivePayment(pay || null);
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setProofMessage(null);

    if (closedReason) {
      setErrorMsg(closedReason);
      return;
    }
    if (selectedServiceIds.length === 0) {
      setErrorMsg("Silakan pilih minimal satu layanan.");
      return;
    }
    if (!selectedTime) {
      setErrorMsg("Silakan pilih slot jam yang tersedia.");
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg("Nama dan nomor WhatsApp/telepon wajib diisi.");
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc("create_booking", {
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_service_ids: selectedServiceIds,
      p_booking_date: bookingDate,
      p_start_time: normalizeTimeWithSeconds(selectedTime),
      p_payment_type: paymentType,
      p_barber_id: selectedBarberId === "ANY" ? null : selectedBarberId,
      p_customer_id: null,
      p_is_walk_in: false,
    });
    setSubmitting(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    const newBookingId = data?.booking_id || data?.id;
    if (newBookingId) {
      await refreshBookingDetail(newBookingId);
    } else {
      setActiveBooking({
        booking_code: data?.booking_code,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        booking_date: bookingDate,
        start_time: normalizeTimeWithSeconds(selectedTime),
        subtotal_price: pricingSummary.subtotal,
        discount_amount: pricingSummary.discountAmount,
        discount_label: pricingSummary.discountLabel,
        total_price: pricingSummary.total,
      });
      setActivePayment({
        payment_type: paymentType,
        amount: data?.amount ?? data?.payment_amount ?? pricingSummary.total,
        unique_code: data?.unique_code,
        status: paymentType === "cash" ? "pending" : "pending",
      });
    }
  };

  // Unggah / Unggah Ulang Bukti Pembayaran (Bagian 18.3 & 19)
  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeBooking || !activePayment) return;

    setUploadingProof(true);
    setProofMessage(null);

    const ext = file.name.split(".").pop() || "jpg";
    const filePath = `proofs/${activeBooking.id || Date.now()}-${Date.now()}.${ext}`;

    // Coba upload ke bucket payment-proofs terlebih dahulu, fallback ke public-assets
    let publicUrl = "";
    const upPrimary = await supabase.storage
      .from("payment-proofs")
      .upload(filePath, file, { upsert: true });

    if (!upPrimary.error) {
      publicUrl = supabase.storage.from("payment-proofs").getPublicUrl(filePath).data.publicUrl;
    } else {
      const upFallback = await supabase.storage
        .from("public-assets")
        .upload(filePath, file, { upsert: true });
      if (upFallback.error) {
        setUploadingProof(false);
        alert("Gagal mengunggah bukti pembayaran: " + upFallback.error.message);
        return;
      }
      publicUrl = supabase.storage.from("public-assets").getPublicUrl(filePath).data.publicUrl;
    }

    // Perbarui baris payments yang sama (mendukung status pending maupun rejected -> submitted)
    const { error: payErr } = await supabase
      .from("payments")
      .update({
        proof_url: publicUrl,
        status: "submitted",
      })
      .eq("id", activePayment.id);

    if (payErr) {
      setUploadingProof(false);
      alert("Gagal menyimpan bukti pembayaran: " + payErr.message);
      return;
    }

    if (activeBooking.id) {
      await supabase
        .from("bookings")
        .update({ status: "awaiting_verification" })
        .eq("id", activeBooking.id);
      await refreshBookingDetail(activeBooking.id);
    }

    setUploadingProof(false);
    setProofMessage("Bukti pembayaran berhasil dikirim dan masuk antrean verifikasi kasir.");
  };

  // Cari booking berdasarkan kode untuk cek status / unggah ulang bukti yang ditolak
  const handleLookupBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = lookupCode.trim().toUpperCase();
    if (!code) return;

    setLookingUp(true);
    setErrorMsg(null);
    setProofMessage(null);

    const { data, error } = await supabase
      .from("bookings")
      .select("*, barbers(name), booking_items(*), payments(*)")
      .eq("booking_code", code)
      .maybeSingle();

    setLookingUp(false);

    if (error || !data) {
      setErrorMsg(`Booking dengan kode "${code}" tidak ditemukan.`);
      return;
    }

    setActiveBooking(data);
    const pay = Array.isArray(data.payments) ? data.payments[0] : data.payments;
    setActivePayment(pay || null);
  };

  if (loadingMaster) {
    return <div className="text-center py-12 text-lentera-leather">Memuat layanan & jadwal...</div>;
  }

  // TAMPILAN KONFIRMASI & PEMBAYARAN BOOKING
  if (activeBooking) {
    const payType = activePayment?.payment_type || paymentType;
    const payStatus = activePayment?.status || "pending";
    const payAmount = Number(activePayment?.amount ?? activeBooking.total_price ?? 0);
    const account = paymentAccounts.find((a) => a.payment_type === payType);

    return (
      <div className="space-y-5">
        <div className="bg-lentera-ivory border-2 border-lentera-brass rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-lentera-brass/40 pb-4">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-7 h-7 text-lentera-olive shrink-0" />
              <div>
                <h1 className="text-xl font-bold text-lentera-charcoal">Detail Reservasi Anda</h1>
                <p className="text-xs text-lentera-leather">
                  Kode Booking:{" "}
                  <strong className="font-mono text-sm text-lentera-charcoal">
                    {activeBooking.booking_code}
                  </strong>
                </p>
              </div>
            </div>

            <span
              className={`text-xs font-bold px-3 py-1 rounded ${
                payStatus === "paid"
                  ? "bg-lentera-olive/20 text-lentera-olive"
                  : payStatus === "rejected"
                  ? "bg-lentera-brick/15 text-lentera-brick"
                  : payStatus === "submitted"
                  ? "bg-lentera-caramel/20 text-lentera-leather"
                  : "bg-lentera-cream border border-lentera-brass text-lentera-charcoal"
              }`}
            >
              {payStatus === "paid"
                ? "LUNAS"
                : payStatus === "rejected"
                ? "BUKTI DITOLAK — UNGGAH ULANG"
                : payStatus === "submitted"
                ? "MENUNGGU VERIFIKASI KASIR"
                : payType === "cash"
                ? "BAYAR TUNAI DI TEMPAT"
                : "MENUNGGU PEMBAYARAN"}
            </span>
          </div>

          {/* Info Jadwal & Layanan */}
          <div className="bg-lentera-cream border border-lentera-brass/50 rounded-lg p-4 space-y-2 text-xs sm:text-sm">
            <div className="grid sm:grid-cols-2 gap-2">
              <div>
                Pelanggan: <strong>{activeBooking.customer_name}</strong>
              </div>
              <div>
                Barber: <strong>{activeBooking.barbers?.name || "Otomatis"}</strong>
              </div>
              <div>
                Tanggal: <strong>{activeBooking.booking_date}</strong>
              </div>
              <div>
                Jam:{" "}
                <strong className="font-mono">
                  {String(activeBooking.start_time || "").slice(0, 5)}
                  {activeBooking.end_time ? ` – ${String(activeBooking.end_time).slice(0, 5)}` : ""}
                </strong>
              </div>
            </div>

            {Array.isArray(activeBooking.booking_items) && activeBooking.booking_items.length > 0 && (
              <div className="pt-2 border-t border-lentera-brass/30 space-y-1">
                <div className="font-semibold text-xs text-lentera-leather">Rincian Layanan:</div>
                {activeBooking.booking_items.map((item: any, idx: number) => (
                  <div key={item.id || idx} className="flex justify-between text-xs">
                    <span>{item.service_name_snapshot}</span>
                    <span className="font-mono">{formatRupiah(item.price_snapshot)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-lentera-brass/30 space-y-1 text-xs">
              {Number(activeBooking.discount_amount || 0) > 0 && (
                <>
                  <div className="flex justify-between text-lentera-leather">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      {formatRupiah(
                        Number(activeBooking.subtotal_price || 0) ||
                          Number(activeBooking.total_price || 0) + Number(activeBooking.discount_amount || 0)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-lentera-olive font-semibold">
                    <span>{activeBooking.discount_label || "Diskon Paket (5%)"}</span>
                    <span className="font-mono">-{formatRupiah(Number(activeBooking.discount_amount))}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-bold text-sm pt-1">
                <span>Total Booking</span>
                <span className="font-mono">{formatRupiah(Number(activeBooking.total_price || 0))}</span>
              </div>
            </div>
          </div>

          {/* Alasan Penolakan dari Kasir (bila rejected) */}
          {payStatus === "rejected" && (
            <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-3.5 rounded-lg text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Bukti Pembayaran Ditolak Kasir
              </div>
              {activePayment?.reject_reason && (
                <div>Alasan: <strong>{activePayment.reject_reason}</strong></div>
              )}
              <div>
                Silakan unggah ulang bukti transfer/QRIS yang sesuai menggunakan nominal yang sama di bawah ini.
              </div>
            </div>
          )}

          {/* Instruksi Pembayaran & Kode Unik (Bagian 18.3) */}
          {payType !== "cash" && payStatus !== "paid" && (
            <div className="bg-lentera-cream border-2 border-lentera-brass rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 font-bold text-sm text-lentera-charcoal">
                <Wallet className="w-4 h-4 text-lentera-leather" />
                Instruksi Pembayaran ({payType === "qris" ? "QRIS Statis" : "Transfer Bank BCA"})
              </div>

              <div className="bg-lentera-ivory border border-lentera-brass/60 rounded p-3 text-center space-y-1">
                <span className="block text-[11px] uppercase tracking-wider text-lentera-leather font-semibold">
                  Nominal Yang Harus Dibayar
                </span>
                <span className="block font-mono text-2xl font-bold text-lentera-charcoal">
                  {formatRupiah(payAmount)}
                </span>
                <span className="block text-xs font-semibold text-lentera-brick">
                  Transfer tepat sesuai nominal ini, termasuk 2 digit terakhir
                  {activePayment?.unique_code
                    ? ` (kode unik ${String(activePayment.unique_code).padStart(2, "0")})`
                    : ""}
                  .
                </span>
              </div>

              {account && (
                <div className="text-xs space-y-1.5">
                  <div>
                    Penerima: <strong>{account.account_name}</strong>
                  </div>
                  {payType === "bank_transfer" && account.account_number && (
                    <div>
                      Nomor Rekening BCA:{" "}
                      <strong className="font-mono text-sm select-all">{account.account_number}</strong>
                    </div>
                  )}
                  {payType === "qris" && account.qris_image_url && (
                    <div className="pt-1">
                      <img
                        src={account.qris_image_url}
                        alt="QRIS Lentera Barbershop"
                        className="w-48 h-48 object-contain rounded border border-lentera-brass bg-white p-1.5 mx-auto"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Tombol Unggah / Unggah Ulang Bukti */}
              <div className="pt-2 border-t border-lentera-brass/40 space-y-2">
                <label className="w-full py-2.5 px-4 rounded bg-lentera-charcoal hover:bg-lentera-leather text-lentera-ivory text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition">
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadingProof
                      ? "Mengunggah Bukti..."
                      : payStatus === "rejected"
                      ? "Unggah Ulang Bukti Pembayaran"
                      : payStatus === "submitted"
                      ? "Ganti / Unggah Ulang Bukti Pembayaran"
                      : "Unggah Bukti Transfer / QRIS"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingProof}
                    onChange={handleProofUpload}
                    className="hidden"
                  />
                </label>

                {proofMessage && (
                  <p className="text-xs text-lentera-olive font-semibold text-center">{proofMessage}</p>
                )}
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveBooking(null);
                setActivePayment(null);
                setProofMessage(null);
                setSelectedTime("");
              }}
              className="px-4 py-2 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold transition"
            >
              ← Kembali ke Form Booking
            </button>

            {activeBooking.id && (
              <button
                type="button"
                onClick={() => refreshBookingDetail(activeBooking.id)}
                className="text-xs underline text-lentera-leather hover:text-lentera-charcoal"
              >
                Perbarui Status
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Intro & Cek Kode Booking */}
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <div className="space-y-1">
          <span className="text-xs uppercase tracking-wider text-lentera-leather font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-lentera-brass" />
            Reservasi Online • Klasik, Hangat & Rapi
          </span>
          <h1 className="text-2xl font-bold">Booking Kursi Lentera Barbershop</h1>
          <p className="text-xs text-lentera-leather">
            Buka Rabu – Senin pukul 09:00 – 20:00 WIB (Istirahat 12:00–13:00 & 18:00–19:00 • Selasa & Tanggal Merah Libur).
          </p>
        </div>

        {/* Banner Promo Paket PRD Bagian 18.2 */}
        <div className="bg-lentera-cream border border-lentera-brass rounded-lg px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
          <Tag className="w-4 h-4 text-lentera-olive shrink-0" />
          <span>
            <strong>Promo Paket Otomatis:</strong> Pilih <strong>Potong Rambut & Styling + Creambath</strong> sekaligus untuk otomatis mendapat <strong>diskon 5%</strong>!
          </span>
        </div>

        {/* Cek Status / Unggah Ulang Bukti Booking */}
        <form onSubmit={handleLookupBooking} className="pt-2 border-t border-lentera-brass/30 flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Sudah booking? Masukkan Kode Booking untuk cek status / unggah bukti"
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs"
          />
          <button
            type="submit"
            disabled={lookingUp}
            className="px-3.5 py-2 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Search className="w-3.5 h-3.5" />
            {lookingUp ? "Mencari..." : "Cek Booking"}
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick px-4 py-3 rounded-lg text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleBookingSubmit} className="space-y-5">
        {/* 1. PILIH LAYANAN */}
        <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Scissors className="w-4 h-4 text-lentera-leather" />
            1. Pilih Layanan
          </h2>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {services.map((srv) => {
              const checked = selectedServiceIds.includes(srv.id);
              return (
                <label
                  key={srv.id}
                  className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition text-xs ${
                    checked
                      ? "bg-lentera-cream border-lentera-charcoal ring-1 ring-lentera-charcoal"
                      : "bg-lentera-cream/50 border-lentera-brass/50 hover:border-lentera-leather"
                  }`}
                >
                  <span className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleService(srv.id)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block text-sm text-lentera-charcoal">{srv.name}</strong>
                      <span className="text-lentera-leather">{srv.duration_minutes} menit</span>
                    </span>
                  </span>
                  <span className="font-bold text-sm text-lentera-charcoal">{formatRupiah(srv.price)}</span>
                </label>
              );
            })}
          </div>

          {/* Rincian Subtotal, Diskon Paket, dan Total (Bagian 18.2) */}
          <div className="pt-3 border-t border-lentera-brass/30 space-y-1.5 text-xs">
            <div className="flex justify-between text-lentera-leather">
              <span>Total Durasi: <strong>{pricingSummary.totalDuration} menit</strong></span>
              <span>Subtotal: <strong className="font-mono">{formatRupiah(pricingSummary.subtotal)}</strong></span>
            </div>

            {pricingSummary.discountAmount > 0 && (
              <div className="bg-lentera-olive/10 border border-lentera-olive/40 rounded px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-lentera-olive font-semibold">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  {pricingSummary.discountLabel}
                </span>
                <span className="font-mono">-{formatRupiah(pricingSummary.discountAmount)}</span>
              </div>
            )}

            <div className="flex justify-between items-center pt-1 text-sm font-bold text-lentera-charcoal">
              <span>Total Harga</span>
              <span className="font-mono text-base text-lentera-olive">{formatRupiah(pricingSummary.total)}</span>
            </div>
          </div>
        </section>

        {/* 2. PILIH BARBER, TANGGAL & JAM */}
        <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Calendar className="w-4 h-4 text-lentera-leather" />
            2. Pilih Barber, Tanggal & Jam
          </h2>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Tanggal Kunjungan</label>
              <input
                type="date"
                required
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Barber (Harga Sama Semua Barber)
                </label>
                <select
                  value={selectedBarberId}
                  onChange={(e) => setSelectedBarberId(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
                >
                  <option value="ANY">Siapa Saja (Otomatis)</option>
                  {barbers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — Pengalaman {Math.max(1, Number(b.experience_years) || 1)} Tahun
                    </option>
                  ))}
                </select>
              </div>

              {selectedBarberId !== "ANY" && (() => {
                const chosenBarber = barbers.find((b) => b.id === selectedBarberId);
                if (!chosenBarber) return null;
                const expYears = Math.max(1, Number(chosenBarber.experience_years) || 1);
                return (
                  <div className="bg-lentera-cream border border-lentera-brass rounded-lg p-3.5 flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-lg overflow-hidden border border-lentera-brass bg-lentera-ivory shrink-0 flex items-center justify-center">
                      {chosenBarber.photo_url ? (
                        <img
                          src={chosenBarber.photo_url}
                          alt={chosenBarber.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-7 h-7 text-lentera-leather" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1 text-xs">
                      <div className="font-bold text-sm text-lentera-charcoal truncate">
                        {chosenBarber.name}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-lentera-leather">
                        <span>
                          Umur:{" "}
                          <strong className="text-lentera-charcoal">
                            {chosenBarber.age ? `${chosenBarber.age} Tahun` : "-"}
                          </strong>
                        </span>
                        <span>
                          Gender:{" "}
                          <strong className="text-lentera-charcoal">
                            {chosenBarber.gender || "-"}
                          </strong>
                        </span>
                        <span>
                          Pengalaman:{" "}
                          <strong className="text-lentera-charcoal">{expYears} Tahun</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {closedReason ? (
            <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-3 rounded text-xs font-medium">
              {closedReason}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-lentera-leather" />
                Slot Jam Tersedia
              </label>
              {pricingSummary.totalDuration <= 0 ? (
                <p className="text-xs text-lentera-leather italic">
                  Pilih minimal satu layanan di atas untuk melihat slot jam yang tersedia.
                </p>
              ) : loadingSlots ? (
                <p className="text-xs text-lentera-leather">Memeriksa slot jam...</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-xs text-lentera-brick font-medium">
                  Tidak ada barber yang tersedia di tanggal ini untuk durasi {pricingSummary.totalDuration} menit. Silakan pilih tanggal lain.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {availableSlots.map((slot, idx) => {
                    const rawTime = extractSlotTime(slot);
                    const mins = timeToMinutes(rawTime);
                    const label = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(
                      mins % 60
                    ).padStart(2, "0")}`;
                    const active = selectedTime === rawTime;
                    return (
                      <button
                        type="button"
                        key={`${rawTime}-${slot.barber_id || idx}`}
                        onClick={() => setSelectedTime(rawTime)}
                        className={`py-2 px-2 rounded text-xs font-mono border text-center transition ${
                          active
                            ? "bg-lentera-charcoal text-lentera-ivory border-lentera-charcoal font-bold"
                            : "bg-lentera-cream text-lentera-charcoal border-lentera-brass/60 hover:border-lentera-leather"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. DATA PELANGGAN & METODE PEMBAYARAN */}
        <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <User className="w-4 h-4 text-lentera-leather" />
            3. Data Pelanggan & Pembayaran
          </h2>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                placeholder="Contoh: Budi Santoso"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Nomor WhatsApp / HP</label>
              <input
                type="tel"
                required
                placeholder="08xxxxxxxxxx"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Metode Pembayaran</label>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  { id: "qris", label: "QRIS (Kode Unik)" },
                  { id: "bank_transfer", label: "Transfer BCA (Kode Unik)" },
                  { id: "cash", label: "Bayar di Tempat (Tunai)" },
                ] as const
              ).map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => setPaymentType(m.id)}
                  className={`py-2.5 px-3 rounded border font-semibold transition ${
                    paymentType === m.id
                      ? "bg-lentera-charcoal text-lentera-ivory border-lentera-charcoal"
                      : "bg-lentera-cream text-lentera-charcoal border-lentera-brass/60 hover:border-lentera-leather"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {paymentType !== "cash" && (
              <p className="text-[11px] text-lentera-leather mt-1.5">
                Pembayaran online otomatis ditambahkan kode unik 2 digit (01–99) pada halaman konfirmasi untuk memudahkan verifikasi mutasi kasir.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || selectedServiceIds.length === 0 || !selectedTime || Boolean(closedReason)}
            className="w-full py-3 rounded bg-lentera-charcoal hover:bg-lentera-leather disabled:opacity-50 text-lentera-ivory font-bold text-sm transition"
          >
            {submitting ? "Memproses Booking..." : `Buat Booking (${formatRupiah(pricingSummary.total)})`}
          </button>
        </section>
      </form>
    </div>
  );
}