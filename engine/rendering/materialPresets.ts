import type { MaterialDefinition } from '../world';

/**
 * Physically based starting points. They are plain data: spread them into a
 * level's materials, and copy one to change it.
 */
export const SURFACE_PRESETS = {
  concrete: { color: '#9a9891', surface: { metallic: 0, roughness: 0.92, relief: 'grain', reliefDepth: 0.7 } },
  paintedMetal: { color: '#2f7f78', surface: { metallic: 0, roughness: 0.38, relief: 'bumps', reliefDepth: 0.06, reliefSize: 0.4, coat: 0.6 } },
  brushedSteel: { color: '#c3c7ca', surface: { metallic: 1, roughness: 0.34, relief: 'brushed', reliefDepth: 0.45, reliefSize: 0.6 } },
  wood: { color: '#a9713d', accent: '#6b4220', pattern: 'wood', surface: { metallic: 0, roughness: 0.62, relief: 'planks', reliefDepth: 0.4, reliefSize: 2 } },
  rubber: { color: '#232527', surface: { metallic: 0, roughness: 0.88, relief: 'bumps', reliefDepth: 0.35, reliefSize: 0.5 } },
  clearGlass: { color: '#dff1f2', pattern: 'solid', surface: { metallic: 0, roughness: 0.03, opacity: 0.22 } },
  ceramic: { color: '#e9e4da', pattern: 'solid', surface: { metallic: 0, roughness: 0.16, coat: 1 } },
  plastic: { color: '#d8432f', pattern: 'solid', surface: { metallic: 0, roughness: 0.42 } },
  glowPanel: { color: '#1c1f20', pattern: 'solid', surface: { metallic: 0, roughness: 0.5, emission: '#ffcf6b', emissionStrength: 2.4 } },
  liquid: { color: '#1d5f6e', pattern: 'solid', surface: { metallic: 0, roughness: 0.06, relief: 'ripples', reliefDepth: 0.3, reliefSize: 1.4, opacity: 0.86, coat: 1 } },
} satisfies Record<string, MaterialDefinition>;
