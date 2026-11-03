/** Avoid large-GLB failures in Chromium's streamed Response.blob() path. */
export async function readAssetBlob(response: Response) {
  const bytes = await response.arrayBuffer();
  return new Blob([bytes], {
    type: response.headers.get('Content-Type') || 'application/octet-stream',
  });
}
