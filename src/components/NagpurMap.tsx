import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowRight, Crosshair, Layers, Minus, Plus } from 'lucide-react';
import type { ParkingListing } from '../types/parking';
import { NAGPUR_CENTER } from '../utils/parkingLogic';

interface NagpurMapProps {
  listings: ParkingListing[];
  selectedListingId: string | null;
  destination: { name: string; latitude: number; longitude: number; matchedLandmark: boolean };
  onSelectListing: (listing: ParkingListing) => void;
  onOpenDetails: (listing: ParkingListing) => void;
}

const CATEGORY_COLORS: Record<ParkingListing['category'], string> = {
  public: '#102A43',
  private: '#00A99D',
  premium: '#D97706',
};

function createPinIcon(category: ParkingListing['category'], isSelected: boolean): L.DivIcon {
  const color = CATEGORY_COLORS[category];
  const scale = isSelected ? 1.16 : 1;
  const ring = isSelected ? '0 0 0 4px rgba(16,42,67,0.2)' : '0 3px 8px rgba(11,31,51,0.26)';
  return L.divIcon({
    className: 'sidepark-custom-pin',
    iconSize: [34 * scale, 42 * scale],
    iconAnchor: [17 * scale, 40 * scale],
    html: `
      <div style="transform:scale(${scale});transform-origin:bottom center;display:flex;flex-direction:column;align-items:center;">
        <div style="width:32px;height:32px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:2.5px solid #ffffff;box-shadow:${ring};display:flex;align-items:center;justify-content:center;">
          <span style="transform:rotate(45deg);color:#ffffff;font-family:'Manrope',sans-serif;font-weight:700;font-size:13px;line-height:1;">P</span>
        </div>
      </div>
    `,
  });
}

export function NagpurMap({
  listings,
  selectedListingId,
  destination,
  onSelectListing,
  onOpenDetails,
}: NagpurMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const [layerMode, setLayerMode] = useState<'map' | 'satellite'>('map');

  const selectedListing = listings.find((l) => l.id === selectedListingId) ?? listings[0] ?? null;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [NAGPUR_CENTER.latitude, NAGPUR_CENTER.longitude],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    const streetTiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });
    streetTiles.addTo(map);

    const markersGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileLayerRef.current = streetTiles;
    markersLayerRef.current = markersGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Switch between Street Map and Satellite imagery
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextLayer =
      layerMode === 'map'
        ? L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
          })
        : L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              attribution: '&copy; Esri World Imagery',
              maxZoom: 19,
            }
          );

    nextLayer.addTo(map);
    tileLayerRef.current = nextLayer;
  }, [layerMode]);

  // Synchronize markers with filtered listings
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;

    group.clearLayers();
    listings.forEach((listing) => {
      const isSelected = listing.id === selectedListing?.id;
      const marker = L.marker([listing.latitude, listing.longitude], {
        icon: createPinIcon(listing.category, isSelected),
        title: `${listing.title} — ₹${listing.pricePerHour}/hr`,
      });
      marker.on('click', () => {
        onSelectListing(listing);
      });
      marker.addTo(group);
    });
  }, [listings, selectedListing?.id, onSelectListing]);

  // Pan map when destination changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([destination.latitude, destination.longitude], destination.matchedLandmark ? 14 : 13, {
      animate: true,
    });
  }, [destination.latitude, destination.longitude, destination.matchedLandmark]);

  // Pan gently when selected listing changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedListingId) return;
    const target = listings.find((l) => l.id === selectedListingId);
    if (target) {
      map.panTo([target.latitude, target.longitude], { animate: true });
    }
  }, [selectedListingId, listings]);

  const handleRecenter = () => {
    mapRef.current?.setView([NAGPUR_CENTER.latitude, NAGPUR_CENTER.longitude], 13, {
      animate: true,
    });
  };

  return (
    <div className="relative isolate z-0 bg-white rounded-lg border border-[#E2E8F0] shadow-xs overflow-hidden h-[340px] sm:h-[420px] lg:h-[580px]">
      <div
        ref={mapContainerRef}
        data-testid="nagpur-leaflet-map"
        className="w-full h-full bg-[#E8EEF5]"
      />

      {/* Top-left Map / Satellite Switcher */}
      <div className="absolute top-3 left-3 z-[400] inline-flex rounded-lg bg-white border border-[#E2E8F0] shadow-sm p-0.5">
        <button
          type="button"
          onClick={() => setLayerMode('map')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
            layerMode === 'map'
              ? 'bg-[#E6F7F5] text-[#102A43] font-semibold'
              : 'text-[#64748B] hover:text-[#172B4D]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Map</span>
        </button>
        <button
          type="button"
          onClick={() => setLayerMode('satellite')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
            layerMode === 'satellite'
              ? 'bg-[#E6F7F5] text-[#102A43] font-semibold'
              : 'text-[#64748B] hover:text-[#172B4D]'
          }`}
        >
          Satellite
        </button>
      </div>

      {/* Selected Spot Floating Callout Card */}
      {selectedListing && (
        <div className="absolute top-3 right-3 z-[400] max-w-[240px] bg-white rounded-lg border border-[#E2E8F0] shadow-md p-2.5 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="font-display font-semibold text-xs text-[#172B4D] truncate">
              {selectedListing.approxArea.split('(')[0].trim()}
            </p>
            <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
              <span className="font-semibold text-[#00A99D]">₹{selectedListing.pricePerHour}/hr</span>
              {selectedListing.distanceKm !== undefined && ` · ${selectedListing.distanceKm} km`}
            </p>
          </div>
          <button
            type="button"
            aria-label={`Open details for ${selectedListing.title}`}
            onClick={() => onOpenDetails(selectedListing)}
            className="w-8 h-8 rounded-md bg-[#F5F7FA] hover:bg-[#102A43] text-[#102A43] hover:text-white border border-[#E2E8F0] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom-left Legend */}
      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-xs rounded-lg border border-[#E2E8F0] shadow-sm px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#172B4D]">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#102A43]" />
          Public
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#00A99D]" />
          Private Share
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
          Premium
        </span>
      </div>

      {/* Bottom-right Map Controls */}
      <div className="absolute bottom-3 right-3 z-[400] flex flex-col gap-1.5">
        <div className="bg-white rounded-lg border border-[#E2E8F0] shadow-sm flex flex-col overflow-hidden">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
            className="w-8 h-8 flex items-center justify-center text-[#172B4D] hover:bg-[#F5F7FA] border-b border-[#E2E8F0] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
            className="w-8 h-8 flex items-center justify-center text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
        <button
          type="button"
          aria-label="Center map on Nagpur"
          onClick={handleRecenter}
          className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] shadow-sm flex items-center justify-center text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
