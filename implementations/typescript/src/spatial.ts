/**
 * Spatial references (SPEC §11). Geometry uses GeoJSON (RFC 7946). This module
 * validates and preserves spatial information; it is not a geometry engine.
 * Use an established library (e.g. Turf, JSTS, PostGIS) for spatial computation.
 */
import type { SpatialReference } from './types/spatial.ts';

export const CRS84 = 'OGC:CRS84';

type Problem = { code: string; message: string; path: string; severity?: 'error' | 'warning' };

function positionProblems(value: unknown, path: string, geographic: boolean): Problem[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3 || !value.every(n => typeof n === 'number' && Number.isFinite(n))) {
    return [{ code: 'invalid-coordinates', message: 'A position is [x, y] or [x, y, z] of finite numbers', path }];
  }
  if (geographic && (Math.abs(value[0]) > 180 || Math.abs(value[1]) > 90)) {
    return [{ code: 'coordinates-out-of-range', message: 'CRS84 positions are [longitude, latitude] within ±180, ±90', path }];
  }
  return [];
}

function list(value: unknown, path: string, depth: number, geographic: boolean, minimum: number): Problem[] {
  if (depth === 0) return positionProblems(value, path, geographic);
  if (!Array.isArray(value)) return [{ code: 'invalid-coordinates', message: 'Coordinates must be arrays', path }];
  if (depth === 1 && value.length < minimum) return [{ code: 'invalid-coordinates', message: `At least ${minimum} positions required`, path }];
  return value.flatMap((item, index) => list(item, `${path}/${index}`, depth - 1, geographic, minimum));
}

function ringProblems(rings: unknown, path: string): Problem[] {
  if (!Array.isArray(rings)) return [];
  return rings.flatMap((ring, index) => {
    if (!Array.isArray(ring) || ring.length < 4) return [];
    const first = ring[0];
    const last = ring[ring.length - 1];
    return Array.isArray(first) && Array.isArray(last) && first.every((n, i) => n === last[i]) ? []
      : [{ code: 'unclosed-ring', message: 'Polygon rings must be closed', path: `${path}/${index}` }];
  });
}

export function geometryProblems(value: unknown, path = '', geographic = true): Problem[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [{ code: 'invalid-geometry', message: 'Geometry must be an object', path }];
  const g = value as Record<string, unknown>;
  const at = `${path}/coordinates`;
  switch (g.type) {
    case 'Point': return list(g.coordinates, at, 0, geographic, 1);
    case 'MultiPoint': return list(g.coordinates, at, 1, geographic, 1);
    case 'LineString': return list(g.coordinates, at, 1, geographic, 2);
    case 'MultiLineString': return list(g.coordinates, at, 2, geographic, 2);
    case 'Polygon': return [...list(g.coordinates, at, 2, geographic, 4), ...ringProblems(g.coordinates, at)];
    case 'MultiPolygon': return [
      ...list(g.coordinates, at, 3, geographic, 4),
      ...(Array.isArray(g.coordinates) ? g.coordinates.flatMap((polygon, i) => ringProblems(polygon, `${at}/${i}`)) : []),
    ];
    case 'GeometryCollection':
      return Array.isArray(g.geometries)
        ? g.geometries.flatMap((child, index) => geometryProblems(child, `${path}/geometries/${index}`, geographic))
        : [{ code: 'invalid-geometry', message: 'geometries must be an array', path: `${path}/geometries` }];
    default:
      return [{ code: 'invalid-geometry', message: `Unsupported geometry type: ${String(g.type)}`, path: `${path}/type` }];
  }
}

/** Structural and spatial problems in a spatial reference. Warnings mark checks that could not be made. */
export function spatialProblems(value: unknown, path = ''): Problem[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [{ code: 'invalid-spatial-reference', message: 'Spatial reference must be an object', path }];
  const s = value as Record<string, unknown>;
  switch (s.kind) {
    case 'geometry': {
      const crs = s.crs === undefined ? CRS84 : s.crs;
      if (typeof crs !== 'string' || !crs) return [{ code: 'invalid-crs', message: 'crs must be a non-empty string', path: `${path}/crs` }];
      const geographic = crs === CRS84 || crs === 'urn:ogc:def:crs:OGC:1.3:CRS84';
      const problems = geometryProblems(s.geometry, `${path}/geometry`, geographic);
      if (!geographic) problems.push({ code: 'unverified-crs', message: `Coordinates in ${crs} were not range-checked`, path: `${path}/crs`, severity: 'warning' });
      if (s.uncertaintyMeters !== undefined && !(typeof s.uncertaintyMeters === 'number' && s.uncertaintyMeters >= 0 && Number.isFinite(s.uncertaintyMeters))) {
        problems.push({ code: 'invalid-uncertainty', message: 'uncertaintyMeters must be a non-negative number', path: `${path}/uncertaintyMeters` });
      }
      if (s.coordinateDecimals !== undefined && !(Number.isInteger(s.coordinateDecimals) && (s.coordinateDecimals as number) >= 0)) {
        problems.push({ code: 'invalid-precision', message: 'coordinateDecimals must be a non-negative integer', path: `${path}/coordinateDecimals` });
      }
      if (s.role !== undefined && !['observed', 'centroid', 'representative', 'boundary'].includes(String(s.role))) {
        problems.push({ code: 'invalid-role', message: `Unknown geometry role: ${String(s.role)}`, path: `${path}/role` });
      }
      return problems;
    }
    case 'place': return typeof s.name === 'string' && s.name.trim() ? [] : [{ code: 'invalid-place', message: 'A place needs a name', path: `${path}/name` }];
    case 'description': return typeof s.text === 'string' && s.text.trim() ? [] : [{ code: 'invalid-description', message: 'A description needs text', path: `${path}/text` }];
    case 'unknown': return [];
    default: return [{ code: 'unknown-spatial-kind', message: `Unknown spatial reference kind: ${String(s.kind)}`, path: `${path}/kind` }];
  }
}

/**
 * Whether a spatial reference may be treated as an exact observed position.
 * Only an explicitly observed point qualifies.
 */
export function isExactObservedPosition(reference: SpatialReference): boolean {
  return reference.kind === 'geometry' && reference.geometry.type === 'Point' && reference.role === 'observed';
}
