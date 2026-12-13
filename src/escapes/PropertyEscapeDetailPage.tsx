import React, { useEffect, useRef, useState } from "react";
import { AGENTS, formatPriceFull, monthlyMortgage, type Property } from "../data";
import { supabase } from "../lib/supabase";
import { apiRequest, fileToBase64 } from "../lib/api";
import { Ic, Logo, StatusBadge } from "./common";
import UnitPlan from "./UnitPlan";
import PropertyLocationMap from "./PropertyLocationMap";
import ScheduleViewingModal from "./ScheduleViewingModal";
import FullScreenChatWorkspace from "./FullScreenChatWorkspace";

type ReservationRecord = {
  id: string;
  property: Property;
  plan: "reservation" | "downpayment" | "cash";
  mop: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  dateCreated: string;
  status: "Active" | "Pending Payment" | "For Review" | "Completed" | "Expired" | "Cancelled";
  amtPaid: number;
  loanYears?: number;
  downPct?: number;
  deadline?: string;
  rejectionReason?: string;
};

type ComputationSettings = {
  label: string;
  reservation_fee: number;
  reservation_hold_hours: number;
  default_down_pct: number;
  interest_rate_pct: number;
  cash_discount_pct: number;
  promo_discount_pct: number;
  tax_and_fees_pct: number;
  installment_terms_years: number[];
  bank_transfer_instructions: string;
  ewallet_instructions: string;
};

const FALLBACK_SETTINGS: ComputationSettings = {
  label: "Sample Standard Rates (Configurable)",
  reservation_fee: 50000,
  reservation_hold_hours: 48,
  default_down_pct: 20,
  interest_rate_pct: 6.5,
  cash_discount_pct: 8,
  promo_discount_pct: 0,
  tax_and_fees_pct: 3.5,
  installment_terms_years: [5, 10, 15, 20, 25],
  bank_transfer_instructions: "BDO Account: 0012-3456-7890 (AEY Prime Escapes Realty Corp.) | BPI: 1234-5678-90",
  ewallet_instructions: "GCash / Maya: 0970-876-9224 (AEY Prime Escapes)",
};

