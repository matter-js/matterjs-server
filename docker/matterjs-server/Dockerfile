# Replaced by `--build-context npm-packages=<dir>` with the release tarballs; empty by default
FROM scratch AS npm-packages

FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS build

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# Toolchain and headers for the native BLE/udev addons
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        python3 \
        make \
        gcc \
        g++ \
        libbluetooth-dev \
        libudev-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Version of matter-server to install from npm when no npm-packages build context is given
ARG MATTERJS_SERVER_VERSION

RUN --mount=type=bind,from=npm-packages,target=/npm-packages \
    set -x \
    && if compgen -G "/npm-packages/*.tgz" >/dev/null; then \
        npm install --foreground-scripts /npm-packages/*.tgz; \
    else \
        npm install --foreground-scripts "matter-server@${MATTERJS_SERVER_VERSION}"; \
    fi \
    && test -f node_modules/matter-server/dist/esm/MatterServer.js \
    # Remove CJS builds from Matter packages (we use ESM only)
    && find ./node_modules -type d -name "cjs" \
        -path "*/@matter/*" -prune -exec rm -rf {} + \
    && find ./node_modules -type d -name "cjs" \
        -path "*/@project-chip/*" -prune -exec rm -rf {} + \
    # Remove TypeScript sources and declarations (.js.map stays for --enable-source-maps)
    && find ./node_modules -type f \( -name "*.ts" -o -name "*.mts" -o -name "*.cts" -o -name "*.d.ts.map" \) -delete \
    # Remove development/documentation files
    && find ./node_modules -type d -name ".github" -prune -exec rm -rf {} + \
    && find ./node_modules -type d -name ".vscode" -prune -exec rm -rf {} + \
    && find ./node_modules -type d -name "docs" -prune -exec rm -rf {} + \
    && find ./node_modules -type f -name "*.md" -delete \
    && find ./node_modules -type f -name "LICENSE*" -delete \
    && find ./node_modules -type f -name "CHANGELOG*" -delete

FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# iputils-ping: used by the ping_node command
RUN apt-get update \
    && apt-get install -y --no-install-recommends iputils-ping \
    && rm -rf /var/lib/apt/lists/* \
    && npm uninstall -g corepack \
    && npm cache clean --force \
    && rm -rf /tmp/* /var/tmp/* /root/.npm /root/.cache \
    && install -d -o 1000 -g 1000 /data

COPY --from=build /app /app
COPY --chmod=0644 healthcheck.mjs /app/healthcheck.mjs

# Environment variables with defaults (all CLI options can be set via env vars)
# See docs/docker.md for full list of available environment variables
ENV LOG_LEVEL=info
ENV STORAGE_PATH=/data
ENV MATTER_LOG_FORMAT=ansi

VOLUME ["/data"]

# WebSocket API port
EXPOSE 5580

# Healthcheck script honours LISTEN_ADDRESS / PORT so it still works when the
# server is bound to a non-localhost address. See script for limitations.
HEALTHCHECK --interval=60s --timeout=10s --start-period=900s --start-interval=5s --retries=6 \
    CMD ["node", "/app/healthcheck.mjs"]

USER 1000:1000
ENTRYPOINT ["node", "--enable-source-maps", "/app/node_modules/matter-server/dist/esm/MatterServer.js"]
CMD []
