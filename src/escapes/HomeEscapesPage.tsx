import React, { useRef, useState } from "react";
import { AGENTS, PROPERTIES, CATEGORY_COUNTS, formatPrice, type Property } from "../data";
import { Ic, StatusBadge } from "./common";

interface FilterState {
  minPrice: number;
  maxPrice: number;
  minArea: number;
  maxArea: number;
  beds: string;
  baths: string;
}

const defaultFilters: FilterState = { minPrice: 0, maxPrice: 100_000_000, minArea: 0, maxArea: 2000, beds: "Any", baths: "Any" };

function PropertyCard({ property, onClick }: { property: Property; onClick: () => void }) {
  const [saved, setSaved] = useState(false);
  const isReserved = property.status === "Reserved" || property.status === "Sold";

  return (
    <div
      onClick={onClick}
      className="group bg-white rounded-3xl overflow-hidden border border-slate-200/70 shadow-[0_4px_20px_-6px_rgba(61,43,31,0.08)] hover:shadow-[0_20px_40px_-14px_rgba(61,43,31,0.18)] hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col"
    >
      <div className="relative overflow-hidden bg-slate-200 aspect-[4/3]">
        <img
          src={property.images[0]}
          alt={property.title}
          className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${isReserved ? "grayscale-[30%]" : ""}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy/35 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity" />
        {isReserved && <div className="absolute inset-0 bg-navy/20" />}
        <div className="absolute top-3 left-3 flex gap-1.5 flex-wrap pr-10">
          <StatusBadge status={property.status} />
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-navy/75 backdrop-blur-md text-white">{property.type}</span>
        </div>
        {property.isNewDevelopment && (
          <div className="absolute bottom-3 left-3">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blush/95 backdrop-blur-md text-navy shadow-sm">New Dev · {property.completionDate}</span>
          </div>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); setSaved(!saved); }}
          aria-label={saved ? "Remove from saved" : "Save property"}
          className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md transition-all shadow-sm ${saved ? "bg-emerald text-navy scale-105" : "bg-white/90 text-slate-600 hover:bg-white hover:scale-105"}`}
        >
          <Ic.Bookmark filled={saved} />
        </button>
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <p className="text-sm font-bold text-navy line-clamp-1">{property.title}</p>
        <div className="flex items-baseline justify-between gap-2 mt-1">
          <div className="flex items-center gap-1 text-slate-500 text-xs min-w-0">
            <Ic.Pin /><span className="truncate">{property.city}</span>
          </div>
          <p className="text-sm font-extrabold text-emerald whitespace-nowrap flex-shrink-0">{formatPrice(property.price)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-auto pt-3 border-t border-slate-100 text-slate-500 text-xs font-medium">
          {property.beds !== null && <span className="flex items-center gap-1"><Ic.Bed />{property.beds} Beds</span>}
          {property.baths !== null && <span className="flex items-center gap-1"><Ic.Bath />{property.baths} Baths</span>}
          <span className="flex items-center gap-1"><Ic.Area />{property.lotArea} m²</span>
        </div>
      </div>
    </div>
  );
}

function FilterDrawer({ open, onClose, filters, setFilters }: {
  open: boolean;
  onClose: () => void;
  filters: FilterState;
  setFilters: (f: FilterState) => void;
}) {
  const [local, setLocal] = useState<FilterState>(filters);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-sm bg-white h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Filters</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><Ic.X /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-7">
          <div>
            <label className="text-sm font-semibold text-navy block mb-3">Price Range</label>
            <div className="flex gap-3">
              {(["minPrice", "maxPrice"] as const).map((k) => (
                <div key={k} className="flex-1">
                  <span className="text-xs text-slate-500 block mb-1">{k === "minPrice" ? "Min" : "Max"}</span>
                  <input type="number" value={local[k]} onChange={(e) => setLocal({ ...local, [k]: Number(e.target.value) })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald" />
                </div>
              ))}
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-navy block mb-3">Lot Area (m²)</label>
            <div className="flex gap-3">
              {(["minArea", "maxArea"] as const).map((k) => (
                <div key={k} className="flex-1">
                  <span className="text-xs text-slate-500 block mb-1">{k === "minArea" ? "Min" : "Max"}</span>
                  <input type="number" value={local[k]} onChange={(e) => setLocal({ ...local, [k]: Number(e.target.value) })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald" />
                </div>
              ))}
            </div>
          </div>
          {[{ label: "Bedrooms", key: "beds", opts: ["Any", "1", "2", "3", "4", "5+"] }, { label: "Bathrooms", key: "baths", opts: ["Any", "1", "2", "3", "4+"] }].map(({ label, key, opts }) => (
            <div key={key}>
              <label className="text-sm font-semibold text-navy block mb-3">{label}</label>
              <div className="flex flex-wrap gap-2">
                {opts.map((v) => (
                  <button key={v} onClick={() => setLocal({ ...local, [key]: v })}
                    className={`flex-1 min-w-[46px] py-2 rounded-lg text-sm font-medium border transition-colors ${(local as any)[key] === v ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200 hover:border-navy"}`}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex gap-3">
          <button onClick={() => setLocal(defaultFilters)} className="flex-1 py-3 rounded-xl border border-slate-200 text-navy text-sm font-semibold hover:bg-slate-50">Reset</button>
          <button onClick={() => { setFilters(local); onClose(); }} className="flex-1 py-3 rounded-xl bg-emerald text-navy text-sm font-semibold hover:bg-emerald-600">Apply</button>
        </div>
      </div>
    </div>
  );
}

