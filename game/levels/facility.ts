import { vec3, type LevelDefinition, type LevelPiece } from '../../engine';
import { laboratory } from './laboratory';
import { block, mergeSections } from './laboratory/section';
import { aiHall } from './facility/aiHall';
import { movementAnnex } from './facility/movementAnnex';
import { renderingLab, renderingLights, renderingMaterials } from './facility/renderingLab';
import { weaponsHall } from './facility/weaponsHall';
import { physicsAnnex } from './facility/physicsAnnex';
import { physicsLab } from './facility/physicsLab';

/** The two outer walls of the movement laboratory that gain doorways. */
const doorways: LevelPiece[] = [
  block('west wall', 'wall', [-31, -30], [0, 5], [-30, -4]),
  block('west wall', 'wall', [-31, -30], [0, 5], [2, 30]),
  block('annex door lintel', 'hazard', [-31, -30], [3.6, 5], [-4, 2]),
  block('north wall', 'wall', [-31, -3], [0, 5], [30, 31]),
  block('north wall', 'wall', [3, 31], [0, 5], [30, 31]),
  block('armoury door lintel', 'hazard', [-3, 3], [3.6, 5], [30, 31]),
];
const replaced = new Set(['west wall', 'north wall']);

const sections = mergeSections(
  { pieces: laboratory.pieces.filter((piece) => !replaced.has(piece.name)), props: laboratory.props, decals: laboratory.decals },
  { pieces: doorways },
  movementAnnex,
  weaponsHall,
  aiHall,
  physicsLab,
  physicsAnnex,
  renderingLab,
);

/**
 * The engine development facility: the original movement laboratory, unchanged
 * apart from two doorways, joined to its annex and to the weapons, AI, physics and
 * rendering laboratories.
 */
export const facility: LevelDefinition = {
  ...laboratory,
  id: 'facility',
  name: 'Engine development facility',
  materials: {
    ...laboratory.materials,
    annexFloor: { color: '#7f8c94', accent: '#1f2a33', pattern: 'grid' },
    annexStructure: { color: '#3a6375' },
    weaponsFloor: { color: '#918b81', accent: '#2b2620', pattern: 'grid' },
    weaponsTrim: { color: '#b86f2c' },
    aiFloor: { color: '#7d877c', accent: '#1d2a1f', pattern: 'grid' },
    aiStructure: { color: '#56704a' },
    aiTrim: { color: '#70598c' },
    enemyBody: { color: '#4a3f57' },
    enemyMelee: { color: '#8a3b34' },
    enemyScout: { color: '#9a7a2e' },
    enemyVisor: { color: '#ffdf6b', shader: { id: 'pulse', parameters: { baseColor: '#5a4a1c', glowColor: '#ffdf6b', intensity: 2, bands: 0, pulse: 0.3 } } },
    enemyDissolve: { color: '#4a3f57', shader: { id: 'dissolve', parameters: { tint: '#4a3f57', edgeColor: '#ff5bd1', noiseScale: 7 } } },
    physicsFloor: { color: '#7f8a86', accent: '#1d2624', pattern: 'grid' },
    physicsStructure: { color: '#3f6f72' },
    physicsCurb: { color: '#e2ae26' },
    turntable: { color: '#c9a53a', accent: '#1b2022', pattern: 'grid' },
    crateWood: { color: '#b07a45' },
    crateCracked: { color: '#8a5a30' },
    steelBarrel: { color: '#6f7a84' },
    rubberBall: { color: '#2b2d2e' },
    concreteBall: { color: '#a6a39b' },
    concrete: { color: '#a6a39b' },
    concreteCracked: { color: '#8e8a82' },
    concreteBroken: { color: '#777268' },
    rampConcrete: { color: '#9d998f' },
    rampMetal: { color: '#8c97a3' },
    rampWood: { color: '#b98952' },
    rampIce: { color: '#cfe8f0' },
    doorMetal: { color: '#5f6c76' },
    explosive: { color: '#d86a22', shader: { id: 'pulse', parameters: { baseColor: '#8c3a14', glowColor: '#ff7a24', intensity: 1.6, bands: 3, bandWidth: 0.4, scroll: 0.35, speed: 1.2 } } },
    crateDissolve: { color: '#b07a45', shader: { id: 'dissolve', parameters: { map: { material: 'crateWood' } } } },
    concreteDissolve: { color: '#a6a39b', shader: { id: 'dissolve', parameters: { map: { material: 'concrete' }, edgeColor: '#9fd8ff', edgeGlow: 2 } } },
    ...renderingMaterials,
    glass: { color: '#bfdde6' },
  },
  spawns: [
    ...laboratory.spawns,
    { id: 'annex', position: vec3(-33, 0, -7), yaw: -90 },
    { id: 'weapons', position: vec3(0, 0, 41.5) },
    { id: 'ai', position: vec3(0, 0, 102) },
    { id: 'physics', position: vec3(0, 0, 157), yaw: 0 },
    { id: 'boxes', position: vec3(43, 0, 181.5), yaw: 90 },
    { id: 'platforms', position: vec3(47, 0, 200), yaw: 0 },
    { id: 'rendering', position: vec3(0, 0, 239) },
    { id: 'shaders', position: vec3(0, 0, 309.5) },
  ],
  lights: renderingLights,
  ...sections,
};
