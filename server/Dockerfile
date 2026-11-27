# The receiver of battle replays: one file of Node, nothing installed.
#
#   docker build -t oplot-replays server
#
# It runs as uid 0 of its container on purpose: with rootless docker that is the machine's own user,
# so the files in the bind mount belong to that user and can be read without docker. Everything else
# is taken away in docker-compose.yml: no capabilities, a read-only root, no new privileges.
FROM node:24-alpine
WORKDIR /app
COPY replays.mjs ./
ENV REPLAYS_DIR=/data REPLAYS_PORT=8080
EXPOSE 8080
CMD ["node", "replays.mjs"]
