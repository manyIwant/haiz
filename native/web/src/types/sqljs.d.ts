declare module "sql.js" {
  const init: (cfg?: { locateFile?: (f: string) => string; wasmBinary?: ArrayBuffer }) => Promise<any>;
  export default init;
}
declare const __APP_VERSION__: string;
/** "afterword" in the separately installed 下文 experimental app, "main" otherwise */
declare const __FLAVOR__: "main" | "afterword" | "refraction";
