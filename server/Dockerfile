FROM nginxinc/nginx-unprivileged:stable-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/gettic/mtg-wizzard" \
      org.opencontainers.image.description="MTG Wizzard, the server" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
COPY --chown=nginx:nginx site/ /usr/share/nginx/html/
RUN sed -i "s/@VERSION@/${VERSION}/" /usr/share/nginx/html/index.html
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
EXPOSE 8080
