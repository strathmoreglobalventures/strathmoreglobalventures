import { useState, useRef, useCallback, useEffect } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, QrCode, MessageCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

interface CustomerQRCodeProps {
  customerId: string;
  uniqueId: number;
  customerName: string;
  whatsappNumber: string | null;
  mobileNumber: string | null;
  address?: string | null;
}

const PUBLISHED_URL = "https://sgvnigeria.com";

const isCanvasBlank = (canvas: HTMLCanvasElement): boolean => {
  if (!canvas.width || !canvas.height) return true;
  const ctx = canvas.getContext("2d");
  if (!ctx) return true;
  // Sample center pixel block — a real QR will have non-white pixels
  try {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < data.length; i += 4) {
      // any non-white-ish pixel
      if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) return false;
    }
    return true;
  } catch {
    return false;
  }
};

const renderQRWithRetry = async (canvas: HTMLCanvasElement, url: string, size: number, maxAttempts = 3) => {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await QRCode.toCanvas(canvas, url, {
        width: size,
        margin: 2,
        errorCorrectionLevel: "H",
        color: { dark: "#000000", light: "#ffffff" },
      });
      if (!isCanvasBlank(canvas)) return;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 50 * attempt));
  }
  throw lastErr ?? new Error("QR render failed");
};

const CustomerQRCode = ({ customerId, uniqueId, customerName, whatsappNumber, mobileNumber, address }: CustomerQRCodeProps) => {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [renderError, setRenderError] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const verifyUrl = `${PUBLISHED_URL}/verify/${uniqueId}`;
  const paddedId = uniqueId.toString().padStart(5, "0");

  // Render QR code directly to canvas when dialog opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      // wait a tick for the canvas element to mount
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      if (cancelled || !canvasRef.current) return;
      try {
        await renderQRWithRetry(canvasRef.current, verifyUrl, 200);
        if (!cancelled) setRenderError(false);
      } catch (err) {
        console.error("QR render failed:", err);
        if (!cancelled) setRenderError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, verifyUrl]);

  const generateExportCanvas = useCallback((): HTMLCanvasElement | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const exportCanvas = document.createElement("canvas");
    const w = 400;
    const addressLines: string[] = [];
    if (address) {
      // wrap address to ~40 chars
      const words = address.split(/\s+/);
      let line = "";
      for (const word of words) {
        if ((line + " " + word).trim().length > 40) {
          if (line) addressLines.push(line.trim());
          line = word;
        } else {
          line = (line + " " + word).trim();
        }
      }
      if (line) addressLines.push(line.trim());
    }
    const addrBlockHeight = addressLines.length ? (addressLines.length * 16 + 8) : 0;
    const h = 410 + addrBlockHeight;
    exportCanvas.width = w;
    exportCanvas.height = h;
    const ctx = exportCanvas.getContext("2d")!;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const qrSize = 300;
    const qrX = (w - qrSize) / 2;
    ctx.drawImage(canvas, qrX, 20, qrSize, qrSize);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Customer ID: ${paddedId}`, w / 2, 350);

    let y = 378;
    if (addressLines.length) {
      ctx.fillStyle = "#374151";
      ctx.font = "13px system-ui, sans-serif";
      addressLines.forEach((ln) => {
        ctx.fillText(ln, w / 2, y);
        y += 16;
      });
      y += 4;
    }

    ctx.fillStyle = "#6b7280";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText("Strathmore Global Ventures", w / 2, y);
    ctx.fillText("LAWMA Waste Management", w / 2, y + 17);

    return exportCanvas;
  }, [paddedId, address]);

  const downloadQR = useCallback(() => {
    const exportCanvas = generateExportCanvas();
    if (!exportCanvas) return;

    const link = document.createElement("a");
    link.download = `SGV-QR-${paddedId}-${customerName.replace(/\s+/g, "_")}.png`;
    link.href = exportCanvas.toDataURL("image/png");
    link.click();
    toast.success("QR code downloaded");
  }, [generateExportCanvas, paddedId, customerName]);

  const sendViaWhatsApp = useCallback(async () => {
    const phone = whatsappNumber || mobileNumber;
    if (!phone) { toast.error("No WhatsApp number available"); return; }

    setSending(true);
    try {
      const exportCanvas = generateExportCanvas();
      if (!exportCanvas) { toast.error("Could not generate QR code"); setSending(false); return; }

      const blob = await new Promise<Blob>((resolve) =>
        exportCanvas.toBlob((b) => resolve(b!), "image/png")
      );

      const fileName = `qr-codes/${customerId}-${paddedId}.png`;
      const { error: uploadError } = await supabase.storage
        .from("email-assets")
        .upload(fileName, blob, { contentType: "image/png", upsert: true });

      let imageUrl = "";
      if (!uploadError) {
        const { data: urlData } = supabase.storage.from("email-assets").getPublicUrl(fileName);
        imageUrl = urlData.publicUrl;
      }

      const cleanPhone = phone.replace(/\D/g, "").replace(/^0/, "234");
      const message = `*SGV Waste Management - Your Bin QR Code*\n\nDear ${customerName},\nCustomer ID: ${paddedId}${address ? `\nAddress: ${address}` : ""}\n\n*Action Required: Paste this QR code on your bin(s) as soon as possible — before the next packing round.*\n\nUnder our new digital waste management innovation, the rule is simple: *No QR code on bin, no waste packing — even if you have paid.* Our waste packers must scan the QR code on every bin to confirm the household is a registered, paid-up customer.\n\nPlease print this QR code at *5cm x 5cm* (about 2 inches x 2 inches) and attach it firmly to your waste bin.\n\n*IMPORTANT — Protect Your QR Code*\nEnsure the printed QR code is properly *laminated or covered* to protect it against rain, sunlight, and adverse weather conditions. This QR code serves as your *official badge* as a registered customer under our digital waste management innovation. It must remain scannable at all times.\n\nYour verification link:\n${verifyUrl}${imageUrl ? `\n\nDownload your QR code:\n${imageUrl}` : ""}\n\nFor enquiries: 08060799568, 08023123672\n_Strathmore Global Ventures_`;
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`, "_blank");
      toast.success("WhatsApp opened with QR code");
    } catch (err) {
      toast.error("Failed to prepare QR code");
      console.error(err);
    } finally {
      setSending(false);
    }
  }, [customerName, paddedId, verifyUrl, whatsappNumber, mobileNumber, generateExportCanvas, customerId]);

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 px-2 text-[10px] gap-1 text-primary hover:bg-primary/10"
        onClick={() => setOpen(true)}
      >
        <QrCode className="h-3 w-3" />
        QR Code
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle className="text-center text-sm">Bin QR Code</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="p-4 bg-white rounded-lg">
              <canvas
                ref={canvasRef}
                width={200}
                height={200}
                className="block"
                aria-label={`QR code for customer ${paddedId}`}
              />
              {renderError && (
                <p className="text-[10px] text-destructive mt-2 text-center">QR render failed — close and reopen.</p>
              )}
            </div>
            <div className="text-center">
              <p className="font-bold text-sm text-foreground font-mono">ID: {paddedId}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Print at 5cm × 5cm and stick to bin</p>
            </div>
            <div className="flex gap-2 w-full">
              <Button size="sm" variant="outline" className="flex-1 gap-1.5" onClick={downloadQR} disabled={renderError}>
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1 gap-1.5 text-green-600 border-green-600/30 hover:bg-green-50 dark:hover:bg-green-950"
                onClick={sendViaWhatsApp}
                disabled={sending || renderError}
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                WhatsApp
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CustomerQRCode;
