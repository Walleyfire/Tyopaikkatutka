# Testausraportti – 2.0.0

Testit tehty 27.12.2026 eristetyssä Linux-ympäristössä.

| Tarkistus | Tulos |
|---|---|
| Rust-ytimen testit | 3/3 läpi |
| Alkuperäisen yhteensopivuusmoottorin testit | 65/65 läpi korjatuilla testifikstuureilla |
| Uudet tietokanta- ja hakuprosessitestit | 3/3 läpi |
| TypeScript-tyyppitarkistus ja Vite-tuotantokoonti | Läpi |
| Tauri-taustakoodin kokonaiskäännös | Ei valmistunut: Linuxin glib/gobject/GTK/WebKit-kirjastot puuttuivat |
| Tauri-asetustiedoston skeema | Läpi |
| Chromium-käyttöliittymän savutesti | Ei voitu ajaa: Chromiumin suoritettava tiedosto ei ollut käytettävissä |
| Windows-asennuspaketti ja ajastus | Ei testattu Windowsissa |
| 24 lähteen live-haku ja nopeusvertailu | Ei testattu |

Testit eivät käytä varsinaista käyttäjän hakuhistoriaa. Uusissa integraatiotesteissä luotiin erillinen vanhaa versiota vastaava tietokanta, tuotiin se uuteen kansioon ja tarkistettiin vanhan tietokannan ja config.json:n tavusisällön muuttumattomuus. Testeissä todettiin hakupäivän säilyminen myös poistetulla aiemmin haetulla ilmoituksella, uudelleenmerkinnän toiminta, hakukertojen säilyminen sekä tuonnin estyminen, kun kohteessa on tietoja. Erillinen testitapaus varmisti ilmoitusten kaksoiskappaleiden yhdistämisen, uuden sopivan paikan ja raportin muodostumisen.

Rust-testit tarkistivat komennon rajauksen, prosessilukon, rinnakkaisten lähdetulosten järjestyksen ja tyhjän haun raportin & hakukertatallennuksen.

Alkuperäinen 65 testin sarja sisälsi kaksi ajan myötä vanhentunutta päivämääräfixturea ja yhden tarkistuksen tiedostolle config.json, jota alkuperäinen ZIP ei sisältänyt. Korjattiin vain testiaineisto (ei alkuperäistä pisteytystä tai tietokantalogiikkaa).
