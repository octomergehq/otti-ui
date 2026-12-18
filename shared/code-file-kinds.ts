/**
 * What a file of a checkout is for the code viewer and editor,
 * from its name alone:
 *
 * - `image`: a picture the viewer shows inline (raster formats browsers draw,
 *   and SVG);
 * - `binary`: a known format that is not text (archives, fonts, documents,
 *   audio and video, executables, libraries and object code, databases and
 *   data files, other pictures, WebAssembly, binary lockfiles such as
 *   `bun.lockb`);
 * - `text`: everything else, so source in any language, dotfiles
 *   (`.gitignore`, `.env`) and names without an extension (`Dockerfile`,
 *   `Makefile`, `LICENSE`) open as text.
 *
 * A guess: the code preview checks the content it reads (UTF-8 without binary
 * control bytes) and refuses a binary file a name made look like text then.
 * Dependency-free (the server and the browser bundle import it).
 */
export type CodeFileKind = "text" | "image" | "binary";

/** The content types `/code/raw` answers files with, by extension: images and
 * text formats a browser knows. Anything else is `application/octet-stream`. */
const MIME_BY_EXTENSION = new Map<string, string>([
  [".avif", "image/avif"],
  [".bmp", "image/bmp"],
  [".csv", "text/csv"],
  [".css", "text/css"],
  [".gif", "image/gif"],
  [".htm", "text/html"],
  [".html", "text/html"],
  [".ico", "image/x-icon"],
  [".ini", "text/plain"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript"],
  [".json", "application/json"],
  [".jsx", "text/javascript"],
  [".log", "text/plain"],
  [".md", "text/markdown"],
  [".markdown", "text/markdown"],
  [".mdx", "text/markdown"],
  [".mjs", "text/javascript"],
  [".png", "image/png"],
  [".py", "text/x-python"],
  [".pyw", "text/x-python"],
  [".pyi", "text/x-python"],
  [".sass", "text/x-sass"],
  [".scss", "text/x-scss"],
  [".sh", "text/plain"],
  [".sql", "text/plain"],
  [".svg", "image/svg+xml"],
  [".toml", "application/toml"],
  [".ts", "text/typescript"],
  [".tsx", "text/typescript"],
  [".txt", "text/plain"],
  [".webp", "image/webp"],
  [".xml", "application/xml"],
  [".yaml", "application/yaml"],
  [".yml", "application/yaml"],
  [".zsh", "text/plain"],
]);

/** Extensions of formats that are not text. One that also names a common
 * text format is left out (`.ts` is TypeScript, not an MPEG transport stream;
 * `.mdx` is MDX; `.key`, `.pub`, `.pem` hold keys as text; `.snap` is a Jest
 * snapshot; `.dot`, `.pot`, `.pdb`, `.frm`, `.lib`, `.obj` have text uses
 * too): the content check decides those. */
const BINARY_EXTENSIONS = new Set<string>([
  // Archives and compressed files, packages and disk images.
  ".7z", ".aab", ".aar", ".apk", ".appimage", ".appx", ".ar", ".arj", ".br", ".bz2", ".cab", ".cpio", ".crx", ".deb", ".dmg", ".ear",
  ".egg", ".gem", ".gz", ".ipa", ".iso", ".jar", ".lz", ".lz4", ".lzma", ".msi", ".msix", ".nupkg", ".pkg", ".qcow2", ".rar", ".rpm",
  ".svgz", ".tar", ".tbz", ".tbz2", ".tgz", ".txz", ".vdi", ".vhd", ".vhdx", ".vmdk", ".vsix", ".war", ".whl", ".xpi", ".xz", ".z",
  ".zip", ".zst",
  // Fonts.
  ".eot", ".fon", ".otf", ".pfb", ".pfm", ".ttc", ".ttf", ".woff", ".woff2",
  // Documents.
  ".azw", ".azw3", ".djvu", ".doc", ".docm", ".docx", ".dotx", ".epub", ".mobi", ".numbers", ".odg", ".odp", ".ods", ".odt",
  ".one", ".pages", ".pdf", ".potx", ".pps", ".ppsx", ".ppt", ".pptm", ".pptx", ".vsd", ".vsdx", ".xls", ".xlsb", ".xlsm", ".xlsx",
  ".xps",
  // Audio and video.
  ".3g2", ".3gp", ".aac", ".aif", ".aifc", ".aiff", ".amr", ".ape", ".asf", ".au", ".avi", ".caf", ".f4v", ".flac", ".flv", ".m2ts",
  ".m4a", ".m4b", ".m4p", ".m4v", ".mid", ".midi", ".mka", ".mkv", ".mov", ".mp2", ".mp3", ".mp4", ".mpeg", ".mpg", ".oga", ".ogg",
  ".ogv", ".opus", ".ra", ".rm", ".rmvb", ".snd", ".vob", ".wav", ".weba", ".webm", ".wma", ".wmv",
  // Executables, libraries, object code and compiled bytecode.
  ".a", ".beam", ".bin", ".bundle", ".class", ".dex", ".dll", ".dylib", ".efi", ".elf", ".exe", ".gch", ".ilk", ".jnilib", ".ko",
  ".node", ".o", ".odex", ".pch", ".pyc", ".pyd", ".pyo", ".rlib", ".rmeta", ".so", ".wasm",
  // Databases, data and model files.
  ".accdb", ".arrow", ".avro", ".ckpt", ".db", ".db3", ".dbf", ".feather", ".gguf", ".h5", ".hdf5", ".ibd", ".joblib", ".kdbx",
  ".ldb", ".mat", ".mdb", ".myd", ".myi", ".npy", ".npz", ".onnx", ".orc", ".parquet", ".pickle", ".pkl", ".pt", ".pth", ".rdata",
  ".rds", ".realm", ".safetensors", ".sav", ".sqlite", ".sqlite3", ".tflite",
  // Pictures the viewer doesn't show inline, design files and 3D models.
  ".ai", ".apng", ".blend", ".cr2", ".cur", ".dds", ".dng", ".exr", ".fbx", ".fig", ".glb", ".heic", ".heif", ".icns", ".jfif",
  ".jp2", ".jxl", ".nef", ".psd", ".raw", ".sketch", ".tga", ".tif", ".tiff", ".xcf",
  // Binary lockfiles, key stores and certificates, compiled message catalogs, Flash.
  ".der", ".jks", ".keystore", ".lockb", ".mo", ".p12", ".pfx", ".swf",
]);
/** Names of files that are not text, lowercase. */
const BINARY_NAMES = new Set<string>([".ds_store"]);

/** The name of a path's last segment. */
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
/** A name's extension, lowercase and with its dot: what follows its last dot,
 * none for a name without one or a dotfile without another (`.gitignore`). */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

/** The content type `/code/raw` answers the file at `path` with, or null
 * when it knows none (answered as `application/octet-stream`). */
export function codeFileMimeType(path: string): string | null {
  return MIME_BY_EXTENSION.get(extensionOf(nameOf(path))) ?? null;
}

/** What the file at `path` is for the code viewer and editor (see above). */
export function codeFileKind(path: string): CodeFileKind {
  const name = nameOf(path);
  if (codeFileMimeType(path)?.startsWith("image/")) return "image";
  if (BINARY_NAMES.has(name.toLowerCase()) || BINARY_EXTENSIONS.has(extensionOf(name))) return "binary";
  return "text";
}
