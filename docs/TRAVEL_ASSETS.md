# Travel imagery manifest — 23 November 2026

Three photographs are stored locally in `public/images/travel/`. Their individual Unsplash pages explicitly identify them as free under the [Unsplash License](https://unsplash.com/license). The license permits downloading, modification and commercial/noncommercial use without mandatory attribution. It prohibits selling unmodified images or building a competing image library. [Unsplash terms](https://unsplash.com/terms) exclude separate trademark, recognizable-person and artwork rights. These photos illustrate travel context only; they are not testimonials, endorsements, route availability or proof of a booked flight.

| File | Photographer / source | Dimensions | Bytes | Placement |
|---|---|---|---:|---|
| `above-clouds.webp` | [Samuel T](https://unsplash.com/photos/XYJ2JZrj0kg) | 1600×900 | 59,178 | Landing hero, journey overview, trips header |
| `terminal.webp` | [MChe Lee](https://unsplash.com/photos/Jw5c-TqQ1vM) | 1000×667 | 129,646 | Informational travel section |
| `coast.webp` | [Graddes](https://unsplash.com/photos/Uv6hsAgGR_U) | 1000×750 | 198,508 | Scenic context; Quiberville-sur-Mer, France, not a proposed destination |

Total originals: **387,332 bytes (approximately 378 KiB)**. No stock-image API, image subscription or external browser image request is needed. Source URLs, download URLs, checksums, restrictions and dimensions are also recorded in the machine-readable [manifest](../public/images/travel/manifest.json). Attribution is voluntarily retained here.

The shared `TravelImage` component uses `next/image`, responsive sizes and fixed-aspect-ratio containers to reserve layout space. The landing hero uses the installed Next.js `preload` option. Other images default to lazy loading. Next.js serves optimized local variants under the existing same-origin CSP. Descriptive alt text identifies the scene; photography never replaces an offer's provider provenance or simulation label. No airline logos were introduced as recommendation badges.
