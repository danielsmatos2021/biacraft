#!/usr/bin/env bash
# Publica (ou atualiza) o BiaCraft num servidor Linux (Ubuntu/Debian), rodando na porta 8787.
#
# No servidor, como root:
#   curl -fsSL https://raw.githubusercontent.com/danielsmatos2021/biacraft/main/scripts/publicar-servidor.sh -o publicar.sh
#   sudo bash publicar.sh
#
# Rodar de novo atualiza: baixa a versão nova do GitHub, monta o jogo e reinicia o serviço.
# Os dados (contas, pagamentos, mundos) ficam em /var/lib/biacraft e o .env em /opt/biacraft/.env:
# nenhum dos dois é apagado ao atualizar.
#
# Opções (variáveis de ambiente):
#   PORTA=8787                  porta do jogo
#   DOMINIO=jogo.exemplo.com    também liga https (Caddy, certificado grátis) nas portas 80/443 → 8787.
#                               O domínio precisa apontar para o IP do servidor antes.
#   PASTA=/opt/biacraft         onde fica o código
#   DADOS=/var/lib/biacraft     onde ficam contas, pagamentos e mundos
#   REPO=https://github.com/danielsmatos2021/biacraft.git
#   RAMO=main
# Exemplo: sudo DOMINIO=jogo.exemplo.com bash publicar.sh
set -euo pipefail

PORTA="${PORTA:-8787}"
PASTA="${PASTA:-/opt/biacraft}"
DADOS="${DADOS:-/var/lib/biacraft}"
REPO="${REPO:-https://github.com/danielsmatos2021/biacraft.git}"
RAMO="${RAMO:-main}"
DOMINIO="${DOMINIO:-}"
USUARIO=biacraft
SERVICO=biacraft

passo() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
aviso() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "Rode como root: sudo bash $0"; exit 1; }
command -v apt-get >/dev/null || { echo "Este script é para Ubuntu/Debian (apt-get)."; exit 1; }

passo "Pacotes básicos"
apt-get update -qq
apt-get install -y -qq git curl ca-certificates >/dev/null

# o servidor usa process.loadEnvFile (Node 20.12+); instala o Node 22 se faltar ou for velho
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 22 ]; then
  passo "Instalando Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "Node $(node -v)"

passo "Usuário do serviço e pastas"
id "$USUARIO" >/dev/null 2>&1 || useradd --system --home "$PASTA" --shell /usr/sbin/nologin "$USUARIO"
mkdir -p "$DADOS"

passo "Código do jogo ($REPO, ramo $RAMO)"
if [ -d "$PASTA/.git" ]; then
  git config --global --add safe.directory "$PASTA"
  git -C "$PASTA" fetch --quiet origin "$RAMO"
  git -C "$PASTA" checkout --quiet "$RAMO"
  git -C "$PASTA" reset --quiet --hard "origin/$RAMO"   # .env, dist e node_modules ficam (estão no .gitignore)
else
  git clone --quiet --branch "$RAMO" "$REPO" "$PASTA"
fi
echo "Versão: $(git -C "$PASTA" log -1 --format='%h %s')"

passo "Montando o jogo"
cd "$PASTA"
npm ci --no-audit --no-fund --loglevel=error
npm run build --silent

passo "Configuração (.env)"
if [ ! -f "$PASTA/.env" ]; then
  cp "$PASTA/.env.example" "$PASTA/.env"
  aviso "Criei $PASTA/.env a partir do exemplo. Preencha ADMIN_EMAIL, Mercado Pago e PUBLIC_URL e rode o script de novo."
fi
# porta e pasta de dados sempre de acordo com o script
grep -q '^PORT=' .env && sed -i "s/^PORT=.*/PORT=$PORTA/" .env || echo "PORT=$PORTA" >> .env
grep -q '^DATA_DIR=' .env && sed -i "s#^DATA_DIR=.*#DATA_DIR=$DADOS#" .env || echo "DATA_DIR=$DADOS" >> .env
if [ -n "$DOMINIO" ] && grep -q '^PUBLIC_URL=$' .env; then sed -i "s#^PUBLIC_URL=\$#PUBLIC_URL=https://$DOMINIO#" .env; fi
chmod 600 .env
chown -R "$USUARIO:$USUARIO" "$PASTA" "$DADOS"

passo "Serviço do sistema ($SERVICO, reinicia sozinho)"
cat > /etc/systemd/system/$SERVICO.service <<EOF
[Unit]
Description=BiaCraft (jogo e multijogador)
After=network-online.target
Wants=network-online.target

[Service]
User=$USUARIO
WorkingDirectory=$PASTA
Environment=NODE_ENV=production
Environment=PORT=$PORTA
Environment=DATA_DIR=$DADOS
ExecStart=$(command -v node) server/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$DADOS $PASTA

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --quiet "$SERVICO"
systemctl restart "$SERVICO"

if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  passo "Firewall (ufw)"
  ufw allow "$PORTA/tcp" >/dev/null
  [ -n "$DOMINIO" ] && ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
fi

if [ -n "$DOMINIO" ]; then
  passo "https com Caddy para $DOMINIO"
  if ! command -v caddy >/dev/null; then
    apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get install -y -qq caddy >/dev/null
  fi
  cat > /etc/caddy/Caddyfile <<EOF
$DOMINIO {
	encode gzip
	reverse_proxy localhost:$PORTA
}
EOF
  systemctl reload caddy || systemctl restart caddy
fi

passo "Conferindo"
for i in $(seq 1 20); do curl -fs "http://localhost:$PORTA/" >/dev/null && break; sleep 1; done
if curl -fs "http://localhost:$PORTA/" >/dev/null; then
  IP=$(curl -fs -4 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
  echo "Pronto! O BiaCraft está rodando."
  echo "  Endereço: http://$IP:$PORTA"
  [ -n "$DOMINIO" ] && echo "  Com https: https://$DOMINIO  (use este nos tablets: instala e joga sem internet)"
  [ -z "$DOMINIO" ] && aviso "Sem https o jogo não instala nos tablets nem roda sem internet. Use DOMINIO=seu.dominio para ligar."
  echo "  Ver o que acontece: journalctl -u $SERVICO -f"
  echo "  Atualizar depois:   sudo bash $0"
else
  aviso "O serviço não respondeu. Veja: journalctl -u $SERVICO -n 50"
  exit 1
fi
