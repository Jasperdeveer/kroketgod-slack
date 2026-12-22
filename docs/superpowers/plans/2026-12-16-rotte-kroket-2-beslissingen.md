# Rotte Kroket 2: beslissingen en open punten

Live sinds 22 december 2026 (commit 59c3a53 plus de regel van 8.000 tekens). Hieronder staat wat Claude tijdens het bouwen zelf besliste, en welke kleine punten bewust nog openstaan. Elke beslissing heeft erbij wat het kost als hij verkeerd blijkt.

## Beslissingen

1. Er is altijd precies één aangebrande snipper, ook bij zes of meer verdachten. Anders kan iedereen die de openbare code leest weten dat "aangebrand" een leugen is. Kost: één snipper minder informatie.
2. Een handlanger die goed stemt, krijgt zijn stem gewoon uitbetaald en verliest daarnaast 3 punten, zoals de puntentabel van de spec zegt.
3. Snippers worden zo gelijk mogelijk verdeeld: het verschil is hoogstens 1. Het plan stond 2 toe, de spec zegt "zo gelijk mogelijk". Kost niets.
4. Valt de verrader uit en wordt hij toch aangewezen, dan betaalt de handlanger geen 3 punten: zijn deal is vervallen. De spec zegt hier niets over. Kost: hoogstens 3 punten straf die niet gegeven wordt.
5. Het rotte evenement begint uiterlijk donderdag 14:29 en duurt 30 minuten, gerekend vanaf het moment dat het echt gepost is. Kost: een evenement kan later beginnen dan gepland.
6. Een nieuwe deal kan alleen als de aankondiging vóór donderdag 12:00 valt. Anders vervalt hij meteen en kost hij toch bederf. Kost niets.
7. De oude controle `magSaboteren` bleef bestaan, zonder de oude grenzen (maximaal aantal sabotages, één per dag). De keuken bouwt erop.
8. De lijst met effecten die botsen met een duel bevat ook het gouden uur en een gesloten casino. De spec noemde die niet en is aangevuld. Anders zou de melding "een uur lang wint wie verliest" niet kloppen.
9. Een lid zonder deal en een lid met een deal van een ander krijgen dezelfde weigering. Via De Tempel kan een lid zelf een knop sturen en zou het anders kunnen zien dat er een deal ligt.
10. Lukt het niet een alibi te kiezen, dan komt er toch een vrijspraak met een vaste zin zonder feit. Een hint zonder alibi is beter dan geen hint. Komt in de praktijk niet voor.
11. Snippers gaan woensdag om 11:05 open op de klok, ook als de post met de hint te laat is. Kost: hoogstens een paar minuten verschil.
12. De zelfgeschreven teksten van deel 4 (fase op de Home, nog in het vet, geen verdachte, geen ronde, oude ronde) zijn gelezen en goedgekeurd.
13. De aankondiging bij een trekking op woensdag noemt de echte waarde van een stem (2, donderdag 1) en niet 3. Anders liegt de aankondiging. Kost niets.
14. Mislukt de post met een hint, dan worden alle Homes toch ververst (de hint staat op de Home-kaart), maar de post wordt niet herhaald. Kost: een hint die alleen op de Home staat.
15. Een uitgevallen verrader krijgt ook bij een meerderheid zijn eigen inzetten terug, want hij "krijgt en verliest niets". Kost: een paar punten minder in de Vetpot.
16. Het stembord noemt alle drie de waarden (tot en met dinsdag 3, woensdag 2, donderdag 1) in plaats van "vandaag N". Een bord dat niet ververst zou anders liegen.
17. Een openlijke stem geeft één post, ook als iemand dezelfde stem later nog eens openlijk maakt.
18. Stemmen kan vanaf de trekking, ook zonder bordpost, en niet meer vanaf donderdag 15:00, ook niet als de onthulling te laat is.
19. Bij de onthulling wordt eerst vastgelegd en dan geboekt. Valt de bot precies daartussen uit, dan blijft een uitbetaling weg, maar er wordt nooit dubbel betaald.
20. De winst van verrader en handlanger wordt niet verminderd met hun eigen inzet. Kost: hoogstens 1 tot 3 roem.
21. Berekenen (`rkGeklemd`) en boeken (`rkBoek`) zijn twee functies, zodat eerst vastleggen en dan boeken mogelijk is.
22. Kleine punten uit de nalezing van deel 5 en 6 gingen als aparte commit mee in het volgende deel, in plaats van een losse herstelronde.
23. Voor de keuken: de handlanger-uitval wordt gezet in de klok en bij de onthulling. Een deal die wordt ingetrokken vóór zijn aankondiging geeft geen aankondiging, maar is wel verbruikt. Een botsende grote sabotage schuift op. Na donderdag 14:00 vervalt hij zonder teruggave. Na donderdag 15:00 komt er geen aankondiging meer.
24. De geheimhoudingsproef draait ook de handlanger en de deal om (in de ene ronde krijgt lid D de deal, in de andere lid E), en eist dat de Rotte Kroket-kaart op elke Home gelijk is.
25. Een logregel die bij een deal anders was dan zonder deal, telde als echt lek (jij leest het log en speelt mee) en is weggehaald.
26. Voor het vergelijken worden de namen in de tweede ronde niet omgewisseld. Omwisselen zou juist een spoor verbergen dat alleen bij de verrader staat.
27. Uit de eindcontrole is één lek gedicht (een foutregel met de minuut van een keukenactie) plus vijf kleine punten. Twee zeldzame punten wachten (zie hieronder).
28. Dubbele prijzen uit de keuken tellen mee voor de afkoeltijd van de regisseur. Een omgekeerd uur uit de keuken niet: de afkoeltijd daarvan duurt meerdere dagen en zou de regisseur te lang blokkeren. Kost: de regisseur kan dezelfde dag nog een omgekeerd uur doen.
29. De schakelaar die Slack in de tests sneller maakt, staat alleen nog aan in de proef van Rotte Kroket (`KROKET_ROOKTEST_SNEL`). Daar staan de emoji-tips uit. In productie staat de schakelaar nooit aan.

