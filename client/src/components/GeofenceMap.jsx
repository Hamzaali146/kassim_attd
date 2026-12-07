import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export default function GeofenceMap({ lat, lng, radiusM, onSelectLocation }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'nj-map-pin',
      html: `<div style="width:20px;height:20px;border-radius:9999px;background:#047857;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });

    const marker = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map);
    const circle = L.circle([lat, lng], {
      radius: radiusM,
      color: '#059669',
      fillColor: '#10b981',
      fillOpacity: 0.2,
      weight: 2,
    }).addTo(map);

    map.on('click', (e) => {
      onSelectLocation?.(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6))
      );
    });

    marker.on('dragend', () => {
      const p = marker.getLatLng();
      onSelectLocation?.(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    // Ensure proper size after tab switches
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !circleRef.current) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    markerRef.current.setLatLng([lat, lng]);
    circleRef.current.setLatLng([lat, lng]);
    circleRef.current.setRadius(Number(radiusM) || 100);
    mapRef.current.panTo([lat, lng], { animate: true });
  }, [lat, lng, radiusM]);

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <div ref={containerRef} className="w-full h-72 sm:h-80" />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] bg-white/90 backdrop-blur px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-700 shadow">
        Click anywhere on map or drag green pin to set Nasir Jump Godown location
      </div>
    </div>
  );
}
