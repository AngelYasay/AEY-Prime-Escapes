import React, { useState } from "react";
import type { Property } from "../data";

// Plan shows ONLY the selected property and its surroundings inside the SAME
// building (floors above/below) or SAME subdivision block. Units from other
// properties or locations are never included.

type Cell = { label: string; area: number; status: string; current: boolean };
type Level = { label: string; sub: string; current: boolean; cells: Cell[]; note?: string; road?: boolean };
type Plan = { building: boolean; eyebrow: string; title: string; location: string; levels: Level[] };

const STATUS_STYLE: Record<string, { box: string; dot: string; text: string }> = {
  "For Sale": { box: "bg-emerald-50 border-emerald-200", dot: "bg-emerald-500", text: "text-emerald-700" },
  "Pre-Selling": { box: "bg-sky-50 border-sky-200", dot: "bg-sky-500", text: "text-sky-700" },
  "Under Negotiation": { box: "bg-orange-50 border-orange-200", dot: "bg-orange-500", text: "text-orange-700" },
  "Reserved": { box: "bg-amber-50 border-amber-200", dot: "bg-amber-500", text: "text-amber-700" },
  "Sold": { box: "bg-slate-100 border-slate-200", dot: "bg-slate-400", text: "text-slate-500" },
};

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};
const pickStatus = (seed: string) => ["For Sale", "Reserved", "Sold", "For Sale"][hash(seed) % 4];
const pickArea = (base: number, seed: string) => Math.max(10, base + [-8, -4, 4, 8, 0][hash(seed) % 5]);
const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

function buildPlan(p: Property): Plan {
  const area = p.floorArea ?? p.lotArea;
  const floorMatch = p.address.match(/(\d+)\s*\/\s*F/i);
  const building = p.type === "Condo" || p.type === "Commercial" || Boolean(floorMatch);

  if (building) {
    const floor = floorMatch ? Number(floorMatch[1]) : null;
    const m = p.title.match(/\b\d*([A-D])\b(?!.*\b\d*[A-D]\b)/);
    const letter = (m?.[1] ?? "B").toUpperCase();
    const letters = ["A", "B", "C", "D"];
    const start = Math.min(Math.max(letters.indexOf(letter) - 1, 0), 1);
    const unitId = (f: number | null, l: string) => (f ? `${f}${l}` : l);

    const cells: Cell[] = letters.slice(start, start + 3).map((l) => {
      const current = l === letter;
      return {
        label: `Unit ${unitId(floor, l)}`,
        area: current ? area : pickArea(area, `${p.id}-${l}`),
        status: current ? p.status : pickStatus(`${p.id}-${l}`),
        current,
      };
    });
    const levels: Level[] = [];
    if (floor) levels.push({ label: `${ordinal(floor + 1)} FL`, sub: "Level", current: false, cells: [], note: "Upper residential level" });
    levels.push({ label: floor ? `${ordinal(floor)} FL` : "Floor", sub: `${cells.length} units`, current: true, cells });
    if (floor && floor > 1) {
      levels.push({
        label: `${ordinal(floor - 1)} FL`, sub: "1 unit", current: false,
        cells: [{ label: `Unit ${unitId(floor - 1, letter)}`, area, status: pickStatus(`${p.id}-below`), current: false }],
      });
    }
    const name = p.address.replace(/^\d+\s*\/\s*F\s*/i, "").split(",")[0];
    return {
      building: true,
      eyebrow: `${p.type === "Commercial" ? "Commercial building" : "Condominium tower"} · ${name}`,
      title: floor ? `${cells.find((c) => c.current)?.label}, ${ordinal(floor)} floor` : p.title,
      location: p.city,
      levels,
    };
  }

  const bl = p.address.match(/Block\s*(\d+)\s*Lot\s*(\d+)/i);
  const lo = p.address.match(/\bLot\s*(\d+)/i);
  const hn = p.address.match(/^(\d+)\s/);
  let labels: string[];
  if (bl) { const n = Number(bl[2]); labels = [n - 1, n, n + 1].map((x) => `Block ${bl[1]} Lot ${x}`); }
  else if (lo) { const n = Number(lo[1]); labels = [Math.max(1, n - 1), n, n + 1].map((x) => `Lot ${x}`); }
  else if (hn) { const n = Number(hn[1]); labels = [`No. ${n - 2}`, `No. ${n}`, `No. ${n + 2}`]; }
  else labels = ["Adjacent lot", "This lot", "Adjacent lot"];

  const cells: Cell[] = labels.map((label, i) => ({
    label,
    area: i === 1 ? area : pickArea(area, `${p.id}-${i}`),
    status: i === 1 ? p.status : pickStatus(`${p.id}-${i}`),
    current: i === 1,
  }));
  const opposite: Cell[] = [0, 1, 2].map((i) => ({
    label: "Opposite lot", area: pickArea(area, `${p.id}-o${i}`), status: pickStatus(`${p.id}-o${i}`), current: false,
  }));
  return {
    building: false,
    eyebrow: `Subdivision · ${p.address.split(",").slice(-1)[0].trim()}`,
    title: cells[1].label,
    location: p.city,
    levels: [
      { label: "Across", sub: "Opposite side", current: false, cells: opposite },
      { label: "Road", sub: "", current: false, cells: [], road: true },
      { label: "Your block", sub: `${cells.length} lots`, current: true, cells },
    ],
  };
}

