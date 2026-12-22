# Release builds

Romeu SQL only builds distributable app artifacts from intentional release commits.

## Version format

While the app is alpha, versions must use:

```text
x.y.z-alpha.n
```

Examples:

```text
0.1.1-alpha.0
0.1.1-alpha.1
0.2.0-alpha.0
```

The version is synchronized in:

- `package.json`
- `package-lock.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`

## Bump version

Patch alpha bump:

```bash
npm run version:alpha
```

Minor alpha bump:

```bash
npm run version:alpha -- minor
```

Major alpha bump:

```bash
npm run version:alpha -- major
```

Explicit version:

```bash
npm run version:alpha -- 0.2.0-alpha.0
```

## Trigger a release build

The release workflow runs on pushes to `main`, but it only creates a build when:

1. The head commit message starts with `[RELEASE]`.
2. Fast checks pass.
3. The app version is different from the latest GitHub release tag.
4. The release body is read from `release-notes/v{version}.md`.

Commit example:

```bash
git commit -m "[RELEASE] 0.1.1-alpha.0"
```

If the latest GitHub release is already `v0.1.1-alpha.0`, the workflow skips the build.

## Patch notes

Create one patch notes file per version:

```text
release-notes/v0.1.1-alpha.0.md
```

Use `release-notes/TEMPLATE.md` as the base. The release workflow uses the matching file as the GitHub release body.
If the version-specific file is missing, the workflow falls back to the template, but release commits should include the real notes.

## How the release runs

These jobs run at the same time:

- Fast checks: `npm run lint` and `npm run test:run`
- Windows build (`.msi`, `.exe`)
- Linux build (`.deb`, `.rpm`, `.AppImage`)

The release is published only when all of them pass and every installer is present.

GitHub deletes caches that go unused for 7 days. The `Keep release cache` workflow restores them twice a week so releases stay fast. GitHub pauses scheduled workflows after 60 days without repository activity; enable it again in the Actions tab if that happens.
