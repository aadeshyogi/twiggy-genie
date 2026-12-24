FROM node:24.24.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY prisma prisma/
RUN npm ci && npm run generate
COPY apps apps/
COPY packages packages/
COPY tsconfig.json ./
COPY twiggy_genie_v1/*.json twiggy_genie_v1/
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node","apps/server/main.ts"]
