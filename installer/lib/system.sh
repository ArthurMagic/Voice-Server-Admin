#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – System-Abhängigkeiten
# =============================================================================

install_base_packages() {
  log_step "Paketlisten aktualisieren"
  apt-get update -qq

  log_step "Basis-Pakete installieren"
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    curl wget gnupg2 ca-certificates lsb-release apt-transport-https \
    build-essential git unzip software-properties-common \
    openssl libssl-dev \
    postgresql postgresql-client \
    espeak-ng sox libsox-fmt-mp3 \
    ffmpeg \
    sudo procps net-tools \
    2>/dev/null
  log_info "Basis-Pakete installiert ✓"
}

install_nodejs() {
  if command -v node &>/dev/null; then
    local ver
    ver="$(node --version)"
    log_step "Node.js bereits installiert: ${ver} ✓"
    # Mindestens v20
    local major
    major="$(echo "${ver}" | tr -d 'v' | cut -d. -f1)"
    if (( major >= 20 )); then return 0; fi
    log_warn "Node.js ${ver} zu alt – installiere v22 LTS"
  fi

  log_step "Node.js 22 LTS über NodeSource installieren"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - 2>/dev/null
  DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs 2>/dev/null
  corepack enable
  log_info "Node.js $(node --version) installiert ✓"
}

install_python_deps() {
  log_step "Python 3 und Pip installieren"
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv python3-dev \
    libpq-dev \
    2>/dev/null
  log_info "Python3 $(python3 --version) installiert ✓"
}

install_asterisk_build_deps() {
  log_step "Asterisk Build-Abhängigkeiten installieren"
  # Offizielle Asterisk-Abhängigkeitsliste für Debian 12
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    autoconf automake libtool \
    bison flex \
    libxml2-dev libsqlite3-dev \
    libedit-dev libncurses5-dev \
    libjack-jackd2-dev \
    libjansson-dev \
    libsrtp2-dev \
    libuuid1 uuid-dev \
    libxslt1-dev \
    pkg-config \
    libcap-dev \
    zlib1g-dev \
    libasound2-dev \
    libspandsp-dev \
    libgsm1-dev \
    libopus-dev libopusfile-dev \
    libunbound-dev \
    libnewt-dev \
    libpopt-dev \
    libiksemel-dev \
    libgmime-3.0-dev \
    2>/dev/null || true

  # PJSIP-Abhängigkeiten (für res_pjsip)
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    libpjproject-dev \
    2>/dev/null || {
    log_warn "libpjproject-dev nicht in Repos – wird von Asterisk selbst mitgebaut"
  }

  log_info "Asterisk Build-Abhängigkeiten installiert ✓"
}
