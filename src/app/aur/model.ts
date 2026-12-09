export const AUR = "https://aur.archlinux.org";
export const AUR_USER_AGENT = "AUR-Inbox/1.0";
export const DEV_AUR_HEADER = "x-aur-inbox-dev-origin";
export const DEV_AUR_PATH = "/__aur-inbox-dev";
export const BATCH_SIZE = 8;

export type AurPackage = { name: string; version: string; description: string };
export type PackageRole = "maintainer" | "comaintainers";
export type PackageLookup = { packages: AurPackage[]; unavailableRoles: PackageRole[] };
export type AurComment = {
  id: string;
  package: string;
  author: string;
  date: string;
  body: string;
};
export type CommentBatch = { comments: AurComment[]; failed: string[]; paused?: boolean };

export const packageUrl = (name: string) => `${AUR}/pkgbase/${encodeURIComponent(name)}`;
