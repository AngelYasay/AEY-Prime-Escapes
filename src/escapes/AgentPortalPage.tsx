import React, { useEffect, useState } from "react";
import { PROPERTIES, formatPriceFull } from "../data";
import { apiRequest } from "../lib/api";
import { supabase } from "../lib/supabase";
import { Ic } from "./common";

type Tab = "inbox" | "schedules" | "payments";

type Conversation = {
  id: string;
  property_id: string;
  property_title: string;
  agent_id: string;
  customer_name: string;
  customer_email: string;
  status: "Open" | "Answered" | "Closed";
  agent_unread: number;
  last_message: string;
  last_message_at: string;
};

type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_role: "user" | "agent";
  message: string;
  created_at: string;
};

type ViewingRow = {
  id: string;
  property_id: string;
  agent_id: string;
  viewing_date: string;
  time_slot: string;
  viewing_type?: string;
  visitor_name: string;
  visitor_phone: string;
  status: string;
  suggested_date?: string | null;
  suggested_time_slot?: string | null;
};

type PaymentRow = {
  id: string;
  reservation_id: string;
  user_id: string;
  method: string;
  reference: string;
  proof_name: string;
  proof_path: string;
  amount: number;
  status: string;
  rejection_reason?: string | null;
  submitted_at: string;
};

