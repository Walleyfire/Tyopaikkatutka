# Työpaikkatutka 2.0.0 — Rust/Tauri-siirtymäversio

Copyright © 2026 Miika Väyrynen. Kaikki oikeudet pidätetään. Katso LICENSE ja NOTICE.md.

## Toteutus

Uusi Windows-työpöytäprojektin lähdekoodi, joka perustuu omistajan Työpaikkatutka 1.6.3 -ZIP-pakettiin. Käyttöliittymä: React + TypeScript. Työpöytäsovellus: Tauri 2. Rust-ydin hallitsee haut, rajoittaa rinnakkaisuuden kolmeen eri verkkopalveluun kerrallaan, säilyttää lähdejärjestyksen ja lukitsee tietojen käsittelyn. Samalle sivustolle kohdistuvat saman listan lähteet käsitellään erillään.

**Tämä on hybridisiirtymäversio, ei kokonaan Rustiksi käännetty moottori.** Alkuperäiset 1.6.3-lähdeadapterit, pisteytys, sijaintitulkinta, kaksoiskappaleiden tunnistus, uudelleenjulkaisujen käsittely, asetusten validointi, raportit ja SQLite-tietokantatoiminnot säilytetään Python-yhteensopivuusmoottorissa. Rust käynnistää moottoriprosessit ja yhdistää haun tulokset; yksi moottori hoitaa tietokantaan tallentamisen. Windowsin rakennusskripti paketoi moottorin itsenäiseksi ohjelmaksi (PyInstaller onedir), joten asennetun sovelluksen käyttäjän ei ole tarkoitus tarvita Pythonia, Rustia eikä Node.js:ää.

Nopeus riippuu verkkolähteistä, hakukriteereistä ja koneesta. Nopeutusta ei ole mitattu oikeilla verkkolähteillä. Mahdollisia bottirajoituksia ei kierretä.

## Windows: rakenna asennusohjelma

Tämä ZIP sisältää lähdekoodin, ei valmista EXE/MSI-asennusohjelmaa. Rakenna Windows 11:ssä:

1. Asenna Node.js LTS, Rust stable (rustup), Python 3.11–3.13 (64-bit) ja Visual Studio Build Tools 2022 / C++ Desktop development + Windows SDK. Windowsin WebView2 Runtime tarvitaan; Windows 11 sisältää sen yleensä.
2. Pura ZIP uuteen kansioon. Älä pura sitä vanhan Työpaikkatutkan päälle.
3. Avaa RAKENNA_WINDOWS.bat. Skripti luo virtuaaliympäristön, paketoi yhteensopivuusmoottorin, testaa sen tilakutsun, asentaa JavaScript-riippuvuudet lukitustiedostosta ja rakentaa Tauri NSIS -asentimen.
4. Odotettu sijainti: src-tauri/target/release/bundle/nsis/. MSI:n voi pyytää PowerShellissä: powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1 -Msi
5. Asennusohjelma on allekirjoittamaton, ellei sille erikseen hankita ja määritetä koodin allekirjoitussertifikaattia. Windowsin SmartScreen voi varoittaa siitä.

Tämä rakennustapa on **tarkistettava Windowsissa**: nykyisessä Linux-ympäristössä ei ollut GTK/WebKit-kehityskirjastoja eikä Windows-paketointityökaluja. Rust-ydin ja frontend on testattu, mutta Tauri-sovelluksen lopullista käännöstä tai asennusohjelmaa ei ole vahvistettu.

Kehitystilaa varten: asenna edellä mainitut työkalut, aja KAYNNISTA_KEHITYS.bat. Kehitystila käyttää paikallista Pythonia, jos paketoitua hakumoottoria ei ole. Windowsissa varmista, että python löytyy PATH-muuttujasta.

## Vanhat tiedot: turvallinen käyttöönotto

- Sovelluksen uusi tunniste on fi.miikavayrynen.tyopaikkatutka.v2. Se käyttää Tauri:n omaa paikallista datakansiota; tarkka sijainti näkyy Ylläpito-välilehdellä (yleensä %LOCALAPPDATA%/fi.miikavayrynen.tyopaikkatutka.v2).
- Sulje vanha sovellus ja mahdollinen ajastettu haku ennen tuontia, jotta tuotava tilannekuva on johdonmukainen.
- Avaa uusi Työpaikkatutka → Ylläpito → Tuo vanhasta kansiosta. Valitse 1.6.3:n kansio, jossa on config.json ja data/jobs.db.
- Tuonti käyttää SQLite backup -toimintoa vain luku -yhteydestä. Vanhat tiedostot jätetään paikoilleen. Uuteen kansioon kopioidaan asetukset ja **kaikki** tietokantataulut, myös runs- ja jobs-taulut sekä applied_at ja applied_once. Hakupäiviä ei keksitä puuttuville historiallisille riveille.
- Tuonti ei korvaa uuden version olemassa olevia hakuja tai uuden sovelluksen kautta muokattuja asetuksia. Tee se ennen ensimmäistä hakua ja asetusten tallennusta. Tuonnin kohteen tyhjistä tiedostoista tehdään erillinen varmuuskopio.
- Vanhoja HTML-raportteja ja lokitiedostoja ei tuoda automaattisesti; ne säilyvät vanhassa kansiossa.
- Älä poista vanhaa ohjelmaa ennen kuin olet tarkistanut haettujen paikkojen määrät ja päivät uudesta sovelluksesta.
- Uusi Windowsin päivittäinen ajastettu tehtävä on nimeltään Tyopaikkatutka-2.0.0; se ei poista tai muuta vanhan version ajastusta. Aseta se Ylläpito-välilehdellä. Poista vanha ajastus erikseen, jos et halua molempien hakevan.

