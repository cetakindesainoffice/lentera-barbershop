"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Printer, FileDown, ArrowLeft } from "lucide-react";

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);

function ReceiptContent() {
  const params = useParams();
  const router = useRouter();
  const bookingId = params.id as string;

  const [receipt, setReceipt] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReceipt = async (incrementPrint = false) => {
    const { data, error } = await supabase.rpc("get_receipt", {
      p_booking_id: bookingId,
      p_increment_print: incrementPrint,
    });
    if (!error && data) {
      setReceipt(data);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (bookingId) fetchReceipt(false);
  }, [bookingId]);

  const handlePrintOrPdf = async () => {
    await fetchReceipt(true);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  if (loading) {
    return <div className="text-center py-12 text-lentera-leather">Menyiapkan struk...</div>;
  }

  if (!receipt) {
    return <div className="text-center py-12 text-lentera-brick">Data struk tidak ditemukan.</div>;
  }

  const paperWidthMm = Number(receipt.shop?.receipt_paper_mm || 80);
  const isPaid = receipt.payment_status === "paid";

  return (
    <div className="space-y-6">
      {/* Aturan ukuran kertas thermal */}
      <style jsx global>{`
        @media print {
          @page {
            size: ${paperWidthMm}mm auto;
            margin: 2mm;
          }
          body {
            width: ${paperWidthMm}mm;
          }
        }
      `}</style>

      {/* Toolbar Aksi (Disembunyikan saat cetak / simpan PDF) */}
      <div className="no-print bg-lentera-ivory border border-lentera-brass/60 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => router.push("/kasir")}
          className="px-3 py-2 rounded border border-lentera-leather text-lentera-leather text-xs font-semibold flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Kasir
        </button>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handlePrintOrPdf}
            className="px-4 py-2 rounded bg-lentera-charcoal hover:bg-lentera-leather text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Printer className="w-4 h-4" />
            Cetak Struk ({paperWidthMm}mm)
          </button>
          <button
            onClick={handlePrintOrPdf}
            className="px-4 py-2 rounded bg-lentera-leather hover:bg-lentera-caramel text-lentera-ivory text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <FileDown className="w-4 h-4" />
            Simpan PDF
          </button>
        </div>
      </div>

      {/* KERTAS STRUK THERMAL (80mm) */}
      <div
        style={{ maxWidth: `${paperWidthMm}mm` }}
        className="mx-auto bg-white text-black p-4 font-mono text-xs leading-relaxed border border-gray-300 print:border-none print:p-0 shadow-sm print:shadow-none"
      >
        {/* Logo & Nama Toko */}
        <div className="text-center border-b border-dashed border-black pb-2.5 mb-2.5">
          <div className="font-bold text-sm tracking-widest uppercase">
            {receipt.shop?.shop_name || "LENTERA BARBERSHOP"}
          </div>
          <div className="text-[10px] mt-0.5">
            {receipt.shop?.shop_address || "Komplek Departemen Keuangan, Jl. Ciremai Raya No. 10"}
          </div>
          <div className="text-[10px]">Telp/WA: {receipt.shop?.shop_phone || "082130229780"}</div>
          {receipt.is_copy && (
            <div className="mt-1.5 inline-block border border-black px-2 py-0.5 font-bold text-[10px]">
              *** SALINAN ***
            </div>
          )}
        </div>

        {/* Info Transaksi */}
        <div className="space-y-0.5 border-b border-dashed border-black pb-2.5 mb-2.5 text-[11px]">
          <div className="flex justify-between">
            <span>Kode:</span>
            <span className="font-bold">{receipt.booking_code}</span>
          </div>
          <div className="flex justify-between">
            <span>Jadwal:</span>
            <span>
              {receipt.booking_date} {String(receipt.start_time).slice(0, 5)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Pelanggan:</span>
            <span>{receipt.customer_name}</span>
          </div>
          <div className="flex justify-between">
            <span>Barber:</span>
            <span>{receipt.barber_name}</span>
          </div>
          <div className="flex justify-between">
            <span>Kasir:</span>
            <span>{receipt.cashier_name}</span>
          </div>
        </div>

        {/* Daftar Layanan */}
        <div className="space-y-1.5 border-b border-dashed border-black pb-2.5 mb-2.5 text-[11px]">
          {receipt.items?.map((item: any, idx: number) => (
            <div key={idx} className="flex justify-between gap-2">
              <span>{item.name}</span>
              <span className="shrink-0">{formatRupiah(item.price)}</span>
            </div>
          ))}
        </div>

        {/* Rincian Total (Tanpa menampilkan kode unik secara terpisah) */}
        <div className="space-y-1 border-b border-dashed border-black pb-2.5 mb-2.5 text-[11px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatRupiah(receipt.subtotal_price)}</span>
          </div>
          {receipt.discount_amount > 0 && (
            <div className="flex justify-between">
              <span>Diskon Paket (5%)</span>
              <span>-{formatRupiah(receipt.discount_amount)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-sm pt-1">
            <span>TOTAL</span>
            <span>{formatRupiah(receipt.total_price)}</span>
          </div>
          <div className="flex justify-between text-[10px] pt-1">
            <span>Metode:</span>
            <span className="uppercase">
              {receipt.payment_type === "bank_transfer"
                ? "Transfer BCA"
                : receipt.payment_type === "qris"
                ? "QRIS"
                : "Tunai"}
            </span>
          </div>
        </div>

        {/* Status Lunas / Belum Lunas */}
        <div className="text-center border-b border-dashed border-black pb-2.5 mb-2.5">
          <span className="font-bold text-sm tracking-wider">
            STATUS: {isPaid ? "LUNAS" : "BELUM LUNAS"}
          </span>
        </div>

        {/* Footer Struk */}
        <div className="text-center text-[10px] space-y-1">
          <p>{receipt.shop?.receipt_footer || "Terima kasih, sampai jumpa kembali"}</p>
          <p className="text-[9px] text-gray-600">Simpan struk ini sebagai bukti layanan</p>
        </div>
      </div>
    </div>
  );
}

export default function ReceiptPage() {
  return (
    <Suspense fallback={<div className="text-center py-12 text-lentera-leather">Menyiapkan struk...</div>}>
      <ReceiptContent />
    </Suspense>
  );
}