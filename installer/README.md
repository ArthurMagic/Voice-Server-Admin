# VoiceAdmin – Installer

Vollautomatischer Installer für **Debian 12 (Bookworm)** und **YunoHost**.

Installiert und konfiguriert:
- Asterisk 22 LTS (kompiliert aus offiziellem Source-Tarball)
- PostgreSQL-Datenbank mit Schema und Seed-Daten
- VoiceAdmin API-Server (Node.js/Express)
- VoiceAdmin Web-UI (React/Vite)
- Python 3-Virtualenv mit OpenAI Whisper (lokal, kein Cloud-API)
- AGI-Skripte für Sprachauthentifizierung und Protokollausführung
- Deutsche Audio-Prompts via espeak-ng
- Nginx Reverse-Proxy oder YunoHost-Integration
- Systemd-Services für alle Komponenten

---

## Schnellstart

```bash
# Als root oder mit sudo
sudo bash installer/install.sh \
  --domain admin.example.de \
  --fritzbox 192.168.1.1 \
  --fritzbox-user asterisk \
  --fritzbox-pass IhrSIPPasswort
```

> Ohne `--domain` wird `localhost` verwendet.  
> Ohne `--fritzbox-pass` muss das Passwort nachträglich in `/etc/asterisk/pjsip.conf` eingetragen werden.

---

## Alle Optionen

| Option | Standard | Beschreibung |
|--------|----------|--------------|
| `--domain DOMAIN` | `localhost` | Hostname für Nginx/YunoHost |
| `--fritzbox HOST` | `192.168.1.1` | IP oder Hostname der FritzBox |
| `--fritzbox-user USER` | `asterisk` | SIP-Benutzername in der FritzBox |
| `--fritzbox-pass PASS` | *(leer)* | SIP-Passwort aus der FritzBox |
| `--db-password PASS` | *(zufällig)* | PostgreSQL-Passwort |
| `--admin-key KEY` | *(zufällig)* | API-Schlüssel für das Web-UI |
| `--whisper-model MODEL` | `medium` | `tiny` / `base` / `small` / `medium` / `large` |
| `--skip-whisper-download` | — | Whisper-Modell nicht vorherunterladen |
| `--install-dir DIR` | `/opt/voiceadmin` | Installationsverzeichnis |
| `--app-port PORT` | `3001` | Port des Node.js-Servers |

---

## Installationsphasen

| Phase | Beschreibung | Dauer (ca.) |
|-------|-------------|-------------|
| 1 | System-Abhängigkeiten (apt, Node.js 22, Python 3) | 2–5 min |
| 2 | PostgreSQL einrichten und Schema anlegen | <1 min |
| 3 | **Asterisk 22 LTS kompilieren** (Download + Build) | **15–40 min** |
| 4 | Asterisk konfigurieren (PJSIP + Dialplan) | <1 min |
| 5 | VoiceAdmin Web-App bauen und installieren | 3–5 min |
| 6 | AGI-Skripte + Whisper STT installieren | 2–3 min + Modell-Download |
| 7 | Deutsche Audio-Prompts generieren (espeak-ng) | <1 min |
| 8 | Systemd-Services anlegen | <1 min |
| 9 | Nginx / YunoHost konfigurieren | <1 min |
| 10 | Datenbank befüllen + Services starten | <1 min |

**Gesamt: ca. 30–60 Minuten** (abhängig von Hardware und Netzwerk)

---

## Whisper-Modellgröße

| Modell | RAM | Geschwindigkeit | Genauigkeit (DE) |
|--------|-----|----------------|-----------------|
| `tiny` | 1 GB | ~10× Echtzeit | Ausreichend |
| `base` | 1 GB | ~7× Echtzeit | Gut |
| `small` | 2 GB | ~4× Echtzeit | Gut |
| `medium` ✓ | 5 GB | ~2× Echtzeit | Sehr gut |
| `large` | 10 GB | ~1× Echtzeit | Exzellent |

**Empfehlung:** `medium` für Produktionssysteme (bestes Verhältnis aus Geschwindigkeit und Genauigkeit für Deutsch).

---

## Nach der Installation

### Systemd-Services

