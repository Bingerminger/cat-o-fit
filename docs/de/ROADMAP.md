# Roadmap

Die geplante Entwicklung von Cat-O-Fit, grob nach Priorität. Was schon erledigt ist, steht im
[CHANGELOG](../../CHANGELOG.md) (Englisch). Vorschläge und Hilfe sind willkommen – siehe
[CONTRIBUTING](../../CONTRIBUTING.md). English: [Roadmap](../ROADMAP.md).

**Stand:** 27. Dezember 2026, v4.4.0.

**Wo du sie verfolgst:** Jedes Release hat einen [Meilenstein](https://github.com/Bingerminger/cat-o-fit/milestones)
mit einem Sammel-Issue, und das [Board](https://github.com/users/Bingerminger/projects/2) zeigt, was
angenommen, geplant, in Arbeit und ausgeliefert ist. Ideen gehören in
[Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas), dort
können alle mit 👍 abstimmen; Fehler in ein [Issue](https://github.com/Bingerminger/cat-o-fit/issues/new/choose).

## Erledigt: v4.4.0 – Kalender und Strecken

Spiele und Trainings mit Datum und Uhrzeit im Laufplan, der nur die betroffenen Wochen anpasst; ein Plan, der
sagt, was nicht in die Woche passt; lange Pläne, die Kraft und Tempo behalten, bis der Umfang wirklich sinkt;
Kalender-Links, die auch hinter einer Anmeldung funktionieren; und die gespeicherte Strecke einer Aktivität als
GPX-Datei. Sammel-Issue: [#15](https://github.com/Bingerminger/cat-o-fit/issues/15). Details im
[CHANGELOG](../../CHANGELOG.md).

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

## Nach v4.4

### v4.5 – Pläne, Essen und Gesundheitswerte

- Ein kurzer Tempolauf in Wochen ohne Spiel, auch wenn zwei Vereinstrainings keinen ruhigen Tag dafür lassen –
  und Krafttraining an den Tagen des Vereinstrainings (oder an anderen, wenn dir das lieber ist), damit sich die harten Tage nicht aneinanderreihen.
- Zyklusdaten, die automatisch aus Apple Health oder Health Connect ankommen: das aktuelle Format von Health Auto
  Export und eine Periode, die Tag für Tag mitwächst.
- Nährwerte von rund 7.000 Lebensmitteln aus dem Bundeslebensmittelschlüssel (BLS 4.0), offline und auf Deutsch und
  Englisch durchsuchbar, neben den kuratierten Werten und Open Food Facts.
- Neue Laborwerte: HbA1c, Nüchternglukose, Cholesterin (gesamt, LDL und HDL) und Triglyceride.

### Auf Nachfrage

- Vereinskalender (`.ics`) als Datei mit Vorschau oder als Abo-Adresse – sobald sie jemand nutzen möchte.
  Schreib in [Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas),
  aus welchem Programm der Kalender deines Vereins kommt.
- Web Push für installierte PWAs (iOS 16.4+) neben den `.ics`-Erinnerungen. Das geht nur über HTTPS und braucht einen
  Server, der von selbst Nachrichten schickt.
- FIT-Export und die volle Aufzeichnung mit Puls und Pace, neben dem GPX-Export.
- LOINC-Codes für Laborwerte, sobald es Labordateien zu importieren gibt.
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