function ReservationModal({ property, currentUser, onClose, onReserved, onReservationFinished }: {
  property: Property;
  currentUser?: { name: string; email: string; phone?: string } | null;
  onClose: () => void;
  onReserved?: (rec: ReservationRecord) => void;
  onReservationFinished?: () => void;
}) {
  const [step, setStep] = useState(1);
  const [viewingDate, setViewingDate] = useState(new Date().toISOString().slice(0, 10));
  const [viewingSlot, setViewingSlot] = useState("");
  const [viewingType, setViewingType] = useState<"site_visit" | "online_meeting">("site_visit");
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [settings, setSettings] = useState<ComputationSettings>(FALLBACK_SETTINGS);
  const [plan, setPlan] = useState<"reservation" | "downpayment" | "cash">("reservation");
  const [loanYears, setLoanYears] = useState(20);
  const [downPct, setDownPct] = useState(20);
  const [mop, setMop] = useState<"gcash" | "bank" | "">("");
  const [form, setForm] = useState({
    name: currentUser?.name || "",
    email: currentUser?.email || "",
    phone: currentUser?.phone || "",
    contact: "Email",
  });
  const [idFile, setIdFile] = useState<File | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [referenceNo, setReferenceNo] = useState("");
  const [createdRes, setCreatedRes] = useState<{ id: string; deadline: string; amount_due: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void apiRequest<{ settings: ComputationSettings }>("/api/computation-settings")
      .then((res) => {
        if (!active || !res.settings) return;
        setSettings(res.settings);
        setDownPct(res.settings.default_down_pct || 20);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const price = property.price;
  const reservationFee = settings.reservation_fee;
  const discountPct = plan === "cash" ? settings.cash_discount_pct : settings.promo_discount_pct;
  const discountAmt = Math.round((price * discountPct) / 100);
  const taxesAndFees = Math.round((price * settings.tax_and_fees_pct) / 100);
  const totalContractPrice = price - discountAmt + taxesAndFees;
  const downPaymentAmt = plan === "cash" ? totalContractPrice : Math.round((totalContractPrice * downPct) / 100);
  const remainingBalance = plan === "cash" ? 0 : Math.max(0, totalContractPrice - downPaymentAmt - reservationFee);
  const r = (settings.interest_rate_pct / 100) / 12;
  const nMonths = loanYears * 12;
  const monthly = remainingBalance > 0
    ? r > 0
      ? Math.round((remainingBalance * r * Math.pow(1 + r, nMonths)) / (Math.pow(1 + r, nMonths) - 1))
      : Math.round(remainingBalance / nMonths)
    : 0;
  const amtDueToday = plan === "cash" ? totalContractPrice : plan === "downpayment" ? downPaymentAmt : reservationFee;
  const stepLabel = ["Schedule Viewing", "Sample Computation & Plan", "Buyer Info & Valid ID", "Payment & Proof Upload", "Hold & Review Status"];

  const agentId = (property.agent as { id?: string })?.id || AGENTS.find((a) => a.name === property.agent.name)?.id || "a1";
  const VIEWING_SLOTS = ["9:00 AM", "10:30 AM", "1:00 PM", "2:00 PM", "3:30 PM", "5:00 PM"];
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let active = true;
    if (!viewingDate) return;
    setLoadingSlots(true);
    void apiRequest<{ bookedSlots: string[] }>(
      `/api/viewings/booked-slots?agentId=${encodeURIComponent(agentId)}&date=${encodeURIComponent(viewingDate)}`
    )
      .then((res) => {
        if (!active) return;
        setBookedSlots(res.bookedSlots || []);
        if (viewingSlot && res.bookedSlots?.includes(viewingSlot)) setViewingSlot("");
      })
      .catch(() => { if (active) setBookedSlots([]); })
      .finally(() => { if (active) setLoadingSlots(false); });
    return () => { active = false; };
  }, [agentId, viewingDate]);

  const handleStepContinue = async () => {
    setError("");
    if (step === 1) {
      if (!viewingDate || !viewingSlot) {
        setError("Please select a viewing date and time slot before continuing.");
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      setStep(3);
      return;
    }

    if (step === 3) {
      if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) {
        setError("Please enter your full name, email, and phone number.");
        return;
      }
      if (!idFile) {
        setError("Please upload a valid government ID.");
        return;
      }
      if (createdRes) {
        setStep(4);
        return;
      }
      setSubmitting(true);
      try {
        const b64 = await fileToBase64(idFile);
        const res = await apiRequest<{ reservation: { id: string; deadline: string; amount_due: number } }>("/api/reservations", {
          method: "POST",
          body: JSON.stringify({
            propertyId: property.id,
            agentId,
            viewingDate,
            viewingTime: viewingSlot,
            viewingType,
            plan,
            downPct,
            loanYears,
            buyerName: form.name.trim(),
            buyerEmail: form.email.trim(),
            buyerPhone: form.phone.trim(),
            preferredContact: form.contact,
            contractPrice: totalContractPrice,
            idFile: { name: idFile.name, type: idFile.type, base64: b64 },
            computation: {
              downPayment: downPaymentAmt,
              loanAmount: remainingBalance,
              monthlyAmortization: monthly,
              totalInterest: Math.max(0, monthly * nMonths - remainingBalance),
              totalPayable: downPaymentAmt + reservationFee + monthly * nMonths,
            },
          }),
        });
        setCreatedRes(res.reservation);
        onReserved?.({
          id: res.reservation.id,
          property,
          plan,
          mop: "",
          buyerName: form.name.trim(),
          buyerEmail: form.email.trim(),
          buyerPhone: form.phone.trim(),
          dateCreated: new Date().toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }),
          status: "Pending Payment",
          amtPaid: 0,
          loanYears,
          downPct,
          deadline: res.reservation.deadline,
        });
        setStep(4);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to create reservation hold.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (step === 4) {
      if (!createdRes) return;
      if (!mop || !referenceNo.trim() || !proofFile) {
        setError("Select a payment method, enter the reference number, and upload proof of payment.");
        return;
      }
      setSubmitting(true);
      try {
        const b64 = await fileToBase64(proofFile);
        await apiRequest("/api/payments", {
          method: "POST",
          body: JSON.stringify({
            reservationId: createdRes.id,
            method: mop,
            reference: referenceNo.trim(),
            amount: createdRes.amount_due || amtDueToday,
            proofFile: { name: proofFile.name, type: proofFile.type, base64: b64 },
          }),
        });
        setStep(5);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to submit payment proof.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (step === 5) {
      onClose();
      onReservationFinished?.();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-offwhite flex flex-col">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4 flex items-center justify-between gap-4 flex-shrink-0">
        <div className="max-w-3xl mx-auto w-full flex items-center justify-between gap-4">
          <div>
            <div className="flex gap-1.5 mb-1.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className={`h-1.5 rounded-full transition-all ${i < step ? "bg-emerald" : "bg-slate-200"} ${i === step - 1 ? "w-8" : "w-4"}`} />
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Step {step} of 5 — <strong className="text-navy">{stepLabel[step - 1]}</strong> · {property.title}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors flex-shrink-0"><Ic.X /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
        <div className="max-w-3xl mx-auto w-full bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-sm">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Schedule Viewing First</h2>
                <p className="text-xs text-slate-500 mt-0.5">Pick your preferred viewing date, time, and meeting type with {property.agent.name}.</p>
              </div>
              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Viewing Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {([["site_visit", "Site Visit"], ["online_meeting", "Online Meeting"]] as const).map(([val, label]) => (
                    <button key={val} type="button" onClick={() => setViewingType(val)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${viewingType === val ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200 hover:border-navy"}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Preferred Date</label>
                <input type="date" min={today} value={viewingDate} onChange={(e) => setViewingDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-navy">Time Slot</label>
                  {loadingSlots && <span className="text-[11px] text-slate-400">Checking availability…</span>}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {VIEWING_SLOTS.map((slot) => {
                    const booked = bookedSlots.includes(slot);
                    return (
                      <button key={slot} type="button" disabled={booked} onClick={() => setViewingSlot(slot)}
                        className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors ${booked ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through" : viewingSlot === slot ? "bg-emerald text-white border-emerald" : "bg-white text-navy border-slate-200 hover:border-navy"}`}>
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Reserve This Property</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Review sample computation & select payment term.</p>
                </div>
                <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald border border-emerald/30 whitespace-nowrap">
                  Sample Rates
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  ["reservation", "Reservation Fee"],
                  ["downpayment", "Installment"],
                  ["cash", `Spot Cash (${settings.cash_discount_pct}% Off)`],
                ] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPlan(k)}
                    className={`p-2.5 rounded-xl border text-xs font-semibold transition-all text-center ${
                      plan === k ? "border-navy bg-navy text-white" : "border-slate-200 bg-white text-navy hover:border-navy"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {plan === "downpayment" && (
                <div className="bg-slate-50 rounded-2xl p-3.5 space-y-3 border border-slate-200">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-navy">Down Payment ({downPct}%)</label>
                      <span className="text-xs font-bold text-navy">{formatPriceFull(downPaymentAmt)}</span>
                    </div>
                    <input type="range" min={10} max={50} step={5} value={downPct} onChange={(e) => setDownPct(Number(e.target.value))} className="w-full accent-navy h-1.5 rounded-full" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-navy block mb-1.5">Installment Term</label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(settings.installment_terms_years || [5, 10, 15, 20, 25]).map((y) => (
                        <button key={y} type="button" onClick={() => setLoanYears(y)}
                          className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${loanYears === y ? "bg-navy text-white" : "bg-white border border-slate-200 text-navy"}`}>
                          {y}yr
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Sample Computation Breakdown */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sample Computation ({settings.label})</p>
                <div className="flex justify-between"><span className="text-slate-600">List Price</span><span className="font-semibold text-navy">{formatPriceFull(price)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Discount ({discountPct}%)</span><span className="font-semibold text-emerald-700">−{formatPriceFull(discountAmt)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Estimated Taxes & Fees ({settings.tax_and_fees_pct}%)</span><span className="font-semibold text-navy">{formatPriceFull(taxesAndFees)}</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2"><span className="font-semibold text-navy">Total Contract Price</span><span className="font-bold text-navy">{formatPriceFull(totalContractPrice)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Reservation Fee</span><span className="font-semibold text-navy">{formatPriceFull(reservationFee)}</span></div>
                {plan !== "cash" && (
                  <>
                    <div className="flex justify-between"><span className="text-slate-600">Down Payment ({downPct}%)</span><span className="font-semibold text-navy">{formatPriceFull(downPaymentAmt)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-600">Remaining Balance</span><span className="font-semibold text-navy">{formatPriceFull(remainingBalance)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-600">Monthly Amortization ({loanYears} yrs @ {settings.interest_rate_pct}%)</span><span className="font-bold text-emerald">{formatPriceFull(monthly)}/mo</span></div>
                  </>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-bold text-navy">Due to Hold ({settings.reservation_hold_hours}h deadline)</span>
                  <span className="font-extrabold text-emerald">{formatPriceFull(amtDueToday)}</span>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Buyer Info & Valid ID</h2>
              {([["Full Name", "name", "text", "Juan dela Cruz"], ["Email Address", "email", "email", "juan@email.com"], ["Phone Number", "phone", "tel", "+63 9XX XXX XXXX"]] as const).map(([label, key, type, ph]) => (
                <div key={key}>
                  <label className="text-xs font-semibold text-navy block mb-1.5">{label}</label>
                  <input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={ph}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald transition" />
                </div>
              ))}
              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Valid Government ID (Private Storage · JPG/PNG/PDF, max 5MB)</label>
                <label className="flex items-center justify-between gap-3 border-2 border-dashed border-slate-200 rounded-xl px-4 py-3 cursor-pointer hover:border-emerald transition-colors">
                  <span className="text-xs text-slate-600 truncate">{idFile ? idFile.name : "Click to upload valid ID"}</span>
                  <span className="text-xs font-semibold text-emerald flex-shrink-0 flex items-center gap-1"><Ic.Upload /> Choose</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" className="hidden" onChange={(e) => setIdFile(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Submit Payment Proof</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reservation <strong>{createdRes?.id}</strong> is held until <strong>{createdRes?.deadline ? new Date(createdRes.deadline).toLocaleString("en-PH") : "48 hours"}</strong>.
                  Amount due: <strong className="text-navy">{formatPriceFull(createdRes?.amount_due || amtDueToday)}</strong>
                </p>
              </div>

              <div className="space-y-2">
                {([
                  { id: "bank", label: "Bank Transfer", desc: settings.bank_transfer_instructions },
                  { id: "gcash", label: "E-Wallet (GCash / Maya)", desc: settings.ewallet_instructions },
                ] as const).map(({ id, label, desc }) => (
                  <button key={id} type="button" onClick={() => setMop(id)}
                    className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all flex items-start gap-3 ${mop === id ? "border-navy bg-slate-50" : "border-slate-200 hover:border-slate-300"}`}>
                    <div className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${mop === id ? "border-navy" : "border-slate-300"}`}>
                      {mop === id && <div className="w-2 h-2 rounded-full bg-navy" />}
                    </div>
                    <div>
                      <p className="font-semibold text-navy text-sm">{label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{desc}</p>
                    </div>
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Reference Number</label>
                <input type="text" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="e.g. BDO-982341 / GCash Ref"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald" />
              </div>

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Proof of Payment (Private Storage · JPG/PNG/PDF)</label>
                <label className="flex items-center justify-between gap-3 border-2 border-dashed border-slate-200 rounded-xl px-4 py-3 cursor-pointer hover:border-emerald transition-colors">
                  <span className="text-xs text-slate-600 truncate">{proofFile ? proofFile.name : "Upload receipt screenshot / slip"}</span>
                  <span className="text-xs font-semibold text-emerald flex-shrink-0 flex items-center gap-1"><Ic.Upload /> Upload</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" className="hidden" onChange={(e) => setProofFile(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4 text-center py-4">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald/30 text-emerald flex items-center justify-center mx-auto">
                <Ic.Check />
              </div>
              <h2 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Payment Submitted for Verification</h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
                Your reservation <strong>{createdRes?.id}</strong> is now <strong>Under Review</strong>. Once an agent verifies your proof of payment, the property will be marked <strong>Reserved</strong> and your Official PDF Receipt will be generated in <strong>My Reservations</strong>.
              </p>
            </div>
          )}

          {error && <p className="text-xs text-red-600 font-medium mt-4">{error}</p>}
        </div>
      </div>

      <div className="bg-white border-t border-slate-200 px-4 sm:px-8 py-4 flex-shrink-0">
        <div className="max-w-3xl mx-auto w-full flex gap-3">
          {step === 1 && (
            <button onClick={onClose} className="px-5 py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:bg-slate-50">Cancel</button>
          )}
          {step === 2 && (
            <button onClick={() => setStep(1)} className="px-5 py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:bg-slate-50">Back</button>
          )}
          {step === 3 && (
            <button onClick={() => setStep(2)} className="px-5 py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:bg-slate-50">Back</button>
          )}
          {step === 4 && (
            <button onClick={() => { onClose(); onReservationFinished?.(); }} className="px-5 py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:bg-slate-50">
              Pay Later
            </button>
          )}
          <button
            onClick={() => void handleStepContinue()}
            disabled={submitting}
            className={`flex-1 py-3 rounded-xl text-sm font-bold transition-colors ${submitting ? "bg-slate-200 text-slate-400 cursor-not-allowed" : "bg-emerald text-white hover:bg-emerald-600"}`}
          >
            {submitting
              ? "Processing…"
              : step === 1
              ? "Continue to Computation"
              : step === 2
              ? "Continue to Buyer Info"
              : step === 3
              ? "Hold Property & Continue"
              : step === 4
              ? "Submit Payment Proof"
              : "Go to My Reservations"}
          </button>
        </div>
      </div>
    </div>
  );
}

function AgentChatModal({ agent, property, onClose, onSelectProperty }: {
  agent: Property["agent"];
  property: Property;
  onClose: () => void;
  onSelectProperty?: (p: Property) => void;
}) {
  const fullAgent = AGENTS.find((a) => a.name === agent.name) || {
    id: (agent as { id?: string }).id || "a1",
    name: agent.name,
    title: "Property Consultant",
    agency: agent.agency,
    phone: agent.phone,
    email: "info@aeyprime.ph",
    avatar: agent.avatar,
    bio: "",
  };
  return <FullScreenChatWorkspace initialAgent={fullAgent} property={property} onClose={onClose} onSelectProperty={onSelectProperty} />;
}

export default function PropertyDetailPage({ property, isAuthenticated, currentUser, onAuthRequired, onBack, onReserved, onReservationFinished, onSelectProperty, pendingAction, onAutoOpenConsumed }: {
  property: Property;
  isAuthenticated: boolean;
  currentUser?: { name: string; email: string; phone?: string } | null;
  onAuthRequired: (action: string) => void;
  onBack: () => void;
  onReserved?: (rec: ReservationRecord) => void;
  onReservationFinished?: () => void;
  onSelectProperty?: (p: Property) => void;
  pendingAction?: string | null;
  onAutoOpenConsumed?: () => void;
}) {
  const [activeImg, setActiveImg] = useState(0);
  const [showReservation, setShowReservation] = useState(false);
  const [showViewing, setShowViewing] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showAllPhotos, setShowAllPhotos] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !pendingAction) return;
    if (pendingAction === "Reserve This Property") {
      setShowReservation(true);
      onAutoOpenConsumed?.();
    } else if (pendingAction === "Schedule Viewing") {
      setShowViewing(true);
      onAutoOpenConsumed?.();
    } else if (pendingAction === "Ask an Agent") {
      setShowChat(true);
      onAutoOpenConsumed?.();
    }
  }, [pendingAction, isAuthenticated, onAutoOpenConsumed]);

  const amenityIcons: Record<string, React.ReactElement> = {
    "Garage (3-car)": <Ic.Car />, "Garage (1-car)": <Ic.Car />, "Garage (2-car)": <Ic.Car />, "Swimming Pool": <Ic.Pool />, "Infinity Pool": <Ic.Pool />, "24/7 Security": <Ic.Shield />, "Garden": <Ic.Tree />, "Backup Generator": <Ic.Zap />, "Gym": <Ic.Building />, "Concierge": <Ic.Building />, "Parking": <Ic.Car />, "Parking (2 slots)": <Ic.Car />, "Sky Lounge": <Ic.Building />, "Clean Title": <Ic.FileText />, "Clubhouse Access": <Ic.Building />, "Road Frontage": <Ic.Pin />, "Gated Community": <Ic.Shield />, "Ridge View": <Ic.Tree />, "Bay View": <Ic.Tree />, "Playground": <Ic.Tree />, "PEZA Accredited": <Ic.FileText />, "Fiber Internet Ready": <Ic.Wifi />, "Central A/C": <Ic.Zap />, "Backup Power": <Ic.Zap />, "Rooftop Lounge": <Ic.Building />, "EV Charging": <Ic.Zap />, "Smart Home": <Ic.Zap />, "Retail Podium": <Ic.Building />, "Shuttle Service": <Ic.Car />,
  };

  const monthly = monthlyMortgage(property.price);
  const isUnavailable = property.status === "Reserved" || property.status === "Sold";

  const handleRestricted = (action: string) => {
    if (!isAuthenticated) { onAuthRequired(action); return; }
    if (action === "Reserve This Property") setShowReservation(true);
    if (action === "Schedule Viewing") setShowViewing(true);
    if (action === "Ask an Agent") setShowChat(true);
  };

  return (
    <div className="min-h-screen bg-offwhite pb-24 lg:pb-12">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8">
        <button onClick={onBack} className="inline-flex items-center gap-2 text-navy font-semibold text-sm hover:text-emerald transition-colors mb-5 sm:mb-6 px-3 py-1.5 -ml-3 rounded-xl hover:bg-white/70">
          <Ic.ArrowLeft /> Back to Listings
        </button>

        <div className={`grid grid-cols-1 ${property.images.length > 1 ? "sm:grid-cols-12" : ""} gap-2.5 sm:h-[400px] lg:h-[460px] rounded-3xl overflow-hidden mb-8 relative shadow-[0_12px_36px_-12px_rgba(61,43,31,0.18)]`}>
          <div
            className={`${
              property.images.length === 1
                ? "sm:col-span-12"
                : property.images.length === 2
                ? "sm:col-span-6"
                : "sm:col-span-7"
            } relative aspect-[16/10] sm:aspect-auto sm:h-full min-h-0 bg-slate-200 cursor-pointer overflow-hidden`}
            onClick={() => { setActiveImg(0); setShowAllPhotos(true); }}
          >
            <img src={property.images[0]} alt="Exterior" className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-500" />
            <span className="absolute bottom-3 left-3 text-[10px] font-bold uppercase tracking-wider bg-navy/75 backdrop-blur-md text-white px-2.5 py-1 rounded-lg">Exterior</span>
          </div>

          {property.images.length === 2 && (
            <div
              className="sm:col-span-6 relative aspect-[16/10] sm:aspect-auto sm:h-full min-h-0 bg-slate-200 cursor-pointer overflow-hidden"
              onClick={() => { setActiveImg(1); setShowAllPhotos(true); }}
            >
              <img src={property.images[1]} alt="Photo 2" className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500" />
              <span className="absolute bottom-3 left-3 text-[10px] font-bold uppercase tracking-wider bg-navy/75 backdrop-blur-md text-white px-2.5 py-1 rounded-lg">Interior</span>
            </div>
          )}

          {property.images.length === 3 && (
            <div className="sm:col-span-5 grid grid-cols-2 sm:grid-cols-1 sm:grid-rows-2 gap-2.5 sm:h-full min-h-0">
              {property.images.slice(1, 3).map((img, idx) => {
                const i = idx + 1;
                return (
                  <div key={i} className="relative aspect-[4/3] sm:aspect-auto sm:h-full min-h-0 bg-slate-200 cursor-pointer overflow-hidden" onClick={() => { setActiveImg(i); setShowAllPhotos(true); }}>
                    <img src={img} alt={i === 1 ? "Interior" : "Bathroom"} className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500" />
                    <span className="absolute bottom-2.5 left-2.5 text-[10px] font-bold uppercase tracking-wider bg-navy/75 backdrop-blur-md text-white px-2.5 py-0.5 rounded-lg">
                      {i === 1 ? "Interior" : "Bathroom"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {property.images.length >= 4 && (
            <div className="sm:col-span-5 grid grid-cols-2 grid-rows-2 gap-2.5 sm:h-full min-h-0">
              <div className="col-span-2 relative aspect-[16/9] sm:aspect-auto sm:h-full min-h-0 bg-slate-200 cursor-pointer overflow-hidden" onClick={() => { setActiveImg(1); setShowAllPhotos(true); }}>
                <img src={property.images[1]} alt="Photo 2" className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500" />
              </div>
              {property.images.slice(2, 4).map((img, idx) => {
                const i = idx + 2;
                return (
                  <div key={i} className="relative aspect-[4/3] sm:aspect-auto sm:h-full min-h-0 bg-slate-200 cursor-pointer overflow-hidden" onClick={() => { setActiveImg(i); setShowAllPhotos(true); }}>
                    <img src={img} alt={`Photo ${i + 1}`} className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500" />
                  </div>
                );
              })}
            </div>
          )}

          <button onClick={() => { setActiveImg(0); setShowAllPhotos(true); }}
            className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-10 flex items-center gap-2 bg-white/95 backdrop-blur-md text-navy text-xs font-semibold px-3.5 py-2 rounded-xl shadow-md hover:bg-white transition">
            <Ic.Photos /> {property.images.length > 1 ? `View All ${property.images.length} Photos` : "View Photo"}
          </button>
        </div>

        {showAllPhotos && (
          <div
            className="fixed inset-0 z-50 bg-navy/90 backdrop-blur-sm flex flex-col"
            onClick={() => setShowAllPhotos(false)}
          >
            <div className="flex items-center justify-center p-4 flex-shrink-0">
              <p className="text-white/80 text-sm font-semibold">{activeImg + 1} / {property.images.length}</p>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center px-4 sm:px-10 overflow-hidden">
              <div
                className="relative inline-flex items-center justify-center max-h-full max-w-full"
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={property.images[activeImg]}
                  alt={`Property photo ${activeImg + 1}`}
                  className="max-h-[75dvh] max-w-full object-contain rounded-2xl shadow-2xl block"
                />
                <button
                  type="button"
                  aria-label="Close photo"
                  onClick={() => setShowAllPhotos(false)}
                  className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-white/95 text-navy shadow-lg hover:bg-white flex items-center justify-center transition-colors"
                >
                  <Ic.X />
                </button>
                {property.images.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous photo"
                      onClick={() => setActiveImg((prev) => (prev - 1 + property.images.length) % property.images.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 text-navy shadow-lg hover:bg-white flex items-center justify-center transition-colors"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                    </button>
                    <button
                      type="button"
                      aria-label="Next photo"
                      onClick={() => setActiveImg((prev) => (prev + 1) % property.images.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 text-navy shadow-lg hover:bg-white flex items-center justify-center transition-colors"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="flex gap-2 p-4 justify-center overflow-x-auto flex-shrink-0" onClick={(e) => e.stopPropagation()}>
              {property.images.map((img, i) => (
                <button key={i} onClick={() => setActiveImg(i)} className={`w-14 h-10 rounded-lg overflow-hidden flex-shrink-0 border-2 transition ${activeImg === i ? "border-emerald" : "border-transparent"}`}>
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-8 lg:gap-10">
          <div className="space-y-8 min-w-0">
            <div className="bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-7 shadow-[0_4px_20px_-6px_rgba(61,43,31,0.06)]">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-navy tracking-tight" style={{ fontFamily: "var(--font-display)" }}>{property.title}</h1>
                  <div className="flex items-center gap-1.5 text-slate-500 text-sm mt-1.5"><Ic.Pin />{property.address}, {property.city}</div>
                </div>
                <div className="self-start"><StatusBadge status={property.status} /></div>
              </div>
              <div className="mt-5">
                <p className="text-2xl sm:text-3xl font-extrabold text-navy tracking-tight">{formatPriceFull(property.price)}</p>
                <p className="text-sm text-slate-500 mt-1">Est. <strong className="text-emerald">₱{Math.round(monthly).toLocaleString("en-PH")}/mo</strong> · 20% down · 20yr · 6.5% p.a.</p>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3 mt-6 pt-6 border-t border-slate-100">
                {[
                  { label: "Type", value: property.type },
                  { label: "Lot Area", value: `${property.lotArea} m²` },
                  property.floorArea ? { label: "Floor Area", value: `${property.floorArea} m²` } : null,
                  property.beds !== null ? { label: "Bedrooms", value: String(property.beds) } : null,
                  property.baths !== null ? { label: "Bathrooms", value: String(property.baths) } : null,
                ].filter(Boolean).map((item) => (
                  <div key={(item as any).label} className="text-center bg-slate-50/90 rounded-2xl px-4 sm:px-5 py-3 border border-slate-100">
                    <p className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold">{(item as any).label}</p>
                    <p className="text-sm sm:text-base font-bold text-navy mt-0.5">{(item as any).value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold text-navy mb-4" style={{ fontFamily: "var(--font-display)" }}>Amenities & Features</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {property.amenities.map((a) => (
                  <div key={a} className="flex items-center gap-2.5 bg-white border border-slate-100 rounded-xl px-3 py-3">
                    <span className="text-emerald">{amenityIcons[a] ?? <Ic.Check />}</span>
                    <span className="text-sm text-navy font-medium">{a}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold text-navy mb-3" style={{ fontFamily: "var(--font-display)" }}>About This Property</h2>
              <p className="text-slate-600 text-sm leading-relaxed">{property.description}</p>
            </div>

            <UnitPlan property={property} />

            <PropertyLocationMap key={property.id} property={property} onSelectProperty={onSelectProperty} />
          </div>

          <div className="hidden lg:block">
            <div className="sticky top-24 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div className="flex items-center gap-3 mb-4 pb-4 border-b border-slate-100">
                  <img src={property.agent.avatar} alt={property.agent.name} className="w-12 h-12 rounded-full object-cover bg-slate-200 flex-shrink-0" />
                  <div>
                    <p className="font-bold text-navy text-sm">{property.agent.name}</p>
                    <p className="text-xs text-slate-500">{property.agent.agency}</p>
                    <p className="text-xs text-emerald flex items-center gap-1 mt-0.5"><Ic.Phone />{property.agent.phone}</p>
                  </div>
                </div>
                <div className="space-y-2">
                  <button
                    onClick={() => !isUnavailable && handleRestricted("Reserve This Property")}
                    disabled={isUnavailable}
                    className={`w-full py-3 rounded-xl text-sm font-bold transition-colors ${isUnavailable ? "bg-slate-200 text-slate-400 cursor-not-allowed" : "bg-emerald text-white hover:bg-emerald-600"}`}>
                    {isUnavailable ? (property.status === "Reserved" ? "Currently Reserved" : "Sold") : "Reserve This Property"}
                  </button>
                  <button onClick={() => handleRestricted("Ask an Agent")}
                    className="w-full py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:border-navy hover:bg-slate-50 transition-colors flex items-center justify-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    Ask an Agent
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-xl border-t border-slate-200/80 p-3 flex gap-2 shadow-[0_-8px_30px_-10px_rgba(61,43,31,0.18)]">
        <button onClick={() => handleRestricted("Ask an Agent")} aria-label="Ask an Agent"
          className="flex-shrink-0 w-11 h-11 rounded-xl border border-slate-200 text-navy flex items-center justify-center hover:bg-slate-50 transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        </button>
        <button onClick={() => !isUnavailable && handleRestricted("Reserve This Property")} disabled={isUnavailable}
          className={`flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-bold ${isUnavailable ? "bg-slate-200 text-slate-400" : "bg-emerald text-white"}`}>
          {isUnavailable ? (property.status === "Reserved" ? "Currently Reserved" : "Sold") : "Reserve This Property"}
        </button>
      </div>

      {showReservation && <ReservationModal property={property} currentUser={currentUser} onClose={() => setShowReservation(false)} onReserved={onReserved} onReservationFinished={onReservationFinished} />}
      {showViewing && <ScheduleViewingModal property={property} currentUser={currentUser} onClose={() => setShowViewing(false)} />}
      {showChat && <AgentChatModal agent={property.agent} property={property} onClose={() => setShowChat(false)} onSelectProperty={onSelectProperty} />}
    </div>
  );
}
