FROM node:22-alpine AS base
WORKDIR /app

# 1. Install dependencies
COPY package.json ./
COPY server/package.json server/package-lock.json ./server/
COPY client/package.json client/package-lock.json ./client/
RUN npm --prefix server ci && npm --prefix client ci

# 2. Copy source & build
COPY server ./server
COPY client ./client
RUN npm --prefix server run db:generate && npm run build

# 3. Production runtime (API)
FROM node:22-alpine AS runner
WORKDIR /app/server
ENV NODE_ENV=production
COPY --from=base /app/server/package.json /app/server/package-lock.json ./
RUN npm ci --omit=dev
COPY --from=base /app/server/dist ./dist
COPY --from=base /app/server/prisma ./prisma
COPY --from=base /app/server/node_modules/.prisma ./node_modules/.prisma

EXPOSE 4000
CMD ["node", "dist/index.js"]
