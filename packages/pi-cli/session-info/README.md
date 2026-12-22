# Session info

The `session_info` tool and `/session-info [all|branch]` command report session
metadata, model usage, costs, and saved session tags. Load the toolkit Pi package,
or use `pi -e ./packages/pi-cli/session-info/extensions/index.ts` from the repository.

The toolkit checkout requires `pnpm install` before loading local packages; this
links the session-tags state dependency. Session-info reads saved tag snapshots
without loading the session-tags extension itself.

For a standalone local installation without the toolkit's sibling package
layout, build both private packages from the checkout and install both tarballs
into a separate directory (the packages are not published to a registry):

```sh
mkdir -p /tmp/session-info-bundle
pnpm --filter @good-idea/session-tags pack --pack-destination /tmp/session-info-bundle
pnpm --filter @good-idea/session-info pack --pack-destination /tmp/session-info-bundle
cd /tmp/session-info-bundle
npm init -y
npm install --legacy-peer-deps ./good-idea-session-tags-0.1.0.tgz ./good-idea-session-info-0.1.0.tgz
pi -e "$PWD/node_modules/@good-idea/session-info/extensions/index.ts"
```

Use a directory you control rather than `/tmp` for a persistent installation.
Pi supplies the host peer dependencies; `--legacy-peer-deps` avoids installing
separate copies. Register the local session-info package directory with Pi if
persistent discovery is desired, and do not also load the toolkit's copy.
