import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PIN_COLORS, type Pin } from "@/lib/matches";
import PinPopup from "./PinPopup";

const GERMANY: L.LatLngExpression = [51.1657, 10.4515];
const HEAD_OFFSET = 28; // Abstand von der Pinspitze zur Mitte des Pinkopfs

function pinIcon({ color, allOff }: Pin): L.DivIcon {
  return L.divIcon({
    // Der Pin ist 25 px breit, die Tippfläche 44 px.
    html: `<svg width="25" height="41" viewBox="0 0 25 41" aria-hidden="true"><path d="M12.5 1C6.1 1 1 6.1 1 12.5 1 21.5 12.5 40 12.5 40S24 21.5 24 12.5C24 6.1 18.9 1 12.5 1Z" fill="${PIN_COLORS[color]}" stroke="#0f172a" stroke-width="1.5"/><circle cx="12.5" cy="12.5" r="5" fill="#0f172a" fill-opacity=".35"/></svg>`,
    className: allOff ? "pin off" : "pin",
    iconSize: [44, 44],
    iconAnchor: [22, 44],
  });
}

function pinLabel(pin: Pin): string {
  const count = pin.venues.reduce((sum, v) => sum + v.matches.length, 0);
  const names = pin.venues.map((v) => v.field.name ?? v.field.city ?? "Platz").join(", ");
  return `${names}: ${count} ${count === 1 ? "Spiel" : "Spiele"}`;
}

interface Props {
  pins: Pin[];
  /** Ändert sich mit Tag und Filter. Der Ausschnitt springt nur dann, nicht beim Auffrischen. */
  viewKey: string;
}

export default function MapView({ pins, viewKey }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ map: L.Map; layer: L.LayerGroup; popup: L.Popup } | null>(null);
  const fittedKey = useRef<string | null>(null);
  const [popupNode] = useState(() => document.createElement("div"));
  const [open, setOpen] = useState<{ viewKey: string; pinKey: string } | null>(null);
  const openPin = open?.viewKey === viewKey ? pins.find((p) => p.key === open.pinKey) : undefined;

  useEffect(() => {
    const container = containerRef.current!;
    const map = L.map(container, { center: GERMANY, zoom: 6, zoomControl: false, fadeAnimation: false });
    L.control.zoom({ position: "bottomleft", zoomInTitle: "Vergrößern", zoomOutTitle: "Verkleinern" }).addTo(map);
    map.attributionControl.setPrefix(false);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende',
      maxZoom: 19,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    const popup = L.popup({ className: "pin-popup", offset: [0, -34], autoPanPadding: [12, 12] });
    popup.setContent(popupNode);
    popup.on("remove", () => setOpen(null));
    mapRef.current = { map, layer, popup };

    // Die Kartenhöhe ändert sich auch, wenn die Liste darunter aufklappt.
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      fittedKey.current = null;
    };
  }, [popupNode]);

  useEffect(() => {
    const { map, layer } = mapRef.current!;

    // Tippflächen liegen in dichten Regionen übereinander: Es zählt der nächste Pinkopf.
    const nearest = (point: L.Point) => {
      const distance = (pin: Pin) =>
        map.latLngToContainerPoint([pin.lat, pin.lng]).subtract([0, HEAD_OFFSET]).distanceTo(point);
      return pins.reduce((best, pin) => (distance(pin) < distance(best) ? pin : best));
    };

    layer.clearLayers();
    for (const pin of pins) {
      const marker = L.marker([pin.lat, pin.lng], { icon: pinIcon(pin) });
      marker.on("click", (event) => {
        setOpen({ viewKey, pinKey: nearest(map.mouseEventToContainerPoint(event.originalEvent)).key });
      });
      marker.addTo(layer);
      const element = marker.getElement();
      element?.setAttribute("aria-label", pinLabel(pin));
      element?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        setOpen({ viewKey, pinKey: pin.key });
      });
    }

    if (pins.length > 0 && fittedKey.current !== viewKey) {
      fittedKey.current = viewKey;
      map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), {
        paddingTopLeft: [28, 52],
        paddingBottomRight: [28, 24],
        maxZoom: 12,
        animate: false,
      });
    }
  }, [pins, viewKey]);

  // Läuft nach dem Rendern des Portals, damit Leaflet die echte Größe misst.
  useEffect(() => {
    const { map, popup } = mapRef.current!;
    if (!openPin) {
      popup.remove();
      return;
    }
    const size = map.getSize();
    popup.options.maxWidth = popup.options.minWidth = Math.min(340, size.x - 32);
    popup.options.maxHeight = Math.max(140, size.y - 76);
    popup.setLatLng([openPin.lat, openPin.lng]);
    if (popup.isOpen()) popup.update();
    else popup.openOn(map);
  }, [openPin]);

  const isOpen = openPin !== undefined;
  useEffect(() => {
    if (!isOpen) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [isOpen]);

  return (
    <>
      <div ref={containerRef} className="map" role="region" aria-label="Karte der Spielorte" />
      {openPin && createPortal(<PinPopup pin={openPin} />, popupNode)}
    </>
  );
}
