# Сборка: компилируем TypeScript в dist/
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
RUN npm run build

# Запуск: только собранный код и production-зависимости
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Миграции применяются при старте, курсы читаются при старте
COPY src/db/migrations ./src/db/migrations
COPY config ./config
# Продюсер и пульт демо (их Node.js запускает без сборки):
#   docker compose exec app npm run produce -- --scenario
COPY scripts ./scripts
COPY src/rabbit/topology.ts ./src/rabbit/topology.ts
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
