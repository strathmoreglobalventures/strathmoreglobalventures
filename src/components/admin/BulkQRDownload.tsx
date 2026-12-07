import { useState, useCallback } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Download, QrCode, Loader2, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import JSZip from "jszip";

const PUBLISHED_URL = "https://sgvnigeria.com";

interface CustomerForQR {
  id: string;
  unique_id: number;
  full_name: string;
  address?: string | null;
}

interface BulkQRDownloadProps {
  customers: CustomerForQR[];
  label?: string;
}

// Direct canvas QR rendering — no React, no timing issues, fully synchronous result.
async function renderQRToCanvas(verifyUrl: string, size: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, verifyUrl, {
    width: size,
    margin: 2,
    errorCorrectionLevel: "H",
    color: { dark: "#000000", light: "#ffffff" },
  });
  return canvas;
}

async function renderQRWithRetry(verifyUrl: string, size: number, maxAttempts = 3): Promise<HTMLCanvasElement> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const canvas = await renderQRToCanvas(verifyUrl, size);
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        throw new Error("Empty canvas");
      }
      return canvas;
    } catch (err) {
      lastError = err;
      // brief backoff before retry
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("QR render failed");
}


function buildExportCanvas(qrCanvas: HTMLCanvasElement, uniqueId: number, address?: string | null): HTMLCanvasElement {
  const paddedId = uniqueId.toString().padStart(5, "0");

  const addressLines: string[] = [];
  if (address) {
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

  const c = document.createElement("canvas");
  const w = 400, h = 410 + addrBlockHeight;
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(qrCanvas, (w - 300) / 2, 20, 300, 300);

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

  return c;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
}

interface FailedCustomer {
  customer: CustomerForQR;
  error: string;
}

export default function BulkQRDownload({ customers, label }: BulkQRDownloadProps) {
  const [open, setOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState("");
  const [summary, setSummary] = useState<{
    succeeded: number;
    failed: FailedCustomer[];
  } | null>(null);

  const runGeneration = useCallback(async (targets: CustomerForQR[]) => {
    if (targets.length === 0) {
      toast.error("No customers to generate QR codes for");
      return;
    }

    setGenerating(true);
    setProgress(0);
    setSummary(null);

    const zip = new JSZip();
    const failed: FailedCustomer[] = [];
    let succeeded = 0;
    const total = targets.length;
    const BATCH = 8;

    try {
      for (let i = 0; i < total; i += BATCH) {
        const batch = targets.slice(i, i + BATCH);
        const results = await Promise.allSettled(
          batch.map(async (c) => {
            const verifyUrl = `${PUBLISHED_URL}/verify/${c.unique_id}`;
            const qrCanvas = await renderQRWithRetry(verifyUrl, 300);
            const exportCanvas = buildExportCanvas(qrCanvas, c.unique_id, c.address);
            const blob = await canvasToBlob(exportCanvas);
            const paddedId = c.unique_id.toString().padStart(5, "0");
            const safeName = c.full_name.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_");
            return { name: `SGV-QR-${paddedId}-${safeName}.png`, blob, customer: c };
          })
        );

        results.forEach((r, idx) => {
          if (r.status === "fulfilled") {
            zip.file(r.value.name, r.value.blob);
            succeeded++;
          } else {
            failed.push({
              customer: batch[idx],
              error: r.reason?.message || "Unknown error",
            });
          }
        });

        setProgress(Math.min(((i + batch.length) / total) * 100, 100));
        setCurrent(batch[batch.length - 1].full_name);
        await new Promise((r) => setTimeout(r, 0));
      }

      if (succeeded > 0) {
        const content = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(content);
        const a = document.createElement("a");
        a.href = url;
        a.download = `SGV-QR-Codes-${new Date().toISOString().slice(0, 10)}.zip`;
        a.click();
        URL.revokeObjectURL(url);
      }

      setSummary({ succeeded, failed });

      if (failed.length === 0) {
        toast.success(`Downloaded ${succeeded} QR codes`);
      } else if (succeeded === 0) {
        toast.error(`All ${failed.length} QR codes failed`);
      } else {
        toast.warning(`Downloaded ${succeeded} QR codes, ${failed.length} failed`);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate QR codes");
      setSummary({ succeeded, failed });
    } finally {
      setGenerating(false);
      setProgress(0);
    }
  }, []);

  const generate = useCallback(() => runGeneration(customers), [customers, runGeneration]);
  const retryFailed = useCallback(() => {
    if (summary?.failed.length) {
      runGeneration(summary.failed.map((f) => f.customer));
    }
  }, [summary, runGeneration]);

  const handleOpenChange = (v: boolean) => {
    if (generating) return;
    setOpen(v);
    if (!v) setSummary(null);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <QrCode className="mr-1 h-3.5 w-3.5" />
        {label || "Bulk QR"}
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm">Bulk QR Code Download</DialogTitle>
            <DialogDescription>
              Generate and download QR codes for {customers.length} customer{customers.length !== 1 ? "s" : ""} as a ZIP file.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {!summary && (
              <div className="text-xs text-muted-foreground space-y-1">
                <p>• Each QR code links to the customer's verification page</p>
                <p>• Print at <strong>5cm × 5cm</strong> and attach to waste bin</p>
                <p>• Files named: SGV-QR-[ID]-[Name].png</p>
              </div>
            )}

            {generating && (
              <div className="space-y-2">
                <Progress value={progress} className="h-2" />
                <p className="text-xs text-muted-foreground text-center">
                  {Math.round(progress)}% — {current}
                </p>
              </div>
            )}

            {summary && !generating && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-border bg-muted/30 p-3 text-center">
                    <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-primary" />
                    <p className="text-xl font-semibold text-foreground">{summary.succeeded}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Succeeded</p>
                  </div>
                  <div className="rounded-md border border-border bg-muted/30 p-3 text-center">
                    <AlertTriangle className={`h-5 w-5 mx-auto mb-1 ${summary.failed.length > 0 ? "text-destructive" : "text-muted-foreground"}`} />
                    <p className="text-xl font-semibold text-foreground">{summary.failed.length}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Failed</p>
                  </div>
                </div>

                {summary.failed.length > 0 && (
                  <>
                    <div className="max-h-32 overflow-auto rounded-md border border-border bg-muted/20 p-2 space-y-1">
                      {summary.failed.map((f) => (
                        <div key={f.customer.id} className="text-[11px] text-foreground flex justify-between gap-2">
                          <span className="truncate">
                            {f.customer.unique_id.toString().padStart(5, "0")} — {f.customer.full_name}
                          </span>
                          <span className="text-muted-foreground shrink-0">{f.error}</span>
                        </div>
                      ))}
                    </div>
                    <Button className="w-full" variant="outline" onClick={retryFailed}>
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Retry {summary.failed.length} Failed
                    </Button>
                  </>
                )}

                <Button className="w-full" variant="ghost" onClick={() => handleOpenChange(false)}>
                  Close
                </Button>
              </div>
            )}

            {!summary && (
              <Button className="w-full" onClick={generate} disabled={generating || customers.length === 0}>
                {generating ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating...</>
                ) : (
                  <><Download className="mr-2 h-4 w-4" />Download {customers.length} QR Codes</>
                )}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
