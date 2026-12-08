export const AUR = "https://aur.archlinux.org";
export const BATCH_SIZE = 8;

export type AurPackage = { name: string; version: string; description: string };
export type AurComment = {
  id: string;
  package: string;
  author: string;
  date: string;
  body: string;
};
export type CommentBatch = { comments: AurComment[]; failed: string[] };

export const packageUrl = (name: string) => `${AUR}/pkgbase/${encodeURIComponent(name)}`;
