# Sistema de diseño

Objetivo: misma **estructura, densidad y jerarquía** que la referencia (sidebar 260, header 76, tarjetas radio 20, controles radio 12, tipografía 14-15 px en controles), con **identidad intercambiable** por tokens. El color de marca de la referencia no se usa: el tema por defecto es neutral y cada organización define el suyo.

Fuente de verdad: `apps/web/src/styles/tokens.css` (variables CSS). Tailwind v4 las expone vía `@theme inline`. El tema de la organización se inyecta en el `<html>` como variables (`--brand-500`, etc.) desde `BrandingSettings`, así se cambia todo sin tocar pantallas.

Documentos: DESIGN_TOKENS · TYPOGRAPHY · COLOR_SYSTEM · SPACING_SYSTEM · COMPONENT_LIBRARY · INTERACTION_GUIDELINES · RESPONSIVE_GUIDELINES.