```bash
# Status prüfen
systemctl status voiceadmin
systemctl status asterisk

# Logs
journalctl -u voiceadmin -f
journalctl -u asterisk -f

# Neu starten
systemctl restart voiceadmin
systemctl restart asterisk
```

### Asterisk-Dialplan testen

```bash
# Asterisk-Konsole
asterisk -rvvv

# Dialplan anzeigen
asterisk -rx "dialplan show voiceadmin-entry"

# Alle registrierten SIP-Endpunkte
asterisk -rx "pjsip show endpoints"

# FritzBox-Registrierung prüfen
asterisk -rx "pjsip show registrations"
```

### Konfigurationsdateien

```
/etc/voiceadmin/.env               # Umgebungsvariablen (Passwörter, API-Key)
/etc/asterisk/pjsip.conf           # PJSIP-Konfiguration (FritzBox-Trunk)
/etc/asterisk/extensions.conf      # Dialplan
/var/lib/asterisk/agi-bin/         # AGI-Skripte
/var/lib/asterisk/sounds/voiceadmin/ # Audio-Prompts
/var/log/voiceadmin/               # Anwendungslogs
/var/log/asterisk/                 # Asterisk-Logs
```

---

## FritzBox konfigurieren

In der FritzBox-Oberfläche (http://fritz.box):

1. **Telefonie → Eigene Rufnummern → Neues Gerät einrichten**
2. Art: *Telefoniegerät*
3. Verbindung: *LAN/WLAN (IP-Telefon)*
4. SIP-Benutzername: z.B. `asterisk`
5. SIP-Passwort: *(das Passwort aus `--fritzbox-pass`)*
6. Interne Nummer zuweisen: z.B. `**620`

Asterisk registriert sich dann bei der FritzBox und empfängt Anrufe gemäß Dialplan.

---

## Benutzer und Protokolle anlegen

Öffnen Sie das Web-UI unter `http://ihre-domain/` und:

1. **Benutzer anlegen** (Tab: User Directory)
   - Benutzername: z.B. `admin`
   - Spoken User ID: z.B. `alpha-one` (NATO-Alphabet + Ziffern)
   - Passwort/Passphrase: Wird als Sprache eingegeben
   - Rolle: `admin` / `support` / `user`

2. **Protokolle anlegen** (Tab: Command Protocols)
   - Code: z.B. `X37` (wird als "X-Ray drei sieben" gesprochen)
   - Befehl: z.B. `systemctl restart nginx`
   - Mindestrolle: `admin`
   - Bestätigung: aktiviert für kritische Befehle

---

## Sicherheitshinweise

- Die Web-UI hat **keinen eigenen Login** — schützen Sie sie durch YunoHost-SSO oder setzen Sie `ADMIN_API_KEY` in `/etc/voiceadmin/.env`
- AGI-Skripte laufen als `asterisk`-Systembenutzer — nutzen Sie `sudoers`-Regeln für Root-Befehle
- Passwörter werden mit **scrypt** gehasht (salted KDF)
- Alle Anrufe werden vollständig protokolliert (Anrufer-ID, Transkript, Confidence, ausgeführter Befehl)
- Whisper läuft **lokal** — keine Audiodaten verlassen den Server

---

## Neuinstallation / Update

Das Installer-Skript ist **idempotent**: Bereits installierte Komponenten werden erkannt und übersprungen oder aktualisiert.

```bash
# Nur Konfiguration aktualisieren (ohne Asterisk neu zu bauen)
sudo bash installer/install.sh --domain neue-domain.de

# Vollständige Neuinstallation erzwingen
sudo systemctl stop voiceadmin asterisk
sudo bash installer/install.sh --domain ihre-domain.de
```

---

## Deinstallation

```bash
systemctl stop voiceadmin asterisk
systemctl disable voiceadmin asterisk
rm /etc/systemd/system/voiceadmin.service
rm /etc/systemd/system/asterisk.service
systemctl daemon-reload

# Datenbank löschen (Vorsicht!)
sudo -u postgres psql -c "DROP DATABASE voiceadmin;"
sudo -u postgres psql -c "DROP USER voiceadmin;"

# Dateien entfernen
rm -rf /opt/voiceadmin /etc/voiceadmin /etc/asterisk /var/lib/asterisk
```
