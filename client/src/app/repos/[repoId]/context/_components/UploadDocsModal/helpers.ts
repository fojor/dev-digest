/** Read a File as text (FileReader: jsdom's File has no text()). */
export function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsText(file);
  });
}

export type UploadStatus = "uploaded" | "skipped" | "failed";

export interface UploadResult {
  name: string;
  status: UploadStatus;
  /** Already-translated reason for failed / skipped items. */
  reason?: string;
}
