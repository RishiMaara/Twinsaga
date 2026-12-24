# Multi-stage build for single-URL Twiggy Genie deployment (Web + Commerce API + MCP /mcp)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/evals/package.json packages/evals/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci --no-audit --no-fund

COPY packages/ packages/
COPY apps/ apps/
COPY data/ data/

RUN npm run build --workspace=@twiggy/shared \
 && npm run build --workspace=@twiggy/api \
 && npm run build --workspace=@twiggy/web \
 && mkdir -p packages/shared/node_modules apps/api/node_modules

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/web/dist ./apps/web/dist
COPY --from=builder /app/data ./data

EXPOSE 3000
CMD ["node", "apps/api/dist/index.js"]
