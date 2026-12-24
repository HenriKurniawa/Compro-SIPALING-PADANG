FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY database ./database
COPY src ./src

USER node
EXPOSE 4000

# Migrasi aman dijalankan berulang. Data contoh hanya diisi saat DEMO_MODE=true dan database masih kosong.
CMD ["sh", "-c", "node database/migrate.js && if [ \"$DEMO_MODE\" = \"true\" ]; then node database/seed.js; fi && exec node src/server.js"]
