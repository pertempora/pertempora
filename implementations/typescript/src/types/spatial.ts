/**
 * Types: Spatial references and geometry (§11).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../spatial.ts`.
 *
 * Public (re-exported by `index.ts`): Position2D, Geometry, GeometryRole, SpatialReference.
 */
export type Position2D = [number, number] | [number, number, number];

export type Geometry =
  | { type: 'Point'; coordinates: Position2D }
  | { type: 'MultiPoint'; coordinates: Position2D[] }
  | { type: 'LineString'; coordinates: Position2D[] }
  | { type: 'MultiLineString'; coordinates: Position2D[][] }
  | { type: 'Polygon'; coordinates: Position2D[][] }
  | { type: 'MultiPolygon'; coordinates: Position2D[][][] }
  | { type: 'GeometryCollection'; geometries: Geometry[] };

/**
 * What a geometry stands for. A centroid or representative point is not an
 * exact observed position (SPEC §11).
 */
export type GeometryRole = 'observed' | 'centroid' | 'representative' | 'boundary';

export type SpatialReference =
  | {
    kind: 'geometry';
    geometry: Geometry;
    /** Coordinate reference system. Omitted means GeoJSON's implied OGC:CRS84 (longitude, latitude). */
    crs?: string;
    role?: GeometryRole;
    /** Horizontal uncertainty radius in metres, when known. Independent of temporal precision. */
    uncertaintyMeters?: number;
    /** Decimal places the coordinates were recorded with, so `37.10` is not read as `37.1`. */
    coordinateDecimals?: number;
  }
  | { kind: 'place'; name: string; placeId?: string }
  | { kind: 'description'; text: string }
  | { kind: 'unknown' };
