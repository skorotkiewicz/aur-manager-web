"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  AUR,
  BATCH_SIZE,
  packageUrl,
  type AurComment,
  type AurPackage,
  type CommentBatch,
  type PackageLookup,
} from "../aur/model";
import { demoComments, demoPackages, demoRead, demoTimes } from "../aur/demo";
import { Icon } from "./icons";
import "./inbox.css";

type View = "inbox" | "packages";
type Workspace = {
  username: string;
  packages: AurPackage[];
  unavailableRoles: PackageLookup["unavailableRoles"];
  comments: AurComment[];
  scanned: string[];
  failed: string[];
  commentsPaused?: boolean;
};
type Preferences = {
  read: Record<string, Record<string, boolean>>;
  drafts: Record<string, string>;
};
const blankPreferences: Preferences = { read: { demo: demoRead }, drafts: {} };
const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function relativeDate(date: string, now: number) {
  const offset = (Date.parse(date) - now) / 1000;
  if (Math.abs(offset) < 60) return "Just now";
  for (const [unit, seconds] of [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ] as const) {
    if (Math.abs(offset) >= seconds) {
      const value = relativeFormat.format(Math.trunc(offset / seconds), unit);
      return value[0].toUpperCase() + value.slice(1);
    }
  }
  return "Just now";
}

function aurCommentUrl(comment: AurComment) {
  return `${packageUrl(comment.package)}${comment.id.startsWith("demo-") ? "" : `#comment-${comment.id}`}`;
}

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json<T & { error?: string }>();
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

async function fetchComments(names: string[]): Promise<CommentBatch> {
  if (!names.length) return { comments: [], failed: [] };
  return json<CommentBatch>(`/api/comments?${new URLSearchParams(names.map((name) => ["package", name]))}`);
}

