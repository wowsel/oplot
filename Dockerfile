# «Оплот»: the built game behind nginx. Two steps: the build, then a small image that only serves files.
#
#   docker build -t oplot .
#
# Lifecycle scripts of npm packages are off (.npmrc: ignore-scripts=true), here as everywhere.

FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
# The commit the game is built from goes into its code: the record of a battle names it. `.git` is not copied.
ARG OPLOT_COMMIT=unknown
ENV OPLOT_COMMIT=$OPLOT_COMMIT
RUN npm run build

FROM nginx:1.28-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
# The security policy is kept in one file, read by the browser check as well; here it becomes a header.
COPY deploy/csp.txt /tmp/csp.txt
RUN printf 'add_header Content-Security-Policy "%s" always;\n' "$(tr -d '\n' < /tmp/csp.txt)" > /etc/nginx/csp.conf && rm /tmp/csp.txt
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 80
