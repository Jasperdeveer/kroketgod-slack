# De Tempel 3 — ontwerp (nachtbouw 14/15 december 2026)

Jasper vroeg om een grote stap naar een app die als een echte iPhone-app voelt, met zijn antwoorden uit de vragenronde
van 14 december als richting. Hij slaapt tijdens de bouw; elke keuze die hij niet zelf maakte staat als *besluit* in
het logboek (`.superpowers/tempel-3/voortgang.md`, niet in git) en hieronder als **mijn keuze**.

## Waarom

De Tempel 2.0 werkt, maar voelt op drie plekken als een website: de tabbalk zit tegen de onderrand (op Jaspers iPhone
vallen de iconen in de ronde hoeken), elke actie opent een heel scherm, en Spelen en Het Rijk tonen te veel. Wat
Jasper mist bij openen: in één oogopslag zien hoe hij ervoor staat en wat er nog openstaat. Wat hij erbij wil:
fluisteren via de Kroket God, en leukere pushmeldingen die hij per soort aan en uit kan zetten.

## Jaspers antwoorden (bindend)

| Vraag | Antwoord |
|---|---|
| Kern bij openen | "Zien hoe ik ervoor sta" |
| Wat mist | "Wat er nog openstaat" (deadlines, kansen) |
| Te ingewikkeld | Spelen: te veel spellen · Het Rijk: te veel naslag · de actieschermen zelf |
| Zelden gespeelde spellen | "Samenvoegen tot minder spellen" (bouwen, niet alleen voorstellen) |
| Acties | één tik met slimme keuze · klein vel, geen heel scherm · spanning bij de uitslag · uitslag blijft in de tegel |
| Privé | fluisteren via de Kroket God: `/kroketgod fluister @lid tekst`, ook met een knop in Het Rijk · seintje als iets openstaat |
| Afzender fluistering | standaard met naam; anoniem mag, tegen betaling (1 kroketpunt, met daglimiet) |
| Wie ziet anonieme afzender | alleen de eigenaar, in het dashboard; leden nooit |
| Stem van de fluistering | woordelijk, met een zin eromheen; geen AI |
| Rol van de app | gelijkwaardig aan Slack: alles kan op beide, in sync |
| Tabbalk | "maak iets dat de liquid glass manier van Apple benadert, positionering per device correct" |
| Push | "leukere pushmeldingen, allemaal aan/uit te zetten, bv als iemand je eert, etc. wees creatief" |
| Live | pushen en live zetten mag als alle tests en de eindkeuring groen zijn (geheimenscan, backup, 8000-regel, controle na herstart) |

## Doelen, niet-doelen, anti-doelen

- **Doelen:** de zes fases hieronder, elk met een werkende app erna; gelijkwaardigheid Slack ↔ app blijft (pariteit-
  en vangnet-rooktests groen); privacy technisch afgedwongen, niet alleen verborgen in de UI.
- **Niet-doelen:** server-spellogica herschrijven; nieuwe spellen; de wroklaag aanraken (Zwarte Korst, Dubbele Korst,
  vetpapier, Blinde Handdruk blijven, net als de feeders van `boekVerlies`: duel en roof).
- **Anti-doelen (falen ook als het werkt):** een geheim lekt (Verborgen Hand, verrader, sabotage, anonieme
  fluisteraar, andermans stemmen/inzetten); een getypt Slack-commando werkt niet meer; tikken landen naast de knop;
  een melding verklapt op het vergrendelscherm wat privé is; generieke SaaS-uitstraling.

## Vaste regels (gelden voor elke fase)

- CSP blijft `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'`: geen
  inline stijl of script in HTML-strings, elk attribuut door `esc()`; `el.style`/`el.animate` vanuit JS mag.
- Nieuwe animaties alleen binnen `@media (prefers-reduced-motion: no-preference)`.
- Elke wijziging aan de schil: bestand in `SCHIL` van `app/sw.js` en `VERSIE` ophogen.
- Na elke functie: `npm test`, `node scripts/rooktest/app-pariteit.js`, `app-vangnet.js`, `app-stand.js` groen.
- Geen echte namen, Slack-ID's, tokens of e-mailadressen in code, tests of seeds (seedleden UA..UF, Alfa..Foxtrot).
- index.js nooit los starten; alleen via de rooktest-harnas of `scripts/appmodus-proef.js`.
- Commits in het Nederlands, "De Tempel: …", met Co-Authored-By-regel.

## Fases

### F1 — Glazen tabbalk, juiste plek per toestel (klaar: 39c0893)

Gemeten in de simulator (iPhone 18 Pro, iOS 27): een beginscherm-app staat na een verse start 62px omhoog geschoven
en tikken verspringen; `scrollTo(0,0)` herstelt dat. Daarna eindigt de laag 62px boven de onderrand en tekent iOS die
strook. **Mijn keuze:** `--onder` wordt in JS gemeten (veilige zone min strook), de tabbalk zweeft als glazen capsule
met marges (nooit in de hoeken), een glazen druppel schuift naar de gekozen tab, inhoud vervaagt eronder.

### F2 — Fluisteren via de Kroket God