export default function BuyPage({ onSelectProperty, onNavigate }: { onSelectProperty: (p: Property) => void; onNavigate?: (page: "agents" | "new-developments" | "about") => void }) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchLocation, setSearchLocation] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [sortBy, setSortBy] = useState<"newest" | "price-asc" | "price-desc">("newest");
  const listingsRef = useRef<HTMLElement>(null);

  const selectCategoryAndScroll = (cat: string) => {
    setActiveCategory(cat);
    listingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const categories = ["All", "House", "Condo", "House & Lot", "Lot", "Commercial"];
  const categoryImages: Record<string, string> = {
    House: "https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=400&h=280&fit=crop&auto=format",
    Condo: "https://images.unsplash.com/photo-1722421492323-eaf9c401befe?w=400&h=280&fit=crop&auto=format",
    "House & Lot": "https://images.unsplash.com/photo-1670589953882-b94c9cb380f5?w=400&h=280&fit=crop&auto=format",
    Lot: "https://images.unsplash.com/photo-1628012209120-d9db7abf7eab?w=400&h=280&fit=crop&auto=format",
    Commercial: "https://images.unsplash.com/photo-1679364297777-1db77b6199be?w=400&h=280&fit=crop&auto=format",
  };

  const filtered = PROPERTIES.filter((p) => {
    if (activeCategory !== "All" && p.type !== activeCategory) return false;
    if (p.price < filters.minPrice || p.price > filters.maxPrice) return false;
    if (p.lotArea < filters.minArea || p.lotArea > filters.maxArea) return false;
    if (filters.beds !== "Any" && p.beds !== null) {
      if (filters.beds === "5+" ? p.beds < 5 : p.beds !== Number(filters.beds)) return false;
    }
    if (searchLocation && !p.city.toLowerCase().includes(searchLocation.toLowerCase()) && !p.address.toLowerCase().includes(searchLocation.toLowerCase())) return false;
    return true;
  }).sort((a, b) => {
    if (sortBy === "price-asc") return a.price - b.price;
    if (sortBy === "price-desc") return b.price - a.price;
    return 0;
  });

  const activeFiltersCount = [filters.minPrice > 0 || filters.maxPrice < 100_000_000, filters.minArea > 0 || filters.maxArea < 2000, filters.beds !== "Any", filters.baths !== "Any"].filter(Boolean).length;

  return (
    <>
      <section className="relative bg-offwhite overflow-hidden border-b border-slate-200/70">
        <div className="absolute inset-0">
          <img
            src="https://images.unsplash.com/photo-1748063578185-3d68121b11ff?w=1600&h=700&fit=crop&auto=format"
            alt="Hero"
            className="w-full h-full object-cover object-right opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-offwhite from-15% via-offwhite/85 via-45% to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-offwhite via-transparent to-offwhite/30" />
        </div>
        <div className="relative w-full px-4 sm:px-6 lg:px-10 xl:px-12 pt-8 pb-8 sm:pt-12 sm:pb-10">
          <div className="max-w-xl mb-6 sm:mb-8">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/90 border border-slate-200 text-emerald text-xs font-semibold uppercase tracking-widest mb-4 shadow-xs">
              {CATEGORY_COUNTS.All.toLocaleString()} Properties Available
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-navy leading-[1.08] tracking-tight mb-4" style={{ fontFamily: "var(--font-display)" }}>
              Find Your Next<br /><em className="font-normal text-navy/85">Dream Property</em>
            </h1>
            <p className="text-slate-600 text-sm sm:text-base max-w-lg leading-relaxed">Search curated homes, condos, and estates across Metro Manila, Cavite, Laguna, and beyond.</p>
          </div>
          <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0_18px_45px_-15px_rgba(31,28,24,0.12)] border border-slate-200 p-3 sm:p-4">
            <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button key={cat} onClick={() => setActiveCategory(cat)}
                  className={`flex-shrink-0 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${activeCategory === cat ? "bg-emerald text-white shadow-xs" : "text-slate-500 hover:bg-slate-50 hover:text-navy"}`}>
                  {cat} <span className={`ml-1 text-xs ${activeCategory === cat ? "text-white/80" : "text-slate-400"}`}>{CATEGORY_COUNTS[cat]}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Ic.Pin /></span>
                <input type="text" value={searchLocation} onChange={(e) => setSearchLocation(e.target.value)}
                  placeholder="City, subdivision, or address"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50/40 text-sm focus:outline-none focus:ring-2 focus:ring-emerald focus:bg-white transition" />
              </div>
              <div className="grid grid-cols-2 sm:flex gap-2">
                <button onClick={() => setFilterOpen(true)} className="relative flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:border-navy hover:text-navy transition-colors">
                  <Ic.Filter /> Filters
                  {activeFiltersCount > 0 && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-emerald text-white text-[10px] font-bold flex items-center justify-center shadow">{activeFiltersCount}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => listingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald text-white text-sm font-bold hover:bg-emerald-600 transition-colors shadow-sm cursor-pointer"
                >
                  <Ic.Search /> Search
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section ref={listingsRef} className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 pt-10 pb-12 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>
              {activeCategory === "All" ? "Featured Properties" : `${activeCategory} Properties`}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">{filtered.length} properties found</p>
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "price-asc" | "price-desc")}
            className="w-full sm:w-auto text-sm border border-slate-200/90 rounded-2xl px-4 py-2.5 text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald bg-white shadow-sm"
          >
            <option value="newest">Newest First</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-slate-400 bg-white/60 rounded-3xl border border-slate-100">
            <div className="flex justify-center mb-2"><Ic.Building /></div>
            <p className="font-semibold text-lg text-slate-600">No properties match your filters</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-4 sm:gap-5 lg:gap-6">
            {filtered.map((p) => <PropertyCard key={p.id} property={p} onClick={() => onSelectProperty(p)} />)}
          </div>
        )}
      </section>

      {/* Meet Our Top Agent + Brokerage Stats (Luxora format) */}
      <section className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-5">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_6px_24px_-10px_rgba(31,28,24,0.08)] flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <img
              src={AGENTS[0].avatar}
              alt={AGENTS[0].name}
              className="w-24 h-28 rounded-2xl object-cover object-top flex-shrink-0 bg-slate-100 border border-slate-200"
            />
            <div className="text-center sm:text-left min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald mb-1">Meet Our Top Agent</p>
              <h3 className="text-lg font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>{AGENTS[0].name}</h3>
              <p className="text-xs text-slate-500 mb-2">{AGENTS[0].title}</p>
              <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 mb-4">{AGENTS[0].bio}</p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate("agents")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald text-white text-xs font-semibold hover:bg-emerald-600 transition-colors"
                >
                  Meet All Agents <Ic.ChevronRight />
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-[0_6px_24px_-10px_rgba(31,28,24,0.08)] grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
            {[
              ["₱18B+", "In Transactions"],
              ["1,284", "Active Listings"],
              ["3,200+", "Families Served"],
              ["17", "Years Experience"],
            ].map(([val, label]) => (
              <div key={label} className="text-center px-2 py-2">
                <p className="text-2xl sm:text-3xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>{val}</p>
                <p className="text-[11px] text-slate-500 mt-1">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 pb-12">
        <div className="flex items-baseline justify-between mb-5 sm:mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Browse by Type</h2>
          <button type="button" onClick={() => selectCategoryAndScroll("All")} className="text-xs sm:text-sm font-semibold flex items-center gap-1 text-emerald hover:underline cursor-pointer">
            All categories <Ic.ChevronRight />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {Object.entries(categoryImages).map(([cat, img]) => (
            <button key={cat} type="button" onClick={() => selectCategoryAndScroll(cat)}
              className={`group relative rounded-2xl overflow-hidden aspect-[4/3] border-2 transition-all duration-300 shadow-sm hover:shadow-md cursor-pointer ${activeCategory === cat ? "border-emerald ring-2 ring-emerald/30" : "border-transparent"}`}>
              <img src={img} alt={cat} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
              <div className="absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-3.5 text-left">
                <p className="text-white font-bold text-sm">{cat}</p>
                <p className="text-white/75 text-xs">{CATEGORY_COUNTS[cat]} listings</p>
              </div>
              {activeCategory === cat && <div className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-emerald text-white flex items-center justify-center shadow"><Ic.Check /></div>}
            </button>
          ))}
        </div>
      </section>

      <section className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 pb-16">
        <div className="bg-gradient-to-r from-[#B98B48] via-[#C69A58] to-[#A67B3D] rounded-3xl px-6 py-7 sm:px-10 sm:py-8 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
          <div className="text-center sm:text-left">
            <h2 className="text-xl sm:text-2xl font-bold text-white" style={{ fontFamily: "var(--font-display)" }}>Ready to Find Your Dream Property?</h2>
            <p className="text-white/85 text-xs sm:text-sm mt-1">Let our licensed brokers guide you from viewing to reservation.</p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("agents")}
              className="px-6 py-3 rounded-xl bg-white text-navy text-xs sm:text-sm font-bold hover:bg-slate-50 transition-colors shadow-xs whitespace-nowrap"
            >
              Talk to an Agent →
            </button>
          )}
        </div>
      </section>

      <FilterDrawer open={filterOpen} onClose={() => setFilterOpen(false)} filters={filters} setFilters={setFilters} />
    </>
  );
}
