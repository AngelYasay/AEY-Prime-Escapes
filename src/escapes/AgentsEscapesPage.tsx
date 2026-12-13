import React, { useState } from "react";
import { AGENTS, type Agent, type Property } from "../data";
import { Ic } from "./common";
import DirectAgentChatModal from "./DirectAgentChatModal";
import ScheduleViewingModal from "./ScheduleViewingModal";

export default function AgentsPage({ onSelectProperty }: { onSelectProperty?: (p: Property) => void }) {
  const [search, setSearch] = useState("");
  const [chatAgent, setChatAgent] = useState<Agent | null>(null);
  const [scheduleAgent, setScheduleAgent] = useState<Agent | null>(null);

  const filtered = AGENTS.filter((a) => {
    return !search || a.name.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="min-h-screen bg-offwhite">
      <section className="bg-navy py-14 sm:py-18">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 text-center">
          <span className="inline-block bg-emerald/20 text-emerald text-xs font-bold uppercase tracking-widest px-3.5 py-1.5 rounded-full border border-emerald/30 mb-4">Our Team</span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white mb-3" style={{ fontFamily: "var(--font-display)" }}>Meet Our<br /><em>Expert Agents</em></h1>
          <p className="text-white/70 max-w-md mx-auto text-sm sm:text-base">Licensed brokers and property consultants with deep local market expertise.</p>
        </div>
      </section>

      <div className="bg-white border-b border-slate-100">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-5 grid grid-cols-1">
          {[ ["6", "Expert Agents"] ].map(([val, label]) => (
            <div key={label} className="text-center px-4">
              <p className="text-2xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>{val}</p>
              <p className="text-xs text-slate-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-10">
        <div className="flex flex-col sm:flex-row gap-3 mb-7">
          <div className="relative flex-1 max-w-md">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Ic.Search /></span>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or specialty"
              className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200/90 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald shadow-sm" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5 sm:gap-6 pb-16">
          {filtered.map((agent) => (
            <div key={agent.id} className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_4px_20px_-6px_rgba(61,43,31,0.08)] hover:shadow-[0_20px_40px_-14px_rgba(61,43,31,0.16)] hover:-translate-y-1 transition-all duration-300 p-6 flex flex-col">
              <div className="flex items-start gap-4 mb-4">
                <img src={agent.avatar} alt={agent.name} className="w-16 h-16 rounded-2xl object-cover object-top bg-slate-200 flex-shrink-0 ring-2 ring-slate-100" />
                <div className="min-w-0">
                  <h3 className="font-bold text-navy text-base">{agent.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{agent.title}</p>
                  <p className="text-xs font-semibold mt-0.5" style={{ color: "#D4A373" }}>{agent.agency}</p>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 mb-5 flex-1">{agent.bio}</p>
              <div className="space-y-2">
                <div className="flex gap-2">
                  <a href={`tel:${agent.phone}`} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 text-navy text-xs font-semibold hover:bg-slate-50 transition-colors">
                    <Ic.Phone /> Call
                  </a>
                  <a href={`mailto:${agent.email}`} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-navy text-white text-xs font-semibold hover:bg-navy-800 transition-colors">
                    <Ic.Mail /> Email
                  </a>
                  <button
                    type="button"
                    onClick={() => setChatAgent(agent)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald text-white text-xs font-semibold hover:bg-emerald-600 transition-colors"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    Chat
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setScheduleAgent(agent)}
                  className="w-full py-2.5 rounded-xl border border-emerald/50 bg-emerald-50 text-emerald text-xs font-bold hover:bg-emerald hover:text-white transition-colors"
                >
                  Schedule Viewing with {agent.name.split(" ")[0]}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {chatAgent && <DirectAgentChatModal agent={chatAgent} onClose={() => setChatAgent(null)} onSelectProperty={onSelectProperty} />}
      {scheduleAgent && <ScheduleViewingModal agent={scheduleAgent} onClose={() => setScheduleAgent(null)} />}
    </div>
  );
}
