FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@12.4.2 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile
COPY apps/server apps/server
COPY packages/shared packages/shared
RUN pnpm --filter @riftpilot/server build

FROM node:22-alpine
RUN corepack enable && corepack prepare pnpm@12.4.2 --activate
WORKDIR /app
COPY --from=build /app /app
WORKDIR /app/apps/server
ENV NODE_ENV=production
EXPOSE 8787
CMD ["node", "dist/index.js"]
