// The 3D models: built in code from simple low-poly shapes (flat-shaded, in earthy colours), one function per kind of
// thing. A world unit is a tile; y is up; a model stands on y = 0 at its tile's middle and faces +x. Geometries and
// materials are made once and shared by every copy, so a forest of trees is cheap to draw.
//
// Each kind of model is in its own file under models/ (what they are all built of, the palette, the shared materials
// and shapes, is models/parts.ts), and all of them are here, as one `models` to import. To change how something looks,
// change its function there; a new kind of model goes in the file of its kind.
export * from './models/plants.ts'
export * from './models/foliage.ts'
export * from './models/crops.ts'
export * from './models/structures.ts'
export * from './models/fences.ts'
export * from './models/walls.ts'
export * from './models/floors.ts'
export * from './models/homestead.ts'
export * from './models/boats.ts'
export * from './models/stations.ts'
export * from './models/machines.ts'
export * from './models/furniture.ts'
export * from './models/caveman.ts'
export * from './models/people.ts'
export * from './models/animals.ts'
export * from './models/monsters.ts'
export * from './models/landmarks.ts'
export * from './models/effects.ts'
