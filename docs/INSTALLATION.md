# VoiceAdmin — Installation Guide

## Prerequisites

| Component | Version | Notes |
|-----------|---------|-------|
| Debian | 12 (Bookworm) | Primary target OS |
| Asterisk | 18+ | Native installation recommended |
| Node.js | 20+ | For the web admin panel |
| Python | 3.10+ | For AGI scripts |
| PostgreSQL | 14+ | Or use Docker Compose |
| FritzBox | Any | Already configured as SIP gateway |
| YunoHost | Latest | Optional — for reverse proxy integration |

---

## Quick Start (Docker)

```bash
# 1. Clone the repository
git clone https://github.com/yourorg/voiceadmin.git
cd voiceadmin

# 2. Configure environment
cp .env.example .env
nano .env   # Set POSTGRES_PASSWORD and SESSION_SECRET

# 3. Start
docker compose up -d

# 4. Access the web UI
# http://your-server:3001   (or via YunoHost reverse proxy)
```

---

## Manual Installation (Debian 12)

### 1. Install Node.js 20+

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
sudo apt-get install -y nodejs
sudo corepack enable
```

### 2. Install PostgreSQL

```bash
sudo apt-get install -y postgresql postgresql-client
sudo systemctl enable postgresql
sudo systemctl start postgresql

# Create database
sudo -u postgres psql <<EOF
CREATE USER voiceadmin WITH PASSWORD 'your_password_here';
CREATE DATABASE voiceadmin OWNER voiceadmin;
EOF
```

### 3. Install Python dependencies for AGI scripts

```bash
sudo apt-get install -y python3 python3-pip python3-venv ffmpeg

# Create a virtual environment for AGI scripts
python3 -m venv /opt/voiceadmin-py
source /opt/voiceadmin-py/bin/activate

# Install dependencies
pip install pyst2 openai-whisper requests

# For GPU acceleration (optional):
# pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

### 4. Deploy the web application

```bash
# Install pnpm
npm install -g pnpm

# Install dependencies
pnpm install --frozen-lockfile

# Configure environment
cp .env.example .env
nano .env

# Push database schema
export DATABASE_URL="postgresql://voiceadmin:your_password@localhost:5432/voiceadmin"
pnpm --filter @workspace/db run push

# Build and start
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/api-server run start
```

### 5. Set up as a systemd service

```bash
sudo nano /etc/systemd/system/voiceadmin.service
```

```ini
[Unit]
Description=VoiceAdmin Web Panel
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/voiceadmin
ExecStart=/usr/bin/node --enable-source-maps ./dist/index.mjs
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=3001
EnvironmentFile=/opt/voiceadmin/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable voiceadmin
sudo systemctl start voiceadmin
```

---

## Asterisk Integration

### 1. Install AGI dependencies

```bash
# Copy AGI scripts to Asterisk AGI directory
sudo cp asterisk/agi-scripts/*.py /var/lib/asterisk/agi-bin/
sudo chmod +x /var/lib/asterisk/agi-bin/*.py
sudo chown asterisk:asterisk /var/lib/asterisk/agi-bin/*.py

# Set Python path in AGI scripts
sudo sed -i 's|#!/usr/bin/env python3|#!/opt/voiceadmin-py/bin/python3|' \
    /var/lib/asterisk/agi-bin/*.py
```

### 2. Configure dialplan

```bash
# Backup existing config
sudo cp /etc/asterisk/extensions.conf /etc/asterisk/extensions.conf.bak

# Add VoiceAdmin context (do NOT overwrite — append)
sudo cat asterisk/extensions.conf >> /etc/asterisk/extensions.conf

# Reload Asterisk dialplan
sudo asterisk -rx "dialplan reload"
```

### 3. Create audio prompts directory

```bash
sudo mkdir -p /var/lib/asterisk/sounds/voiceadmin
```

Generate audio prompts using TTS (e.g. espeak, Google TTS, or ElevenLabs):

