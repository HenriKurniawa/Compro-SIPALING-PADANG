FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN node -e "const fs=require('fs');const p='app.json';const d=JSON.parse(fs.readFileSync(p,'utf8'));d.expo.experiments={...(d.expo.experiments||{}),baseUrl:'/customer'};fs.writeFileSync(p,JSON.stringify(d,null,2));"
# Kosong = mode data contoh tanpa backend
ARG EXPO_PUBLIC_API_URL=
ARG EXPO_PUBLIC_CS_WHATSAPP=
ENV EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL} \
    EXPO_PUBLIC_CS_WHATSAPP=${EXPO_PUBLIC_CS_WHATSAPP}
RUN EXPO_NO_TELEMETRY=1 npx expo export --platform web

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  index index.html;\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
