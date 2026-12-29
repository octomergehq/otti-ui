/**
 * The desktop app's files as the pages offer them, and which system a visitor's browser runs on. A file's name here is its
 * download link's (`/download/otti-desktop/<name>`), which leads to that file of the newest release, so nothing changes
 * here with a release.
 */
export const APP_FILES_PATH = "/download/otti-desktop/";
export const appFile = (name: string) => `${APP_FILES_PATH}${name}`;

export type System = "mac" | "windows" | "linux";

/** One computer the pages tell apart: its system, and its chip where the system's files differ by it. `file` is what most
 * people there want, and the link beside it leads to what the others do. Windows has one file, and its limit stands beside
 * the button (look.ts, `appDownload`). */
export type Build = { system: System; chip: "arm" | "x86" | null; label: string; detail: string; file: string; other: { href: string; label: string } | null };
export const BUILDS: readonly Build[] = [
  { system: "mac", chip: "arm", label: "Download for Mac", detail: "Apple silicon", file: "mac-arm64.dmg", other: { href: appFile("mac-x64.dmg"), label: "For a Mac with Intel" } },
  { system: "mac", chip: "x86", label: "Download for Mac", detail: "Intel", file: "mac-x64.dmg", other: { href: appFile("mac-arm64.dmg"), label: "For Apple silicon" } },
  { system: "windows", chip: null, label: "Download for Windows", detail: "Windows 10 or later", file: "setup-x64.exe", other: null },
  { system: "linux", chip: "x86", label: "Download for Linux", detail: ".deb for Debian and Ubuntu", file: "linux-amd64.deb", other: { href: appFile("linux-x86_64.AppImage"), label: "AppImage for Fedora, Arch and others" } },
  { system: "linux", chip: "arm", label: "Download for Linux", detail: ".deb for Debian and Ubuntu, arm64", file: "linux-arm64.deb", other: { href: appFile("linux-arm64.AppImage"), label: "AppImage for Fedora, Arch and others" } },
];

/** Every file people install, by system: a row for each chip, the usual one first. */
export const FILES: Readonly<Record<System, { icon: string; rows: readonly { chip: string; files: readonly { name: string; kind: string }[] }[] }>> = {
  mac: {
    icon: "b-apple",
    rows: [
      { chip: "Apple silicon", files: [{ name: "mac-arm64.dmg", kind: ".dmg" }, { name: "mac-arm64.zip", kind: ".zip" }] },
      { chip: "Intel", files: [{ name: "mac-x64.dmg", kind: ".dmg" }, { name: "mac-x64.zip", kind: ".zip" }] },
    ],
  },
  windows: { icon: "i-grid", rows: [{ chip: "64-bit", files: [{ name: "setup-x64.exe", kind: "Installer" }, { name: "win-x64.zip", kind: ".zip" }] }] },
  linux: {
    icon: "b-linux",
    rows: [
      { chip: "x64", files: [{ name: "linux-amd64.deb", kind: ".deb" }, { name: "linux-x86_64.AppImage", kind: "AppImage" }, { name: "linux-x64.tar.gz", kind: ".tar.gz" }] },
      { chip: "arm64", files: [{ name: "linux-arm64.deb", kind: ".deb" }, { name: "linux-arm64.AppImage", kind: "AppImage" }, { name: "linux-arm64.tar.gz", kind: ".tar.gz" }] },
    ],
  },
};
export const SYSTEMS = Object.keys(FILES) as System[];

/** A file with the system and the chip it is for. */
export type AppFile = { system: System; chip: string; name: string; kind: string };
export const APP_FILES: readonly AppFile[] = SYSTEMS.flatMap((system) => FILES[system].rows.flatMap(({ chip, files }) => files.map((file) => ({ system, chip, ...file }))));

/** The download page's parameter that names the file a visitor chose: the page then says what comes next, and starts it
 * (page.ts). */
export const CHOSEN_FILE = "get";

/** The system a browser's user agent names, where the app runs on it; null for phones, tablets and everything else. An iPad
 * calls itself a Mac: there the pages go by the finger it is used with (styles.css). */
export function systemOf(userAgent: string): System | null {
  if (/Android|iPhone|iPad|iPod|Mobile|CrOS/i.test(userAgent)) return null;
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "mac";
  if (/Windows NT/i.test(userAgent)) return "windows";
  return /Linux|X11/i.test(userAgent) ? "linux" : null;
}
