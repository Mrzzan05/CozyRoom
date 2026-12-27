---
name: game-feel-audio
description: Use when adding or tuning tool interactions, animation, particles, haptics or sound in Cozy Room.
---

# Game feel
Every action needs: anticipation, visible change, sound, haptic, small reward.
- Mop: rotates with drag direction, tilts with speed, wet trail, suds, pitch follows speed.
- Roller: wet trail, fine splatter, gradual drying.
- Placement: lift, weight by size, contact shadow, springy settle; clear invalid feedback.
- Audio: recorded, licensed, several variants per material; record source and licence in docs/ASSET_LICENSES.md.
- Respect reduced motion and the mute and haptics settings. No allocations inside useFrame.
