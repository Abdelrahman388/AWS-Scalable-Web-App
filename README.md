# Scalable Web Application with ALB and Auto Scaling

**Pixel Wall** is one canvas that everyone paints together. It runs as a highly available web application on AWS, spread across two Availability Zones: CloudFront, WAF, an Application Load Balancer, an EC2 Auto Scaling group in private subnets and RDS MySQL Multi-AZ.

**Live URL:** https://pixels.abdelrahman-sameh.com (up for 2 days at most, until 31 December 2026, due to cost)

## Table of contents

- [Solution overview](#solution-overview)
- [Architecture diagram](#architecture-diagram)
- [Services and design decisions](#services-and-design-decisions)
- [The application](#the-application)
- [Deployment](#deployment)
- [Testing](#testing)
- [Cleanup](#cleanup)
- [Screenshots](#screenshots)
- [Limitations and future improvements](#limitations-and-future-improvements)
- [Repository layout](#repository-layout)
- [License](#license)

## Solution overview

The project runs the wall so that it stays available when a server or a whole Availability Zone fails, and grows when load rises.

- **High availability:** web servers, NAT Gateways and the database span two Availability Zones.
- **Scalability:** an Auto Scaling group runs 2 to 4 instances, and CloudFront caches static files.
- **Security:** web servers and database sit in private subnets, WAF filters requests, and there is no SSH access.
- **Monitoring:** CloudWatch alarms send email through SNS.
- **Visible infrastructure:** the page shows which server and Availability Zone answered, and records database outages.

## Architecture diagram

![Architecture diagram](diagrams/architecture.png)

The editable source is [diagrams/architecture.drawio](diagrams/architecture.drawio) (open it at app.diagrams.net).

**Request path:** browser → CloudFront → WAF + ALB → EC2 (Auto Scaling group) → RDS.

## Services and design decisions

| Service | Role | Why |
|---|---|---|
| VPC | 2 public, 2 app and 2 database subnets | Only the load balancer and NAT Gateways face the internet |
| NAT Gateway (one per AZ) | Outbound access for private instances | Losing one AZ does not cut off the other |
| EC2 Auto Scaling | 2 to 4 instances, target tracking and step scaling | Replaces failed instances and follows load |
| Application Load Balancer | Spreads requests and runs health checks | Accepts traffic only from CloudFront |
| AWS WAF | Managed rule sets and rate limiting | Filters SQL injection, XSS and request floods |
| CloudFront | HTTPS entry point | Caches `/_next/static/*`, passes dynamic pages through |
| Certificate Manager | TLS certificate | HTTPS to CloudFront and the load balancer |
| RDS MySQL Multi-AZ | Message storage | Automatic failover to a standby |
| Secrets Manager | Database password | No password in the code or in this repository |
| Route 53 | DNS alias records and health check | |
| Session Manager | Shell access | No SSH keys, open port 22 or bastion host |
| CloudWatch and SNS | Metrics, alarms, email alerts | |

## The application

Built with Next.js and TypeScript.

- **Paint:** pick one of 16 colours and click a cell on the 64 by 64 wall. Others see it within a few seconds.
- **Servers:** each EC2 instance has a card with its Availability Zone and how many pixels it saved.
- **Colour by server:** recolours the wall to show which instance handled each pixel.
- **Replay:** plays back how the wall was painted.
- **Outages:** database interruptions, such as a failover, are recorded and listed.

| Path | Purpose |
|---|---|
| `/` | The wall |
| `/api/pixels` | Reads changes and paints a pixel |
| `/api/history` | Every pixel painted, for the replay |
| `/_next/static/*` | Scripts and styles, cached by CloudFront |
| `/health` | Load balancer health check; does not touch the database |
| `/db-health` | Database connectivity check |

### Run it on your computer

You need Node.js 22 or newer. Without a database configured, the wall is kept in memory.

```sh
cd app
npm install
npm run dev
```

Then open http://localhost:3000.

## Deployment

### Prerequisites

- An AWS account on which you can create these resources, with a budget alert
- A domain or subdomain whose DNS you control (this project uses `pixels.abdelrahman-sameh.com`)
- This repository on GitHub, set to public: [GitHub Actions](.github/workflows/build.yml) publishes a build that each instance downloads at boot

### Steps

Everything is created in the AWS Management Console in `us-east-1`.

1. Delegate the subdomain to a Route 53 hosted zone.
2. Create the VPC, subnets, gateways, route tables, security groups and network ACLs.
3. Create the RDS database and the EC2 IAM role.
4. Request the certificate, then create the target group and load balancer.
5. Put your GitHub username, database endpoint and secret ARN into a copy of [infra/user-data.sh](infra/user-data.sh), then create the launch template and Auto Scaling group.
6. Set up CloudFront, the load balancer rules, WAF and the DNS records.
7. Set up alarms, email alerts and the dashboard.

Keep your filled-in values out of the repository.

## Testing

| Test | Expected result |
|---|---|
| Refresh the page several times | The instance ID and Availability Zone alternate |
| Request a file under `/_next/static/` twice | The second response has `x-cache: Hit from cloudfront` |
| Request the load balancer directly | The connection times out |
| Send a SQL injection or script string in the URL | WAF returns `403` |
| Put CPU load on the instances | The group scales out, then back in |
| Terminate an instance | A replacement launches and the site stays up |
| Reboot the database with failover | A short database error, then recovery with data intact |

## Cleanup

These resources cost about $4–5 per day, so delete them after testing: CloudFront, WAF, Route 53 records, the Auto Scaling group and load balancer, the database, the NAT Gateways and their Elastic IPs, then the VPC. Remove the subdomain's NS records at your DNS provider **before** deleting the Route 53 hosted zone, so nobody else can take over the subdomain.

## Screenshots

The same wall open in two browser windows. The server list shows the two instances in service, one in each Availability Zone, and two that Auto Scaling has since removed.

![Pixel Wall in two browser windows](screenshots/pixel-wall.png)

## Limitations and future improvements

- The rate limit reads the `X-Forwarded-For` header, which a client can forge. A second rate rule in WAF on CloudFront would close this.
- Anyone can paint. A short cooldown is the only limit, and it is counted separately on each instance.
- The page asks for updates every 3 seconds. WebSockets would be faster.
- The app has no user accounts, and it connects to the database as the admin user.
- Resources are created by hand. CloudFormation or Terraform would make the setup repeatable.
- Instances download the app at boot. A prebuilt image would make scaling faster.
- CloudFront VPC origins would allow the load balancer to be private.

## Repository layout

| Path | Contents |
|---|---|
| [app/](app/) | Next.js application |
| [.github/workflows/](.github/workflows/) | Builds the app and publishes it as a release |
| [infra/](infra/) | Installs and starts the app on each EC2 instance |
| [diagrams/](diagrams/) | Architecture diagram (draw.io and PNG) |
| [screenshots/](screenshots/) | The running application |

## License

© 2026 Abdelrahman Sameh. All rights reserved. This code is published for review only and may not be used, copied or distributed without permission.
