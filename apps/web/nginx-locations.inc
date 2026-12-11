# Everything a NetStock server block serves: the PWA, the /api proxy and the security headers.
# Included by nginx.conf (port 80) and by deploy/local/https.conf (port 443, local install).
root /usr/share/nginx/html;

client_max_body_size 10m;
server_tokens off;

# Security headers for the PWA (the API sets its own with helmet).
include /etc/nginx/conf.d/security-headers.inc;

gzip on;
gzip_types text/css application/javascript application/json image/svg+xml application/wasm;

location /api/ {
  proxy_pass http://api:3000;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $forwarded_proto;
}

# Hashed build assets can be cached forever.
location /assets/ {
  include /etc/nginx/conf.d/security-headers.inc;
  add_header Cache-Control "public, max-age=31536000, immutable";
  try_files $uri =404;
}

# The service worker and manifest must always be revalidated so updates reach the phones.
location ~* ^/(sw\.js|workbox-.*\.js|manifest\.webmanifest|registerSW\.js)$ {
  include /etc/nginx/conf.d/security-headers.inc;
  add_header Cache-Control "no-cache";
  try_files $uri =404;
}

# SPA fallback
location / {
  try_files $uri /index.html;
}
