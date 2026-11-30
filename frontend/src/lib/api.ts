import { parseEvents, parseRun, type Progress, type Run } from "./contracts";
// import { parseRun,  type Run } from "./contracts";
// Browser -> Next.js proxy (/api/team/...) -> FastAPI. No API key in the browser.
async function request(path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(`/api/team/${path}`, { ...init, cache: "no-store" });
  } catch {
    throw new Error("Couldn’t reach the app server. Check your connection.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : null;
    throw new Error(error || "Something went wrong. Please try again.");
  }
  return parseRun(body);
}

// export const createRun = (message: string, parentId: string | null) => request("chat", {
//   method: "POST", headers: { "Content-Type": "application/json" },
//   body: JSON.stringify({ message, parent_id: parentId }),
// });

export const createRun = async (
  message: string,
  parentId: string | null,
  onProgress: (event: Progress) => void,
): Promise<Run> => {
  const response = await fetch("/api/team/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, parent_id: parentId }),
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Something went wrong. Please try again.");
  }
  if (!response.body) throw new Error("The server did not return a stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });

    const { events, rest } = parseEvents(buffer);
    buffer = rest;

    for (const event of events) {
      if (event.type === "done") return parseRun(event.run);
      if (event.type === "error") {
        throw new Error(typeof event.error === "string" ? event.error : "The run failed.");
      }
      if (event.type === "agent" || event.type === "tool") {
        onProgress(event as Progress);
      }
    }

    if (done) break;
  }

  throw new Error("The stream ended before the run completed.");
};

export const getRun = (id: string) => request(`runs/${encodeURIComponent(id)}`);

export const downloadUrl = (id: string) => `/api/team/runs/${encodeURIComponent(id)}/download`;
