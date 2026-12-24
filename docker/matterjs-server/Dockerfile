# Keep in step with the node:*-trixie-slim stages (Debian release, Node.js major): native addons and libraries are taken from there
FROM gcr.io/distroless/nodejs24-debian13:latest@sha256:51e7a46572a894c9c7be64145d557fc3f9ae167d52b86aa9dcf8daea99d06e55 AS runtime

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
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /app

# Dependency install scripts run unprivileged
USER node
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

# What the distroless runtime lacks: ping (ping_node) with its libraries, the
# libraries of the usb addon, and the passwd entry for uid 1000. The packages'
# dpkg status is kept so image scanners and SBOMs see them.
FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS runtime-files

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

COPY --from=runtime /etc/passwd /etc/group /rootfs/etc/

RUN apt-get update \
    && apt-get install -y --no-install-recommends iputils-ping libcap2-bin libudev1 \
    && mkdir -p /rootfs/var/lib/dpkg/status.d \
    && for pkg in iputils-ping libcap2 libidn2-0 libunistring5 libudev1; do \
        dpkg-query -L "$pkg" \
            | grep -E '^/usr/(bin|lib)/|^/usr/share/doc/[^/]+/copyright$' \
            | while read -r path; do \
                [ -d "$path" ] && [ ! -L "$path" ] || cp -a --parents "$path" /rootfs; \
            done; \
        dpkg-query -s "$pkg" > "/rootfs/var/lib/dpkg/status.d/$pkg"; \
    done \
    # Lets ping work when the host's net.ipv4.ping_group_range is closed. Permitted only
    # (+p, ping raises it itself): with +ep the kernel refuses to execute ping under --cap-drop=ALL.
    && setcap cap_net_raw+p /rootfs/usr/bin/ping \
    && echo "node:x:1000:1000::/home/node:/sbin/nologin" >> /rootfs/etc/passwd \
    && echo "node:x:1000:" >> /rootfs/etc/group \
    # Distroless /var/run is a directory, not a link to /run. With this link the host's
    # D-Bus can be mounted at either path.
    && mkdir -p /rootfs/run/dbus /rootfs/var/run \
    && ln -s /run/dbus /rootfs/var/run/dbus \
    && install -d -o 1000 -g 1000 /rootfs/data /rootfs/home/node

FROM runtime

COPY --from=runtime-files /rootfs/ /
# Root-owned, so the server cannot modify its own code
COPY --from=build --chown=0:0 /app /app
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
    CMD ["/nodejs/bin/node", "/app/healthcheck.mjs"]

USER 1000:1000
ENTRYPOINT ["/nodejs/bin/node", "--enable-source-maps", "/app/node_modules/matter-server/dist/esm/MatterServer.js"]
CMD []
