FROM nginxinc/nginx-unprivileged:stable-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/gettic/deckbeard" \
      org.opencontainers.image.description="Deckbeard, the server" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
COPY site/ /usr/share/nginx/html/
USER root
RUN sed -i "s/@VERSION@/${VERSION}/" /usr/share/nginx/html/index.html \
  # 8095 is ours. 8080 stays too, because installs of version 0.0.1 use it.
  && sed -i "s/listen  *8080;/listen 8095; listen 8080;/" /etc/nginx/conf.d/default.conf \
  && grep -q "listen 8095;" /etc/nginx/conf.d/default.conf
USER 101
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8095/ || exit 1
EXPOSE 8095
