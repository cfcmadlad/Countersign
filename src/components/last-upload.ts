/** The file a visitor just sent, so its page can show it at once instead of downloading it again. */
let last: { runId: string; url: string } | null = null;

export function rememberUpload(runId: string, file: File) {
  if (last) URL.revokeObjectURL(last.url);
  last = { runId, url: URL.createObjectURL(file) };
}
export const fileUrl = (runId: string) => (last?.runId === runId ? last.url : `/api/runs/${runId}/file`);
