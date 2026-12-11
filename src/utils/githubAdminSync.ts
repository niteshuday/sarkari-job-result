export const GITHUB_REPO_OWNER = 'niteshuday';
export const GITHUB_REPO_NAME = 'sarkari-job-result';
export const GITHUB_REPO_BRANCH = 'master';
export const GITHUB_FEED_PATH = 'public/feeds/jobs.json';
export const GITHUB_RAW_FEED_URL = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/${GITHUB_REPO_BRANCH}/${GITHUB_FEED_PATH}`;
export const DAILY_SYNC_WORKFLOW_FILE = 'daily-sync.yml';

export const LOCAL_ADMIN_HASH_KEY = 'bharat_sarkari_admin_hash_v1';
export const SESSION_GITHUB_PAT_KEY = 'bharat_sarkari_gh_pat_session_v1';

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

export async function fetchRemoteJobsSnapshot(
  bustCache = true
): Promise<Record<string, unknown> | null> {
  try {
    const url = bustCache ? `${GITHUB_RAW_FEED_URL}?t=${Date.now()}` : GITHUB_RAW_FEED_URL;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const parsed = (await res.json()) as Record<string, unknown>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchRepoFeedFileViaApi(token: string): Promise<{
  sha: string;
  data: Record<string, unknown>;
}> {
  const url = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${GITHUB_FEED_PATH}?ref=${GITHUB_REPO_BRANCH}&t=${Date.now()}`;
  const res = await fetch(url, {
    headers: githubHeaders(token),
    cache: 'no-store',
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      (errBody as { message?: string }).message ||
        `GitHub API error (${res.status}) reading ${GITHUB_FEED_PATH}.`
    );
  }
  const payload = (await res.json()) as { sha: string; content: string };
  const decoded = base64ToUtf8(payload.content);
  return {
    sha: payload.sha,
    data: JSON.parse(decoded) as Record<string, unknown>,
  };
}

export async function commitRepoFeedFile(
  token: string,
  updater: (current: Record<string, unknown>) => Record<string, unknown>,
  commitMessage: string
): Promise<Record<string, unknown>> {
  const { sha, data } = await fetchRepoFeedFileViaApi(token);
  const updated = updater(data);

  const jobs = Array.isArray(updated.jobs) ? updated.jobs : [];
  const admitCards = Array.isArray(updated.admitCards) ? updated.admitCards : [];
  const results = Array.isArray(updated.results) ? updated.results : [];
  const answerKeys = Array.isArray(updated.answerKeys) ? updated.answerKeys : [];

  const finalSnapshot: Record<string, unknown> = {
    ...updated,
    generatedAt: new Date().toISOString(),
    counts: {
      jobs: jobs.length,
      admitCards: admitCards.length,
      results: results.length,
      answerKeys: answerKeys.length,
    },
  };

  const url = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${GITHUB_FEED_PATH}`;
  const putRes = await fetch(url, {
    method: 'PUT',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage,
      content: utf8ToBase64(JSON.stringify(finalSnapshot, null, 2)),
      sha,
      branch: GITHUB_REPO_BRANCH,
    }),
  });

  if (!putRes.ok) {
    const errBody = await putRes.json().catch(() => ({}));
    throw new Error(
      (errBody as { message?: string }).message ||
        `GitHub API error (${putRes.status}) updating ${GITHUB_FEED_PATH}.`
    );
  }

  return finalSnapshot;
}

export async function triggerGitHubDailySync(token: string): Promise<{
  dispatched: boolean;
  completed: boolean;
  conclusion: string | null;
  runUrl: string;
}> {
  const dispatchTime = Date.now() - 2000;
  const dispatchUrl = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/${DAILY_SYNC_WORKFLOW_FILE}/dispatches`;
  const res = await fetch(dispatchUrl, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: GITHUB_REPO_BRANCH }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      (errBody as { message?: string }).message ||
        `Could not trigger GitHub Actions sync (${res.status}). Ensure token has Actions write permission.`
    );
  }

  const actionsBaseUrl = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/${DAILY_SYNC_WORKFLOW_FILE}`;

  // Poll workflow run briefly so the portal updates automatically when sync finishes quickly
  for (let attempt = 0; attempt < 9; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    try {
      const runsRes = await fetch(
        `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/${DAILY_SYNC_WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=3&t=${Date.now()}`,
        { headers: githubHeaders(token), cache: 'no-store' }
      );
      if (!runsRes.ok) continue;
      const runsJson = (await runsRes.json()) as {
        workflow_runs?: Array<{
          status: string;
          conclusion: string | null;
          html_url: string;
          created_at: string;
        }>;
      };
      const latest = runsJson.workflow_runs?.find(
        (run) => Date.parse(run.created_at) >= dispatchTime
      );
      if (latest && latest.status === 'completed') {
        return {
          dispatched: true,
          completed: true,
          conclusion: latest.conclusion,
          runUrl: latest.html_url || actionsBaseUrl,
        };
      }
    } catch {
      // Keep polling until timeout
    }
  }

  return {
    dispatched: true,
    completed: false,
    conclusion: null,
    runUrl: actionsBaseUrl,
  };
}
