# Build this stage on the dedicated executor host as jobway-sandbox:local.
FROM node:24-bookworm-slim AS sandbox
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 gcc g++ default-jdk-headless \
    && rm -rf /var/lib/apt/lists/*
COPY sandbox-job.js /opt/jobway/sandbox-job.js
WORKDIR /work
USER 10001:10001

FROM node:24-bookworm-slim AS service
RUN apt-get update && apt-get install -y --no-install-recommends docker.io \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js sandbox.js ./
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "server.js"]
