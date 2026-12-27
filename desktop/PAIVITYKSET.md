# Päivitysten käyttöönotto (2.0.1)

Ensimmäinen virallinen Windows x64 -julkaisu tehdään GitHub Actionsissa, minkä jälkeen sovellus tarkistaa seuraavat allekirjoitetut päivitykset GitHub Releasesista. Asennusohjelma ei asenna kehitystyökaluja eikä muuta vanhaa 1.6.3-kansiota.

## Omistajan kertaluonteinen allekirjoitusasetusten luonti

Tauri:n allekirjoitusta ei voi poistaa käytöstä päivityksissä. Allekirjoitusavainta **ei saa tallentaa repositorioon, lähettää chatissa eikä julkaista**. Älä vaihda avainta julkaisun jälkeen: vanhat asennukset luottavat samaan avaimeen.

### Vaihtoehto A: skripti

Windows PowerShellissä asenna tarvittaessa GitHub CLI:

    winget install --id GitHub.cli -e

Käynnistä uusi PowerShell. Node.js:n npx ja gh tarvitaan, mutta Rustia ei tarvita avaimen luontiin. Siirry puretun GitHub-lähdekoodin desktop-kansioon ja aja:

    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-signing.ps1

Skripti kirjautuu tarvittaessa GitHubiin, luo avainparin paikalliseen käyttäjäkansioon, lisää yksityisen avaimen salaisuutena ja julkisen avaimen muuttujana ja käynnistää koonnin. Avainparia tai olemassa olevia allekirjoitusasetuksia ei ylikirjoiteta. Säilytä paikallinen yksityinen avain turvallisena varmuuskopiona.

### Vaihtoehto B: käsin

Luo avain omassa PowerShellissä:

    npx --yes @tauri-apps/cli@2 signer generate --ci -w "$env:USERPROFILE/.tauri/tyopaikkatutka.key"

GitHub → Settings → Secrets and variables → Actions:
- Secrets: TAURI_SIGNING_PRIVATE_KEY = yksityisen .key-tiedoston koko sisältö.
- Variables: TAURI_UPDATER_PUBLIC_KEY = julkisen .key.pub-tiedoston koko sisältö.
- Jos käytit avaimen salasanaa, lisää Secrets: TAURI_SIGNING_PRIVATE_KEY_PASSWORD.

Jos avain oli aiemmin luotu, käytä samaa avainparia. Älä kopioi yksityistä avainta mihinkään muualle.

## Julkaiseminen

Actions → Tyopaikkatutka Windows release → Run workflow (main). Kun allekirjoitus on määritetty ja kaikki testit sekä Windows-koonti onnistuvat, Releaseen ilmestyy:
- Tyopaikkatutka-VERSIO-x64-setup.exe
- allekirjoitus .exe.sig
- latest.json (päivitysmanifesti).

https://github.com/Walleyfire/Tyopaikkatutka/releases/latest

Jos allekirjoitus puuttuu, Actions tuottaa vain testiasentajan työn artefaktiksi. Testiasentajassa ei ole sisäistä allekirjoitettua päivitysyhteyttä; sitä ei julkaista Releasesiin. Allekirjoitettu julkaisu tulee asentaa kerran testiversion päälle samalla sovellustunnisteella, jotta jatkopäivitykset toimivat.

## Myöhemmät versiot

Nosta versionumeroa package.jsonissa, package-lock.jsonissa, src-tauri/tauri.conf.jsonissa sekä Cargo.toml-tiedostoissa ja päivitä Cargo.lock-tiedostot. Tee muutoslukumerkintä. Päähaaran desktop-muutos laukaisee uuden koonnin. Julkaisu ei korvaa olemassa olevaa tagia. Sama avainpari säilyy.

## Käyttäjän päivitys

Päivitykset-välilehti tarkistaa saatavuuden myös käynnistyksessä. Asenna päivitys omalla painikkeella. Tauri tarkastaa allekirjoituksen; asennus käynnistää sovelluksen uudelleen. Päivitys ei muuta appin tietokansiota (sama sovellustunniste). Tallentamaton asetustieto tai käynnissä oleva haku estää asennuksen.

Päivitysallekirjoitus ei ole Windows Authenticode -koodin allekirjoitussertifikaatti; Windows voi silti näyttää SmartScreen-varoituksen.
