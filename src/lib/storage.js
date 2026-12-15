export async function uploadEstimateImage(file, _uid, estimateId) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("estimateId", estimateId);

  const response = await fetch("/api/upload-image", {
    method: "POST",
    body: formData,
    credentials: "same-origin",
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "The image could not be uploaded.");
  }

  return result;
}

export async function deleteEstimateImage(storagePath) {
  if (!storagePath) return;
  const response = await fetch("/api/delete-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ storagePath }),
    credentials: "same-origin",
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "The image could not be deleted.");
  }
}

// For a page that is being closed: the browser sends this after it is gone.
export function discardEstimateImage(storagePath) {
  navigator.sendBeacon("/api/delete-image", JSON.stringify({ storagePath }));
}
