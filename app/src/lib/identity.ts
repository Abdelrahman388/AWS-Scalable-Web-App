// Which server is this? On EC2 the answer comes from instance metadata (IMDSv2).
export type Identity = { instance: string; az: string };

const IMDS = "http://169.254.169.254/latest";

async function metadata(token: string, path: string) {
  const res = await fetch(`${IMDS}/meta-data/${path}`, {
    headers: { "X-aws-ec2-metadata-token": token },
    signal: AbortSignal.timeout(2000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`metadata ${res.status}`);
  return res.text();
}

async function lookup(): Promise<Identity> {
  if (!process.env.DB_HOST) return { instance: "local", az: "your computer" };
  try {
    const res = await fetch(`${IMDS}/api/token`, {
      method: "PUT",
      headers: { "X-aws-ec2-metadata-token-ttl-seconds": "60" },
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    const token = await res.text();
    return {
      instance: await metadata(token, "instance-id"),
      az: await metadata(token, "placement/availability-zone"),
    };
  } catch {
    return { instance: "unknown", az: "unknown" };
  }
}

let cached: Promise<Identity> | undefined;

export const identity = () => (cached ??= lookup());
