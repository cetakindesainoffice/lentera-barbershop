"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, FileSpreadsheet, FileDown, BarChart3, ShieldAlert } from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);

const escapeHtml = (val: unknown) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export default function LaporanBulananPage() {
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    setSelectedMonth(ym);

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

  useEffect(() => {
    async function loadMonthReport() {
      if (!selectedMonth || !sessionUser || profile?.role !== "admin") return;
      setLoading(true);

      const [yearStr, monthStr] = selectedMonth.split("-");
      const year = Number(yearStr);
      const month = Number(monthStr);
      const startDate = `${yearStr}-${monthStr}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

      const { data, error } = await supabase
        .from("bookings")
        .select("*, barbers(name), booking_items(*), payments(*)")
        .gte("booking_date", startDate)
        .lte("booking_date", endDate)
        .order("booking_date", { ascending: true })
        .order("start_time", { ascending: true });

      if (!error && data) {
        setRows(data);
      } else {
        setRows([]);
      }
      setLoading(false);
    }

    loadMonthReport();
  }, [selectedMonth, sessionUser, profile]);

  const summary = useMemo(() => {
    let totalBookings = rows.length;
    let paidCount = 0;
    let paidRevenue = 0;
    let cancelledOrExpired = 0;
    const byMethod: Record<string, number> = { qris: 0, bank_transfer: 0, cash: 0 };

    for (const bk of rows) {
      if (["cancelled", "expired"].includes(bk.status)) {
        cancelledOrExpired += 1;
      }
      const pay = Array.isArray(bk.payments) ? bk.payments[0] : bk.payments;
      if (pay?.status === "paid") {
        paidCount += 1;
        paidRevenue += Number(bk.total_price || 0);
        const mType = pay.payment_type || "cash";
        byMethod[mType] = (byMethod[mType] || 0) + Number(bk.total_price || 0);
      }
    }

    return { totalBookings, paidCount, paidRevenue, cancelledOrExpired, byMethod };
  }, [rows]);

  const handleExportExcel = () => {
    const tableRowsHtml = rows
      .map((bk) => {
        const pay = Array.isArray(bk.payments) ? bk.payments[0] : bk.payments;
        const serviceList = (bk.booking_items || [])
          .map((i: any) => i.service_name_snapshot)
          .join(" + ");

        return `
          <tr>
            <td>${escapeHtml(bk.booking_code)}</td>
            <td>${escapeHtml(bk.booking_date)}</td>
            <td>${escapeHtml(String(bk.start_time || "").slice(0, 5))}</td>
            <td>${escapeHtml(String(bk.end_time || "").slice(0, 5))}</td>
            <td>${escapeHtml(bk.customer_name)}</td>
            <td>${escapeHtml(bk.customer_phone)}</td>
            <td>${escapeHtml(bk.barbers?.name || "-")}</td>
            <td>${escapeHtml(bk.is_walk_in ? "Walk-in" : "Online")}</td>
            <td>${escapeHtml(serviceList)}</td>
            <td style="text-align:right;">${Number(bk.subtotal_price ?? bk.total_price)}</td>
            <td style="text-align:right;">${Number(bk.discount_amount ?? 0)}</td>
            <td style="text-align:right;">${Number(bk.total_price)}</td>
            <td>${escapeHtml(pay?.payment_type || "-")}</td>
            <td>${escapeHtml(pay?.status || "-")}</td>
            <td>${escapeHtml(bk.status)}</td>
          </tr>
        `;
      })
      .join("");

    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <style>
          table { border-collapse: collapse; width: 100%; font-family: Arial, sans-serif; font-size: 11pt; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
          th { background-color: #f1f5f9; font-weight: bold; }
          .summary-box { margin-bottom: 14px; font-family: Arial, sans-serif; }
        </style>
      </head>
      <body>
        <div class="summary-box">
          <h2>Laporan Bulanan Lentera Barbershop (${escapeHtml(selectedMonth)})</h2>
          <p>
            <strong>Pendapatan Lunas:</strong> ${escapeHtml(formatRupiah(summary.paidRevenue))} |
            <strong>Transaksi Lunas:</strong> ${summary.paidCount} |
            <strong>Total Booking:</strong> ${summary.totalBookings} |
            <strong>Batal/Kedaluwarsa:</strong> ${summary.cancelledOrExpired}
          </p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Kode Booking</th>
              <th>Tanggal</th>
              <th>Jam Mulai</th>
              <th>Jam Selesai</th>
              <th>Pelanggan</th>
              <th>No HP</th>
              <th>Barber</th>
              <th>Tipe</th>
              <th>Layanan</th>
              <th>Subtotal</th>
              <th>Diskon</th>
              <th>Total Layanan</th>
              <th>Metode Bayar</th>
              <th>Status Bayar</th>
              <th>Status Booking</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob(["\uFEFF" + excelHtml], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `laporan-lentera-${selectedMonth || "bulanan"}.xls`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    window.print();
  };

  if (authLoading) {
    return <div className="text-center py-12 text-lentera-leather">Memuat laporan...</div>;
  }

  if (!sessionUser || profile?.role !== "admin") {
    return (
      <div className="bg-lentera-brick/10 border border-lentera-brick text-lentera-brick p-6 rounded-lg text-center space-y-3">
        <ShieldAlert className="w-8 h-8 mx-auto" />
        <p className="font-bold">Khusus Akun Admin</p>
        <p className="text-sm">Halaman laporan bulanan hanya dapat diakses oleh akun Admin.</p>
        <Link href="/kasir" className="inline-block px-4 py-2 bg-lentera-charcoal text-lentera-ivory rounded text-xs">
          Kembali ke Panel Kasir
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4 print:border-none print:p-0">
        <div>
          <span className="text-xs uppercase tracking-wider text-lentera-leather font-semibold">
            Rekap & Ekspor Data
          </span>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-lentera-leather print:hidden" />
            Laporan Bulanan ({selectedMonth})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 rounded bg-lentera-cream border border-lentera-brass/60 text-xs font-medium"
          />
          <button
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            className="px-4 py-2 rounded bg-lentera-olive disabled:opacity-50 text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Ekspor Excel (.xls)
          </button>
          <button
            onClick={handleExportPdf}
            disabled={rows.length === 0}
            className="px-4 py-2 rounded bg-lentera-charcoal disabled:opacity-50 text-lentera-ivory hover:bg-lentera-leather text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <FileDown className="w-4 h-4" />
            Ekspor PDF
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

      {/* Ringkasan KPI */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-4">
          <span className="text-xs text-lentera-leather">Pendapatan Lunas</span>
          <div className="text-xl font-bold text-lentera-olive mt-1">
            {formatRupiah(summary.paidRevenue)}
          </div>
          <span className="text-[11px] text-lentera-leather">
            QRIS: {formatRupiah(summary.byMethod.qris || 0)} • BCA: {formatRupiah(summary.byMethod.bank_transfer || 0)} • Tunai: {formatRupiah(summary.byMethod.cash || 0)}
          </span>
        </div>

        <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-4">
          <span className="text-xs text-lentera-leather">Transaksi Lunas</span>
          <div className="text-xl font-bold text-lentera-charcoal mt-1">{summary.paidCount}</div>
          <span className="text-[11px] text-lentera-leather">Dari {summary.totalBookings} total booking</span>
        </div>

        <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-4">
          <span className="text-xs text-lentera-leather">Total Booking</span>
          <div className="text-xl font-bold text-lentera-charcoal mt-1">{summary.totalBookings}</div>
          <span className="text-[11px] text-lentera-leather">Online & Walk-in</span>
        </div>

        <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-4">
          <span className="text-xs text-lentera-leather">Batal / Kedaluwarsa</span>
          <div className="text-xl font-bold text-lentera-brick mt-1">{summary.cancelledOrExpired}</div>
          <span className="text-[11px] text-lentera-leather">Tidak masuk pendapatan</span>
        </div>
      </div>

      {/* Tabel Rincian Transaksi */}
      <div className="bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-5 overflow-x-auto print:border-none print:p-0">
        <h2 className="text-base font-bold mb-3">Rincian Transaksi ({selectedMonth})</h2>
        {loading ? (
          <p className="text-sm text-lentera-leather">Memuat data laporan...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-lentera-leather italic">Belum ada data booking pada bulan ini.</p>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-lentera-brass/50 text-lentera-leather">
                <th className="py-2 pr-3">Kode</th>
                <th className="py-2 pr-3">Tanggal & Jam</th>
                <th className="py-2 pr-3">Pelanggan</th>
                <th className="py-2 pr-3">Barber</th>
                <th className="py-2 pr-3">Layanan</th>
                <th className="py-2 pr-3 text-right">Total</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lentera-brass/25">
              {rows.map((bk) => {
                const pay = Array.isArray(bk.payments) ? bk.payments[0] : bk.payments;
                return (
                  <tr key={bk.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{bk.booking_code}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {bk.booking_date} {String(bk.start_time || "").slice(0, 5)}
                    </td>
                    <td className="py-2.5 pr-3">{bk.customer_name}</td>
                    <td className="py-2.5 pr-3">{bk.barbers?.name || "-"}</td>
                    <td className="py-2.5 pr-3">
                      {(bk.booking_items || []).map((i: any) => i.service_name_snapshot).join(", ")}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold">{formatRupiah(bk.total_price)}</td>
                    <td className="py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          pay?.status === "paid"
                            ? "bg-lentera-olive/20 text-lentera-olive"
                            : "bg-lentera-cream text-lentera-charcoal"
                        }`}
                      >
                        {pay?.status === "paid" ? "LUNAS" : bk.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}