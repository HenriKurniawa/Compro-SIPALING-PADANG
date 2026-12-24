FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
# Kosong = mode data contoh tanpa backend
ARG VITE_API_URL=
ARG VITE_DEMO_MODE=
ARG VITE_PLAY_STORE_URL=
ARG VITE_APP_STORE_URL=
ARG VITE_CS_WHATSAPP=
ENV VITE_API_URL=${VITE_API_URL} \
    VITE_DEMO_MODE=${VITE_DEMO_MODE} \
    VITE_PLAY_STORE_URL=${VITE_PLAY_STORE_URL} \
    VITE_APP_STORE_URL=${VITE_APP_STORE_URL} \
    VITE_CS_WHATSAPP=${VITE_CS_WHATSAPP}
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  index index.html;\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
