import React, { useMemo, useRef, useState } from "react";
import { PROPERTIES, formatPriceFull, type Property, type PropertyType } from "../data";
import { Ic, StatusBadge } from "./common";

const TILE_SIZE = 256;

const TYPE_PIN_COLOR: Record<PropertyType, { fill: string; badge: string; label: string }> = {
  House: { fill: "#3D2B1F", badge: "bg-navy text-white", label: "House" },
  Condo: { fill: "#2563EB", badge: "bg-blue-600 text-white", label: "Condo" },
  "House & Lot": { fill: "#059669", badge: "bg-emerald-600 text-white", label: "Residential" },
  Lot: { fill: "#D97706", badge: "bg-amber-600 text-white", label: "Lot" },
  Commercial: { fill: "#7C3AED", badge: "bg-purple-600 text-white", label: "Commercial" },
};

function project(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { worldX: x * TILE_SIZE, worldY: y * TILE_SIZE, n };
}

export default function PropertyLocationMap({
  property,
  onSelectProperty,
}: {
  property: Property;
  onSelectProperty?: (p: Property) => void;
}) {
  const [zoom, setZoom] = useState(15);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [centerCoords, setCenterCoords] = useState({ lat: property.lat, lng: property.lng });
  const [selectedPinId, setSelectedPinId] = useState<string | null>(property.id);
  const [typeFilter, setTypeFilter] = useState<"All" | PropertyType>("All");
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const visibleProperties = useMemo(
    () =>
      PROPERTIES.filter((p) => {
        if (typeFilter !== "All" && p.type !== typeFilter) return false;
        return true;
      }),
    [typeFilter]
  );

  const selectedPin = useMemo(
    () => PROPERTIES.find((p) => p.id === selectedPinId) ?? null,
    [selectedPinId]
  );

  const centerProj = project(centerCoords.lat, centerCoords.lng, zoom);
  const centerTileX = Math.floor(centerProj.worldX / TILE_SIZE);
  const centerTileY = Math.floor(centerProj.worldY / TILE_SIZE);
  const offsetInTileX = centerProj.worldX - centerTileX * TILE_SIZE;
  const offsetInTileY = centerProj.worldY - centerTileY * TILE_SIZE;

  const tileRangeX = [-2, -1, 0, 1, 2];
  const tileRangeY = [-1, 0, 1];

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-map-control]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const focusThisProperty = () => {
    setCenterCoords({ lat: property.lat, lng: property.lng });
    setZoom(15);
    setPan({ x: 0, y: 0 });
    setSelectedPinId(property.id);
  };

  const showAllPins = () => {
    setCenterCoords({ lat: 14.42, lng: 121.05 });
    setZoom(10);
    setPan({ x: 0, y: 0 });
  };

  const filterOptions: Array<"All" | PropertyType> = ["All", "Condo", "House", "House & Lot", "Lot", "Commercial"];

  return (
    <div className="bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-6 shadow-[0_4px_20px_-6px_rgba(61,43,31,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-bold text-navy" style={{ fontFamily: "var(--font-display)" }}>Property & Area Map</h2>
          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1"><Ic.Pin />{property.address}, {property.city}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={focusThisProperty}
            className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 text-navy hover:bg-slate-50 transition-colors"
          >
            Focus Unit
          </button>
          <button
            type="button"
            onClick={showAllPins}
            className="text-xs font-semibold px-3 py-2 rounded-xl bg-navy text-white hover:bg-navy-800 transition-colors"
          >
            View All Listings
          </button>
        </div>
      </div>

      {/* Category filter pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3">
        {filterOptions.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => setTypeFilter(opt)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors border ${
              typeFilter === opt
                ? "bg-navy text-white border-navy"
                : "bg-slate-50 text-slate-600 border-slate-200 hover:border-navy hover:text-navy"
            }`}
          >
            {opt === "House & Lot" ? "Residential" : opt}
          </button>
        ))}
      </div>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative w-full h-80 sm:h-96 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 select-none touch-none cursor-grab active:cursor-grabbing"
      >
        {/* Tile layer */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
        >
          {tileRangeY.map((dy) =>
            tileRangeX.map((dx) => {
              const tx = ((centerTileX + dx) % centerProj.n + centerProj.n) % centerProj.n;
              const ty = centerTileY + dy;
              if (ty < 0 || ty >= centerProj.n) return null;
              return (
                <img
                  key={`${zoom}-${centerTileX}-${centerTileY}-${dx}-${dy}`}
                  src={`https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`}
                  alt=""
                  draggable={false}
                  className="absolute w-[256px] h-[256px] max-w-none"
                  style={{
                    left: `calc(50% + ${dx * TILE_SIZE - offsetInTileX}px)`,
                    top: `calc(50% + ${dy * TILE_SIZE - offsetInTileY}px)`,
                  }}
                />
              );
            })
          )}
        </div>

        {/* All property pins */}
        {visibleProperties.map((p) => {
          const pProj = project(p.lat, p.lng, zoom);
          const dxPx = pProj.worldX - centerProj.worldX;
          const dyPx = pProj.worldY - centerProj.worldY;
          const isCurrent = p.id === property.id;
          const isSelected = p.id === selectedPinId;
          const color = TYPE_PIN_COLOR[p.type].fill;

          return (
            <button
              key={p.id}
              type="button"
              data-map-control
              aria-label={`Pin for ${p.title}`}
              onClick={() => setSelectedPinId((prev) => (prev === p.id ? null : p.id))}
              className={`absolute cursor-pointer focus:outline-none transition-transform duration-150 ${
                isSelected ? "z-30 scale-110" : isCurrent ? "z-20" : "z-10 hover:scale-110 hover:z-20"
              }`}
              style={{
                left: `calc(50% + ${pan.x + dxPx}px)`,
                top: `calc(50% + ${pan.y + dyPx}px)`,
                transform: "translate(-50%, -100%)",
              }}
            >
              {isCurrent && (
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-navy text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow">
                  THIS UNIT
                </span>
              )}
              <svg width={isCurrent || isSelected ? 32 : 26} height={isCurrent || isSelected ? 40 : 32} viewBox="0 0 34 42" fill="none" className="drop-shadow-md">
                <path
                  d="M17 0C7.611 0 0 7.611 0 17c0 11.75 15.17 23.69 15.82 24.19a1.9 1.9 0 0 0 2.36 0C18.83 40.69 34 28.75 34 17 34 7.611 26.389 0 17 0Z"
                  fill={color}
                />
                <circle cx="17" cy="17" r="7" fill="#FFFFFF" />
                <circle cx="17" cy="17" r="3.5" fill={isCurrent ? "#D4A373" : color} />
              </svg>
            </button>
          );
        })}

        {/* Selected pin info card */}
        {selectedPin && (
          <div
            data-map-control
            className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-80 z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-3 shadow-xl flex items-center gap-3"
          >
            <img
              src={selectedPin.images[0]}
              alt={selectedPin.title}
              className="w-16 h-16 rounded-xl object-cover flex-shrink-0 bg-slate-200"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full ${TYPE_PIN_COLOR[selectedPin.type].badge}`}>
                  {TYPE_PIN_COLOR[selectedPin.type].label}
                </span>
                <StatusBadge status={selectedPin.status} />
              </div>
              <p className="text-xs font-bold text-navy truncate">{selectedPin.title}</p>
              <p className="text-xs font-extrabold text-emerald">{formatPriceFull(selectedPin.price)}</p>
              <p className="text-[10px] text-slate-500 truncate">{selectedPin.city}</p>
              {selectedPin.id !== property.id && onSelectProperty && (
                <button
                  type="button"
                  onClick={() => onSelectProperty(selectedPin)}
                  className="mt-1.5 text-[11px] font-bold text-navy hover:text-emerald underline"
                >
                  View Property →
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Close pin card"
              onClick={() => setSelectedPinId(null)}
              className="self-start text-slate-400 hover:text-navy p-1"
            >
              <Ic.X />
            </button>
          </div>
        )}

        {/* Zoom controls */}
        <div data-map-control className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => { setZoom((z) => Math.min(18, z + 1)); setPan({ x: 0, y: 0 }); }}
            className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur border border-slate-200 text-navy font-bold text-sm shadow-sm hover:bg-white flex items-center justify-center"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => { setZoom((z) => Math.max(7, z - 1)); setPan({ x: 0, y: 0 }); }}
            className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur border border-slate-200 text-navy font-bold text-sm shadow-sm hover:bg-white flex items-center justify-center"
          >
            −
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-2 right-2 z-10 bg-white/85 backdrop-blur px-2 py-0.5 rounded text-[10px] text-slate-500">
          © OpenStreetMap
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-3 border-t border-slate-100">
        {(Object.entries(TYPE_PIN_COLOR) as Array<[PropertyType, { fill: string; label: string }]>).map(([type, info]) => (
          <span key={type} className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: info.fill }} />
            {info.label}
          </span>
        ))}
      </div>
    </div>
  );
}
