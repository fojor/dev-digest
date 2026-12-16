/** Headers for the zip download. The file name is derived from a slug, but never trust it blindly. */
export function zipHeaders(fileName: string): Record<string, string> {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  return {
    'content-type': 'application/zip',
    'content-disposition': `attachment; filename="${safe}"`,
  };
}
