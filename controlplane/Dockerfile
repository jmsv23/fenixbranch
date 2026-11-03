FROM oven/bun:1

WORKDIR /app

# Install workspace dependencies (root + controlplane) using the committed lockfile.
COPY package.json bun.lock ./
COPY controlplane/package.json controlplane/package.json
COPY cli/package.json cli/package.json
RUN bun install --frozen-lockfile

# App source.
COPY controlplane ./controlplane

EXPOSE 4000
CMD ["bun", "run", "controlplane/src/server.ts"]
