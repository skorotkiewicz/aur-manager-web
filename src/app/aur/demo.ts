import type { AurComment, AurPackage } from "./model";

export const demoPackages: AurPackage[] = [
  {
    name: "paru",
    version: "2.1.0-1",
    description: "Feature-packed AUR helper written in Rust.",
  },
  {
    name: "btop-git",
    version: "1.4.0.r12-1",
    description: "A resource monitor that shows usage and stats for your system.",
  },
  {
    name: "yay-bin",
    version: "12.4.2-1",
    description: "A pacman wrapper and AUR helper written in Go.",
  },
  {
    name: "visual-studio-code-bin",
    version: "1.99.0-1",
    description: "Visual Studio Code, Microsoft's open-source code editor.",
  },
  {
    name: "spotify",
    version: "1.2.60-1",
    description: "A proprietary music streaming service.",
  },
];

const samples = [
  [
    "pixelmatt",
    "paru",
    "2 hours ago",
    "Thanks for the update! The latest build works great on my setup. Is there a reason debug symbols are enabled by default now?",
  ],
  [
    "luna_dev",
    "btop-git",
    "5 hours ago",
    "Getting a build error with the latest GCC update. It seems to fail when compiling the network module. Happy to share a full build log if it helps.",
  ],
  [
    "kernelpanda",
    "yay-bin",
    "Yesterday",
    "The new version is out upstream. I tested it locally and it builds fine with the existing PKGBUILD after a version and checksum bump.",
  ],
  [
    "archrunner",
    "visual-studio-code-bin",
    "Yesterday",
    "Can confirm the Wayland launch issue is fixed in the latest release. Thanks for keeping this packaged!",
  ],
  [
    "synthwave",
    "spotify",
    "2 days ago",
    "The app opens normally for me after clearing the cached configuration. Leaving this here in case anyone else runs into it.",
  ],
  [
    "nixbyte",
    "paru",
    "3 days ago",
    "Would it make sense to mention the optional shell completions in the package notes?",
  ],
  ["devmara", "btop-git", "4 days ago", "Tested on a fresh install and GPU stats are working here. Thank you!"],
];

export const demoComments: AurComment[] = samples.map(([author, pkg, , body], index) => ({
  id: `demo-${index}`,
  package: pkg,
  author,
  body,
  date: new Date(Date.UTC(2025, 5, 18 - index, 12)).toISOString(),
}));
export const demoTimes = Object.fromEntries(demoComments.map((comment, index) => [comment.id, samples[index][2]]));
export const demoRead = Object.fromEntries(demoComments.slice(4).map((comment) => [comment.id, true]));
