---
name: repostack-design
description: Use when building, changing or styling any page, screen, form, list or other UI of this RepoStack app (app/index.html, app/app.js, app/style.css), including small layout, wording or color changes.
---

# Design a RepoStack screen

1. Read `DESIGN.md` at the root of the app: it is the look (colors, type,
   radii, spacing), and `app/style.css` implements it. When the person
   names a site or a style they want, follow "Pick a look" in
   `.agents/design.md`.
2. Read `.agents/design.md` (structure, page patterns, states, accessibility)
   and `.agents/html.md` (how the page signs in, reads and writes).
3. Start from the structure of `app/index.html` and `app/app.js`. Style with
   `app/style.css`: its classes and variables first, a new rule in that file
   only when nothing fits. No framework, CDN, web font or second stylesheet.
4. Give every screen its loading, empty, error and read-only state.
5. Go through "Before you show the person" in `.agents/design.md`.
6. Check the page with "Check your work" in `.agents/html.md`.
