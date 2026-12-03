const baseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const bucket = process.env.INTERVIEW_UPLOAD_BUCKET || "interview-submissions";

function storageUrl(path = "") {
  if (!baseUrl || !serviceKey) {
    throw new Error("Interview screenshot storage is not configured");
  }
  return `${baseUrl}/storage/v1/object${path}`;
}

function headers(extra: Record<string, string> = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  };
}

export async function uploadInterviewImage(
  path: string,
  bytes: Uint8Array,
  contentType: string,
) {
  const response = await fetch(
    storageUrl(`/${bucket}/${path}`),
    {
      method: "POST",
      headers: headers({
        "Content-Type": contentType,
        "x-upsert": "false",
      }),
      body: Buffer.from(bytes),
    },
  );
  if (!response.ok) throw new Error(`Screenshot upload failed (${response.status})`);
}

export async function createInterviewImageLink(path: string) {
  const response = await fetch(storageUrl(`/sign/${bucket}/${path}`), {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!response.ok) throw new Error(`Screenshot link failed (${response.status})`);
  const body = (await response.json()) as { signedURL?: string };
  if (!body.signedURL) throw new Error("Storage did not return a signed screenshot link");
  return body.signedURL.startsWith("http")
    ? body.signedURL
    : `${baseUrl}/storage/v1${body.signedURL}`;
}

export async function deleteInterviewImages(paths: string[]) {
  if (!paths.length || !baseUrl || !serviceKey) return;
  const response = await fetch(storageUrl(`/${bucket}`), {
    method: "DELETE",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!response.ok) console.warn("Could not delete interview screenshot objects");
}

export function interviewStorageConfigured() {
  return Boolean(baseUrl && serviceKey);
}
