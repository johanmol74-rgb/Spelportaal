# Spellenwereld

Een portal voor kleine browserspellen:

- [Oppas in huis](puzzelspel/): ontsnap uit het 3D-doolhof.
- [Bouw je Dierentuin](dierentuin/): bouw een dierentuin en wandel er rond.
- [Bouw je Tank](tank/): open kisten, combineer romp, toren en loop en versla de AI-tank. In het gevecht rijd je met W/S, draai je de romp met A/D en schiet je met een klik of spatie.
- [Stuntrijder](stuntrijder/): race op stuntbanen en bouw ze zelf.

## Stuntrijder

Kies een auto, een baan en een tegenstander (de klok, je spookauto of een computerrijder). Rijden gaat met de pijltjestoetsen of WASD (hier sturen en gas geven), E/Q schakelt bij handschakeling, C wisselt de camera, R start opnieuw en Esc pauzeert. Op een touchscreen werken onzichtbare joysticks: op de linkerhelft schuif je omhoog voor gas en omlaag voor rem, op de rechterhelft naar links of rechts om te sturen. Een gamepad werkt ook.

Het motorgeluid gebruikt zes CC0-loops van [OpenGameArt](https://opengameart.org/content/racing-car-engine-sound-loops), gemixt op toerental. Accelereren klinkt helderder; remmen krijgt een donkerdere filtering.

In de baaneditor (raster van 30 × 30) tik je op de gele pijl om de baan te verlengen; R draait of kiest een andere aansluiting. Start, finish, rechte stukken, bochten, hellingen en kruisingen zijn gratis. Stuntstukken, tunnels, bruggen, decoratie en de exotische auto's koop je met munten die je met racen verdient. Eigen banen deel je als klein `.json`-bestand.

Met de knop **⛶ Volledig scherm** in de portal blijf je ook tijdens de spellen en bij het terugkeren naar de portal in volledig scherm. Spellen openen dan in een frame binnen de portal; een nieuw spel moet daarom ook zo werken en voor een eigen schermknop de portal (`parent.document`) gebruiken. Esc verlaat volledig scherm (dat bepaalt de browser), het spel blijft dan open.

Start lokaal een statische webserver in de hoofdmap, bijvoorbeeld met `py -m http.server 8000`, en open `http://localhost:8000/`. De spellen werken ook op GitHub Pages onder het repository-subpad.

In de 3D-wandelweergave zijn de basisbedieningen gelijk: WASD beweegt, Shift laat je rennen, de muis of pijltjestoetsen kijken rond en Esc of rechtsklik geeft de cursor terug. Op een touchscreen beweeg je links en kijk je rechts. Met twee vingers op het touchpad kijk je rond, knijpen zoomt en I keert de richting om.

In de dierentuin beslaan decoratie en speeltoestellen een vlak dat past bij hun 3D-model. Draai ze tijdens het plaatsen met R, of op een touchscreen met de knop 🔄 Draai.

Voortgang staat in de lokale browseropslag. Een andere host of ander poortnummer heeft aparte opslag: voortgang van een eerdere dierentuinwebsite verschijnt niet automatisch op het adres van deze portal. Gebruik in de dierentuin het opslagmenu om een opgeslagen spel te exporteren en op het nieuwe adres weer te importeren.
