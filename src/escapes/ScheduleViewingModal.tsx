import React, { useEffect, useState } from "react";
import { AGENTS, PROPERTIES, type Agent, type Property } from "../data";
import { apiRequest } from "../lib/api";
import { Ic } from "./common";

const TIME_SLOTS = ["9:00 AM", "10:30 AM", "1:00 PM", "2:00 PM", "3:30 PM", "5:00 PM"];

export default function ScheduleViewingModal({
  property,
  agent,
  currentUser,
  onClose,
}: {
  property?: Property;
  agent?: Agent;
  currentUser?: { name: string; email: string; phone?: string } | null;
  onClose: () => void;
}) {
  const defaultProperty =
    property ||
    PROPERTIES.find((p) => p.agent.name === agent?.name) ||
    PROPERTIES[0];
  const [selectedPropertyId, setSelectedPropertyId] = useState(defaultProperty.id);
  const activeProperty = PROPERTIES.find((p) => p.id === selectedPropertyId) || defaultProperty;

  const today = new Date().toISOString().slice(0, 10);
  const [viewingDate, setViewingDate] = useState(today);
  const [timeSlot, setTimeSlot] = useState("");
  const [viewingType, setViewingType] = useState<"site_visit" | "online_meeting">("site_visit");
  const [visitorName, setVisitorName] = useState(currentUser?.name || "");
  const [visitorPhone, setVisitorPhone] = useState(currentUser?.phone || "");
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<{ date: string; slot: string; type: string; status: string } | null>(null);

  const agentId =
    agent?.id ||
    (activeProperty.agent as { id?: string })?.id ||
    AGENTS.find((a) => a.name === activeProperty.agent.name)?.id ||
    "a1";
  const agentName = agent?.name || activeProperty.agent.name;

  useEffect(() => {
    let active = true;
    const loadBooked = async () => {
      if (!viewingDate) return;
      setLoadingSlots(true);
      try {
        const res = await apiRequest<{ bookedSlots: string[] }>(
          `/api/viewings/booked-slots?agentId=${encodeURIComponent(agentId)}&date=${encodeURIComponent(viewingDate)}`
        );
        if (!active) return;
        setBookedSlots(res.bookedSlots || []);
        if (timeSlot && res.bookedSlots?.includes(timeSlot)) {
          setTimeSlot("");
        }
      } catch {
        if (active) setBookedSlots([]);
      } finally {
        if (active) setLoadingSlots(false);
      }
    };
    void loadBooked();
    return () => {
      active = false;
    };
  }, [agentId, viewingDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!viewingDate || !timeSlot || !visitorName.trim() || !visitorPhone.trim()) {
      setError("Please select a date, time slot, and enter your name and phone number.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ viewing: { viewing_date: string; time_slot: string; status: string } }>("/api/viewings", {
        method: "POST",
        body: JSON.stringify({
          propertyId: activeProperty.id,
          agentId,
          viewingDate,
          timeSlot,
          viewingType,
          visitorName: visitorName.trim(),
          visitorPhone: visitorPhone.trim(),
        }),
      });
      setConfirmed({
        date: res.viewing.viewing_date,
        slot: res.viewing.time_slot,
        type: viewingType === "online_meeting" ? "Online Meeting" : "Site Visit",
        status: res.viewing.status,
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("aey:viewings-updated"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to schedule viewing.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-navy/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Schedule Viewing</h3>
            <p className="text-xs text-slate-500 truncate max-w-[260px]">{activeProperty.title} · {agentName}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:bg-slate-200"><Ic.X /></button>
        </div>

        <div className="p-6 overflow-y-auto">
          {confirmed ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald/30 text-emerald flex items-center justify-center mx-auto">
                <Ic.Check />
              </div>
              <h4 className="text-xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Viewing Requested!</h4>
              <p className="text-xs text-slate-500">
                Your <strong>{confirmed.type}</strong> on <strong>{confirmed.date}</strong> at <strong>{confirmed.slot}</strong> is currently <strong>{confirmed.status}</strong>.
              </p>
              <button onClick={onClose} className="w-full mt-3 py-3 rounded-xl bg-emerald text-white text-sm font-bold hover:bg-emerald-600 transition-colors">
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!property && (
                <div>
                  <label className="text-xs font-semibold text-navy block mb-1.5">Property</label>
                  <select
                    value={selectedPropertyId}
                    onChange={(e) => setSelectedPropertyId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald"
                  >
                    {PROPERTIES.filter((p) => p.status !== "Sold").map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Viewing Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {([["site_visit", "Site Visit"], ["online_meeting", "Online Meeting"]] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setViewingType(val)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        viewingType === val ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200 hover:border-navy"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Preferred Date</label>
                <input
                  type="date"
                  min={today}
                  value={viewingDate}
                  onChange={(e) => setViewingDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-navy">Time Slot</label>
                  {loadingSlots && <span className="text-[11px] text-slate-400">Checking availability…</span>}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {TIME_SLOTS.map((slot) => {
                    const booked = bookedSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={booked}
                        onClick={() => setTimeSlot(slot)}
                        className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                          booked
                            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through"
                            : timeSlot === slot
                            ? "bg-emerald text-white border-emerald"
                            : "bg-white text-navy border-slate-200 hover:border-navy"
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="Juan dela Cruz"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-navy block mb-1.5">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={visitorPhone}
                  onChange={(e) => setVisitorPhone(e.target.value)}
                  placeholder="+63 9XX XXX XXXX"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald"
                />
              </div>

              {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

              <button
                type="submit"
                disabled={submitting || !timeSlot}
                className={`w-full py-3 rounded-xl text-sm font-bold transition-colors ${
                  submitting || !timeSlot ? "bg-slate-200 text-slate-400 cursor-not-allowed" : "bg-emerald text-white hover:bg-emerald-600"
                }`}
              >
                {submitting ? "Booking…" : "Confirm Viewing Request"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
