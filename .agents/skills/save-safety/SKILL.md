---
name: save-safety
description: Use when changing save schema, storage adapter, room definitions, catalog ids or undo in Cozy Room.
---

# Save safety
- Never break an existing player save. Add a schemaVersion migration plus a fixture test with an old payload.
- Room content changes: bump room version and merge new entities into old saves.
- Newer data wins per room by updatedAtIso; never by room count.
- Back up an unreadable save before writing over it.
- Round-trip test every persisted field, including partial mask progress and paint colour.