- Slack: `/kroketgod fluister @lid tekst` (ook `fluister anoniem @lid tekst`). App: knop "Fluister" in Het Rijk
  (ACTIES-rij, sleutel `cmd:fluister`), velden: lid, tekst, anoniem ja/nee.
- De ontvanger krijgt woordelijk: "De Kroket God brengt u een gefluister van Alfa: “…”" (anoniem: "van iemand die
  onbekend wil blijven"). Alleen voor de ontvanger zichtbaar in het kanaal (ephemeral), plus een kopie in zijn
  postvak ("Voor uw ogen alleen") en een push zonder de tekst op het vergrendelscherm.
- Anoniem kost 1 kroketpunt (saldo eerst controleren, geen await tussen controle en afschrijven, terugboeken bij
  fout) en heeft een daglimiet. **Mijn keuze:** daglimiet 3 fluisteringen per afzender per dag in totaal, waarvan
  hoogstens 1 anoniem; tekst max 280 tekens; niet aan jezelf; niet aan gasten/buitenstaanders; gebannen leden niet.
- De afzender krijgt een bevestiging (ephemeral) zonder dat iemand anders iets ziet.
- Opslag in een eigen `fluisteringen.json` (niet in archief, kroniek of /api/stats). Alleen de eigenaar ziet in het
  dashboard (Bearer-token) wie anoniem fluisterde; het audit-log krijgt geen tekst.
- Tekst gaat rauw door (niet door `vervangNamen` of de LLM-keten), wel ontsmet voor Slack-mrkdwn (geen @channel,
  geen mention-injectie) en buiten de prompt-injectiecontrole die commando's weigert — het is geen prompt.
- Onderzoek: `.superpowers/tempel-3/onderzoek/prive.md`.

### F3 — Pushmeldingen, elk aan/uit

**Mijn keuze voor de soorten** (stem van de Kroket God, met varianten; geheimen blijven neutraal):
geëerd · beroofd · duel (uitgedaagd/uitslag) · gele kaart · tribunaal · fluistering · troon verloren · ingehaald op
de ranglijst · nieuwe titel · loterijtrekking · zakgeld · weekvijand slaat terug · beurt verloopt (seintje, bv. "nog
1 uur om de weekvijand te raken"). Per soort een schakelaar in Ik → Meldingen (standaard aan, behalve
"ingehaald" uit). Stille uren 22–08 blijven; de dagkap van 3 gaat per soort (max 1–2 per soort per dag) met een
totaal van 8. Vergrendelscherm toont nooit privé-inhoud. Onderzoek: `prive.md` (push-deel).

### F4 — Vandaag: hoe sta ik ervoor + wat staat open

Bovenaan Vandaag: punten, plaats, beweging (sinds gisteren/maandag) en een rij "Wat openstaat" met aftellers:
beurten die verlopen, trekkingen, deadlines (weekvijand ontsnapt vr 14:50, loterij ma 09:02, zakgeld ma 08:00,
Rotte-Kroketstemmen, veiling, duel-uitdagingen die op hem wachten). Server: pure `lib/appopenstaand.js` →
`stand.openstaand[]` (in de whitelist van `lib/appstand.js`), gesorteerd op tijd, met privacyregels (nooit Verborgen
Hand, Stille Missie, sabotage, het doelwit van de verrader, vloek, willekeurige gebeurtenissen; het stembord heet
neutraal "Het stembord"). Onderzoek: `openstaand.md`.

### F5 — Acties als klein vel met slimme keuze en spanning

Een tegel opent een vel van onderen (half hoog), niet een heel scherm; velden met een slimme standaard (laatste
tegenstander/inzet uit `localStorage kg_laatste`, inzet max min(10, helft bezit), alleen voorgevuld); één tik op de
hoofdknop doet het. De uitslag komt met spanning (korte onthulling, reduced-motion veilig) en blijft daarna als
regel in de tegel staan ("Gewonnen, +3"). Exports van actiescherm.js en de verwachtingen van de bestaande tests
blijven. Onderzoek: `acties.md`.

### F6 — Spellen samenvoegen, Het Rijk opruimen

**Mijn keuze:** in Spelen vier groepen in plaats van achttien losse tegels: *Strijd* (duel, roof, troon), *Geluk*
(casino, vetbad/offer, kroket-van-de-dag-gok, loterij), *Samen* (weekvijand, bingo, alliantie) en *Oordeel* (gele
kaart, tribunaal, zondebok, vloek). Elke groep is één kaart met modi. Alle oude Slack-commando's blijven als alias
werken, alle telActie-sleutels blijven, pariteit dekt alle oude `cmd:`/`knop:` sleutels. Het Rijk: naslag achter
één "Naslag"-ingang; bovenaan alleen ranglijst, seizoen, fluisteren. Onderzoek: `spellen.md`, `gebruik.md`.

## Wat aan de bouwer is

Precieze teksten van de Kroket God (in zijn stem, zonder AI), precieze maten en animaties binnen de tokens, de
volgorde van items binnen een groep, en de vorm van tests — mits elke fase de vaste regels en de rooktests haalt.
