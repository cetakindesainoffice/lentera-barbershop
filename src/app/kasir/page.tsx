"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  CheckCircle,
  XCircle,
  Printer,
  PlusCircle,
  LogOut,
  Eye,
  Clock,
  Banknote,
  ShieldAlert,
  Settings,
} from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);

const extractSlotTime = (slot: any): string => {
  const raw = slot?.slot_time || slot?.start_time || slot?.time || "";
  return String(raw).trim();
};

const timeToMinutes = (timeStr: string): number => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return -1;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  return hh * 60 + mm;
};

const normalizeTimeWithSeconds = (timeStr: string): string => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return timeStr;
  const hh = match[1].padStart(2, "0");
  const mm = match[2].padStart(2, "0");
  const ss = (match[3] || "00").padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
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

export default function KasirPage() {
  // Auth & Profile
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard Data
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [bookings, setBookings] = useState<any[]>([]);
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [barbers, setBarbers] = useState<any[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Modal Verifikasi Pembayaran
  const [reviewModal, setReviewModal] = useState<any>(null);
  const [amountReceived, setAmountReceived] = useState<string>("");
  const [cashierNote, setCashierNote] = useState<string>("");
  const [rejectReason, setRejectReason] = useState<string>("");
  const [reviewing, setReviewing] = useState(false);

  // Modal Walk-in Baru
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [wiName, setWiName] = useState("");
  const [wiPhone, setWiPhone] = useState("");
  const [wiBarberId, setWiBarberId] = useState("ANY");
  const [wiTime, setWiTime] = useState("09:00:00");
  const [wiServiceIds, setWiServiceIds] = useState<string[]>([]);
  const [wiSubmitting, setWiSubmitting] = useState(false);

  // Modal Jadwal Ulang (Reschedule)
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [rsDate, setRsDate] = useState<string>("");
  const [rsBarberId, setRsBarberId] = useState<string>("ANY");
  const [rsTime, setRsTime] = useState<string>("");
  const [rsSlots, setRsSlots] = useState<any[]>([]);
  const [rsLoadingSlots, setRsLoadingSlots] = useState(false);
  const [rsSubmitting, setRsSubmitting] = useState(false);

  // 1. Cek Sesi Login Staf
  useEffect(() => {
    const todayStr = new Date().toISOString().split("T")[0];
    setSelectedDate(todayStr);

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

  // 2. Load Data Kasir (Antrean Verifikasi + Jadwal Harian + Master Data)
  const loadDashboard = async (dateStr: string) => {
    if (!dateStr) return;
    setLoadingData(true);

    const [bkRes, payRes, srvRes, brbRes] = await Promise.all([
      supabase
        .from("bookings")
        .select("*, barbers(name), booking_items(*), payments(*)")
        .eq("booking_date", dateStr)
        .order("start_time", { ascending: true }),
      supabase
        .from("payments")
        .select("*, bookings(id, booking_code, customer_name, customer_phone, booking_date, start_time, total_price, barbers(name))")
        .eq("status", "submitted")
        .order("created_at", { ascending: true }),
      supabase.from("services").select("*").eq("is_active", true).order("price", { ascending: false }),
      supabase.from("barbers").select("*").eq("is_active", true).order("name"),
    ]);

    if (bkRes.data) setBookings(bkRes.data);
    if (payRes.data) setPendingPayments(payRes.data);
    if (srvRes.data) setServices(srvRes.data);
    if (brbRes.data) setBarbers(brbRes.data);

    setLoadingData(false);
  };

  useEffect(() => {
    if (sessionUser && profile && ["cashier", "admin"].includes(profile.role) && selectedDate) {
      loadDashboard(selectedDate);
    }
  }, [sessionUser, profile, selectedDate]);

  // Login Handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setLoginError(error.message);
      return;
    }
    if (data.user) {
      const { data: prof, error: profError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profError) {
        setLoginError("Gagal membaca profil: " + profError.message);
        await supabase.auth.signOut();
        return;
      }

      setSessionUser(data.user);
      setProfile(prof);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    setProfile(null);
  };

  // Verifikasi Pembayaran (Setujui / Tolak)
  const openReview = (pay: any) => {
    setReviewModal(pay);
    setAmountReceived(String(pay.amount));
    setCashierNote("");
    setRejectReason("");
  };

  const submitReview = async (action: "approve" | "reject") => {
    if (!reviewModal || !sessionUser) return;
    setReviewing(true);

    const { error } = await supabase.rpc("review_payment", {
      p_payment_id: reviewModal.id,
      p_action: action,
      p_cashier_id: sessionUser.id,
      p_amount_received: action === "approve" ? Number(amountReceived) : null,
      p_note_or_reason: action === "approve" ? cashierNote : rejectReason,
    });

    setReviewing(false);

    if (error) {
      alert("Gagal memproses: " + error.message);
      return;
    }

    setReviewModal(null);
    loadDashboard(selectedDate);
  };

  // Pelunasan Tunai di Tempat
  const handleCashPaid = async (paymentId: string) => {
    if (!sessionUser) return;
    const { error } = await supabase.rpc("mark_cash_paid", {
      p_payment_id: paymentId,
      p_cashier_id: sessionUser.id,
    });
    if (error) {
      alert(error.message);
    } else {
      loadDashboard(selectedDate);
    }
  };

  // Ubah Status Booking
  const updateBookingStatus = async (bookingId: string, newStatus: string) => {
    await supabase.from("bookings").update({ status: newStatus }).eq("id", bookingId);
    loadDashboard(selectedDate);
  };

  // Handler Jadwal Ulang (Reschedule)
  const openRescheduleModal = (bk: any) => {
    setRescheduleTarget(bk);
    setRsDate(bk.booking_date);
    setRsBarberId(bk.barber_id || "ANY");
    setRsTime("");
    setRsSlots([]);
  };

  useEffect(() => {
    async function loadRescheduleSlots() {
      if (!rescheduleTarget || !rsDate) return;
      setRsLoadingSlots(true);
      setRsTime("");

      const computedFromBooking =
        rescheduleTarget.start_time && rescheduleTarget.end_time
          ? Math.max(30, timeToMinutes(rescheduleTarget.end_time) - timeToMinutes(rescheduleTarget.start_time))
          : 60;
      const durationMins = Number(
        rescheduleTarget.duration_minutes ||
          rescheduleTarget.total_duration_minutes ||
          rescheduleTarget.total_duration ||
          computedFromBooking
      );

      const { data, error } = await supabase.rpc("get_available_slots", {
        p_date: rsDate,
        p_duration_minutes: durationMins,
        p_barber_id: rsBarberId === "ANY" ? null : rsBarberId,
      });

      if (!error && Array.isArray(data)) {
        const now = new Date();
        const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const nowMinutes = now.getHours() * 60 + now.getMinutes();

        const seenMinutes = new Set<number>();
        const validSlots = data.filter((slot) => {
          const t = extractSlotTime(slot);
          if (!t) return false;
          const slotMin = timeToMinutes(t);
          if (slotMin < 0) return false;
          if (!isSlotValidForDuration(t, durationMins)) return false;

          if (rsDate === todayLocal && slotMin <= nowMinutes) {
            return false;
          }

          if (seenMinutes.has(slotMin)) return false;
          seenMinutes.add(slotMin);
          return true;
        });

        setRsSlots(validSlots);
      } else {
        setRsSlots([]);
      }
      setRsLoadingSlots(false);
    }
    loadRescheduleSlots();
  }, [rescheduleTarget, rsDate, rsBarberId]);

  const handleSubmitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rsDate || !rsTime) return;
    setRsSubmitting(true);

    const chosenSlot = rsSlots.find((s) => extractSlotTime(s) === rsTime);
    const resolvedBarberId =
      rsBarberId !== "ANY" ? rsBarberId : chosenSlot?.barber_id || rescheduleTarget.barber_id;

    const normalizedTime = normalizeTimeWithSeconds(rsTime);

    const { error } = await supabase.rpc("reschedule_booking", {
      p_booking_id: rescheduleTarget.id,
      p_new_date: rsDate,
      p_new_start_time: normalizedTime,
      p_new_barber_id: resolvedBarberId,
      p_actor_id: sessionUser?.id || null,
    });

    setRsSubmitting(false);
    if (error) {
      alert("Gagal menjadwalkan ulang: " + error.message);
      return;
    }

    setRescheduleTarget(null);
    loadDashboard(selectedDate);
  };

  // Tambah Walk-in Customer
  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wiServiceIds.length === 0) {
      alert("Pilih minimal 1 layanan untuk walk-in.");
      return;
    }
    setWiSubmitting(true);

    const { error } = await supabase.rpc("create_booking", {
      p_customer_name: wiName.trim() || "Pelanggan Walk-in",
      p_customer_phone: wiPhone.trim() || "-",
      p_service_ids: wiServiceIds,
      p_booking_date: selectedDate,
      p_start_time: wiTime,
      p_payment_type: "cash",
      p_barber_id: wiBarberId === "ANY" ? null : wiBarberId,
      p_customer_id: null,
      p_is_walk_in: true,
    });

    setWiSubmitting(false);

    if (error) {
      alert("Gagal menambah walk-in: " + error.message);
      return;
    }

    setWalkInOpen(false);
    setWiName("");
    setWiPhone("");
    setWiServiceIds([]);
    loadDashboard(selectedDate);
  };

  // Hitung Pendapatan Lunas Hari Ini (Tanpa kode unik)
  const dailyRevenue = bookings
    .filter((b) => b.payments?.[0]?.status === "paid" || b.payments?.status === "paid")
    .reduce((sum, b) => sum + b.total_price, 0);

  if (authLoading) {
    return <div className="text-center py-12 text-lentera-leather">Memeriksa akses staf...</div>;
  }

  // Form Login Staf
  if (!sessionUser) {
    return (
      <div className="max-w-md mx-auto bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-6 shadow-sm space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Login Panel Staf</h1>
          <p className="text-xs text-lentera-leather mt-1">Khusus Kasir & Admin Lentera Barbershop</p>
        </div>

        {loginError && (
          <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-3 rounded text-xs">
            {loginError}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-lentera-leather mb-1">Email Staf</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-lentera-leather mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded bg-lentera-charcoal hover:bg-lentera-leather text-lentera-ivory font-semibold text-sm transition"
          >
            Masuk ke Panel Kasir
          </button>
        </form>
      </div>
    );
  }

  // Tolak jika akun bukan kasir atau admin
  if (!profile || !["cashier", "admin"].includes(profile.role)) {
    return (
      <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-6 rounded-lg text-center space-y-3">
        <ShieldAlert className="w-8 h-8 mx-auto" />
        <p className="font-bold">Akses Ditolak</p>
        <p className="text-sm">Akun Anda tidak memiliki hak akses Kasir atau Admin.</p>
        <button onClick={handleLogout} className="px-4 py-2 bg-lentera-charcoal text-lentera-ivory rounded text-xs">
          Keluar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Panel Staf */}
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-lentera-leather font-semibold">
            {profile.role === "admin" ? "Administrator" : "Kasir Bertugas"} • {profile.full_name}
          </span>
          <h1 className="text-2xl font-bold">Panel Operasional Kasir</h1>
        </div>

        <div className="flex items-center gap-2.5">
          {profile.role === "admin" && (
            <Link
              href="/admin"
              className="px-3.5 py-2 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Settings className="w-4 h-4" />
              Pengaturan Admin
            </Link>
          )}
          <button
            onClick={handleLogout}
            className="px-3.5 py-2 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 hover:bg-lentera-brick transition"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>

      {/* ANTREAN VERIFIKASI PEMBAYARAN ONLINE */}
      <section className="bg-lentera-ivory border-2 border-lentera-brass rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Clock className="w-5 h-5 text-lentera-caramel" />
            Antrean Verifikasi Transfer / QRIS ({pendingPayments.length})
          </h2>
          <button
            onClick={() => loadDashboard(selectedDate)}
            className="text-xs underline text-lentera-leather hover:text-lentera-charcoal"
          >
            Muat Ulang
          </button>
        </div>

        {pendingPayments.length === 0 ? (
          <p className="text-sm text-lentera-leather italic">Tidak ada bukti pembayaran yang menunggu verifikasi.</p>
        ) : (
          <div className="grid gap-3">
            {pendingPayments.map((pay) => (
              <div
                key={pay.id}
                className="bg-lentera-cream border border-lentera-brass/60 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 text-sm">
                  <div className="font-bold">
                    {pay.bookings?.customer_name}{" "}
                    <span className="font-mono text-xs text-lentera-leather">({pay.bookings?.booking_code})</span>
                  </div>
                  <div className="text-xs text-lentera-leather">
                    Jadwal: {pay.bookings?.booking_date} • {pay.bookings?.start_time?.slice(0, 5)} ({pay.bookings?.barbers?.name})
                  </div>
                  <div className="font-mono font-bold text-base text-lentera-charcoal">
                    Tagihan + Kode Unik: {formatRupiah(pay.amount)}{" "}
                    <span className="text-xs font-normal text-lentera-leather">
                      ({pay.payment_type === "qris" ? "QRIS" : "BCA"})
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {pay.proof_url && (
                    <a
                      href={pay.proof_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded border border-lentera-leather text-lentera-leather text-xs font-semibold flex items-center gap-1 hover:bg-lentera-leather hover:text-lentera-ivory transition"
                    >
                      <Eye className="w-4 h-4" />
                      Lihat Bukti
                    </a>
                  )}
                  <button
                    onClick={() => openReview(pay)}
                    className="px-4 py-2 rounded bg-lentera-olive text-lentera-ivory text-xs font-semibold hover:opacity-90 transition"
                  >
                    Verifikasi
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* JADWAL HARIAN, WALK-IN & PENDAPATAN */}
      <section className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lentera-brass/30 pb-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold">Jadwal Harian</h2>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 rounded bg-lentera-cream border border-lentera-brass/60 text-sm"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="block text-[10px] uppercase text-lentera-leather">Pendapatan Lunas</span>
              <span className="font-bold text-sm text-lentera-olive">{formatRupiah(dailyRevenue)}</span>
            </div>
            <button
              onClick={() => setWalkInOpen(true)}
              className="px-4 py-2 rounded bg-lentera-charcoal hover:bg-lentera-leather text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <PlusCircle className="w-4 h-4" />
              Walk-in Baru
            </button>
          </div>
        </div>

        {loadingData ? (
          <p className="text-sm text-lentera-leather">Memuat jadwal...</p>
        ) : bookings.length === 0 ? (
          <p className="text-sm text-lentera-leather italic py-4 text-center">Belum ada jadwal pada tanggal ini.</p>
        ) : (
          <div className="space-y-3">
            {bookings.map((bk) => {
              const pay = Array.isArray(bk.payments) ? bk.payments[0] : bk.payments;
              const isPaid = pay?.status === "paid";
              const isCompleted = bk.status === "completed";
              return (
                <div
                  key={bk.id}
                  className="bg-lentera-cream/80 border border-lentera-brass/50 rounded-lg p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-base">
                          {bk.start_time.slice(0, 5)} – {bk.end_time.slice(0, 5)}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-lentera-charcoal text-lentera-ivory">
                          {bk.barbers?.name}
                        </span>
                        {bk.is_walk_in && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-lentera-caramel/20 text-lentera-leather font-bold">
                            WALK-IN
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-base mt-1">
                        {bk.customer_name}{" "}
                        <span className="text-xs font-normal text-lentera-leather">({bk.booking_code})</span>
                      </div>
                      <div className="text-xs text-lentera-leather mt-0.5">
                        Layanan: {bk.booking_items?.map((i: any) => i.service_name_snapshot).join(", ")}
                      </div>
                    </div>

                    <div className="text-right space-y-1">
                      <div className="font-bold text-base">{formatRupiah(bk.total_price)}</div>
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded ${
                          isPaid
                            ? "bg-lentera-olive/20 text-lentera-olive"
                            : "bg-lentera-brick/15 text-lentera-brick"
                        }`}
                      >
                        {isPaid ? "LUNAS" : "BELUM LUNAS"} ({pay?.payment_type?.toUpperCase()})
                      </span>
                    </div>
                  </div>

                  {/* Tombol Aksi Kasir */}
                  <div className="pt-2 border-t border-lentera-brass/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={bk.status}
                        onChange={(e) => updateBookingStatus(bk.id, e.target.value)}
                        className="px-2.5 py-1.5 rounded bg-lentera-ivory border border-lentera-brass/60 text-xs font-medium"
                      >
                        <option value="pending_payment">Menunggu Bayar</option>
                        <option value="awaiting_verification">Menunggu Verifikasi</option>
                        <option value="confirmed">Terkonfirmasi</option>
                        <option value="in_progress">Sedang Dicukur</option>
                        <option value="completed">Selesai</option>
                        <option value="no_show">Tidak Hadir (No Show)</option>
                        <option value="cancelled">Dibatalkan</option>
                      </select>

                      {!isPaid && pay?.payment_type === "cash" && (
                        <button
                          onClick={() => handleCashPaid(pay.id)}
                          className="px-3 py-1.5 rounded bg-lentera-olive text-lentera-ivory text-xs font-semibold flex items-center gap-1 hover:opacity-90"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          Terima Tunai ({formatRupiah(bk.total_price)})
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {!["cancelled", "completed", "expired"].includes(bk.status) && (
                        <button
                          onClick={() => openRescheduleModal(bk)}
                          className="px-3 py-1.5 rounded border border-lentera-leather text-lentera-leather hover:bg-lentera-leather hover:text-lentera-ivory text-xs font-semibold transition"
                        >
                          Jadwal Ulang
                        </button>
                      )}
                      {isCompleted ? (
                        <Link
                          href={`/kasir/booking/${bk.id}/struk`}
                          className="px-3 py-1.5 rounded bg-lentera-charcoal hover:bg-lentera-leather text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Struk / PDF
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="Struk hanya dapat dicetak setelah layanan selesai"
                          className="px-3 py-1.5 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 opacity-50 cursor-not-allowed"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Struk / PDF
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* MODAL VERIFIKASI PEMBAYARAN */}
      {reviewModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-lentera-ivory border border-lentera-brass rounded-lg max-w-md w-full p-5 space-y-4">
            <h3 className="text-lg font-bold">Verifikasi Pembayaran</h3>
            <p className="text-xs text-lentera-leather">
              Tagihan wajib: <strong>{formatRupiah(reviewModal.amount)}</strong> (termasuk kode unik{" "}
              {String(reviewModal.unique_code).padStart(2, "0")})
            </p>

            <div>
              <label className="block text-xs font-semibold mb-1">Nominal Diterima di Mutasi (Rp)</label>
              <input
                type="number"
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Catatan Kasir (Opsional)</label>
              <input
                type="text"
                placeholder="Contoh: Mutasi BCA masuk sesuai"
                value={cashierNote}
                onChange={(e) => setCashierNote(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                disabled={reviewing}
                onClick={() => submitReview("approve")}
                className="flex-1 py-2.5 rounded bg-lentera-olive text-lentera-ivory text-xs font-bold flex items-center justify-center gap-1"
              >
                <CheckCircle className="w-4 h-4" />
                Setujui Lunas
              </button>
            </div>

            <div className="border-t border-lentera-brass/40 pt-3 space-y-2">
              <input
                type="text"
                placeholder="Alasan penolakan (jika bukti tidak valid / kurang)"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brick/50 text-xs"
              />
              <div className="flex gap-2">
                <button
                  disabled={reviewing}
                  onClick={() => submitReview("reject")}
                  className="flex-1 py-2 rounded bg-lentera-brick text-lentera-ivory text-xs font-bold flex items-center justify-center gap-1"
                >
                  <XCircle className="w-4 h-4" />
                  Tolak Bukti
                </button>
                <button
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 rounded border border-lentera-brass text-xs"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL JADWAL ULANG (RESCHEDULE) */}
      {rescheduleTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSubmitReschedule}
            className="bg-lentera-ivory border border-lentera-brass rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold">Jadwal Ulang Booking</h3>
              <p className="text-xs text-lentera-leather">
                {rescheduleTarget.customer_name} ({rescheduleTarget.booking_code}) • Durasi{" "}
                {rescheduleTarget.duration_minutes ||
                  rescheduleTarget.total_duration_minutes ||
                  rescheduleTarget.total_duration ||
                  (rescheduleTarget.start_time && rescheduleTarget.end_time
                    ? Math.max(
                        30,
                        timeToMinutes(rescheduleTarget.end_time) -
                          timeToMinutes(rescheduleTarget.start_time)
                      )
                    : 60)}{" "}
                menit
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Baru</label>
                <input
                  type="date"
                  required
                  value={rsDate}
                  onChange={(e) => setRsDate(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Barber</label>
                <select
                  value={rsBarberId}
                  onChange={(e) => setRsBarberId(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
                >
                  <option value="ANY">Siapa Saja (Otomatis)</option>
                  {barbers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Slot Jam Tersedia</label>
              {rsLoadingSlots ? (
                <p className="text-xs text-lentera-leather">Memeriksa slot...</p>
              ) : rsSlots.length === 0 ? (
                <p className="text-xs text-lentera-brick">
                  Tidak ada slot tersedia untuk tanggal/durasi ini.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                  {rsSlots.map((slot, idx) => {
                    const slotFullTime = extractSlotTime(slot);
                    const slotMin = timeToMinutes(slotFullTime);
                    const hh = String(Math.floor(slotMin / 60)).padStart(2, "0");
                    const mm = String(slotMin % 60).padStart(2, "0");
                    const labelTime = `${hh}:${mm}`;
                    const active = rsTime === slotFullTime;
                    return (
                      <button
                        type="button"
                        key={`${slotFullTime}-${slot.barber_id || idx}`}
                        onClick={() => setRsTime(slotFullTime)}
                        className={`py-2 px-2 rounded text-xs font-mono border text-center transition ${
                          active
                            ? "bg-lentera-charcoal text-lentera-ivory border-lentera-charcoal font-bold"
                            : "bg-lentera-cream text-lentera-charcoal border-lentera-brass/60 hover:border-lentera-leather"
                        }`}
                      >
                        {labelTime}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={rsSubmitting || !rsTime}
                className="flex-1 py-2.5 rounded bg-lentera-charcoal disabled:opacity-50 text-lentera-ivory text-xs font-bold"
              >
                {rsSubmitting ? "Menyimpan..." : "Simpan Jadwal Baru"}
              </button>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2.5 rounded border border-lentera-brass text-xs"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL WALK-IN BARU */}
      {walkInOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateWalkIn}
            className="bg-lentera-ivory border border-lentera-brass rounded-lg max-w-md w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold">Tambah Pelanggan Walk-in (Tunai)</h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Pelanggan</label>
                <input
                  type="text"
                  required
                  placeholder="Nama"
                  value={wiName}
                  onChange={(e) => setWiName(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jam Mulai</label>
                <input
                  type="time"
                  step="1800"
                  required
                  value={wiTime.slice(0, 5)}
                  onChange={(e) => setWiTime(e.target.value + ":00")}
                  className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Barber</label>
              <select
                value={wiBarberId}
                onChange={(e) => setWiBarberId(e.target.value)}
                className="w-full px-3 py-2 rounded bg-lentera-cream border border-lentera-brass text-sm"
              >
                <option value="ANY">Siapa Saja (Otomatis)</option>
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Pilih Layanan</label>
              <div className="space-y-1.5">
                {services.map((s) => {
                  const checked = wiServiceIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex items-center justify-between p-2.5 rounded bg-lentera-cream border border-lentera-brass/50 text-xs cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setWiServiceIds((prev) =>
                              checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                            )
                          }
                        />
                        {s.name} ({s.duration_minutes}m)
                      </span>
                      <span className="font-bold">{formatRupiah(s.price)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={wiSubmitting}
                className="flex-1 py-2.5 rounded bg-lentera-charcoal text-lentera-ivory text-xs font-bold"
              >
                {wiSubmitting ? "Menyimpan..." : "Simpan Jadwal Walk-in"}
              </button>
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="px-4 py-2.5 rounded border border-lentera-brass text-xs"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}