export function Inbox() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [preferences, setPreferences] = useState(blankPreferences);
  const [view, setView] = useState<View>("inbox");
  const [query, setQuery] = useState("");
  const [packageQuery, setPackageQuery] = useState("");
  const [packageFilter, setPackageFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [reply, setReply] = useState<AurComment | null>(null);
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(0);
  const requestId = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draftMessage, setDraftMessage] = useState("");
  const draftBox = useRef<HTMLTextAreaElement>(null);
  const demo = !workspace;
  const packages = workspace?.packages ?? demoPackages;
  const comments = workspace?.comments ?? demoComments;
  const accountKey = workspace ? `aur:${workspace.username.toLowerCase()}` : "demo";
  const read = preferences.read[accountKey] ?? {};
  const isUnread = (comment: AurComment) =>
    !read[comment.id] && (!workspace || comment.author.toLowerCase() !== workspace.username.toLowerCase());
  const unreadCount = comments.filter(isUnread).length;
  const remaining = workspace ? packages.filter((pkg) => !workspace.scanned.includes(pkg.name)) : [];
  const packageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const comment of comments) counts.set(comment.package, (counts.get(comment.package) ?? 0) + 1);
    return counts;
  }, [comments]);
  const normalizedQuery = query.trim().toLowerCase();
  const visible = comments.filter(
    (comment) =>
      (!packageFilter || comment.package === packageFilter) &&
      (!unreadOnly || isUnread(comment)) &&
      (!normalizedQuery ||
        `${comment.author} ${comment.package} ${comment.body}`.toLowerCase().includes(normalizedQuery)),
  );
  const draftKey = reply ? `${accountKey}:${reply.id}` : "";
  const draft = preferences.drafts[draftKey] ?? "";

  function announce(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 3500);
  }

  function updatePreferences(update: (current: Preferences) => Preferences) {
    setPreferences((current) => {
      const next = update(current);
      try {
        localStorage.setItem("aur-inbox:prefs", JSON.stringify(next));
      } catch {
        /* storage is optional */
      }
      return next;
    });
  }

  async function connect(username: string, fromForm = false) {
    const operation = ++requestId.current;
    setBusy(true);
    setError("");
    setSettingsError("");
    try {
      const { packages, unavailableRoles } = await json<PackageLookup>(
        `/api/packages?${new URLSearchParams({ username })}`,
      );
      const names = packages.slice(0, BATCH_SIZE).map((pkg) => pkg.name);
      const batch = await fetchComments(names).catch((): CommentBatch => ({
        comments: [],
        failed: names,
      }));
      if (operation !== requestId.current) return;
      setWorkspace({
        username,
        packages,
        unavailableRoles,
        comments: sortComments(batch.comments),
        scanned: names,
        failed: batch.failed,
        commentsPaused: batch.paused,
      });
      setPackageFilter("");
      setQuery("");
      setPackageQuery("");
      setUnreadOnly(false);
      setView("inbox");
      setSettings(false);
      try {
        localStorage.setItem("aur-inbox:username", username);
      } catch {
        /* storage is optional */
      }
      if (fromForm) announce(`Workspace loaded for ${username}.`);
    } catch (reason) {
      if (operation !== requestId.current) return;
      const message = reason instanceof Error ? reason.message : "Unable to load your workspace.";
      if (fromForm) setSettingsError(message);
      else setError(message);
    } finally {
      if (operation === requestId.current) setBusy(false);
    }
  }

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 60_000);
    try {
      const saved = localStorage.getItem("aur-inbox:prefs");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.read && parsed.drafts) setPreferences(parsed);
      }
      const username = localStorage.getItem("aur-inbox:username");
      if (username) void connect(username);
    } catch {
      /* stay in demo mode */
    }
    return () => {
      clearInterval(timer);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      requestId.current++;
    };
  }, []);

  async function scan(names: string[], refresh = false) {
    if (!workspace || busy || !names.length) return;
    const operation = ++requestId.current;
    setBusy(true);
    setError("");
    try {
      const batch = await fetchComments(names);
      if (operation !== requestId.current) return;
      const succeeded = new Set(names.filter((name) => !batch.failed.includes(name)));
      setWorkspace(
        (current) =>
          current && {
            ...current,
            comments: sortComments([
              ...current.comments.filter((comment) => !succeeded.has(comment.package)),
              ...batch.comments,
            ]),
            scanned: [...new Set([...current.scanned, ...names])],
            failed: [...new Set([...current.failed.filter((name) => !succeeded.has(name)), ...batch.failed])],
            commentsPaused: batch.paused,
          },
      );
      if (refresh && !batch.failed.length) announce("Comments are up to date.");
    } catch (reason) {
      if (operation === requestId.current)
        setError(reason instanceof Error ? reason.message : "Unable to load comments.");
    } finally {
      if (operation === requestId.current) setBusy(false);
    }
  }

  function refreshWorkspace() {
    if (!workspace) {
      announce("You're viewing sample comments. Use an AUR username to load live comments.");
      return;
    }
    if (
      workspace.unavailableRoles.length ||
      !workspace.packages.length ||
      (!packageFilter && workspace.scanned.length <= BATCH_SIZE)
    ) {
      void connect(workspace.username);
      return;
    }
    const names = packageFilter ? [packageFilter] : workspace.scanned.slice(0, BATCH_SIZE);
    void scan(names, true);
  }

  function openSettings() {
    setUsernameInput(workspace?.username ?? "");
    setSettingsError("");
    setSettings(true);
  }

  function disconnect() {
    requestId.current++;
    setBusy(false);
    setWorkspace(null);
    setSettings(false);
    setError("");
    setView("inbox");
    setPackageFilter("");
    setQuery("");
    setUnreadOnly(false);
    try {
      localStorage.removeItem("aur-inbox:username");
    } catch {
      /* storage is optional */
    }
    announce("Switched to the demo workspace.");
  }

  function choosePackage(name: string) {
    setView("inbox");
    setPackageFilter(name);
    setUnreadOnly(false);
    setQuery("");
    if (name && workspace && (!workspace.scanned.includes(name) || workspace.failed.includes(name))) void scan([name]);
  }

  function mark(commentsToRead: AurComment[], value: boolean) {
    updatePreferences((current) => ({
      ...current,
      read: {
        ...current.read,
        [accountKey]: {
          ...current.read[accountKey],
          ...Object.fromEntries(commentsToRead.map((comment) => [comment.id, value])),
        },
      },
    }));
  }

  function openReply(comment: AurComment) {
    mark([comment], true);
    setDraftMessage("");
    setReply(comment);
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft.trim());
      setDraftMessage("Draft copied. Paste it into the AUR comment form.");
    } catch {
      draftBox.current?.focus();
      draftBox.current?.select();
      setDraftMessage("Draft selected. Copy it using your browser or keyboard.");
    }
  }

  function submitUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = usernameInput.trim();
    if (!/^[\w.-]{1,32}$/.test(username)) {
      setSettingsError("Enter a valid AUR username.");
      return;
    }
    void connect(username, true);
  }

  function packageCount(name: string) {
    if (workspace?.failed.includes(name)) return "Unavailable";
    if (workspace && !workspace.scanned.includes(name)) return "Not loaded";
    const count = packageCounts.get(name) ?? 0;
    return `${count} ${count === 1 ? "comment" : "comments"}`;
  }

  const filteredPackage = packages.find((pkg) => pkg.name === packageFilter);
  const needsScan = !!(workspace && packageFilter && !workspace.scanned.includes(packageFilter));

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Workspace navigation">
        <button type="button" className="brand" onClick={() => choosePackage("")}>
          <img src="/aur-inbox.svg" width="38" height="38" alt="" />
          <span>
            <strong>AUR Inbox</strong>
            <small>Maintainer workspace</small>
          </span>
        </button>
        <nav className="nav">
          <div className="nav-label">Workspace</div>
          <button
            type="button"
            className={`nav-item ${view === "inbox" ? "active" : ""}`}
            aria-current={view === "inbox" ? "page" : undefined}
            onClick={() => choosePackage("")}
          >
            <Icon name="inbox" size={19} />
            <span>Inbox</span>
            {unreadCount > 0 && <span className="nav-count">{unreadCount}</span>}
          </button>
          <button
            type="button"
            className={`nav-item ${view === "packages" ? "active" : ""}`}
            aria-current={view === "packages" ? "page" : undefined}
            onClick={() => setView("packages")}
          >
            <Icon name="box" size={19} />
            <span>My packages</span>
          </button>
          <div className="nav-divider" />
          <div className="nav-label">Preferences</div>
          <button type="button" className="nav-item" onClick={openSettings}>
            <Icon name="settings" size={19} />
            <span>Settings</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button type="button" className="workspace-button" onClick={openSettings} aria-label="Workspace settings">
            <span className="workspace-avatar">
              {workspace ? workspace.username.slice(0, 2).toUpperCase() : <Icon name="user" size={18} />}
            </span>
            <span>
              <strong>{workspace?.username ?? "Demo workspace"}</strong>
              <small>{workspace ? "AUR maintainer" : "No username linked"}</small>
            </span>
            <Icon name="right" size={15} />
          </button>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="topbar">
          <div className="crumbs">
            <span>Workspace</span>
            <Icon name="right" size={14} />
            <strong>{view === "inbox" ? "Inbox" : "My packages"}</strong>
          </div>
          <a className="top-link" href={AUR} target="_blank" rel="noreferrer">
            Arch User Repository <Icon name="external" size={15} />
          </a>
        </header>

        <main className="main-content">
          <header className="page-heading">
            <div>
              <div className="heading-meta">
                <span className={`mode-badge ${demo ? "demo" : "live"}`}>
                  <span />
                  {demo ? "Demo workspace" : "Live workspace"}
                </span>
              </div>
              <h1>{view === "inbox" ? "Comment inbox" : "My packages"}</h1>
              <p>
                {view === "inbox"
                  ? "Keep up with conversations across your AUR packages."
                  : "Browse the package bases you maintain or co-maintain on the AUR."}
              </p>
            </div>
            <div className="page-actions">
              <button type="button" className="button" onClick={refreshWorkspace} disabled={busy}>
                <Icon name="refresh" size={17} className={busy ? "spin" : undefined} />
                {busy ? "Loading…" : "Refresh"}
              </button>
              {demo && (
                <button type="button" className="button primary" onClick={openSettings}>
                  <Icon name="link" size={17} />
                  Connect AUR
                </button>
              )}
            </div>
          </header>

          {error && (
            <div className="banner error" role="alert">
              <Icon name="info" size={18} />
              {error}
            </div>
          )}

          {!!workspace?.unavailableRoles.length && (
            <div className="banner package-warning" role="status">
              <Icon name="info" size={18} />
              <span>
                Couldn’t load packages you{" "}
                {workspace.unavailableRoles.includes("maintainer") ? "maintain" : "co-maintain"}. This list may be
                incomplete.
              </span>
              <button type="button" className="text-button" disabled={busy} onClick={refreshWorkspace}>
                Retry
              </button>
            </div>
          )}

          <section className="stats" aria-label="Workspace summary">
            <Stat
              icon="mail"
              color="blue"
              label="Unread comments"
              value={unreadCount}
              detail="Waiting for your attention"
            />
            <Stat
              icon="chats"
              color="purple"
              label="Total comments"
              value={comments.length}
              detail={demo ? "Across your demo packages" : "From loaded package pages"}
            />
            <Stat icon="box" color="teal" label="Packages tracked" value={packages.length} detail="AUR package bases" />
          </section>

          {view === "inbox" ? (
            <div className="content-grid">
              <section className="panel inbox-panel" aria-labelledby="comments-title" aria-busy={busy}>
                <div className="panel-heading feed-heading">
                  <div>
                    <h2 id="comments-title">Package comments</h2>
                    <p>
                      {filteredPackage ? (
                        <>
                          Showing comments for <strong>{filteredPackage.name}</strong>.
                        </>
                      ) : (
                        "The latest activity on your maintained packages."
                      )}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="text-button mark-all"
                      onClick={() => {
                        mark(comments, true);
                        announce("All loaded comments marked as read.");
                      }}
                    >
                      <Icon name="doubleCheck" size={16} />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>
                <div className="feed-toolbar">
                  <div className="segments" aria-label="Filter by read status">
                    <button
                      type="button"
                      className={!unreadOnly ? "selected" : ""}
                      aria-pressed={!unreadOnly}
                      onClick={() => setUnreadOnly(false)}
                    >
                      All comments
                    </button>
                    <button
                      type="button"
                      className={unreadOnly ? "selected" : ""}
                      aria-pressed={unreadOnly}
                      onClick={() => setUnreadOnly(true)}
                    >
                      Unread{unreadCount > 0 && <span>{unreadCount}</span>}
                    </button>
                  </div>
                  <label className="search">
                    <Icon name="search" size={17} />
                    <input
                      type="search"
                      aria-label="Search comments"
                      placeholder="Search comments…"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                </div>
                {filteredPackage && (
                  <div className="filter-bar">
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => choosePackage("")}
                      aria-label={`Clear ${filteredPackage.name} filter`}
                    >
                      <Icon name="box" size={13} />
                      {filteredPackage.name}
                      <Icon name="close" size={13} />
                    </button>
                  </div>
                )}
                {!!workspace?.failed.length && (
                  <div className="banner inline">
                    <Icon name="info" size={18} />
                    <span>
                      Couldn’t load comments for {workspace.failed.length}{" "}
                      {workspace.failed.length === 1 ? "package" : "packages"}.
                      {workspace.commentsPaused && " The AUR is busy or temporarily unavailable. Wait before retrying."}
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => scan(workspace.failed.slice(0, BATCH_SIZE))}
                    >
                      Retry
                    </button>
                  </div>
                )}
                {visible.length ? (
                  <ul className="comment-list">
                    {visible.map((comment) => (
                      <li key={comment.id} className={`comment ${isUnread(comment) ? "unread" : ""}`}>
                        <span className={`comment-avatar avatar-${avatarColor(comment.author)}`} aria-hidden="true">
                          {comment.author.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="comment-content">
                          <div className="comment-meta">
                            <strong>{comment.author}</strong>
                            <span className="meta-dot" />
                            <time dateTime={comment.date} title={new Date(comment.date).toUTCString()}>
                              {demo ? demoTimes[comment.id] : relativeDate(comment.date, clock || Date.now())}
                            </time>
                            {isUnread(comment) && <span className="unread-dot" aria-label="Unread" title="Unread" />}
                          </div>
                          <button type="button" className="package-tag" onClick={() => choosePackage(comment.package)}>
                            <Icon name="box" size={12} />
                            {comment.package}
                          </button>
                          <CommentBody body={comment.body} />
                          <div className="comment-actions">
                            <button
                              type="button"
                              className="text-button reply-button"
                              onClick={() => openReply(comment)}
                            >
                              <Icon name="replyArrow" size={15} />
                              Reply
                            </button>
                            {isUnread(comment) && (
                              <button
                                type="button"
                                className="text-button read-button"
                                onClick={() => mark([comment], true)}
                              >
                                <Icon name="check" size={15} />
                                Mark read
                              </button>
                            )}
                          </div>
                        </div>
                        <a
                          className="comment-external icon-button"
                          href={aurCommentUrl(comment)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${comment.package} ${demo ? "on AUR" : "comment on AUR"}`}
                          title="Open on AUR"
                        >
                          <Icon name="external" size={17} />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="empty">
                    <span className="empty-icon">
                      <Icon name="inbox" size={25} />
                    </span>
                    <h3>
                      {busy
                        ? "Loading comments…"
                        : needsScan
                          ? "Comments not loaded yet"
                          : query.trim()
                            ? "No matching comments"
                            : unreadOnly
                              ? "You're all caught up"
                              : "No comments to show"}
                    </h3>
                    <p>
                      {busy
                        ? "Checking the latest activity on the AUR."
                        : needsScan
                          ? "Load the latest comments for this package."
                          : query.trim()
                            ? "Try a different author, package, or keyword."
                            : unreadOnly
                              ? "There are no unread comments in this view."
                              : "Comments will appear here when available."}
                    </p>
                    {needsScan && !busy && (
                      <button type="button" className="button" onClick={() => scan([packageFilter])}>
                        Load comments
                      </button>
                    )}
                  </div>
                )}
                <footer className="feed-footer">
                  <span>
                    {visible.length} {visible.length === 1 ? "comment" : "comments"} shown
                    {workspace &&
                      !packageFilter &&
                      ` · ${workspace.scanned.length} of ${packages.length} packages checked`}
                  </span>
                  {!!remaining.length && !packageFilter && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => scan(remaining.slice(0, BATCH_SIZE).map((pkg) => pkg.name))}
                    >
                      Scan more packages <Icon name="arrow" size={15} />
                    </button>
                  )}
                </footer>
              </section>

              <aside className="side-content" aria-label="Package filters and help">
                <section className="panel packages-panel" aria-labelledby="packages-title">
                  <div className="panel-heading side-heading">
                    <div>
                      <h2 id="packages-title">Your packages</h2>
                      <p>Filter comments by package.</p>
                    </div>
                    <span className="package-total">{packages.length}</span>
                  </div>
                  <div className="package-list">
                    {packages.slice(0, 5).map((pkg) => (
                      <button
                        type="button"
                        key={pkg.name}
                        className={`package-row ${packageFilter === pkg.name ? "current" : ""}`}
                        aria-pressed={packageFilter === pkg.name}
                        onClick={() => choosePackage(packageFilter === pkg.name ? "" : pkg.name)}
                      >
                        <span className="package-icon">
                          <Icon name="box" size={17} />
                        </span>
                        <span className="package-copy">
                          <strong>{pkg.name}</strong>
                          <small>{packageCount(pkg.name)}</small>
                        </span>
                        <Icon name="right" size={15} />
                      </button>
                    ))}
                    {!packages.length && <p className="no-packages">No packages found for this username.</p>}
                  </div>
                  <div className="package-footer">
                    <button type="button" className="text-button" onClick={() => setView("packages")}>
                      View all packages <Icon name="arrow" size={15} />
                    </button>
                  </div>
                </section>
                <section className="help-card">
                  <span className="help-icon">
                    <Icon name="chat" size={20} />
                  </span>
                  <div>
                    <h2>Reply on the AUR</h2>
                    <p>Draft a reply here, then copy and post it on the AUR using your own account.</p>
                    <a className="text-button" href={`${AUR}/login`} target="_blank" rel="noreferrer">
                      Open AUR login <Icon name="external" size={14} />
                    </a>
                  </div>
                </section>
              </aside>
            </div>
          ) : (
            <section className="panel all-packages" aria-labelledby="all-packages-title">
              <div className="panel-heading feed-heading">
                <div>
                  <h2 id="all-packages-title">Maintained packages</h2>
                  <p>Select a package to see its comments.</p>
                </div>
                <label className="search">
                  <Icon name="search" size={17} />
                  <input
                    type="search"
                    aria-label="Search packages"
                    placeholder="Search packages…"
                    value={packageQuery}
                    onChange={(event) => setPackageQuery(event.target.value)}
                  />
                </label>
              </div>
              <div className="full-package-list">
                {packages
                  .filter((pkg) =>
                    `${pkg.name} ${pkg.description}`.toLowerCase().includes(packageQuery.trim().toLowerCase()),
                  )
                  .map((pkg) => (
                    <div key={pkg.name} className="full-package-row">
                      <button type="button" className="package-row" onClick={() => choosePackage(pkg.name)}>
                        <span className="package-icon">
                          <Icon name="box" size={18} />
                        </span>
                        <span className="package-copy">
                          <strong>{pkg.name}</strong>
                          <small>{pkg.description || pkg.version}</small>
                        </span>
                        <span className="package-row-count">{packageCount(pkg.name)}</span>
                        <Icon name="right" size={16} />
                      </button>
                      <a
                        className="icon-button"
                        href={packageUrl(pkg.name)}
                        target="_blank"
                        rel="noreferrer"
                        title="Open on AUR"
                        aria-label={`Open ${pkg.name} on AUR`}
                      >
                        <Icon name="external" size={17} />
                      </a>
                    </div>
                  ))}
              </div>
              {!packages.some((pkg) =>
                `${pkg.name} ${pkg.description}`.toLowerCase().includes(packageQuery.trim().toLowerCase()),
              ) && (
                <div className="empty">
                  <span className="empty-icon">
                    <Icon name="box" size={25} />
                  </span>
                  <h3>No matching packages</h3>
                  <p>
                    {packages.length
                      ? "Try another package name or keyword."
                      : "The AUR didn't list any packages maintained by this username."}
                  </p>
                </div>
              )}
            </section>
          )}
          <footer className="site-footer">
            <span>AUR Inbox</span>
            <span>Independent of the Arch Linux project.</span>
          </footer>
        </main>
      </div>

      {settings && (
        <Modal
          title={workspace ? "Workspace settings" : "Connect your AUR workspace"}
          onClose={() => setSettings(false)}
          icon="link"
        >
          <p>
            Enter your AUR username to load your publicly maintained packages and their recent comments. No password or
            AUR login is needed here.
          </p>
          <form className="settings-form" onSubmit={submitUsername}>
            <label htmlFor="aur-username">AUR username</label>
            <input
              id="aur-username"
              name="username"
              autoComplete="username"
              placeholder="e.g. your-aur-username"
              value={usernameInput}
              onChange={(event) => setUsernameInput(event.target.value)}
              maxLength={32}
              required
              autoFocus
            />
            {settingsError && (
              <p className="form-error" role="alert">
                {settingsError}
              </p>
            )}
            <div className="modal-actions">
              {workspace && (
                <button className="button" type="button" onClick={disconnect}>
                  Use demo workspace
                </button>
              )}
              <button type="submit" className="button primary" disabled={busy}>
                <Icon name={busy ? "refresh" : "link"} size={16} className={busy ? "spin" : undefined} />
                {busy ? "Loading workspace…" : "Load workspace"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {reply && (
        <Modal title="Draft a reply" onClose={() => setReply(null)} icon="replyArrow">
          <p>
            Replying to <strong>{reply.author}</strong> on <strong>{reply.package}</strong>. Replies are posted on the
            AUR, not from this inbox.
          </p>
          <blockquote>{reply.body}</blockquote>
          <div className="settings-form">
            <label htmlFor="reply-draft">Your reply</label>
            <textarea
              ref={draftBox}
              id="reply-draft"
              rows={5}
              autoFocus
              placeholder="Write your reply…"
              value={draft}
              maxLength={5000}
              onChange={(event) => {
                setDraftMessage("");
                const value = event.target.value;
                updatePreferences((current) => ({
                  ...current,
                  drafts: { ...current.drafts, [draftKey]: value },
                }));
              }}
            />
            <small>Drafts are saved in this browser.</small>
            <div className="modal-actions">
              <button type="button" className="button" disabled={!draft.trim()} onClick={copyDraft}>
                <Icon name="copy" size={16} />
                Copy draft
              </button>
              <a
                className="button primary"
                href={`${packageUrl(reply.package)}#id_comment`}
                target="_blank"
                rel="noreferrer"
              >
                Open AUR to post <Icon name="external" size={16} />
              </a>
            </div>
            <div className="modal-note" role="status">
              {draftMessage}
            </div>
          </div>
        </Modal>
      )}
      <div className="toast-region" role="status">
        {notice && (
          <div className="toast">
            <Icon name="check" size={18} />
            {notice}
            <button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setNotice("")}>
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function sortComments(comments: AurComment[]) {
  return comments.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || Number(b.id) - Number(a.id));
}

function avatarColor(author: string) {
  let value = 0;
  for (const character of author) value = (value * 31 + character.charCodeAt(0)) % 5;
  return value;
}

function Stat({
  icon,
  color,
  label,
  value,
  detail,
}: {
  icon: "mail" | "chats" | "box";
  color: string;
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <div className="stat panel">
      <span className={`stat-icon ${color}`}>
        <Icon name={icon} size={21} />
      </span>
      <div className="stat-copy">
        <h2>{label}</h2>
        <strong>{value}</strong>
        <p>{detail}</p>
      </div>
    </div>
  );
}

function CommentBody({ body }: { body: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = body.length > 330 || body.split("\n").length > 5;
  const preview = body.split("\n").slice(0, 4).join("\n").slice(0, 330).trimEnd();
  return (
    <>
      <p className="comment-body">{isLong && !expanded ? `${preview}…` : body}</p>
      {isLong && (
        <button
          type="button"
          className="text-button expand-comment"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </>
  );
}

function Modal({
  title,
  icon,
  onClose,
  children,
}: {
  title: string;
  icon: "link" | "replyArrow";
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <button type="button" className="icon-button modal-close" aria-label="Close dialog" onClick={onClose}>
        <Icon name="close" size={21} />
      </button>
      <span className="stat-icon blue">
        <Icon name={icon} size={21} />
      </span>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}
