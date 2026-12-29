# The same build as the npm package, in the same folders.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm ci --ignore-scripts && npm ci --ignore-scripts --prefix backend && npm ci --ignore-scripts --prefix frontend
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
# Versions of the model are Git commits. The project folder is mounted, so it
# often belongs to another user than the one in the container. The name is for
# versions saved when the project's own Git settings have none.
RUN apk add --no-cache git \
  && git config --system --add safe.directory '*' \
  && git config --system user.name 'Smart Data Dictionary' \
  && git config --system user.email 'dico@localhost'

# The backend is a bundle with its dependencies inside.
COPY --from=build /app/package.json ./
COPY --from=build /app/bin ./bin
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/frontend/dist ./frontend/dist
RUN ln -s /app/bin/cli.js /usr/local/bin/smart-data-dico && chmod +x /app/bin/cli.js

# The image has no project: mount one here, or set `DATA_DIR` to another mount
# (see docker-compose.yml).
ENV DATA_DIR=/app/data-dictionaries
ENV PORT=3001
ENV PROFILE=team

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:3001/api/status || exit 1

CMD ["node", "bin/cli.js", "--no-open"]
