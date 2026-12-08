# `@relate/relate-linux-x64`: `librelate_ffi.so` requires glibc 2.39, above the documented 2.35 floor

Our project runs on the Node client. On Debian 12 x86-64 (glibc 2.36), `require("@relate/relate")` fails to load the engine, so nothing runs; the same install works on Debian 12 arm64 and on Debian 13 x86-64. The CLI spec's "Platform requirements" promise glibc 2.35 (Debian 12+, Ubuntu 22.04+, Fedora 36+), and #786 fixed the same class of problem for the CLI binary. The glibc floor gate in `release.yml` runs on `relate-linux-amd64` only, not on the FFI library the npm packages ship.

**Environment:** `@relate/relate` 1.5.0 from npm (also 1.4.0), Node v22.23.5, `node:22-slim` (Debian 12, glibc 2.36), linux/amd64.

**Repro**

```sh
docker run --rm --platform linux/amd64 node:22-slim sh -c '
  cd /tmp && npm init -y >/dev/null && npm i @relate/relate@1.5.0 >/dev/null 2>&1 &&
  node -e "const {Database}=require(\"@relate/relate\"); console.log(Database.open(\":memory:\").connect().query(\"RETURN 1 AS ok\").rows)"'
```

**Actual**

```
Error: Failed to load shared library: /lib/x86_64-linux-gnu/libc.so.6: version `GLIBC_2.39' not found (required by /tmp/node_modules/@relate/relate-linux-x64/lib/librelate_ffi.so)
```

The same command with `--platform linux/arm64` prints `[ { ok: 1 } ]`.

Symbol versions the libraries require (`readelf -V`, highest):

| Package | 1.4.0 | 1.5.0 |
|---|---|---|
| `@relate/relate-linux-x64` | GLIBC_2.39 | GLIBC_2.39 |
| `@relate/relate-linux-arm64` | GLIBC_2.35 | GLIBC_2.35 |

The symbols above 2.35 in the x64 library (`readelf -Ws --dyn-syms`): `fmod@GLIBC_2.38`, `pidfd_getpid@GLIBC_2.39`, `pidfd_spawnp@GLIBC_2.39`.

**Expected:** `librelate_ffi.so` in `@relate/relate-linux-x64` honours the same 2.35 floor as the CLI, and the release gate runs on every Linux artifact that ships a glibc-linked library (the npm platform packages, and the same library in the Python wheel and other clients if they share it).

**Workaround:** a glibc 2.39+ distribution (Debian 13, Ubuntu 24.04), or the WebAssembly build.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