## Kleine punten die nog openstaan

- Er wordt geschud zonder grens, en er is geen controle op minder dan 5 verdachten (de aanroeper controleert dat al).
- `nodig(0)` is 0: zonder verdachten zou ontmaskeren zonder stemmen kunnen. Kan niet voorkomen, want een ronde heeft er altijd minstens 5.
- Een saldo dat geen getal is, geeft stil een gratis stem.
- De willekeurige test controleert -5 en -3 niet apart.
- Een aankondiging kan na de onthulling nog aan de beurt zijn. Hij wordt dan niet meer gepost.
- Sabotages zonder `door` (uit een oude ronde) tellen niet mee. Er liep geen ronde bij de livegang.
- Er is geen test voor een keukenactie op maandag. Het maximum van 2 deals staat op twee plekken.
- De test na beantwoorden of intrekken van een deal controleert alleen "ja".
- Mislukt het openen van het venster, dan telt het toch als geopend.
- Bij persoonlijke pushes telt de ontvanger niet mee in de vergelijking.
- De controle op het postvak in `stand-app-breed` meet mogelijk niets.
- Valt de bot weg precies tijdens de post van een deal, dan blijft die deal voor het gekozen lid onzichtbaar.
- Testhygiëne, en de omvang en looptijd van de proef (ongeveer 10 minuten).
- Het gewone lid van het paar in de vergelijking wordt zelf niet vergeleken.
- Het vergelijkingsspoor is gegroeid naar ongeveer 1.165 regels, en is daardoor moeilijker te lezen.
- In een smalle race, waarin de ronde wisselt tijdens een dealpost, logt de bot niets.
- Een gemiste woensdaghint wordt nooit gepost. Een daarvoor gekochte vervalsing verdwijnt dan stil.
- De tijdsduur van een grote sabotage telt vanaf de klok. Opschuiven kan buiten 09:00 tot 18:00 vallen, maar blijft vóór donderdag 14:00.
- De afkoeling wordt vóór de post in het kanaal geboekt (zoals bij het gesloten casino al gebeurde).
- `rkFoutcode` staat zowel in `index.js` als in `lib/appserver.js`.
- Een gratis stem na middernacht telt voor de nieuwe, lagere waarde zonder melding. Vensters van vóór de deploy slaan de waardecontrole over.

Opgelost en dus niet meer open: de andere weigering bij intrekken door een uitgesloten verrader, de verouderde woordenlijst in `lib/appopenstaand.test.js`, en de logcontrole die alleen naar regels over dit spel keek.
