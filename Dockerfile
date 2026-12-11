FROM oven/bun:1.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4
WORKDIR /app
COPY --from=build /app /app
ENV DATA_DIR=/data PORT=3000
VOLUME /data
EXPOSE 3000
CMD ["bun", "server/src/index.ts"]
