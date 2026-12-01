import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapLocationPoint {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

interface LocationMapProps {
  locations: MapLocationPoint[];
  selectedCenter?: { lat: number; lng: number; radius?: number } | null;
  coachPosition?: { lat: number; lng: number; label?: string } | null;
  interactivePicker?: boolean;
  onPickCoordinates?: (lat: number, lng: number) => void;
  heightClass?: string;
}

export const LocationMap: React.FC<LocationMapProps> = ({
  locations,
  selectedCenter,
  coachPosition,
  interactivePicker = false,
  onPickCoordinates,
  heightClass = 'h-80',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = selectedCenter?.lat ?? locations[0]?.latitude ?? 30.0444;
    const initialLng = selectedCenter?.lng ?? locations[0]?.longitude ?? 31.2357;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (interactivePicker && onPickCoordinates) {
        onPickCoordinates(
          Math.round(e.latlng.lat * 1000000) / 1000000,
          Math.round(e.latlng.lng * 1000000) / 1000000
        );
      }
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [interactivePicker, onPickCoordinates]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    locations.forEach((loc) => {
      const marker = L.circleMarker([loc.latitude, loc.longitude], {
        radius: 8,
        color: '#0B1F3A',
        weight: 2,
        fillColor: '#087EA4',
        fillOpacity: 1,
      }).bindPopup(`<strong>${loc.name}</strong><br/>GPS Radius: ${loc.radiusMeters}m`);
      marker.addTo(group);

      L.circle([loc.latitude, loc.longitude], {
        radius: loc.radiusMeters,
        color: '#087EA4',
        weight: 1.5,
        fillColor: '#22B8CF',
        fillOpacity: 0.16,
      }).addTo(group);

      bounds.push([loc.latitude, loc.longitude]);
    });

    if (selectedCenter) {
      L.circleMarker([selectedCenter.lat, selectedCenter.lng], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0B1F3A',
        fillOpacity: 1,
      }).addTo(group);

      if (selectedCenter.radius) {
        L.circle([selectedCenter.lat, selectedCenter.lng], {
          radius: selectedCenter.radius,
          color: '#0B1F3A',
          dashArray: '5,5',
          weight: 2,
          fillColor: '#087EA4',
          fillOpacity: 0.15,
        }).addTo(group);
      }
      bounds.push([selectedCenter.lat, selectedCenter.lng]);
    }

    if (coachPosition) {
      L.circleMarker([coachPosition.lat, coachPosition.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: '#16A34A',
        fillOpacity: 1,
      })
        .bindPopup(coachPosition.label || 'Coach GPS Position')
        .addTo(group);
      bounds.push([coachPosition.lat, coachPosition.lng]);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  }, [locations, selectedCenter, coachPosition]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl border border-slate-200 overflow-hidden bg-slate-100`}
    />
  );
};
