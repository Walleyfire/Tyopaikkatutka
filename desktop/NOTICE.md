# Kolmansien osapuolten aineistot

## Tilastokeskus

Kunta- ja ammattiluokitustiedot: **Tilastokeskus, CC BY 4.0**.

Lähteet:

- Tilastokeskuksen **Kunnat 2026 → Maakunnat 2026** -luokitus:
  https://stat.fi/fi/luokitukset/corrmaps/kunta_1_20260101%23maakunta_1_20260101
- Tilastokeskuksen **Tulorekisterin TK10-ammattiluokitus**:
  https://api.stat.fi/classificationservice/open/api/classifications/v2/classifications/ammatti_17_20210101/classificationItems?content=data&format=json&lang=fi&meta=max

Lisenssi: [Creative Commons Nimeä 4.0 Kansainvälinen (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.fi).

Aineistosta on poimittu ja muunnettu Työpaikkatutkan käyttämät kunta–maakunta-
yhteydet sekä ammattinimikkeet JSON-muotoon. Tilastokeskus ei vastaa
Työpaikkatutkasta eikä sovelluksessa tehdyistä muutoksista.

Työpaikkatutkan omistusoikeudellinen lisenssi ei muuta tai rajoita näiden
aineistojen CC BY 4.0 -lisenssiä.

## 2.0.0:n teknologiat

Tauri, React, TypeScript, Vite, serde_json, fs2 ja PyInstaller ovat kolmansien osapuolten ohjelmistoja. Niihin ja niiden transitiivisiin riippuvuuksiin sovelletaan kunkin hankkeen omia lisenssejä. Riippuvuudet ja tarkat versiot on lueteltu package-lock.json- ja Cargo.lock-tiedostoissa. Windows-koonti sisältää Python-ajoympäristön ja sen jakelun lisenssiehdot. Julkaisijan tulee sisällyttää jakelun mukana riippuvuuksien edellyttämät lisenssitekstit ja ilmoitukset ennen julkista jakelua.
