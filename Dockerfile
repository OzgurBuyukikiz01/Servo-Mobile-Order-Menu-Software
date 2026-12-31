# Servo sunucusu: PocketBase, kancalar ve derlenmiş web arayüzü tek adreste.
FROM node:22.24.0-bookworm-slim AS yapi
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY pb ./pb
COPY web ./web
# sürüm ve sha256 pb/download.mjs içinde sabittir
RUN npm run build && node pb/download.mjs && rm -rf pb/indirme pb/tests web/node_modules && npm prune --omit=dev

FROM node:22.24.0-bookworm-slim
WORKDIR /app
COPY --from=yapi /app/package.json ./
COPY --from=yapi /app/node_modules ./node_modules
COPY --from=yapi /app/pb ./pb
COPY --from=yapi /app/web/dist ./web/dist
# QR sayfasının metinleri
COPY --from=yapi /app/web/src/locales ./web/src/locales
COPY LICENSE UCUNCU-TARAF.md ./
# ayarlar compose'tan gelir; boş .env ve kapalı npm duyurusu komut çıktısındaki yanıltıcı iletileri önler
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
RUN touch .env && mkdir -p pb/pb_data cikti && chown -R node:node pb cikti
USER node
EXPOSE 8090
# yönetici her açılışta .env'dekiyle eşitlenir; eksik ya da kısa parolada açılmaz
CMD ["sh", "-c", "node pb/superuser.mjs && exec node pb/serve.mjs --http=0.0.0.0:8090"]
