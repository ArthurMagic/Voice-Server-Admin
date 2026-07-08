#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – YunoHost / Nginx Reverse-Proxy konfigurieren
# =============================================================================

setup_reverse_proxy() {
  local domain="$1"
  local app_port="$2"

  if command -v yunohost &>/dev/null; then
    log_step "YunoHost erkannt – Nginx-Konfiguration über YunoHost anlegen"
    _setup_yunohost_app "${domain}" "${app_port}"
  else
    log_step "YunoHost nicht gefunden – Standard-Nginx konfigurieren"
    _setup_plain_nginx "${domain}" "${app_port}"
  fi
}

_setup_yunohost_app() {
  local domain="$1"
  local app_port="$2"

  # YunoHost-App-Konfiguration für manuelle Installation
  local conf_dir="/etc/nginx/conf.d"

  # YunoHost nutzt eigene Nginx-Konfigurationsstruktur
  # Wir legen eine Subdomain-Konfiguration an
  local nginx_conf="/etc/nginx/conf.d/${domain}.d/voiceadmin.conf"
  mkdir -p "$(dirname "${nginx_conf}")"

  cat > "${nginx_conf}" << EOF
# VoiceAdmin – generiert durch VoiceAdmin Installer
# YunoHost Reverse-Proxy für VoiceAdmin

location / {
    proxy_pass http://127.0.0.1:${app_port};
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 300;
    proxy_connect_timeout 60;
    proxy_buffering off;

    # WebSocket-Unterstützung
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
}
EOF

  # Nginx neu laden
  if nginx -t 2>/dev/null; then
    systemctl reload nginx
    log_info "YunoHost Nginx-Konfiguration aktiviert ✓"
  else
    log_warn "Nginx-Konfiguration fehlerhaft – bitte manuell prüfen:"
    log_warn "  nginx -t && systemctl reload nginx"
  fi

  log_info "Web-UI verfügbar: https://${domain}/"
}

_setup_plain_nginx() {
  local domain="$1"
  local app_port="$2"

  # Nginx installieren falls nicht vorhanden
  if ! command -v nginx &>/dev/null; then
    log_step "Nginx installieren"
    DEBIAN_FRONTEND=noninteractive apt-get install -y nginx 2>/dev/null
  fi

  local nginx_site="/etc/nginx/sites-available/voiceadmin"
  local nginx_link="/etc/nginx/sites-enabled/voiceadmin"

  # Default-Site deaktivieren
  rm -f /etc/nginx/sites-enabled/default

  cat > "${nginx_site}" << EOF
# =============================================================================
# VoiceAdmin – Nginx Reverse-Proxy
# Generiert durch VoiceAdmin Installer
# =============================================================================

server {
    listen 80;
    listen [::]:80;
    server_name ${domain};

    # Logs
    access_log /var/log/nginx/voiceadmin-access.log;
    error_log  /var/log/nginx/voiceadmin-error.log;

    # Sicherheits-Header
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        proxy_pass http://127.0.0.1:${app_port};
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300;
        proxy_connect_timeout 60;
        proxy_buffering off;

        # WebSocket
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";

        # Gzip
        gzip_proxied any;
    }

    # Health-Check direkt durchlassen
    location /api/healthz {
        proxy_pass http://127.0.0.1:${app_port}/api/healthz;
        proxy_set_header Host \$host;
        access_log off;
    }

    # Statische Assets cachen
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff2?|ttf|eot)$ {
        proxy_pass http://127.0.0.1:${app_port};
        proxy_set_header Host \$host;
        expires 7d;
        add_header Cache-Control "public, immutable";
    }

    # Let's Encrypt
    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }
}
EOF

  ln -sf "${nginx_site}" "${nginx_link}"

  systemctl enable nginx

  if nginx -t 2>/dev/null; then
    systemctl restart nginx
    log_info "Nginx konfiguriert und gestartet ✓"
    log_info "Web-UI erreichbar: http://${domain}/"
  else
    log_warn "Nginx-Konfigurationsfehler – bitte manuell prüfen: nginx -t"
  fi

  # Optional: Let's Encrypt / Certbot
  log_step "Let's Encrypt-Zertifikat einrichten (optional)"
  if command -v certbot &>/dev/null && [[ "${domain}" != "localhost" && "${domain}" != "127.0.0.1" ]]; then
    certbot --nginx -d "${domain}" --non-interactive --agree-tos \
            --email "admin@${domain}" --redirect 2>/dev/null && \
      log_info "SSL-Zertifikat installiert ✓" || \
      log_warn "Certbot fehlgeschlagen – HTTP wird verwendet. Manuell ausführen:"
    log_warn "  certbot --nginx -d ${domain}"
  else
    log_step "Certbot nicht verfügbar oder localhost – HTTPS-Setup übersprungen"
    log_step "Für HTTPS: apt install certbot python3-certbot-nginx && certbot --nginx -d ${domain}"
  fi
}
