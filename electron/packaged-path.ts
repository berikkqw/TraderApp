/** External interpreters cannot read Electron's virtual ASAR filesystem. */
export function unpackedResourcePath(resourcePath: string): string {
  return resourcePath.replace(/([\\/])app\.asar([\\/])/i, '$1app.asar.unpacked$2');
}