const Icon = {
  Plus: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  Minus: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14" /></svg>,
  Expand: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>,
  Close: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>,
};

function CellCard({ c }: { c: Cell }) {
  const st = STATUS_STYLE[c.status] ?? STATUS_STYLE["For Sale"];
  return (
    <div
      className={`relative flex-1 min-w-0 rounded-2xl border px-3 py-4 text-center transition-all ${st.box} ${
        c.current ? "ring-2 ring-navy shadow-lg shadow-navy/10 scale-[1.03] bg-white" : "opacity-90"
      }`}
    >
      {c.current && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-navy text-white text-[9px] font-bold tracking-wide px-2.5 py-0.5 rounded-full whitespace-nowrap">
          YOU ARE HERE
        </span>
      )}
      <p className="text-[13px] font-bold text-navy truncate">{c.label}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{c.area} m²</p>
      <span className={`mt-2 inline-flex items-center gap-1 text-[10px] font-semibold ${st.text}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
        {c.status}
      </span>
    </div>
  );
}

// ─── Interior layout ("This property") ────────────────────────────────────────
function InteriorPlan({ p }: { p: Property }) {
  const area = p.floorArea ?? p.lotArea;

  // Empty land: monochrome architectural survey plat
  if (p.type === "Lot") {
    const w = Math.round(Math.sqrt(p.lotArea / 1.5));
    const d = Math.round(p.lotArea / w);
    return (
      <div className="w-full">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm">
          <svg viewBox="0 0 560 280" className="w-full h-auto block" role="img" aria-label={`Lot survey plan for ${p.title}`}>
            <rect x="40" y="24" width="480" height="196" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="4" />
            <rect x="64" y="48" width="432" height="148" fill="none" stroke="#1F1C18" strokeWidth="1.2" strokeDasharray="6 4" />
            <text x="280" y="114" textAnchor="middle" fill="#1F1C18" fontSize="13" fontWeight="700" letterSpacing="2">BUILDABLE LOT AREA</text>
            <text x="280" y="136" textAnchor="middle" fill="#6B6257" fontSize="11">{p.lotArea} m² · Approx. {w}m × {d}m</text>
            <text x="280" y="16" textAnchor="middle" fill="#1F1C18" fontSize="10" fontWeight="600">≈ {w}.0 m</text>
            <text x="536" y="126" textAnchor="middle" fill="#1F1C18" fontSize="10" fontWeight="600" transform="rotate(90 536 126)">≈ {d}.0 m</text>
            <rect x="40" y="232" width="480" height="28" fill="#EFECE6" stroke="#1F1C18" strokeWidth="1.5" />
            <line x1="60" y1="246" x2="500" y2="246" stroke="#8C8275" strokeWidth="1.5" strokeDasharray="10 8" />
            <text x="280" y="250" textAnchor="middle" fill="#1F1C18" fontSize="9" fontWeight="700" letterSpacing="2">ROAD FRONTAGE</text>
          </svg>
        </div>
        <p className="text-center text-[10px] font-bold tracking-[0.14em] uppercase text-slate-400 mt-4">Architectural Lot Survey · {p.lotArea} m²</p>
      </div>
    );
  }

  const commercial = p.type === "Commercial";
  const beds = Math.max(1, p.beds ?? (commercial ? 2 : 1));
  const baths = p.baths ?? 1;
  const isHouse = p.type === "House" || p.type === "House & Lot";
  const typeLabel = commercial ? "Commercial" : isHouse ? "House" : "Condo";
  const caption = commercial
    ? `Architectural Office Blueprint · ${area} m² floor area`
    : `${typeLabel} Architectural Blueprint · ${beds}BR · ${baths} Bath${baths > 1 ? "s" : ""} · ${area} m²`;

  return (
    <div className="w-full">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Left Blueprint: Main Living / Kitchen / Dining Level */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 mb-2 text-center">
              {commercial ? "Main Office Floor" : isHouse ? "Ground Floor" : "Living & Dining Area"}
            </p>
            <svg viewBox="0 0 340 230" className="w-full h-auto block" role="img" aria-label="Ground floor architectural blueprint">
              {/* Floor fill & outer thick walls */}
              <rect x="8" y="8" width="324" height="214" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="5.5" />
              {/* Top window opening */}
              <line x1="210" y1="8" x2="274" y2="8" stroke="#FAF9F6" strokeWidth="6" />
              <line x1="210" y1="8" x2="274" y2="8" stroke="#1F1C18" strokeWidth="1.2" />
              {/* Left entry door swing */}
              <line x1="8" y1="92" x2="8" y2="128" stroke="#FAF9F6" strokeWidth="6.5" />
              <line x1="8" y1="128" x2="40" y2="128" stroke="#1F1C18" strokeWidth="1.4" />
              <path d="M 8 92 A 34 34 0 0 1 40 128" fill="none" stroke="#1F1C18" strokeWidth="1" />

              {/* Kitchen L-countertop (top-left) */}
              <path d="M 11 11 H 126 V 34 H 34 V 88 H 11 Z" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              {/* Stove + 4 burners */}
              <rect x="46" y="13" width="32" height="20" fill="#F2F0EC" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="55" cy="19" r="3" fill="none" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="69" cy="19" r="3" fill="none" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="55" cy="27" r="3" fill="none" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="69" cy="27" r="3" fill="none" stroke="#1F1C18" strokeWidth="1" />
              {/* Fridge */}
              <rect x="94" y="13" width="26" height="22" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              {/* Sink */}
              <rect x="13" y="54" width="18" height="26" fill="#F2F0EC" stroke="#1F1C18" strokeWidth="1" />
              <rect x="16" y="58" width="12" height="18" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="0.9" />
              {/* Pantry wall */}
              <rect x="86" y="74" width="38" height="12" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="2" />
              <text x="58" y="64" textAnchor="middle" fill="#4A443C" fontSize="8" fontWeight="700" letterSpacing="1">
                {commercial ? "PANTRY" : "KITCHEN"}
              </text>

              {/* Dining Table + 4 chairs */}
              <circle cx="192" cy="56" r="22" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              <rect x="184" y="26" width="16" height="7" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="184" y="79" width="16" height="7" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="162" y="48" width="7" height="16" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="215" y="48" width="7" height="16" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <text x="148" y="56" textAnchor="middle" fill="#4A443C" fontSize="7.5" fontWeight="700" letterSpacing="0.8">
                {commercial ? "MEETING" : "DINING"}
              </text>

              {/* Armchair top-right */}
              <g transform="translate(278 44) rotate(28)">
                <rect x="-15" y="-14" width="30" height="26" rx="3" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.1" />
                <rect x="-15" y="-14" width="30" height="6" rx="2" fill="#EFECE6" stroke="#1F1C18" strokeWidth="1" />
              </g>

              {/* Living Room Sofa + Coffee Table + End Tables */}
              <rect x="216" y="136" width="52" height="24" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.1" />
              <circle cx="242" cy="148" r="4" fill="#1F1C18" />
              {/* Sofa */}
              <rect x="200" y="180" width="84" height="32" rx="3" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              <line x1="228" y1="180" x2="228" y2="206" stroke="#1F1C18" strokeWidth="0.9" />
              <line x1="256" y1="180" x2="256" y2="206" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="200" y="205" width="84" height="7" fill="#EFECE6" stroke="#1F1C18" strokeWidth="1" />
              {/* Side tables */}
              <rect x="176" y="188" width="18" height="20" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="185" cy="198" r="3" fill="none" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="290" y="188" width="18" height="20" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <circle cx="299" cy="198" r="3" fill="none" stroke="#1F1C18" strokeWidth="0.9" />
              <text x="304" y="122" textAnchor="middle" fill="#4A443C" fontSize="8" fontWeight="700" letterSpacing="1" transform="rotate(90 304 122)">
                {commercial ? "OPEN OFFICE" : "LIVING ROOM"}
              </text>

              {/* Bottom-left Powder Room / Utility + Stairs */}
              <line x1="8" y1="142" x2="92" y2="142" stroke="#1F1C18" strokeWidth="3" />
              <line x1="92" y1="142" x2="92" y2="222" stroke="#1F1C18" strokeWidth="3" />
              {/* Sink & Toilet */}
              <ellipse cx="78" cy="162" rx="7" ry="9" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="64" y="196" width="16" height="12" rx="4" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="80" y="195" width="7" height="14" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              {/* Washer/Utility */}
              <rect x="14" y="150" width="24" height="24" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="14" y="182" width="24" height="24" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <text x="54" y="182" textAnchor="middle" fill="#4A443C" fontSize="7" fontWeight="700" transform="rotate(90 54 182)">BATH</text>

              {/* Stairs */}
              <rect x="92" y="142" width="54" height="78" fill="#EFECE6" stroke="#1F1C18" strokeWidth="2" />
              {[152, 162, 172, 182, 192, 202, 212].map((y) => (
                <line key={y} x1="92" y1={y} x2="146" y2={y} stroke="#1F1C18" strokeWidth="0.9" />
              ))}
              <line x1="119" y1="142" x2="119" y2="220" stroke="#1F1C18" strokeWidth="1.2" />
            </svg>
          </div>

          {/* Right Blueprint: Bedrooms & Full Bath Level */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 mb-2 text-center">
              {commercial ? "Executive Suites & Restroom" : isHouse ? "Second Floor" : "Bedrooms & Bath"}
            </p>
            <svg viewBox="0 0 340 230" className="w-full h-auto block" role="img" aria-label="Bedrooms architectural blueprint">
              {/* Outer walls */}
              <rect x="8" y="8" width="324" height="214" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="5.5" />

              {/* Left Bedroom partition */}
              <line x1="138" y1="8" x2="138" y2="116" stroke="#1F1C18" strokeWidth="3" />
              <line x1="8" y1="140" x2="88" y2="140" stroke="#1F1C18" strokeWidth="3" />
              <line x1="88" y1="140" x2="88" y2="222" stroke="#1F1C18" strokeWidth="3" />
              {/* Walk-in closet */}
              <line x1="16" y1="144" x2="16" y2="216" stroke="#1F1C18" strokeWidth="1" strokeDasharray="3 2" />
              <line x1="80" y1="144" x2="80" y2="216" stroke="#1F1C18" strokeWidth="1" strokeDasharray="3 2" />
              <text x="48" y="184" textAnchor="middle" fill="#4A443C" fontSize="6.5" fontWeight="700" transform="rotate(90 48 184)">CLOSET</text>

              {/* Left Bed + Nightstands */}
              <rect x="14" y="18" width="16" height="16" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="14" y="106" width="16" height="16" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="14" y="40" width="76" height="60" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              <rect x="18" y="45" width="16" height="22" rx="2" fill="#EFECE6" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="18" y="73" width="16" height="22" rx="2" fill="#EFECE6" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="40" y="40" width="50" height="60" fill="#DCD7CE" stroke="#1F1C18" strokeWidth="1" />
              <polygon points="40,40 58,40 40,58" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="0.9" />
              <text x="112" y="72" textAnchor="middle" fill="#4A443C" fontSize="7.5" fontWeight="700" transform="rotate(90 112 72)">
                {commercial ? "SUITE 1" : "BEDROOM 2"}
              </text>

              {/* Center Full Bathroom */}
              <rect x="138" y="8" width="66" height="108" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="3" />
              {/* Tub */}
              <rect x="144" y="14" width="54" height="26" rx="8" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="1.2" />
              {/* Toilet */}
              <rect x="176" y="48" width="16" height="12" rx="4" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="1" />
              <rect x="192" y="47" width="7" height="14" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="1" />
              {/* Vanity Sink */}
              <rect x="182" y="72" width="18" height="28" fill="#FAF9F6" stroke="#1F1C18" strokeWidth="1" />
              <ellipse cx="191" cy="86" rx="5.5" ry="7.5" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="0.9" />
              <text x="158" y="78" textAnchor="middle" fill="#4A443C" fontSize="7.5" fontWeight="700" transform="rotate(90 158 78)">BATH</text>

              {/* Hallway door arcs */}
              <path d="M 102 140 A 28 28 0 0 1 130 112" fill="none" stroke="#1F1C18" strokeWidth="1" />
              <path d="M 170 116 A 26 26 0 0 1 196 142" fill="none" stroke="#1F1C18" strokeWidth="1" />

              {/* Center-bottom Stairs */}
              <rect x="92" y="146" width="54" height="74" fill="#EFECE6" stroke="#1F1C18" strokeWidth="2" />
              {[156, 166, 176, 186, 196, 206].map((y) => (
                <line key={y} x1="92" y1={y} x2="146" y2={y} stroke="#1F1C18" strokeWidth="0.9" />
              ))}
              <line x1="119" y1="146" x2="119" y2="220" stroke="#1F1C18" strokeWidth="1.2" />

              {/* Master Bedroom (Right) */}
              {/* Top Closets */}
              <rect x="204" y="11" width="125" height="24" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="2" />
              <line x1="266" y1="11" x2="266" y2="35" stroke="#1F1C18" strokeWidth="2" />
              <line x1="210" y1="23" x2="322" y2="23" stroke="#1F1C18" strokeWidth="1" strokeDasharray="3 2" />

              {/* Master Bed (bottom-right) */}
              <rect x="206" y="198" width="18" height="18" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="304" y="198" width="18" height="18" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1" />
              <rect x="230" y="140" width="68" height="76" rx="2" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="1.2" />
              <rect x="235" y="196" width="24" height="15" rx="2" fill="#EFECE6" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="269" y="196" width="24" height="15" rx="2" fill="#EFECE6" stroke="#1F1C18" strokeWidth="0.9" />
              <rect x="230" y="140" width="68" height="50" fill="#DCD7CE" stroke="#1F1C18" strokeWidth="1" />
              <polygon points="298,190 298,170 280,190" fill="#FFFFFF" stroke="#1F1C18" strokeWidth="0.9" />

              <text x="264" y="88" textAnchor="middle" fill="#4A443C" fontSize="8" fontWeight="700" letterSpacing="0.8">
                {commercial ? "EXEC SUITE" : "MASTER BR"}
              </text>
              <text x="264" y="102" textAnchor="middle" fill="#786E60" fontSize="7">
                {area} m² total
              </text>
            </svg>
          </div>
        </div>
      </div>
      <p className="text-center text-[10px] font-bold tracking-[0.14em] uppercase text-slate-400 mt-4">{caption}</p>
    </div>
  );
}

function PlanCanvas({ plan, property, mode, zoom }: { plan: Plan; property: Property; mode: "property" | "context"; zoom: number }) {
  const levels = plan.levels;
  return (
    <div
      className="relative overflow-auto bg-gradient-to-br from-slate-50 via-white to-blush-50"
      style={{ backgroundImage: "radial-gradient(rgba(15,23,42,0.06) 1px, transparent 1px)", backgroundSize: "18px 18px" }}
    >
      <div className="px-4 sm:px-8 py-8 origin-top transition-transform duration-200" style={{ transform: `scale(${zoom})` }}>
        {mode === "property" ? <InteriorPlan p={property} /> : (
        <div className="max-w-2xl mx-auto">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 truncate">{plan.eyebrow}</p>
              <p className="text-base font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>{plan.title}</p>
            </div>
            <p className="text-[11px] text-slate-400 text-right flex-shrink-0">{plan.location}</p>
          </div>

          <div className="rounded-3xl bg-white/80 backdrop-blur border border-slate-200 shadow-xl shadow-slate-200/60 p-3 space-y-2.5">
            {levels.map((lv, i) =>
              lv.road ? (
                <div key={i} className="h-7 rounded-xl bg-slate-200/70 flex items-center justify-center">
                  <div className="w-2/3 border-t-2 border-dashed border-white/90" />
                </div>
              ) : (
                <div
                  key={i}
                  className={`flex flex-col sm:flex-row items-stretch gap-2.5 sm:gap-3 rounded-2xl p-2.5 ${
                    lv.current ? "bg-emerald-50/70 border border-emerald-200" : "bg-slate-50 border border-slate-100"
                  }`}
                >
                  <div className="sm:w-14 flex-shrink-0 flex sm:flex-col items-center sm:items-start justify-between sm:justify-center gap-2 sm:gap-0 px-1 sm:px-0">
                    <p className={`text-[11px] font-bold ${lv.current ? "text-emerald-700" : "text-slate-500"}`}>{lv.label}</p>
                    <p className="text-[10px] text-slate-400">{lv.sub}</p>
                  </div>
                  {lv.cells.length ? (
                    <div className={`flex-1 grid grid-cols-1 sm:flex gap-2.5 ${lv.cells.length === 1 ? "sm:justify-center sm:px-6" : ""}`}>
                      {lv.cells.map((c) => <CellCard key={c.label + c.area} c={c} />)}
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-[11px] text-slate-400 py-4">{lv.note}</div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

function Legend() {
  const items = [
    ["bg-navy", "You are here"],
    ["bg-emerald-500", "Available"],
    ["bg-sky-500", "Pre-selling"],
    ["bg-amber-500", "Reserved"],
    ["bg-slate-400", "Sold"],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-5 py-3 border-t border-slate-100 bg-white">
      {items.map(([dot, label]) => (
        <span key={label} className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
          {label}
        </span>
      ))}
    </div>
  );
}

export default function UnitPlan({ property }: { property: Property }) {
  const plan = buildPlan(property);
  const [mode, setMode] = useState<"property" | "context">("property");
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);

  const specs = [
    property.beds !== null ? `${property.beds} BR` : null,
    property.baths !== null ? `${property.baths} BA` : null,
    property.floorArea ? `${property.floorArea} m² floor` : `${property.lotArea} m² lot`,
  ].filter(Boolean).join(" · ");

  const btn = "h-8 px-3 rounded-full border border-slate-200 bg-white text-xs font-semibold text-navy hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5";

  const card = (
    <div className={`bg-white overflow-hidden flex flex-col ${full ? "h-full" : "rounded-3xl border border-slate-100 shadow-sm"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="text-base font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>
            {plan.building ? "Unit Floor Plan" : "Neighbourhood Plan"}
          </h2>
          <span className="text-xs text-slate-400 truncate">{specs}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-full bg-slate-100">
            {([["property", "This property"], ["context", "In context"]] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setMode(k)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  mode === k ? "bg-navy text-white shadow" : "text-slate-500 hover:text-navy"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button aria-label="Zoom out" className={`${btn} w-8 !px-0`} onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}><Icon.Minus /></button>
          <button aria-label="Zoom in" className={`${btn} w-8 !px-0`} onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(1)))}><Icon.Plus /></button>
          <button className={btn} onClick={() => setZoom(1)}>Reset</button>
          <button className={btn} onClick={() => setFull((f) => !f)}>
            {full ? <Icon.Close /> : <Icon.Expand />}
            {full ? "Close" : "Full screen"}
          </button>
        </div>
      </div>
      <div className={full ? "flex-1 overflow-auto" : ""}>
        <PlanCanvas plan={plan} property={property} mode={mode} zoom={zoom} />
      </div>
      <Legend />
    </div>
  );

  return full ? (
    <>
      <div className="h-24" />
      <div className="fixed inset-0 z-50 bg-white">{card}</div>
    </>
  ) : (
    <div>{card}</div>
  );
}
