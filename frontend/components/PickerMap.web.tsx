import React, { useEffect, useRef } from 'react';
import type { PickerMapProps } from './MapPicker';

export default function PickerMap({ lat: defaultLat, lng: defaultLng, onLocationSelect }: PickerMapProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow || typeof event.data !== 'string') return;
      try {
        const { type, lat, lng } = JSON.parse(event.data);
        if (type === 'map-click' && Number.isFinite(lat) && Number.isFinite(lng)) {
          onLocationSelect({ lat, lng });
        }
      } catch {
        // Ignore unrelated iframe messages.
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLocationSelect]);

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        body { padding: 0; margin: 0; }
        html, body, #map { height: 100%; width: 100%; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        var map = L.map('map').setView([${defaultLat}, ${defaultLng}], 15);
        L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          attribution: '© Google Maps'
        }).addTo(map);

        var marker = L.marker([${defaultLat}, ${defaultLng}]).addTo(map);

        map.on('click', function(e) {
          var lat = e.latlng.lat;
          var lng = e.latlng.lng;
          marker.setLatLng([lat, lng]);
          
          window.parent.postMessage(JSON.stringify({ type: 'map-click', lat, lng }), '/');
        });
      </script>
    </body>
    </html>
  `;

  return (
    <iframe
      title="Pharmacy location"
      ref={iframeRef}
      srcDoc={htmlContent}
      style={{ width: '100%', height: '100%', border: 'none' }}
      sandbox="allow-scripts allow-same-origin"
    />
  );
}
