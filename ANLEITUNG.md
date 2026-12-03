# Tischrunde – So kommt die App aufs iPhone

Die App besteht nur aus Dateien in diesem Ordner. Sie braucht keinen Server mit
Programmen, nur einen kostenlosen Webspace. Den gibt es z. B. bei Netlify oder GitHub Pages.

**Wichtig:** Ein Doppelklick auf `index.html` reicht nicht. Der Browser darf die
Spieldaten dann nicht laden. Die App muss über eine Web-Adresse (https://…) geöffnet werden.

---

## Weg A: Netlify Drop (der einfachste, ca. 5 Minuten)

Am besten am Computer machen.

1. Die ZIP-Datei entpacken. Danach hast du einen Ordner `tischrunde`.
2. Auf **https://app.netlify.com/signup** ein kostenloses Konto anlegen
   (z. B. mit E-Mail). Ohne Konto wird die Seite nach einer Stunde wieder gelöscht.
3. Danach **https://app.netlify.com/drop** öffnen.
4. Den ganzen Ordner `tischrunde` mit der Maus in das Feld ziehen.
5. Kurz warten. Netlify zeigt dir dann eine Adresse wie
   `https://zufalls-name-123.netlify.app`. Das ist deine App.
6. Optional: Unter **Site configuration → Change site name** einen schöneren Namen
   wählen, z. B. `tischrunde-max` → `https://tischrunde-max.netlify.app`.

**Später Spiele ergänzen:** In Netlify deine Seite öffnen → **Deploys** → den
geänderten Ordner wieder in das Feld „Drag and drop“ ziehen.

---

## Weg B: GitHub Pages (auch kostenlos, etwas mehr Klicks)

1. Auf **https://github.com/signup** ein kostenloses Konto anlegen.
2. Oben rechts auf **+** → **New repository** klicken.
   - Name: `tischrunde`
   - **Public** auswählen
   - **Create repository** klicken.
3. Auf der neuen Seite auf den Link **uploading an existing file** klicken.
4. **Alle Dateien und den Ordner `icons`** aus dem entpackten Ordner ins Fenster ziehen.
   Gemeint ist der Inhalt des Ordners, nicht der Ordner selbst.
   `index.html` muss also ganz oben liegen.
5. Unten auf **Commit changes** klicken.
6. Oben auf **Settings** → links auf **Pages**.
7. Unter „Branch“ **main** und **/ (root)** wählen → **Save**.
8. Nach 1–2 Minuten ist die App erreichbar unter
   `https://DEIN-BENUTZERNAME.github.io/tischrunde/`
   (die Adresse steht dann auch auf der Pages-Seite).

**Später Spiele ergänzen:** Im Repository auf `games.json` klicken → Stift-Symbol
(Bearbeiten) → ändern → **Commit changes**.

---

## Auf den Homescreen legen (iPhone)

1. Die Adresse deiner App in **Safari** öffnen (nicht in Chrome oder einer anderen App).
2. Unten auf das **Teilen-Symbol** tippen (Quadrat mit Pfeil nach oben).
3. Nach unten scrollen → **Zum Home-Bildschirm**.
4. Der Name „Tischrunde“ ist schon eingetragen → **Hinzufügen**.

Jetzt liegt das Tischrunde-Icon (ein runder Tisch mit Punkten drumherum) auf deinem Homescreen. Die App startet ohne
Browserleiste wie eine richtige App.

**Offline:** Öffne die App einmal mit Internet. Danach funktioniert sie auch ohne
Netz, z. B. im Keller oder auf dem Festival.

Freunde können die App genauso installieren: einfach die Adresse schicken.

---

## Eigene Spiele ergänzen

Alle Spiele stehen in **`games.json`**, die Fragekarten in **`fragen.json`**.
Beide Dateien kannst du mit jedem Texteditor öffnen. GitHub hat einen eingebauten Editor.

So fügst du ein neues Spiel hinzu:

1. Einen bestehenden Spiel-Block kopieren, also alles von `{` bis zur passenden `}`.
2. Ihn hinter einem anderen Spiel einfügen. Zwischen zwei Spielen steht ein **Komma**.
3. Eine neue `id` vergeben (klein geschrieben, ohne Leerzeichen, z. B. `"mein-spiel"`)
   und die Texte ändern.
4. Ganz oben in `games.json` steht unter `_anleitung`, welche Werte erlaubt sind.

Für den Alkoholfrei-Schalter formuliert die Trinkregeln am besten so:
„trinkt 2 Schlücke“, „verteilt 3 Schlücke“, „trinkt sein Glas aus“.
Die App macht daraus automatisch „kassiert 2 Punkte“ usw.

**Tipp:** Wenn danach gar nichts mehr lädt, fehlt meistens ein Komma oder ein
Anführungszeichen. Kopiere den Inhalt der Datei auf https://jsonlint.com.
Dort steht dann die Zeile mit dem Fehler.

**Damit alle Handys die Änderung sicher bekommen:** In `sw.js` in Zeile 4 die Version
hochzählen, z. B. `tischrunde-v3` → `tischrunde-v4`. Die App lädt neue Daten zwar ohnehin,
sobald Internet da ist, aber so geht es sofort.

---

## Was in welcher Datei steckt

| Datei | Inhalt |
|---|---|
| `index.html` | Grundgerüst der Seite |
| `styles.css` | Design: Farben, Größen, Animationen |
| `app.js` | Funktionen: Suche, Filter, Zufall, Tools, Kartenmodus, Alkoholfrei-Schalter |
| `handy.js` | Spiele direkt am Handy, Kartenstapel und Flaschendreher |
| `games.json` | **Alle Spiele, Kategorien und Materialien** |
| `fragen.json` | Fragekarten, Strafaufgaben, Bomben-Aufgaben und Begriffe |
| `manifest.webmanifest` | Name und Icon für den Homescreen |
| `sw.js` | Sorgt dafür, dass die App offline läuft |
| `icons/` | App-Icons |
