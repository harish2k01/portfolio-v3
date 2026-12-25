# Astro emits architecture-independent static files. Run Node on the builder's CPU.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# npm registry for this build only (homelab CI passes Verdaccio); not kept in the final image.
ARG NPM_CONFIG_REGISTRY=https://registry.npmjs.org/
RUN npm ci
COPY . .
ARG SITE_URL=https://harish2k01.xyz
ENV SITE_URL=$SITE_URL
# The publisher prepares a validated RSS snapshot before the Docker build.
ENV BLOG_MODE=snapshot
RUN npm run validate

# The contact form's mail sender: one small program without dependencies. It is in
# the same image, but the cluster runs it on its own, away from the web server.
FROM --platform=$BUILDPLATFORM golang:1.24-alpine AS contact
WORKDIR /src
COPY contact/ ./
ARG TARGETOS TARGETARCH
RUN go vet ./... && go test ./... \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags='-s -w' -o /contact .

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY rack.conf.template contact.conf.template /etc/nginx/templates/
# The root filesystem is read-only in the cluster, so the filled-in file goes to /tmp.
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    RACK_UPSTREAM=http://olympus-rack.olympus.svc.cluster.local:8081 \
    CONTACT_UPSTREAM=http://portfolio-v3-contact.portfolio.svc.cluster.local:8082
COPY --from=contact /contact /usr/local/bin/contact
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
