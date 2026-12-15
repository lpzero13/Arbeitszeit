# Arbeitszeitrechner

Minimalistischer, moderner Arbeitszeitrechner mit automatischer Tageserkennung nach bayerischer Z400-Gleitzeitlogik (lokaler Tagesspeicher im Browser mit automatischem Reset am nächsten Tag, mobile-ready).

## Funktionen & Regeln
- **Automatische Tageserkennung (Bayern / Kalender KATM):**
  - **Mo–Do:** `8:15` Std. Sollzeit
  - **Fr:** `7:00` Std. Sollzeit
  - **Faschingsdienstag:** `4:08` Std. Sollzeit, Rahmenende `12:00` Uhr
  - **Freie Tage:** Alle bayerischen Feiertage (inkl. Heilige Drei Könige, Fronleichnam, Mariä Himmelfahrt, Allerheiligen) sowie **Heiligabend**, **Silvester** und Wochenende werden automatisch als dienstfrei erkannt.
- **Rahmenarbeitszeit:** `06:00` – `20:00` Uhr (Start vor `06:00` und Arbeit nach `20:00` werden hart gekappt).
- **Maximale Tagesarbeitszeit:** `10:00` Std. netto, spätestens jedoch `20:00` Uhr.
- **Pausenregelung:** Ab `> 6:00` Std. insgesamt `30 Min` Pflichtpause (auch bei `> 9:00` Std.). Jede manuelle Pause (`Von – Bis`, beliebig viele, auch `< 15 Min`) zählt minutengenau; fehlende Minuten bis `30 Min` werden automatisch ergänzt, längere Pausen verschieben Regelende und Max.-Ende nach hinten.

## Betrieb auf Proxmox (Docker)

Auf deinem Proxmox-Docker-Host (VM oder LXC):

```bash
git clone https://github.com/lpzero13/Arbeitszeit.git
cd Arbeitszeit
docker compose up -d --build
```

Die App ist danach im Heimnetz erreichbar unter:
`http://<PROXMOX-IP>:8080`

### Eigenen Port verwenden (z. B. `8095`)
```bash
PORT=8095 docker compose up -d --build
```

### Update einspielen
```bash
git pull
docker compose up -d --build
```

## Lokal entwickeln & testen
```bash
npm install
npm run dev
npm test
```
