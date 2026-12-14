FROM alpine:3.23
WORKDIR /app
# BuildKit mounts keep source, npm cache and development dependencies out of the image.
RUN --mount=type=bind,target=/source --mount=type=tmpfs,target=/tmp \
    apk add --no-cache nodejs libstdc++ tini && \
    apk add --no-cache --virtual .build g++ npm && \
    mkdir build node_modules && \
    g++ -std=c++17 -O2 -s /source/native/main.cpp -o build/lifeline && \
    cp -R /source/. /tmp/ && cd /tmp && \
    npm ci --cache /tmp/npm-cache --no-audit --no-fund && \
    VITE_HOSTED=true npm run build && \
    cp -R node_modules/ws /app/node_modules/ && \
    cp -R dist server.mjs LICENSE THIRD-PARTY-NOTICES.txt /app/ && \
    cd /app && chmod -R a+rX . && apk del .build
ENV NODE_ENV=production PORT=10000
EXPOSE 10000
USER 10001:10001
ENTRYPOINT ["/sbin/tini","--"]
CMD ["node","--max-old-space-size=128","server.mjs"]
