import React, { useEffect, useMemo, useRef, useState } from "react";
import { AGENTS, PROPERTIES, formatPriceFull, type Agent, type Property } from "../data";
import { apiRequest } from "../lib/api";
import { supabase } from "../lib/supabase";
import { Ic } from "./common";

export type ChatMsg = { id?: string; from: "user" | "agent"; text: string; time: string };

export function buildAccurateAgentReply(question: string, agent: Agent, property?: Property): string {
  const q = question.toLowerCase().trim();
  const agentProps = PROPERTIES.filter((p) => p.agent.name === agent.name);

  if (/^(hi|hello|hey|good morning|good afternoon|good evening|kumusta|kamusta)\b/.test(q) && q.length < 30) {
    return property
      ? `Hello! I'm ${agent.name}. Happy to help you with ${property.title} (${formatPriceFull(property.price)} in ${property.city}). You can ask me about its specs, pricing, viewing schedule, or reservation steps.`
      : `Hello! I'm ${agent.name}, ${agent.title} at ${agent.agency}. How can I assist you today? You can ask about any of my listings, pricing, viewings, or reservations.`;
  }

  if (property) {
    if (q.includes("bed") || q.includes("bath") || q.includes("room") || q.includes("sqm") || q.includes("area") || q.includes("size") || q.includes("floor") || q.includes("lot") || q.includes("spec") || q.includes("detail")) {
      const parts = [
        `Type: ${property.type}`,
        `Lot Area: ${property.lotArea} m²`,
        property.floorArea ? `Floor Area: ${property.floorArea} m²` : null,
        property.beds !== null ? `Bedrooms: ${property.beds}` : null,
        property.baths !== null ? `Bathrooms: ${property.baths}` : null,
      ].filter(Boolean).join(" · ");
      return `${property.title} specs: ${parts}. ${property.description}`;
    }
    if (q.includes("price") || q.includes("how much") || q.includes("cost") || q.includes("discount") || q.includes("magkano")) {
      const cashPrice = Math.round(property.price * 0.92);
      return `${property.title} is listed at ${formatPriceFull(property.price)}. With our sample 8% spot-cash discount, the discounted price is ${formatPriceFull(cashPrice)} (plus 3.5% estimated taxes & fees). You can also reserve with a ₱50,000 fee or choose 5–25 year installment terms at 6.5% p.a.`;
    }
    if (q.includes("amenit") || q.includes("feature") || q.includes("includ") || q.includes("park") || q.includes("pool") || q.includes("secur") || q.includes("title")) {
      return `${property.title} includes: ${property.amenities.join(", ")}.`;
    }
    if (q.includes("where") || q.includes("loc") || q.includes("address") || q.includes("city") || q.includes("map") || q.includes("near")) {
      return `${property.title} is located at ${property.address}, ${property.city}. You can view and click the pin on the Property & Area Map on this page.`;
    }
    if (q.includes("status") || q.includes("avail") || q.includes("sold") || (q.includes("reserv") && q.includes("still")) || q.includes("turnover") || q.includes("completion") || q.includes("ready") || q.includes("move")) {
      return `${property.title} is currently "${property.status}"${property.completionDate ? ` (Est. completion: ${property.completionDate})` : ""}. ${property.status === "For Sale" || property.status === "Pre-Selling" ? "Click Reserve This Property to schedule a viewing and place a 48-hour hold." : "It is currently unavailable for new reservations, though I can recommend similar properties."}`;
    }
  }

  if (q.includes("view") || q.includes("visit") || q.includes("sched") || q.includes("tour") || q.includes("meet") || q.includes("zoom") || q.includes("online")) {
    return `Scheduling is Step 1 when you click "Reserve This Property" (or you can click "Schedule Viewing" on the Agents page). Choose Site Visit or Online Meeting, pick a date and an open time slot between 9:00 AM and 5:00 PM, and I'll confirm it.`;
  }

  if (q.includes("reserv") || q.includes("hold") || q.includes("deadline") || q.includes("expire") || q.includes("fee") || q.includes("cancel") || q.includes("refund")) {
    return `To reserve, click "Reserve This Property", schedule your viewing, review the sample computation, fill in your buyer info, and upload a valid government ID. The reservation fee is ₱50,000 and holds the property for 48 hours while you submit payment proof. Expired holds without payment are automatically released.`;
  }

  if (q.includes("pay") || q.includes("gcash") || q.includes("bank") || q.includes("maya") || q.includes("bdo") || q.includes("bpi") || q.includes("proof")) {
    return `We accept Bank Transfer (BDO: 0012-3456-7890 | BPI: 1234-5678-90) and E-Wallet (GCash / Maya: 0970-876-9224). Upload your receipt screenshot and reference number after transferring; once an agent verifies it, the property is marked Reserved.`;
  }

  if (q.includes("receipt") || q.includes("pdf")) {
    return `Your Official Receipt (with receipt number, date, customer, property, amount, and payment method) is generated automatically once an agent verifies your payment, and you can download it as a PDF in My Reservations.`;
  }

  if (q.includes("document") || q.includes("valid id") || q.includes("require") || q.includes("id")) {
    return `You need 1 valid government-issued ID (JPG, PNG, WEBP, or PDF, max 5 MB) to place a reservation hold, and your payment proof when paying. All uploaded IDs and proofs are stored privately.`;
  }

  if (q.includes("compute") || q.includes("monthly") || q.includes("loan") || q.includes("installment") || q.includes("down") || q.includes("amort") || q.includes("tax")) {
    return `Our sample computation includes List Price, Cash/Promo Discounts, 3.5% estimated Taxes & Fees, Total Contract Price, 20% default Down Payment, ₱50,000 Reservation Fee, Remaining Balance, and Monthly Amortization (5–25 year terms at 6.5% p.a.).`;
  }

  if (q.includes("contact") || q.includes("phone") || q.includes("call") || q.includes("email") || q.includes("number")) {
    return `You can reach me directly at ${agent.phone} or ${agent.email || "info@aeyprime.ph"}.`;
  }

  if (q.includes("listing") || q.includes("propert") || q.includes("handle") || q.includes("recommend") || q.includes("other")) {
    if (agentProps.length > 0) {
      const list = agentProps.slice(0, 4).map((p) => `${p.title} (${formatPriceFull(p.price)} in ${p.city})`).join("; ");
      return `I currently handle ${agentProps.length} listing${agentProps.length > 1 ? "s" : ""}: ${list}. Would you like details or a viewing for any of these?`;
    }
  }

  return property
    ? `I'd be glad to help with ${property.title}! Ask me about its price, specs (${property.lotArea} m² lot), amenities, location, viewing schedule, reservation hold, or payment options — or call me at ${agent.phone}.`
    : `I'm ${agent.name} (${agent.title}). Ask me about my listings, pricing, viewing schedules, reservation holds, or payment options — or call me at ${agent.phone}.`;
}

