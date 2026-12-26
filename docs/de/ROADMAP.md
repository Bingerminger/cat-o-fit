# Roadmap

Die geplante Entwicklung von Cat-O-Fit, grob nach Priorität. Was schon erledigt ist, steht im
[CHANGELOG](../../CHANGELOG.md) (Englisch). Vorschläge und Hilfe sind willkommen – siehe
[CONTRIBUTING](../../CONTRIBUTING.md). English: [Roadmap](../ROADMAP.md).

**Stand:** 26. Dezember 2026, v4.3.0.

**Wo du sie verfolgst:** Jedes Release hat einen [Meilenstein](https://github.com/Bingerminger/cat-o-fit/milestones)
mit einem Sammel-Issue, und das [Board](https://github.com/users/Bingerminger/projects/2) zeigt, was
angenommen, geplant, in Arbeit und ausgeliefert ist. Ideen gehören in
[Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas), dort
können alle mit 👍 abstimmen; Fehler in ein [Issue](https://github.com/Bingerminger/cat-o-fit/issues/new/choose).

## Erledigt: v4.3.0 – Übungen neu gezeigt

Alle 120 Bewegungen neu beschrieben und an einem echten Skelett gelöst, eine Figur und eine Bühne vom
kleinsten Bild bis zur ganzen Einheit, der Blick von allen Seiten – und Aktualisierungen, die von selbst
ankommen, ohne dass eine ältere App auf einem anderen Gerät etwas zurückdreht. Sammel-Issue:
[#14](https://github.com/Bingerminger/cat-o-fit/issues/14). Details im [CHANGELOG](../../CHANGELOG.md).

## Erledigt: v4.2.0 – Kraft, Bewegung und Verlässlichkeit

Krafttraining in der Tiefe (geschätztes 1RM, Bestleistungen, Scheibenrechner, Pausentimer,
Einsteigerprogramme, eigene Übungen und Workouts), Mitmachen auf einer 3D-Bühne mit einer Figur deiner
Wahl, eine Bibliothek mit 120 Übungen, Pläne, die ihren Umfang anpassen und eine Saison mit mehreren
Rennen tragen, eine Leistungsdiagnostik, Wetter je Einheit – und eine große Runde Korrekturen für
Abgleich, Start ohne Netz, Pläne, Importe und Gesundheitswerte. Sammel-Issue:
[#6](https://github.com/Bingerminger/cat-o-fit/issues/6). Details im [CHANGELOG](../../CHANGELOG.md).

## Erledigt: v4.1.0 – Deine Einheiten

Meilen und min/mi, Pfund, Fuß und Zoll, °F, der erste Tag der Woche und Laborwerte in konventionellen
Einheiten wie mg/dL – je Person wählbar, mit der Region des Browsers als Vorgabe; gespeichert wird
weiter metrisch. Details im [CHANGELOG](../../CHANGELOG.md).

## Erledigt: v4.0.0 – Cat-O-Fit spricht deine Sprache

Das erste öffentliche Release: sieben Sprachen mit einer Sprache je Person, Servertexte und
eingesprochene Ansagen in jeder Sprache, Englisch für Entwicklerinnen und Entwickler, die Lizenz
AGPL-3.0-or-later, eine öffentliche Demo, der Import aus Strong, Hevy und FitNotes sowie Vorlagen für
Unraid und CasaOS. Details im [CHANGELOG](../../CHANGELOG.md).

## In Arbeit: v4.4.0 – Kalender und Strecken

Sammel-Issue: [#15](https://github.com/Bingerminger/cat-o-fit/issues/15).

- **Einzelne Termine im Laufplan** – Spiele und Trainings mit Datum und Uhrzeit eintragen, neben den
  wöchentlichen festen Terminen; der Plan richtet sich danach, auch wenn ein Termin verlegt wird oder
  ausfällt.
- **Abonnierte Kalender hinter einer Anmeldung** – Kalender-Links von Cat-O-Fit mit persönlichem
  Schlüssel funktionieren auch dort, wo eine Anmeldung vor der App sitzt.
- **GPX-Export** der Strecke, die die App zu einer Aktivität gespeichert hat, mit Höhe und geschätzten
  Zeiten. (Ein vollständiges JSON-Backup, den CSV-Export und einen Lesezugang für eigene Werkzeuge wie
  einen KI-Assistenten gibt es schon.) FIT und die volle Aufzeichnung mit Puls und Pace können folgen.
- **Laufpläne** – lange Pläne (ab 30 Wochen) behalten Kraft und volle Tempoeinheiten, bis der Umfang
  wirklich sinkt, und der Plan sagt, wenn weniger Läufe oder Krafteinheiten in die Woche passen, als du
  gewählt hast.

## Nach v4.4

### v4.5 – Offene Verbindungen

- Zyklusdaten aus Apple Health.
- Web Push für installierte PWAs (iOS 16.4+) als optionale Ergänzung zu den `.ics`-Erinnerungen.
- Eine echte Nährwert-Datenbank neben den kuratierten Werten und Open Food Facts.
- Laborkatalog mit LOINC-Codes, sorgfältig je Einheit zugeordnet; neue Werte wie Glukose und Cholesterin.

### Auf Nachfrage

- Vereinskalender (`.ics`) als Datei mit Vorschau oder als Abo-Adresse – sobald sie jemand nutzen möchte.
  Schreib in [Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas),
  aus welchem Programm der Kalender deines Vereins kommt.
- Weitere Sprachen (Polnisch, Schwedisch, Dänisch, Tschechisch, Ukrainisch …) und eine
  Übersetzungsplattform, sobald Mitwirkende danach fragen.

## v5.0.0 – Organisationen: echte Authentifizierung und Privatsphäre über 32 Personen hinaus

Das heutige Familien- und Teammodell beruht auf **Vertrauen**. Seit v3.20.0 prüft der Server die PIN,
öffnet eine Sitzung und schützt die privaten Bereiche (Zyklus, Laborwerte, Ergänzungen) und die
Admin-Aktionen. Alle anderen Daten kann jedes Gerät im Netz lesen, eine Admin-Person kann jedes
Mitglied öffnen und verwalten, und die Team- und Familienzahlen werden **im Browser** über alle
Mitglieder zusammengerechnet (`teamstats.js`). Für eine Familie oder ein kleines Team ist das genau
richtig und trägt bewusst **bis zu 32 Personen**. Darüber wird aus „Team & Familie“ eine
**Organisation** – und das Modell kippt. Größere oder offene Gruppen (Vereine mit mehr als 32
Mitgliedern, mehrere Familien, öffentlicher Betrieb) brauchen ein neues Fundament:

- **Echte Authentifizierung** – eine Sitzung für **alle** Bereiche, verpflichtende eigene Konten ohne
  Start mit `0000`, langsame Schlüsselableitung und Schlüssel (Health, Kalender) nur als Hash gespeichert.
- **Grenzen der Privatsphäre** – feine Sichtbarkeit und Rollen statt „die Admin-Person sieht und öffnet
  alles“.
- **Skalierbare Auswertung** – Team- und Familienzahlen auf dem Server oder nach Bedarf, statt jedes
  Mitglied in den Browser zu laden (das heutige `teamstats.js`-Modell wird mit vielen Personen auf
  einem Gerät langsam).
- **Optional:** Einladungen, mehrere oder größere Familien.

**Warum bis dahin genau 32?** Bis zu dieser Grenze kennen sich plausibel alle (Vertrauen ersetzt
strenge Zugriffskontrolle), und die Anmelde-Kacheln und die Auswertung im Browser bleiben auf iPhone
und iPad flüssig. Der Server schafft mehr (im Lasttest belegt) – 32 ist eine bewusste **Produkt- und
Vertrauensgrenze**, keine technische. Sie anzuheben ergibt erst auf dem Fundament von v5.0.0 Sinn;
vorher würde es Sicherheit und Privatsphäre verwässern.
