import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "./ui/button";
import type { RegionFilter } from "@/lib/region-filter";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { bbox } from "@/lib/gis";
import { syncMapStack } from "@/lib/layer-order";
import { layerPaintColors } from "@/lib/layer-colors";
import { tierExpression } from "@/lib/tiers";
import { FERTILIZERS, formatKg, pieGradient, pieDiameter, pieClickDistrict, type PieGroup } from "@/lib/fertilizer";
import { HARVEST_MONTHS, fruitIconSvg, monthRangeLabel, type HarvestPin } from "@/lib/harvest-calendar";
import type { AlsintanRecord } from "@/lib/alsintan";

maplibregl.setWorkerUrl(workerUrl);

export type MapLayer = { id: string; data: any; color: string; nama: string; keterangan: string; visible?: boolean; label?: string | undefined; boundary?: boolean; manualColor?: boolean; pie?: boolean; tier?: { field: string; colors: { value: string; color: string }[] } | undefined };
export type MapPies = { id: string; nama: string; groups: PieGroup[] }[];

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export default function GisMap({
   layers, focus, regionZoomRequest, satellite, regionKey, regionBounds, pies = [], harvestPins = [], alsintanPoints = [], filter, onDistrictPick, pin = null, onPinClear,
}: { pin?: [number, number] | null; onPinClear?: () => void; layers: MapLayer[]; focus: { id: string; n: number } | null; regionZoomRequest: number; satellite: false | "google" | "esri"; regionKey: string; regionBounds: [number, number, number, number] | null; pies?: MapPies; harvestPins?: HarvestPin[]; alsintanPoints?: AlsintanRecord[]; filter: RegionFilter; onDistrictPick: (name: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const added = useRef(new Set<string>());
  const sourceData = useRef(new Map<string, any>());
  const markers = useRef<maplibregl.Marker[]>([]);
  const harvestMarkers = useRef<maplibregl.Marker[]>([]);
  const alsintanMarkers = useRef<maplibregl.Marker[]>([]);
  const piePopup = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const interaction = useRef({ filter, onDistrictPick });
  interaction.current = { filter, onDistrictPick };
  const cameraRef = useRef({ regionKey, regionBounds, focus });
  cameraRef.current = { regionKey, regionBounds, focus };
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const satRef = useRef(satellite);
  satRef.current = satellite;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    for (const p of pies) {
      const max = Math.max(1, ...p.groups.map((g) => g.total));
      for (const g of p.groups) {
        if (!g.total) continue;
        const size = pieDiameter(g.total, max);
        const node = document.createElement("button");
        node.type = "button";
        node.className = "gis-pie";
        node.style.cssText = `width:${size}px;height:${size}px;background:${pieGradient(g.values, g.total)}`;
        node.title = `${g.name}: ${formatKg(g.total)}`;
        node.setAttribute("aria-label", `Diagram pupuk ${g.name}`);
        const rows = FERTILIZERS.filter((f) => g.values[f.key]).map((f) =>
          `<tr><th><span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${f.color}"></span>${f.label}</th><td>${esc(formatKg(g.values[f.key]))} (${Math.round((g.values[f.key] / g.total) * 100)}%)</td></tr>`).join("");
        const popup = new maplibregl.Popup({ offset: size / 2 + 2, maxWidth: "300px", className: "gis-popup" })
          .setHTML(`<div class="gis-pop"><div class="gis-pop-head">${esc(g.name)}</div><p>${esc(p.nama)}</p><div class="gis-pop-tbl"><table>${rows}<tr><th>Total</th><td><b>${esc(formatKg(g.total))}</b></td></tr></table></div></div>`);
        node.addEventListener("click", (e) => {
          e.stopPropagation();
          piePopup.current?.remove();
          piePopup.current = popup;
          popup.setLngLat(g.center).addTo(map);
          const district = pieClickDistrict(interaction.current.filter, g.name);
          if (district) {
            const action = document.createElement("div");
            popup.getElement().querySelector(".gis-pop")?.append(action);
            const root = createRoot(action);
            root.render(<Button size="sm" className="mt-2 w-full" onClick={() => { interaction.current.onDistrictPick(district); popup.remove(); }}>Lihat Rincian Desa</Button>);
            popup.once("close", () => root.unmount());
            interaction.current.onDistrictPick(district);
          }
        });
        markers.current.push(new maplibregl.Marker({ element: node }).setLngLat(g.center).addTo(map));
      }
    }
    return () => { markers.current.forEach((m) => m.remove()); markers.current = []; };
  }, [pies, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    harvestMarkers.current.forEach((marker) => marker.remove());
    harvestMarkers.current = [];
    for (const pin of harvestPins) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = "gis-harvest-marker";
      const visibleRecords = pin.records.slice(0, 3);
      node.innerHTML = `${visibleRecords.map((record) => `<span class="gis-harvest-fruit" title="${esc(record.commodity)}">${fruitIconSvg(record.commodity)}${record.peakMonth === pin.month ? '<b class="gis-harvest-peak">★</b>' : ""}</span>`).join("")}${pin.records.length > 3 ? `<span class="gis-harvest-more">+${pin.records.length - 3}</span>` : ""}`;
      node.title = `Panen ${pin.district}: ${pin.records.map((record) => record.commodity).join(", ")}`;
      node.setAttribute("aria-label", node.title);

      const details = pin.records.map((record) => {
        const peak = record.peakMonth === pin.month ? '<span class="gis-harvest-peak-label">★ Puncak panen</span>' : "";
        const villages = record.villages ? `<div class="gis-harvest-detail"><b>Desa sentra:</b> ${esc(record.villages)}</div>` : "";
        const notes = record.notes ? `<div class="gis-harvest-detail">${esc(record.notes)}</div>` : "";
        const peakMonth = record.peakMonth ? ` · puncak ${esc(HARVEST_MONTHS[record.peakMonth - 1] ?? "")}` : "";
        return `<div class="gis-harvest-row"><span class="gis-harvest-popup-icon">${fruitIconSvg(record.commodity)}</span><div class="gis-harvest-copy"><div class="gis-harvest-title">${esc(record.commodity)} ${peak}</div><div class="gis-harvest-detail">Musim: ${esc(monthRangeLabel(record.startMonth, record.endMonth))}${peakMonth}</div>${villages}${notes}</div></div>`;
      }).join("");
      const popup = new maplibregl.Popup({ offset: 18, maxWidth: "360px", className: "gis-popup" })
        .setHTML(`<div class="gis-pop"><div class="gis-pop-head">Panen Kecamatan ${esc(pin.district)}</div><p>Komoditas yang sedang panen · ${esc(HARVEST_MONTHS[pin.month - 1] ?? "")}</p><div class="gis-harvest-list">${details}</div></div>`);
      harvestMarkers.current.push(new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat(pin.center).setPopup(popup).addTo(map));
    }
    return () => { harvestMarkers.current.forEach((marker) => marker.remove()); harvestMarkers.current = []; };
  }, [harvestPins, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    alsintanMarkers.current.forEach((marker) => marker.remove());
    alsintanMarkers.current = [];
    for (const point of alsintanPoints) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = "gis-alsintan-marker";
      node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="7" cy="17" r="3.2"/><circle cx="18" cy="17" r="2.2"/><path d="M4 16h2l2-6h6l3 4h3v3h-1m-15-1h1m8-6 1-3h3l2 5M8 11l-2-2h3"/></svg>';
      const markerLabel = `Alsintan ${point.type || "—"}: ${point.group || "—"}, ${point.village || "—"}, ${point.district || "—"}, ${point.year || "—"}`;
      node.title = markerLabel;
      node.setAttribute("aria-label", markerLabel);
      const rows = [
        ["Tahun bantuan", point.year],
        ["Jenis bantuan", point.type],
        ["Desa", point.village],
        ["Kecamatan", point.district],
        ["Poktan/Gapoktan/UPJA", point.group],
      ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value || "—")}</td></tr>`).join("");
      const popup = new maplibregl.Popup({ offset: 20, maxWidth: "320px", className: "gis-popup" })
        .setHTML(`<div class="gis-pop"><div class="gis-pop-head"><span></span>Rincian Bantuan Alsintan</div><div class="gis-pop-tbl"><table>${rows}</table></div></div>`);
      alsintanMarkers.current.push(new maplibregl.Marker({ element: node, anchor: "bottom" })
        .setLngLat([point.longitude, point.latitude]).setPopup(popup).addTo(map));
    }
    return () => { alsintanMarkers.current.forEach((marker) => marker.remove()); alsintanMarkers.current = []; };
  }, [alsintanPoints, mapReady]);


  const sync = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const layers = layersRef.current;
    const want = new Set(layers.map((l) => l.id));
    for (const id of [...added.current]) {
      if (!want.has(id)) {
        ["lbl", "fill", "line", "pt"].forEach((k) => map.getLayer(`lyr-${id}-${k}`) && map.removeLayer(`lyr-${id}-${k}`));
        map.getSource(`src-${id}`) && map.removeSource(`src-${id}`);
        added.current.delete(id);
        sourceData.current.delete(id);
      }
    }
    for (const l of layers) {
      if (added.current.has(l.id)) {
        if (sourceData.current.get(l.id) !== l.data) {
          const source = map.getSource(`src-${l.id}`) as maplibregl.GeoJSONSource | undefined;
          source?.setData(l.data);
          sourceData.current.set(l.id, l.data);
        }
        continue;
      }
      map.addSource(`src-${l.id}`, { type: "geojson", data: l.data });
      sourceData.current.set(l.id, l.data);
      map.addLayer({ id: `lyr-${l.id}-fill`, type: "fill", source: `src-${l.id}`,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: l.boundary
          ? { "fill-color": "#f5e6a2", "fill-opacity": 0.4 }
          : { "fill-color": l.color, "fill-opacity": 0.6 } });
      map.addLayer({ id: `lyr-${l.id}-line`, type: "line", source: `src-${l.id}`,
        filter: ["in", ["geometry-type"], ["literal", ["Polygon", "LineString"]]],
        paint: l.boundary
          ? { "line-color": "#1f2937", "line-width": 1.5, "line-dasharray": [3, 3], "line-opacity": 0.9 }
          : { "line-color": l.color, "line-width": ["case", ["==", ["geometry-type"], "LineString"], 3, 1.2], "line-opacity": 0.9 } });
      map.addLayer({ id: `lyr-${l.id}-pt`, type: "circle", source: `src-${l.id}`,
        filter: ["==", ["geometry-type"], "Point"],
        paint: l.boundary
          ? { "circle-color": "#f5e6a2", "circle-radius": 5, "circle-opacity": 0.7, "circle-stroke-color": "#1f2937", "circle-stroke-width": 1 }
          : { "circle-color": l.color, "circle-radius": 6, "circle-opacity": 0.85, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: `lyr-${l.id}-lbl`, type: "symbol", source: `src-${l.id}`,
        layout: { "text-field": "", "text-font": ["Noto Sans Regular"], "text-size": 11, "symbol-placement": "point", "text-max-width": 8 },
        paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } });
      added.current.add(l.id);
    }
    syncMapStack(map, layers);
    for (const l of layers) {
      if (!added.current.has(l.id)) continue;
      const paint = layerPaintColors(l);
      map.setPaintProperty(`lyr-${l.id}-fill`, "fill-color", paint.fill);
      map.setPaintProperty(`lyr-${l.id}-fill`, "fill-opacity", paint.fillOpacity);
      map.setPaintProperty(`lyr-${l.id}-line`, "line-color", paint.stroke);
      map.setPaintProperty(`lyr-${l.id}-pt`, "circle-color", paint.fill);
      if (l.tier && !l.pie) {
        const expr = tierExpression(l.tier.field, l.tier.colors, paint.fill);
        map.setPaintProperty(`lyr-${l.id}-fill`, "fill-color", expr);
        map.setPaintProperty(`lyr-${l.id}-line`, "line-color", l.boundary ? paint.stroke : tierExpression(l.tier.field, l.tier.colors, paint.stroke));
        map.setPaintProperty(`lyr-${l.id}-pt`, "circle-color", expr);
      }
      if (l.boundary) map.setPaintProperty(`lyr-${l.id}-pt`, "circle-stroke-color", paint.stroke);
      if (l.pie) {
        map.setPaintProperty(`lyr-${l.id}-fill`, "fill-opacity", 0.05);
        map.setPaintProperty(`lyr-${l.id}-line`, "line-color", "#64748b");
      }
      const vis = l.visible === false ? "none" : "visible";
      for (const k of ["fill", "line", "pt"])
        map.getLayer(`lyr-${l.id}-${k}`) && map.setLayoutProperty(`lyr-${l.id}-${k}`, "visibility", vis);
      const lbl = `lyr-${l.id}-lbl`;
      if (map.getLayer(lbl)) {
        map.setLayoutProperty(lbl, "visibility", l.visible === false || !l.label ? "none" : "visible");
        map.setLayoutProperty(lbl, "text-field", l.label ? ["to-string", ["coalesce", ["get", l.label], ""]] : "");
      }
    }
  };

  const applyBasemap = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    for (const ly of map.getStyle().layers) {
      if (ly.id.startsWith("lyr-")) continue;
      const vis = ly.id === "satellite" ? satRef.current === "esri" : ly.id === "sat-google" ? satRef.current === "google" : !satRef.current || ly.type === "symbol";
      map.setLayoutProperty(ly.id, "visibility", vis ? "visible" : "none");
    }
  };

  const fitCamera = (regional: boolean) => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const camera = cameraRef.current;
    const layer = layersRef.current.find((item) => item.id === camera.focus?.id);
    const bounds = regional
      ? camera.regionKey !== "|" ? camera.regionBounds : null
      : layer ? bbox(layer.data) : null;
    if (!bounds) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.fitBounds(bounds, { padding: { top: 115, bottom: 45, left: 35, right: 45 }, maxZoom: 16, duration: reducedMotion ? 0 : 700 });
  };

  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      style: "https://tiles.openfreemap.org/styles/positron",
      center: [110.22, -7.48],
      zoom: 10,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    const geolocate = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      trackUserLocation: true,
      showUserLocation: true,
      showAccuracyCircle: true,
      fitBoundsOptions: { maxZoom: 16 },
    });
    map.addControl(geolocate, "top-right");
    geolocate.on("error", () => setLocationError(true));
    geolocate.on("geolocate", () => setLocationError(false));
    const geolocateButton = map.getContainer().querySelector<HTMLButtonElement>(".maplibregl-ctrl-geolocate");
    const localizeGeolocateButton = () => {
      if (!geolocateButton) return;
      const label = geolocateButton.disabled
        ? "Lokasi tidak tersedia"
        : geolocateButton.classList.contains("maplibregl-ctrl-geolocate-active-error") || geolocateButton.classList.contains("maplibregl-ctrl-geolocate-background-error")
          ? "Lokasi tidak ditemukan"
          : geolocateButton.classList.contains("maplibregl-ctrl-geolocate-active") || geolocateButton.classList.contains("maplibregl-ctrl-geolocate-background")
            ? "Matikan lokasi saya"
            : "Tampilkan lokasi saya";
      if (geolocateButton.title !== label) geolocateButton.title = label;
      if (geolocateButton.getAttribute("aria-label") !== label) geolocateButton.setAttribute("aria-label", label);
    };
    const locationButtonObserver = geolocateButton ? new MutationObserver(localizeGeolocateButton) : null;
    if (geolocateButton) {
      locationButtonObserver?.observe(geolocateButton, { attributes: true, attributeFilter: ["aria-label", "aria-pressed", "class", "disabled", "title"] });
    }
    localizeGeolocateButton();
    map.addControl(new maplibregl.ScaleControl({}), "bottom-right");
    map.on("load", () => {
      map.addSource("esri", {
        type: "raster", tileSize: 256,
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        attribution: "Imagery © Esri",
      });
      map.addSource("google", {
        type: "raster", tileSize: 256, maxzoom: 20,
        tiles: ["https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", "https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", "https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"],
        attribution: "Imagery © Google",
      });
      const first = map.getStyle().layers[0]?.id;
      map.addLayer({ id: "satellite", type: "raster", source: "esri", layout: { visibility: "none" } }, first);
      map.addLayer({ id: "sat-google", type: "raster", source: "google", layout: { visibility: "none" } }, first);
      readyRef.current = true;
      setMapReady(true);
      applyBasemap();
      sync();
    });
    map.on("click", (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.(".gis-pie, .gis-harvest-marker, .gis-alsintan-marker")) return;
      const ids = [...added.current].flatMap((id) => [`lyr-${id}-pt`, `lyr-${id}-line`, `lyr-${id}-fill`]);
      const f = map.queryRenderedFeatures(e.point, { layers: ids })[0];
      if (!f) return;
      const lid = f.layer.id.split("-")[1];
      const meta = layersRef.current.find((l) => l.id === lid);
      const props = Object.entries(f.properties ?? {})
        .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(typeof v === "object" ? JSON.stringify(v) : v)}</td></tr>`).join("");
      new maplibregl.Popup({ maxWidth: "340px", className: "gis-popup" })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="gis-pop"><div class="gis-pop-head"><span style="background:${meta?.color}"></span>${esc(meta?.nama)}</div>${
          meta?.keterangan ? `<p>${esc(meta.keterangan)}</p>` : ""}${props ? `<div class="gis-pop-tbl"><table>${props}</table></div>` : ""}</div>`)
        .addTo(map);
    });
    map.on("mousemove", (e) => {
      const ids = [...added.current].flatMap((id) => [`lyr-${id}-pt`, `lyr-${id}-line`, `lyr-${id}-fill`]);
      map.getCanvas().style.cursor = ids.length && map.queryRenderedFeatures(e.point, { layers: ids }).length ? "pointer" : "";
    });
    return () => { locationButtonObserver?.disconnect(); piePopup.current?.remove(); readyRef.current = false; added.current.clear(); sourceData.current.clear(); mapRef.current = null; map.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(sync);
  useEffect(applyBasemap, [satellite]);

  useEffect(() => {
    fitCamera(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => {
    fitCamera(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionZoomRequest]);

  const pinClear = useRef(onPinClear);
  pinClear.current = onPinClear;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pin) return;
    const node = document.createElement("div");
    node.className = "coord-pin";
    node.innerHTML = '<svg width="30" height="40" viewBox="0 0 24 32"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="12" r="4.5" fill="#fff"/></svg>';
    const box = document.createElement("div");
    box.style.fontSize = "12px";
    box.innerHTML = `<div style="font-weight:600;margin-bottom:2px">Titik Koordinat</div><div>Lintang: ${pin[1].toFixed(6)}</div><div>Bujur: ${pin[0].toFixed(6)}</div>`;
    const btn = document.createElement("button");
    btn.textContent = "Hapus Pin";
    btn.setAttribute("style", "margin-top:6px;width:100%;border-radius:6px;background:#dc2626;color:#fff;padding:4px 8px;font-weight:600");
    btn.onclick = () => pinClear.current?.();
    box.appendChild(btn);
    const marker = new maplibregl.Marker({ element: node, anchor: "bottom" }).setLngLat(pin)
      .setPopup(new maplibregl.Popup({ offset: 36 }).setDOMContent(box)).addTo(map);
    map.flyTo({ center: pin, zoom: 16, speed: 1.6 });
    return () => { marker.remove(); };
  }, [pin?.[0], pin?.[1]]);

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" />
      {locationError && (
        <div role="status" className="absolute right-3 top-3 z-10 max-w-64 rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground shadow-md">
          Lokasi tidak ditemukan. Pastikan izin lokasi aktif dan buka halaman melalui HTTPS.
        </div>
      )}
    </div>
  );
}
