#!/bin/bash
# EC2 user data for the Launch Template (Amazon Linux 2023).
# Downloads the built app from your public GitHub repository and runs it.
# Edit the three REPLACE_ME values before pasting it into the console.
set -euxo pipefail
exec > >(tee /var/log/user-data.log) 2>&1

GITHUB_REPO="REPLACE_ME_GITHUB_USER/AWS-Scalable-Web-App"
DB_HOST="REPLACE_ME_RDS_ENDPOINT"
SECRET_ARN="REPLACE_ME_SECRET_ARN"
DB_NAME="appdb"
REGION="us-east-1"

dnf install -y nodejs22 stress-ng

mkdir -p /opt/webapp
curl -fsSL "https://github.com/${GITHUB_REPO}/releases/latest/download/pixel-wall.tar.gz" \
  | tar -xz -C /opt/webapp
curl -fsSL -o /opt/webapp/rds-ca.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
chmod -R a+rX /opt/webapp

cat > /etc/webapp.env <<ENV
NODE_ENV=production
HOSTNAME=0.0.0.0
PORT=80
DB_HOST=${DB_HOST}
DB_NAME=${DB_NAME}
DB_CA=/opt/webapp/rds-ca.pem
SECRET_ARN=${SECRET_ARN}
REGION=${REGION}
ENV

cat > /etc/systemd/system/webapp.service <<'UNIT'
[Unit]
Description=Pixel Wall web application
After=network-online.target
Wants=network-online.target

[Service]
DynamicUser=yes
AmbientCapabilities=CAP_NET_BIND_SERVICE
EnvironmentFile=/etc/webapp.env
WorkingDirectory=/opt/webapp
ExecStart=/usr/bin/node-22 server.js
Restart=always

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now webapp
