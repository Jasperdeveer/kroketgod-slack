# Fluent-figuren

Platte Microsoft Fluent Emoji (MIT, zie `LICENSE`), gebruikt door de Emojigieterij (`lib/fluent.js`).

- Bron: https://github.com/microsoft/fluentui-emoji, upstream-commit `1ffb34c752ecf5d402f04cfb4b392c77f57c54bc`
- Bestanden: `<sleutel>.svg`, met de sleutel in kleine hex-codepunten met `-`, zonder `fe0f` en zonder huidtint (`1f525.svg`, `1f468-200d-1f4bc.svg`)
- `index.json`: `{ "<sleutel>": { "naam": cldr, "groep": group } }`
- Alleen de basisfiguur (zonder huidtint); `metadata.json` van de bron is niet meegenomen.

Opnieuw importeren: kloon de bron (alleen `assets/` en `LICENSE` zijn nodig) en draai
`node scripts/fluent-importeer.js <bronmap>`. Het script weigert een SVG met script, plaatjes,
foreignObject, externe verwijzingen of on…-attributen.