export default function FullScreenChatWorkspace({
  initialAgent,
  property,
  onClose,
  onSelectProperty,
}: {
  initialAgent: Agent;
  property?: Property;
  onClose: () => void;
  onSelectProperty?: (p: Property) => void;
}) {
  const now = () => new Date().toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
  const [activeAgent, setActiveAgent] = useState<Agent>(initialAgent);
  const [chatTab, setChatTab] = useState<"all" | "open" | "answered">("all");
  const [searchMsg, setSearchMsg] = useState("");
  const [convStatus, setConvStatus] = useState<"Open" | "Answered" | "Closed">("Open");
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      from: "agent",
      text: property
        ? `Hi! I'm ${initialAgent.name}. Ask any question about ${property.title} and I'll reply here.`
        : `Hi! I'm ${initialAgent.name}, ${initialAgent.title}. Ask me anything about our properties, viewings, reservations, or payments!`,
      time: now(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const agentProps = useMemo(
    () => PROPERTIES.filter((p) => p.agent.name === activeAgent.name),
    [activeAgent.name]
  );

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;

      const cid = user
        ? property && activeAgent.id === initialAgent.id
          ? `property:${property.id}:customer:${user.id}`
          : `agent:${activeAgent.id}:customer:${user.id}`
        : null;
      setConversationId(cid);

      if (!cid) {
        setMessages([
          {
            from: "agent",
            text: property && activeAgent.id === initialAgent.id
              ? `Hi! I'm ${activeAgent.name}. Ask any question about ${property.title} and I'll reply here.`
              : `Hi! I'm ${activeAgent.name}, ${activeAgent.title}. How can I help you today?`,
            time: now(),
          },
        ]);
        return;
      }

      try {
        const res = await apiRequest<{
          messages: Array<{ id: string; sender_role: "user" | "agent"; message: string; created_at: string }>;
          conversation?: { status?: "Open" | "Answered" | "Closed" } | null;
        }>(`/api/chat/messages?conversationId=${encodeURIComponent(cid)}`);
        if (!active) return;
        if (res.conversation?.status) setConvStatus(res.conversation.status);
        if (res.messages?.length) {
          setMessages(
            res.messages.map((m) => ({
              id: m.id,
              from: m.sender_role === "agent" ? "agent" : "user",
              text: m.message,
              time: new Date(m.created_at).toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }),
            }))
          );
        } else {
          setMessages([
            {
              from: "agent",
              text: property && activeAgent.id === initialAgent.id
                ? `Hi! I'm ${activeAgent.name}. Ask any question about ${property.title} and I'll reply here.`
                : `Hi! I'm ${activeAgent.name}, ${activeAgent.title}. How can I help you today?`,
              time: now(),
            },
          ]);
        }
      } catch {
        // Fallback to greeting if migration not yet applied
      }

      channel = supabase
        .channel(`fs-chat:${cid}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${cid}` },
          (payload) => {
            const m = payload.new as { id: string; sender_role: "user" | "agent"; message: string; created_at: string };
            setMessages((prev) =>
              prev.some((x) => x.id === m.id)
                ? prev
                : [
                    ...prev,
                    {
                      id: m.id,
                      from: m.sender_role === "agent" ? "agent" : "user",
                      text: m.message,
                      time: new Date(m.created_at).toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }),
                    },
                  ]
            );
            if (m.sender_role === "agent") setConvStatus("Answered");
          }
        )
        .subscribe();
    };

    void load();
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [activeAgent.id, activeAgent.name, activeAgent.title, initialAgent.id, property]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const sendMessage = async (raw: string) => {
    const text = raw.trim();
    if (!text || isSending || convStatus === "Closed") return;
    setInput("");
    setMessages((prev) => [...prev, { from: "user", text, time: now() }]);
    setIsSending(true);

    if (conversationId) {
      void apiRequest("/api/chat/messages", {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          propertyId: property && activeAgent.id === initialAgent.id ? property.id : `agent-${activeAgent.id}`,
          propertyTitle: property && activeAgent.id === initialAgent.id ? property.title : `Direct Inquiry — ${activeAgent.name}`,
          agentId: activeAgent.id,
          message: text,
        }),
      }).catch(() => {});
    }

    setTimeout(() => {
      const targetProp = property && activeAgent.id === initialAgent.id ? property : undefined;
      const reply = buildAccurateAgentReply(text, activeAgent, targetProp);
      setMessages((prev) => [...prev, { from: "agent", text: reply, time: now() }]);
      setConvStatus("Answered");
      setIsSending(false);
    }, 550);
  };

  const visibleMessages = useMemo(() => {
    if (!searchMsg.trim()) return messages;
    const q = searchMsg.toLowerCase();
    return messages.filter((m) => m.text.toLowerCase().includes(q));
  }, [messages, searchMsg]);

  const QUICK = property && activeAgent.id === initialAgent.id
    ? ["What's the price?", "What are the specs?", "How do I reserve?", "What are the amenities?"]
    : ["What properties do you handle?", "How do I schedule a viewing?", "How do I reserve?", "Payment methods?"];

  return (
    <div className="fixed inset-0 z-50 bg-offwhite flex flex-col">
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[270px_1fr] lg:grid-cols-[280px_1fr_300px]">
        {/* Left Column: Agents & Chats */}
        <aside className="hidden md:flex flex-col bg-slate-50 border-r border-slate-200 min-h-0">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>AEY Prime Chat</p>
              <p className="text-[11px] text-slate-500">Live Brokerage Support</p>
            </div>
            <span className="w-2.5 h-2.5 rounded-full bg-green-500" />
          </div>

          <div className="px-4 py-3 border-b border-slate-200/70">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">Agents</p>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {AGENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setActiveAgent(a)}
                  className="flex flex-col items-center gap-1 flex-shrink-0 group"
                >
                  <img
                    src={a.avatar}
                    alt={a.name}
                    className={`w-10 h-10 rounded-full object-cover object-top border-2 transition ${
                      activeAgent.id === a.id ? "border-emerald scale-105" : "border-white group-hover:border-slate-300"
                    }`}
                  />
                  <span className={`text-[10px] font-medium ${activeAgent.id === a.id ? "text-navy font-bold" : "text-slate-500"}`}>
                    {a.name.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 pt-3 pb-2 flex items-center gap-3 border-b border-slate-200/60">
            {(["all", "open", "answered"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setChatTab(t)}
                className={`text-xs font-semibold capitalize pb-1 border-b-2 transition-colors ${
                  chatTab === t ? "border-navy text-navy" : "border-transparent text-slate-400 hover:text-navy"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            {AGENTS.map((a) => {
              const isSelected = a.id === activeAgent.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setActiveAgent(a)}
                  className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors ${
                    isSelected ? "bg-white shadow-xs border border-slate-200" : "hover:bg-white/60"
                  }`}
                >
                  <div className="relative flex-shrink-0">
                    <img src={a.avatar} alt={a.name} className="w-10 h-10 rounded-full object-cover object-top" />
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-white" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-navy truncate">{a.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{a.title}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Column: Active Conversation */}
        <main className="flex flex-col bg-white min-h-0">
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative flex-shrink-0">
                <img src={activeAgent.avatar} alt={activeAgent.name} className="w-10 h-10 rounded-full object-cover object-top" />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-bold text-navy text-sm sm:text-base truncate">{activeAgent.name}</p>
                  <span className="text-[10px] text-green-600 font-semibold">online</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald">{convStatus}</span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {property && activeAgent.id === initialAgent.id ? property.title : activeAgent.title}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center relative">
                <span className="absolute left-3 text-slate-400"><Ic.Search /></span>
                <input
                  type="text"
                  value={searchMsg}
                  onChange={(e) => setSearchMsg(e.target.value)}
                  placeholder="Search messages..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald w-44"
                />
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close chat"
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy flex items-center justify-center transition-colors"
              >
                <Ic.X />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-4 bg-offwhite/40">
            <div className="text-center">
              <span className="text-[11px] font-semibold text-slate-400 bg-white border border-slate-200 px-3 py-1 rounded-full">
                Today
              </span>
            </div>

            {visibleMessages.map((msg, i) => (
              <div key={msg.id || i} className={`flex ${msg.from === "user" ? "justify-end" : "justify-start"} gap-2.5`}>
                {msg.from === "agent" && (
                  <img src={activeAgent.avatar} alt="" className="w-8 h-8 rounded-full object-cover object-top flex-shrink-0 mt-1" />
                )}
                <div className={`max-w-[78%] sm:max-w-[65%] flex flex-col ${msg.from === "user" ? "items-end" : "items-start"}`}>
                  <div
                    className={`px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-xs ${
                      msg.from === "user"
                        ? "bg-navy text-white rounded-br-sm"
                        : "bg-white border border-slate-200/80 text-navy rounded-bl-sm"
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 px-1">{msg.time}</span>
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <img src={activeAgent.avatar} alt="" className="w-6 h-6 rounded-full object-cover object-top" />
                <span>{activeAgent.name} is typing…</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="px-4 sm:px-8 pt-2.5 pb-1 flex gap-2 overflow-x-auto bg-white border-t border-slate-100">
            {QUICK.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                disabled={isSending || convStatus === "Closed"}
                className="flex-shrink-0 text-xs font-semibold px-3.5 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-navy hover:border-navy hover:bg-white transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); void sendMessage(input); }}
            className="px-4 sm:px-8 py-3.5 bg-white flex gap-3 items-center"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={convStatus === "Closed"}
              placeholder={convStatus === "Closed" ? "Conversation closed" : "Type your question here..."}
              className="flex-1 border border-slate-200 rounded-2xl px-4 py-3 text-sm text-navy bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald transition"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending || convStatus === "Closed"}
              className={`px-5 py-3 rounded-2xl text-sm font-bold flex items-center gap-2 transition-colors ${
                input.trim() && !isSending ? "bg-emerald text-white hover:bg-emerald-600 shadow-xs" : "bg-slate-200 text-slate-400"
              }`}
            >
              <span>Send</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
            </button>
          </form>
        </main>

        {/* Right Column: Agent & Property Details */}
        <aside className="hidden lg:flex flex-col bg-slate-50 border-l border-slate-200 p-5 overflow-y-auto">
          <div className="text-center pb-5 border-b border-slate-200">
            <img
              src={activeAgent.avatar}
              alt={activeAgent.name}
              className="w-20 h-20 rounded-full object-cover object-top mx-auto border-4 border-white shadow-sm"
            />
            <h3 className="font-bold text-navy text-base mt-3" style={{ fontFamily: "var(--font-display)" }}>{activeAgent.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{activeAgent.title}</p>
            <div className="flex justify-center gap-3 mt-4">
              <a href={`tel:${activeAgent.phone}`} className="flex flex-col items-center gap-1 text-[11px] text-slate-600 hover:text-navy">
                <span className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center"><Ic.Phone /></span>
                Call
              </a>
              <a href={`mailto:${activeAgent.email}`} className="flex flex-col items-center gap-1 text-[11px] text-slate-600 hover:text-navy">
                <span className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center"><Ic.Mail /></span>
                Email
              </a>
            </div>
          </div>

          <div className="py-4 border-b border-slate-200 space-y-2.5 text-xs">
            <div>
              <p className="text-slate-400 font-semibold uppercase text-[10px]">Phone</p>
              <p className="text-navy font-medium mt-0.5">{activeAgent.phone}</p>
            </div>
            <div>
              <p className="text-slate-400 font-semibold uppercase text-[10px]">Email</p>
              <p className="text-navy font-medium mt-0.5 break-all">{activeAgent.email}</p>
            </div>
            <div>
              <p className="text-slate-400 font-semibold uppercase text-[10px]">Agency</p>
              <p className="text-navy font-medium mt-0.5">{activeAgent.agency}</p>
            </div>
          </div>

          <div className="pt-4 space-y-3">
            <p className="text-xs font-bold text-navy uppercase tracking-wider">
              {property && activeAgent.id === initialAgent.id ? "Discussing Property" : "Agent Listings"}
            </p>
            {property && activeAgent.id === initialAgent.id ? (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <img src={property.images[0]} alt={property.title} className="w-full h-32 object-cover" />
                <div className="p-3">
                  <p className="font-bold text-navy text-xs">{property.title}</p>
                  <p className="text-xs font-bold text-emerald mt-0.5">{formatPriceFull(property.price)}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{property.city}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {agentProps.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProperty?.(p);
                      onClose();
                    }}
                    className="w-full text-left bg-white rounded-xl border border-slate-200 p-2.5 flex items-center gap-2.5 hover:border-navy hover:shadow-xs transition-all cursor-pointer"
                  >
                    <img src={p.images[0]} alt={p.title} className="w-11 h-11 rounded-lg object-cover flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-navy truncate">{p.title}</p>
                      <p className="text-[11px] font-semibold text-emerald">{formatPriceFull(p.price)}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
