---
name: blender-asset-pipeline
description: Use when creating or exporting a 3D asset for Cozy Room with Blender or bpy.
---

# Blender asset pipeline
One asset at a time. Stop for user approval after each.
1. Spec: catalog id, tier, size in metres, grid footprint (0.25 m cells), references, materials, states.
2. Blockout, export, check scale in game.
3. Final mesh, bevels, clean normals, applied transforms.
4. UV + shared material kit (wood, fabric, metal, ceramic, paper, plant). Bake AO.
5. Pivot: bottom for floor items, back for wall items. Front faces +Z.
6. Export public/models/<catalog_id>.glb, Draco compressed. KTX2 only once an offline KTX2 loader exists in the app.
7. Set visual.modelUrl in src/content/catalog/baseCatalog.ts.
8. Evidence: triangle count, file size, four renders, one in-game screenshot.
Keep .blend and scripts under assets-src/. Triangle budgets come from AGENTS.md; ask before exceeding.
If Blender is not available, say so. Do not claim an asset exists.
