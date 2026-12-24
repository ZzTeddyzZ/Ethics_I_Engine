import { vec3, type LevelDefinition } from '../../engine';
import { corridors } from './laboratory/corridors';
import { obstacles } from './laboratory/obstacles';
import { platforms } from './laboratory/platforms';
import { targetRange } from './laboratory/targetRange';
import { mergeSections, type LevelSection } from './laboratory/section';

const shell: LevelSection = {
  pieces: [
    { kind: 'box', name: 'ground', material: 'floor', position: vec3(0, -1, 0), size: vec3(62, 1, 62) },
    { kind: 'box', name: 'north wall', material: 'wall', position: vec3(0, 0, 30.5), size: vec3(62, 5, 1) },
    { kind: 'box', name: 'south wall', material: 'wall', position: vec3(0, 0, -30.5), size: vec3(62, 5, 1) },
    { kind: 'box', name: 'east wall', material: 'wall', position: vec3(30.5, 0, 0), size: vec3(1, 5, 60) },
    { kind: 'box', name: 'west wall', material: 'wall', position: vec3(-30.5, 0, 0), size: vec3(1, 5, 60) },
    { kind: 'box', name: 'plinth', material: 'structure', position: vec3(0, 0, -9), size: vec3(2.6, 0.3, 2.6) },
    { kind: 'prism', name: 'obelisk', material: 'wall', position: vec3(0, 0.3, -9), sides: 4, height: 4.4, radius: 0.95, topRadius: 0.6 },
    { kind: 'prism', name: 'obelisk cap', material: 'traversal', position: vec3(0, 4.7, -9), sides: 4, height: 0.7, radius: 0.6, topRadius: 0 },
    { kind: 'box', name: 'gate west post', material: 'structure', position: vec3(-3, 0, 18), size: vec3(0.7, 3.4, 0.7) },
    { kind: 'box', name: 'gate east post', material: 'structure', position: vec3(3, 0, 18), size: vec3(0.7, 3.4, 0.7) },
    { kind: 'box', name: 'gate lintel', material: 'hazard', position: vec3(0, 3.4, 18), size: vec3(6.7, 0.5, 0.7) },
  ],
  decals: [
    { text: 'Movement laboratory', caption: 'Heavy grid lines are 4 m apart, light lines 1 m', position: vec3(0, 0, -19.5), surface: 'floor', height: 0.75 },
  ],
};

/** The engine laboratory: a measured course for movement and collision work. */
export const laboratory: LevelDefinition = {
  id: 'laboratory',
  name: 'Movement laboratory',
  killY: -20,
  environment: {
    skyZenith: '#5f86a3',
    skyHorizon: '#cfdadd',
    fog: { start: 45, end: 190 },
    sun: { direction: vec3(0.55, -1, 0.42), color: '#fff1d6', intensity: 2.1 },
    ambient: { sky: '#dbe7ee', ground: '#6d746f', intensity: 0.85 },
  },
  materials: {
    floor: { color: '#87918c', accent: '#1f2a28', pattern: 'grid' },
    wall: { color: '#c3c8c2' },
    structure: { color: '#3d6e68' },
    corridor: { color: '#8a999e' },
    traversal: { color: '#e2ae26' },
    hazard: { color: '#e2ae26', accent: '#1b2022', pattern: 'hazard' },
    target: { color: '#efc53a', accent: '#16191a', pattern: 'fiducial' },
    crate: { color: '#b8452f' },
  },
  spawns: [
    { id: 'start', position: vec3(0, 0, -25) },
    { id: 'range', position: vec3(17, 0, 8.5) },
    { id: 'corridors', position: vec3(-2, 0, 11.75), yaw: -90 },
    { id: 'west platform', position: vec3(-18, 3, 3) },
  ],
  ...mergeSections(shell, platforms, corridors, obstacles, targetRange),
};
