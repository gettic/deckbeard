# The two small libraries for two-step login, exactly the versions in package-lock.json.
FROM node:24-alpine AS parts
WORKDIR /parts
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/gettic/deckbeard" \
      org.opencontainers.image.description="Deckbeard, the server" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV VERSION=${VERSION} NODE_ENV=production
RUN apk add --no-cache nano \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /usr/local/bin/yarn* \
  && printf '#!/bin/sh\nexec node /deckbeard/app/console.js "$@"\n' > /usr/local/bin/deckbeard \
  && chmod 755 /usr/local/bin/deckbeard
COPY app/ /deckbeard/app/
COPY --from=parts /parts/node_modules /deckbeard/app/node_modules
COPY site/ /deckbeard/site/
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:21993/health || exit 1
EXPOSE 21993
# For Unraid's "Use Tailscale": the container has to start as root (Deckbeard itself goes on as
# Unraid's ordinary user), and the command can't have spaces or quotes inside a part.
# unraid/test.sh checks both.
CMD ["node","--no-warnings","/deckbeard/app/main.js"]