## Ominaisuudet

- 24 alkuperäistä lähdettä, mukaan lukien html-, workday-, wordpress-, feed-, sitemap- ja eezy-adapterit; alkuperäiset URL:t ja valinnat.
- Työpaikkalista, piste- ja määräpäivälajittelu, poistetut, avaa ilmoitus ja lähdelinkit, merkitse haetuksi, palautus listalle.
- Haettujen paikkojen historia, myös poistettujen aiemmin haettujen paikkojen hakupäivämäärät; hakukertojen historia ja raportit.
- Profiilin kunnat/maakunnat, ammatit, vahvuudet ja poissuljettavat ilmaukset valittavissa alkuperäisistä luetteloista tai täydennettävissä itse. Pätevyydet sekä lähteiden alakohtainen suodatus ja monivalinta.
- Alkuperäiset portfolion värit ja kuvake; oletuksena Windowsin järjestelmäteema, lisäksi vaalea/tumma valinta.
- Uusi paikallinen tietokansio ja turvallinen tuonti. Työpaikkatutka ei lähetä hakemuksia tai sähköposteja automaattisesti.

## Testit

    npm ci
    npm run build
    cargo test --manifest-path core/Cargo.toml
    python -m unittest discover -s engine/tests -v
    python -m unittest discover -s tests -v

Perityn testisarjan vanhentuneet päivämääräfixturet päivitettiin ja puuttuvan config.json:n tarkistus rajattiin version mukana toimitettuun oletustiedostoon. Vanhoja tuotantotietoja ei sisälly pakettiin. Osa testien luomista tiedostoista voi ilmestyä engine-kansioon; ne eivät ole uuden sovelluksen oma datakansio.

## Muutosloki

### 2.0.0 (27.12.2026)
- Uusi Rust-ydin ja Tauri 2 -työpöytäkuori sekä React/TypeScript-käyttöliittymä.
- Enintään kolmen eri lähteen rinnakkaishaku, tietokannan kirjoitusten sarjallistus.
- Hakuhistoria, asetukset ja alkuperäinen hakumoottori säilytetään.
- Erillinen tietokansio, turvallinen tuonti ja Windowsin rakennusskripti.
- Julkaisun rajaus: Windows-paketointia ei testattu, Python-yhteensopivuusmoottoria ei vielä portattu kokonaan Rustiin.

### 1.6.3 ja aiemmat
Katso README-1.6.3.md, jossa alkuperäisen ZIP:n dokumentaatio ja historiatiedot ovat säilyneet.

## Rakenne

- core/: Rust-ydin, lukitus ja rinnakkaisprosessit
- src-tauri/: työpöytäkuori, Windows-ajastus ja pakkausasetukset
- src/: React + TypeScript -käyttöliittymä
- engine/: 1.6.3-yhteensopivuusmoottori, lähdetiedot ja testit
- tests/: integraatiotestit tietojen tuonnille ja hakuprosessille

## Vaihtoehto: GitHub Actions -koonti

Mukana on vapaaehtoisesti käsin käynnistettävä Windows-koonti .github/workflows/windows-build.yml. Jos viet lähdekoodin omaan sallittuun GitHub-repositorioon (omistusoikeudellisen lisenssin vuoksi mielellään yksityiseen), avaa Actions → Build Windows installer → Run workflow. Koonti yrittää rakentaa NSIS-asentimen ja antaa sen ladattavana työn artefaktina. Koontia ei ole ajettu GitHubissa, eikä mitään ole julkaistu puolestasi.

## 2.0.1 (GitHub Releases ja sisäiset päivitykset)

Uusi Päivitykset-välilehti, käynnistysaikainen valinnainen tarkistus, allekirjoitetun asentajan lataus ja päivityksen aikainen tietokantalukitus. Sovellustunniste ja datakansio eivät muutu. Katso PAIVITYKSET.md omistajan kertaluonteiset allekirjoitusasetukset ja julkaisuprosessi. Testikoonti ilman avaimia ei sisällä toimivaa julkaisupäivitysyhteyttä. Vanha Python-moottori on edelleen yhteensopivana osana sovellusta.
