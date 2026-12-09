# AUR Inbox

A small dashboard for maintainers on the [Arch User Repository](https://aur.archlinux.org). The app opens in a demo workspace. Select **Connect AUR** and enter a maintainer username to load the public package bases they maintain or co-maintain and recent comments. The app does not ask for AUR credentials.

```sh
npm ci
npm run dev
```

The inbox uses [`aur-maintainer-sdk`](https://www.npmjs.com/package/aur-maintainer-sdk) for public package lookups. Comments are still fetched and paced by the app; the SDK’s login and SSH features are not used.

In local Vite development, Node fetches AUR data so the app still works on networks where the AUR is reachable only over IPv6. The deployed Worker fetches directly from the AUR.

Select a package or search the inbox to narrow comments. The inbox checks the first eight package bases initially; use **Scan more packages** or select a specific package to load more. Comment scans load one package at a time and pause if the AUR reports that it is busy or unavailable. The inbox reads the first page of comments (including pinned comments), not the full comment history. Use the comment's external link for the original thread.

**Reply** opens a draft composer. Copy the draft and open the package's AUR comment form to post it under your own AUR session. Your read status and drafts are stored in the current browser.

Built with RedwoodSDK, React, and Cloudflare Workers. `npm run format` formats project files with Prettier; `npm run types` checks TypeScript; `npm run build` builds the app. For deployment, choose a Worker name in `wrangler.jsonc` and run `npm run release`.