```bash
# Example with espeak-ng (German)
sudo apt-get install espeak-ng sox

for phrase in \
    "greeting:Willkommen beim Server-Administrationssystem. Bitte nennen Sie Ihre Benutzerkennung." \
    "please-state-user-id:Bitte nennen Sie Ihre Benutzerkennung." \
    "please-state-passphrase:Bitte nennen Sie Ihre Passphrase." \
    "please-state-protocol:Bitte nennen Sie einen Protokollcode." \
    "auth-success:Authentifizierung erfolgreich." \
    "auth-failed:Authentifizierung fehlgeschlagen. Auf Wiederhören." \
    "invalid-credentials:Ungültige Anmeldedaten. Bitte versuchen Sie es erneut." \
    "max-retries:Maximale Versuche erreicht. Auf Wiederhören." \
    "protocol-recognized:Protokoll erkannt." \
    "protocol-not-found:Protokoll nicht gefunden." \
    "protocol-not-recognized:Ich habe Sie nicht verstanden. Bitte versuchen Sie es erneut." \
    "access-denied:Zugriff verweigert. Unzureichende Berechtigungen." \
    "please-confirm:Bitte bestätigen Sie mit Ja oder Nein." \
    "executing:Protokoll wird ausgeführt." \
    "execution-success:Protokoll erfolgreich ausgeführt. Auf Wiederhören." \
    "execution-failed:Ausführung fehlgeschlagen. Auf Wiederhören." \
    "cancelled:Abgebrochen. Auf Wiederhören." \
    "not-understood:Ich habe Sie nicht verstanden. Bitte wiederholen." \
    "goodbye:Auf Wiederhören."; do
    name="${phrase%%:*}"
    text="${phrase#*:}"
    espeak-ng -v de -s 130 -a 150 "$text" --stdout | \
        sox -t wav - -r 8000 -c 1 -e signed-integer \
        /var/lib/asterisk/sounds/voiceadmin/${name}.wav
done
```

### 4. Create log directory

```bash
sudo mkdir -p /var/log/voiceadmin
sudo chown asterisk:asterisk /var/log/voiceadmin
```

### 5. Test the setup

```bash
# Test from Asterisk CLI
sudo asterisk -rx "channel originate Local/9000@voiceadmin-test application Playback voiceadmin/greeting"
```

---

## YunoHost Integration

### Option A: Reverse Proxy via YunoHost

In the YunoHost admin panel:
1. Go to **Apps → Custom Web App**
2. Set the upstream URL to `http://localhost:3001`
3. Choose your domain/subdomain (e.g. `admin.yourdomain.tld`)
4. Enable **Force HTTPS**

Or add a manual Nginx config:

```nginx
# /etc/nginx/conf.d/voiceadmin.conf
server {
    listen 443 ssl;
    server_name admin.yourdomain.tld;

    ssl_certificate /etc/letsencrypt/live/admin.yourdomain.tld/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/admin.yourdomain.tld/privkey.pem;

    location / {
        proxy_pass http://localhost:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Option B: YunoHost App Package

See `docs/yunohost/` for a full YunoHost app manifest (coming soon).

---

## Whisper Performance Notes

| Model | RAM | Speed (CPU) | Accuracy (DE) |
|-------|-----|-------------|---------------|
| tiny  | 1GB | ~10x RT     | Acceptable    |
| base  | 1GB | ~7x RT      | Good          |
| small | 2GB | ~4x RT      | Good          |
| medium | 5GB | ~2x RT    | Very Good ✓   |
| large | 10GB | ~1x RT    | Excellent ✓   |

Recommended: **medium** for production (best balance of speed and accuracy for German).

Real-time factor: "10x RT" means 10 seconds of audio processes in ~1 second.

---

## Security Considerations

- The web admin panel has **no authentication by default** — place it behind YunoHost SSO or a VPN
- AGI scripts run as the `asterisk` system user — review command permissions carefully
- Protocol commands execute with the permissions of the `asterisk` user — use `sudo` rules as needed
- All calls are logged with caller ID, user, and executed commands for audit trail
- Rotate `SESSION_SECRET` and database password regularly
