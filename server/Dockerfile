FROM nginx:stable-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/gettic/deckbeard" \
      org.opencontainers.image.description="Deckbeard, the server" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
COPY site/ /usr/share/nginx/html/
RUN sed -i "s/@VERSION@/${VERSION}/g" /usr/share/nginx/html/index.html \
  && sed -i "s/listen  *80;/listen 21993;/" /etc/nginx/conf.d/default.conf \
  && grep -q "listen 21993;" /etc/nginx/conf.d/default.conf \
  && echo "daemon off;" >> /etc/nginx/nginx.conf \
  && nginx -t \
  && apk add --no-cache nano
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:21993/ || exit 1
EXPOSE 21993
# For Unraid's "Use Tailscale": the container has to start as root (the website itself runs as the
# user nginx), and the command can't have spaces or quotes inside a part. unraid/test.sh checks both.
CMD ["nginx"]
