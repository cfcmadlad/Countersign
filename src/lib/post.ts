/** Sends an action to the server. Returns a message for the person if it did not work. */
export async function post(url: string, body?: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, { method: "POST", ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
    const answer: { error?: string } = await response.json();
    return answer.error ?? null;
  } catch {
    return "The server did not answer. Please try again.";
  }
}
