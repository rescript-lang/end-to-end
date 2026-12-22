# Metro module-variant compatibility

This opt-in end-to-end test from [compiler PR #9608](https://github.com/rescript-lang/rescript/pull/9608)
uses pinned Metro 0.88.2 with a compiler that supports module variants.
It builds real ReScript sources with two variant families and no generic
implementations, then executes Metro's JavaScript bundles for Android, iOS and
web. It checks extensionless family imports, ordinary imports, physical ReScript
source maps, and the actual Metro resolver trace, including `.native` fallback.
No Android SDK, Xcode, React Native app, or emulator is required: this verifies
JavaScript bundle selection, not native deployment.

The standalone mixed-extension check illustrates Metro's existing extension
precedence: neither global extension order selects both partially migrated
families correctly. Migrate each family together or configure a custom resolver.

## Run

From the repository root with Node.js 24 and npm:

```sh
RESCRIPT_PACKAGE=9608 node scripts/module-variants-metro.js
```

This resolves the compiler selector to its published package and records the
exact package and results under `artifacts/module-variants-metro/`. It requires
the selected preview to have been published; the feature is not available in
older stable compilers. Use a commit SHA, npm version, or package URL to test
another candidate.

An already-built compiler and matching runtime can be tested without publishing
a package:

```sh
RESCRIPT_EXECUTABLE=/path/to/rescript.exe \
RESCRIPT_RUNTIME=/path/to/runtime \
node scripts/module-variants-metro.js
```

To run only the Metro resolver test (no compiler needed):

```sh
npm ci --prefix repos/npm/module-variants-metro --ignore-scripts
npm run test:extensions --prefix repos/npm/module-variants-metro
```

The [Metro compatibility workflow](https://github.com/rescript-lang/end-to-end/actions/workflows/validate-module-variants-metro.yml)
runs the standalone resolver check on relevant PRs. Run the full compiler
compatibility check on demand with its **compiler** input, after that workflow is on
the default branch. The ordinary repository CI and its stable compiler are unchanged.
