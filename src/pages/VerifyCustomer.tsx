import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle, XCircle, Loader2, MapPin, Home, Calendar } from "lucide-react";
import Seo from "@/components/Seo";

interface UnpaidBill {
  billing_month: string;
  amount?: number;
  paid_amount?: number;
  outstanding?: number;
}

interface VerifyResult {
  customer_name?: string;
  customer_id: number;
  estate: string;
  street: string;
  house_number: string;
  fully_paid: boolean;
  current_month_paid: boolean;
  current_month_bill_generated: boolean;
  has_outstanding: boolean;
  unpaid_months: number;
  total_outstanding?: number;
  unpaid_breakdown?: UnpaidBill[];
  verified_at: string;
}

const VerifyCustomer = () => {
  const { uniqueId } = useParams<{ uniqueId: string }>();
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!uniqueId) { setError("No customer ID"); return; }
    setLoading(true);
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-customer-status?id=${encodeURIComponent(uniqueId)}`;
    fetch(url, {
      headers: {
        "apikey": import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
    })
      .then(r => r.json())
      .then(data => {
        if (data.error) setError(data.error);
        else setResult(data);
      })
      .catch(() => setError("Failed to verify"))
      .finally(() => setLoading(false));
  }, [uniqueId]);

  const NGN = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 0 });
  const now = new Date();
  const currentMonthLabel = now.toLocaleDateString("en-NG", { year: "numeric", month: "long" });

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Seo title="Verify Customer | SGV" description="Verify customer payment status" />
      <div className="w-full max-w-sm">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-12">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Verifying payment status...</p>
          </div>
        ) : error ? (
          <div className="text-center py-12">
            <XCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
            <h2 className="text-lg font-bold text-destructive mb-2">Verification Failed</h2>
            <p className="text-sm text-muted-foreground">{error}</p>
          </div>
        ) : result ? (
          <div className="rounded-xl border shadow-lg overflow-hidden">
            {/* Status Header */}
            <div className={`p-6 text-center ${result.fully_paid ? "bg-green-500" : result.has_outstanding ? "bg-destructive" : "bg-green-500"}`}>
              {result.fully_paid || !result.has_outstanding ? (
                <CheckCircle className="h-16 w-16 text-white mx-auto mb-3" />
              ) : (
                <XCircle className="h-16 w-16 text-white mx-auto mb-3" />
              )}
              <h1 className="text-xl font-bold text-white">
                {result.has_outstanding ? "OUTSTANDING BALANCE" : "FULLY PAID"}
              </h1>
              <p className="text-white/80 text-sm mt-1">
                {result.has_outstanding
                  ? "Unpaid bills on record"
                  : result.fully_paid
                    ? "All bills are cleared"
                    : !result.current_month_bill_generated ? "No outstanding bills" : "All bills are cleared"}
              </p>
            </div>

            {/* Customer Details */}
            <div className="p-5 bg-card space-y-3">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">Customer</p>
                <p className="font-bold text-foreground">Registered customer</p>
                <p className="text-xs text-muted-foreground font-mono">
                  ID: {result.customer_id.toString().padStart(5, "0")}
                </p>
              </div>

              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">{result.estate}</p>
                  <p className="text-xs text-muted-foreground">{result.street}</p>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Home className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <p className="text-sm text-foreground">House #{result.house_number}</p>
              </div>

              <div className="flex items-start gap-2">
                <Calendar className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-foreground">{currentMonthLabel}</p>
                  {!result.current_month_bill_generated ? (
                    <p className="text-xs font-medium text-amber-600">Bill not yet generated</p>
                  ) : (
                    <p className={`text-xs font-medium ${result.current_month_paid ? "text-green-600" : "text-destructive"}`}>
                      {result.current_month_paid ? "Current month paid" : "Current month unpaid"}
                    </p>
                  )}
                </div>
              </div>

              {result.has_outstanding && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-destructive">
                      Unpaid bills on record
                    </p>
                    {typeof result.total_outstanding === "number" && (
                      <p className="text-sm font-bold text-destructive">
                        {NGN.format(result.total_outstanding)}
                      </p>
                    )}
                  </div>

                  {result.unpaid_breakdown && result.unpaid_breakdown.length > 0 && (
                    <div className="pt-2 border-t border-destructive/20 space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-destructive/80 font-semibold">
                        Breakdown
                      </p>
                      <ul className="space-y-1">
                        {result.unpaid_breakdown.map((b) => {
                          const label = new Date(b.billing_month).toLocaleDateString("en-NG", {
                            year: "numeric",
                            month: "short",
                          });
                          return (
                            <li
                              key={b.billing_month}
                              className="flex items-center justify-between text-xs text-foreground"
                            >
                              <span className="text-muted-foreground">{label}</span>
                              <span className="font-mono font-semibold">
                                {typeof b.outstanding === "number" ? NGN.format(b.outstanding) : "Unpaid"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      {typeof result.total_outstanding === "number" && (
                        <div className="flex items-center justify-between pt-1 mt-1 border-t border-destructive/20 text-xs">
                          <span className="font-semibold text-destructive">Total Due</span>
                          <span className="font-mono font-bold text-destructive">
                            {NGN.format(result.total_outstanding)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-border">
                <p className="text-[10px] text-muted-foreground text-center">
                  Verified {new Date(result.verified_at).toLocaleString("en-NG")}
                  <br />
                  Strathmore Global Ventures • LAWMA Waste Management
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default VerifyCustomer;
