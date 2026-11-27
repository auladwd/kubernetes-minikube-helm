# Stage 1: Install production dependencies
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

# Stage 2: Minimal non-root runtime image
FROM node:20-alpine AS runtime
WORKDIR /app

RUN addgroup -S -g 1001 appgroup && adduser -S -u 1001 -G appgroup appuser

COPY --from=deps /app/node_modules ./node_modules
COPY server.js package.json ./

USER 1001
EXPOSE 3000

CMD ["node", "server.js"]