export default function AgentPortalPage() {
  const [tab, setTab] = useState<Tab>("inbox");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [replyText, setReplyText] = useState("");
  const [viewings, setViewings] = useState<ViewingRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [suggestId, setSuggestId] = useState<string | null>(null);
  const [suggestDate, setSuggestDate] = useState("");
  const [suggestSlot, setSuggestSlot] = useState("10:30 AM");
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [banner, setBanner] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cRes, vRes, pRes] = await Promise.all([
        apiRequest<{ conversations: Conversation[] }>("/api/chat/conversations").catch(() => ({ conversations: [] })),
        apiRequest<{ viewings: ViewingRow[] }>("/api/viewings").catch(() => ({ viewings: [] })),
        apiRequest<{ payments: PaymentRow[] }>("/api/payments").catch(() => ({ payments: [] })),
      ]);
      setConversations(cRes.conversations || []);
      setViewings(vRes.viewings || []);
      setPayments(pRes.payments || []);
      if (!activeConvId && cRes.conversations?.length) {
        setActiveConvId(cRes.conversations[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    let active = true;
    void apiRequest<{ messages: ChatMessage[] }>(`/api/chat/messages?conversationId=${encodeURIComponent(activeConvId)}`)
      .then((res) => {
        if (!active) return;
        setMessages(res.messages || []);
        setConversations((prev) => prev.map((c) => (c.id === activeConvId ? { ...c, agent_unread: 0 } : c)));
      })
      .catch(() => {});

    const channel = supabase
      .channel(`agent-inbox:${activeConvId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${activeConvId}` },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [activeConvId]);

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;
  const unreadTotal = conversations.reduce((s, c) => s + (c.agent_unread || 0), 0);
  const pendingViewings = viewings.filter((v) => v.status === "Pending" || v.status === "Scheduled").length;
  const pendingPayments = payments.filter((p) => p.status === "Under Review" || p.status === "Pending").length;

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    const text = replyText.trim();
    setReplyText("");
    try {
      const res = await apiRequest<{ message: ChatMessage }>("/api/chat/messages", {
        method: "POST",
        body: JSON.stringify({
          conversationId: activeConv.id,
          propertyId: activeConv.property_id,
          propertyTitle: activeConv.property_title,
          agentId: activeConv.agent_id,
          message: text,
          asAgent: true,
        }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConv.id ? { ...c, status: "Answered", last_message: text, agent_unread: 0 } : c))
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Failed to send reply.");
    }
  };

  const updateConvStatus = async (status: "Open" | "Answered" | "Closed") => {
    if (!activeConv) return;
    try {
      await apiRequest(`/api/chat/conversations/${encodeURIComponent(activeConv.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, status } : c)));
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Unable to update status.");
    }
  };

  const handleViewingAction = async (id: string, action: "approve" | "decline" | "suggest") => {
    setBanner("");
    try {
      const res = await apiRequest<{ viewing: ViewingRow }>(`/api/viewings/${id}`, {
        method: "PATCH",
        body: JSON.stringify(
          action === "suggest"
            ? { action, suggestedDate: suggestDate, suggestedTimeSlot: suggestSlot }
            : { action }
        ),
      });
      setViewings((prev) => prev.map((v) => (v.id === id ? res.viewing : v)));
      setSuggestId(null);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Unable to update viewing.");
    }
  };

  const handlePaymentAction = async (id: string, action: "verify" | "reject") => {
    setBanner("");
    try {
      const res = await apiRequest<{ payment: PaymentRow }>(`/api/payments/${id}`, {
        method: "PATCH",
        body: JSON.stringify(action === "reject" ? { action, reason: rejectReason.trim() } : { action }),
      });
      setPayments((prev) => prev.map((p) => (p.id === id ? res.payment : p)));
      setRejectId(null);
      setRejectReason("");
      setBanner(action === "verify" ? "Payment verified, property marked Reserved, and Official Receipt generated." : "Payment rejected.");
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Unable to update payment.");
    }
  };

  const openPrivateProof = async (proofPath: string) => {
    try {
      const res = await apiRequest<{ signedUrl: string }>(
        `/api/private-file?bucket=payment-proofs&path=${encodeURIComponent(proofPath)}`
      );
      window.open(res.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Unable to open private proof.");
    }
  };

  return (
    <div className="min-h-screen bg-offwhite">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-emerald">Agent Workspace</span>
            <h1 className="text-2xl sm:text-3xl font-bold text-navy mt-1" style={{ fontFamily: "var(--font-display)" }}>
              Agent Desk
            </h1>
            <p className="text-xs text-slate-500 mt-1">Manage customer questions, viewing schedules, and payment verification.</p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="self-start sm:self-auto px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-navy hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>

        {banner && (
          <div className="mb-5 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald/30 text-xs text-navy flex items-center justify-between gap-3">
            <span>{banner}</span>
            <button type="button" onClick={() => setBanner("")} className="font-bold hover:underline">Dismiss</button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 mb-6">
          {([
            ["inbox", "Inbox", unreadTotal],
            ["schedules", "Schedules", pendingViewings],
            ["payments", "Payments to Verify", pendingPayments],
          ] as const).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors border ${
                tab === key ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200 hover:border-navy"
              }`}
            >
              <span>{label}</span>
              {count > 0 && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${tab === key ? "bg-emerald text-white" : "bg-emerald-50 text-emerald"}`}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-500">Loading agent desk…</div>
        ) : tab === "inbox" ? (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
            <div className="bg-white rounded-3xl border border-slate-200 p-3 space-y-2 max-h-[540px] overflow-y-auto">
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No customer questions yet.</p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-colors ${
                      c.id === activeConvId ? "bg-slate-50 border-navy" : "bg-white border-slate-100 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-navy truncate">{c.customer_name || c.customer_email}</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald">{c.status}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{c.property_title || c.property_id}</p>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className="text-xs text-slate-600 truncate">{c.last_message}</p>
                      {c.agent_unread > 0 && (
                        <span className="w-5 h-5 rounded-full bg-emerald text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                          {c.agent_unread}
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 flex flex-col h-[540px]">
              {!activeConv ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">Select a conversation to reply.</div>
              ) : (
                <>
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-navy">{activeConv.customer_name || activeConv.customer_email}</p>
                      <p className="text-xs text-slate-500">{activeConv.property_title || activeConv.property_id}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {(["Open", "Answered", "Closed"] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void updateConvStatus(s)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                            activeConv.status === s ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-5 space-y-3">
                    {messages.map((m) => (
                      <div key={m.id} className={`flex ${m.sender_role === "agent" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm ${
                          m.sender_role === "agent" ? "bg-navy text-white" : "bg-slate-100 text-navy"
                        }`}>
                          <p>{m.message}</p>
                          <p className={`text-[10px] mt-1 ${m.sender_role === "agent" ? "text-white/60" : "text-slate-400"}`}>
                            {new Date(m.created_at).toLocaleString("en-PH")}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => void sendReply(e)} className="p-4 border-t border-slate-100 flex gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply to the customer…"
                      className="flex-1 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald"
                    />
                    <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald text-white text-sm font-bold hover:bg-emerald-600">
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        ) : tab === "schedules" ? (
          <div className="space-y-3">
            {viewings.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-400">No scheduled viewings.</div>
            ) : (
              viewings.map((v) => {
                const prop = PROPERTIES.find((p) => p.id === v.property_id);
                return (
                  <div key={v.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald">{v.status}</span>
                        <span className="text-xs text-slate-500">{v.viewing_type === "online_meeting" ? "Online Meeting" : "Site Visit"}</span>
                      </div>
                      <p className="font-bold text-navy text-sm">{prop?.title || v.property_id}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{v.visitor_name} · {v.visitor_phone}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{v.viewing_date} at {v.time_slot}</p>
                      {v.suggested_date && (
                        <p className="text-xs text-emerald font-semibold mt-1">Suggested: {v.suggested_date} at {v.suggested_time_slot}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void handleViewingAction(v.id, "approve")}
                        className="px-3.5 py-2 rounded-xl bg-emerald text-white text-xs font-bold hover:bg-emerald-600">Approve</button>
                      <button type="button" onClick={() => { setSuggestId(v.id); setSuggestDate(v.viewing_date); }}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-navy text-xs font-semibold hover:bg-slate-50">Suggest Time</button>
                      <button type="button" onClick={() => void handleViewingAction(v.id, "decline")}
                        className="px-3.5 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50">Decline</button>
                    </div>
                    {suggestId === v.id && (
                      <div className="w-full sm:w-auto flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                        <input type="date" value={suggestDate} onChange={(e) => setSuggestDate(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1 text-xs" />
                        <select value={suggestSlot} onChange={(e) => setSuggestSlot(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1 text-xs">
                          {["9:00 AM", "10:30 AM", "1:00 PM", "2:00 PM", "3:30 PM", "5:00 PM"].map((s) => <option key={s}>{s}</option>)}
                        </select>
                        <button type="button" onClick={() => void handleViewingAction(v.id, "suggest")} className="px-3 py-1 rounded-lg bg-navy text-white text-xs font-semibold">Send</button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {payments.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-400">No payments submitted yet.</div>
            ) : (
              payments.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        p.status === "Verified" ? "bg-emerald-50 text-emerald" : p.status === "Rejected" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700"
                      }`}>{p.status}</span>
                      <span className="text-xs font-mono text-slate-400">{p.reservation_id}</span>
                    </div>
                    <p className="font-bold text-navy text-sm">{formatPriceFull(p.amount)} · {p.method.toUpperCase()}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Ref: {p.reference} · File: {p.proof_name}</p>
                    {p.rejection_reason && <p className="text-xs text-red-600 mt-1">Rejected: {p.rejection_reason}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    {p.proof_path && (
                      <button type="button" onClick={() => void openPrivateProof(p.proof_path)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-navy text-xs font-semibold hover:bg-slate-50">
                        View Proof
                      </button>
                    )}
                    {p.status !== "Verified" && (
                      <>
                        <button type="button" onClick={() => void handlePaymentAction(p.id, "verify")}
                          className="px-3.5 py-2 rounded-xl bg-emerald text-white text-xs font-bold hover:bg-emerald-600">
                          Verify & Reserve
                        </button>
                        <button type="button" onClick={() => setRejectId(p.id)}
                          className="px-3.5 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50">
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                  {rejectId === p.id && (
                    <div className="w-full flex gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason for rejection (required)"
                        className="flex-1 border border-slate-200 rounded-xl px-3 py-1.5 text-xs"
                      />
                      <button type="button" onClick={() => void handlePaymentAction(p.id, "reject")} className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold">
                        Confirm Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
