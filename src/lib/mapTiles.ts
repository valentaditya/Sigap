import type LType from "leaflet";

export interface SigapBaseLayers {
  applyTheme: (theme: "light" | "dark") => void;
}

// Batas 1 dunia penuh agar peta bisa di-zoom out global tanpa looping berulang
const WORLD_MAX_BOUNDS: LType.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180],
];

/**
 * Memasang layer peta SIGAP tanpa pembatasan wilayah lokal,
 * namun tetap mencegah pengulangan dunia (1 Bumi utuh).
 */
export function attachSigapBaseLayers(
  L: typeof LType,
  map: LType.Map,
  _initialTheme: "light" | "dark",
  withLayerControl = true
): SigapBaseLayers {
  map.setMinZoom(2);
  map.setMaxZoom(19);
  map.setMaxBounds(WORLD_MAX_BOUNDS);
  map.options.maxBoundsViscosity = 1.0;

  const satellite = L.layerGroup([
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
  ]);

  const lightGroup = L.layerGroup([
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxNativeZoom: 16, maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      { maxNativeZoom: 16, maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
  ]);

  const darkGroup = L.layerGroup([
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxNativeZoom: 16, maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      { maxNativeZoom: 16, maxZoom: 19, noWrap: true, bounds: WORLD_MAX_BOUNDS }
    ),
  ]);

  // Base map default: Satelit
  satellite.addTo(map);

  if (withLayerControl) {
    L.control
      .layers(
        {
          "Satelit (Default)": satellite,
          "Peta Clean (Terang)": lightGroup,
          "Peta Clean (Gelap)": darkGroup,
        },
        undefined,
        { position: "topright" }
      )
      .addTo(map);
  }

  function applyTheme(theme: "light" | "dark") {
    if (map.hasLayer(satellite)) return;
    if (theme === "dark") {
      if (map.hasLayer(lightGroup)) map.removeLayer(lightGroup);
      if (!map.hasLayer(darkGroup)) darkGroup.addTo(map);
    } else {
      if (map.hasLayer(darkGroup)) map.removeLayer(darkGroup);
      if (!map.hasLayer(lightGroup)) lightGroup.addTo(map);
    }
  }

  return { applyTheme };
}
