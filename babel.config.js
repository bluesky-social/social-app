/**
 * React Compiler tags generated nodes with loc = Symbol(GeneratedSource),
 * which breaks the structuredClone Metro performs on the AST when
 * EXPO_UNSTABLE_TREE_SHAKING is enabled. Strip them after all other
 * transforms have run.
 *
 * @returns {import('@babel/core').PluginObj}
 */
const stripSymbolLocs = () => ({
  post(file) {
    file.path.traverse({
      enter(path) {
        if (typeof path.node.loc === 'symbol') {
          path.node.loc = undefined
        }
      },
    })
    if (typeof file.ast.program.loc === 'symbol') {
      file.ast.program.loc = undefined
    }
  },
})

/**
 * Inline Sentry's debug flags before Metro tree shaking. Replacing only the
 * global is insufficient because Metro cannot propagate DEBUG_BUILD's value
 * across module boundaries to remove the guarded logging code.
 *
 * @param {{types: typeof import('@babel/types')}} api
 * @returns {import('@babel/core').PluginObj}
 */
const stripSentryDebug = ({types}) => ({
  visitor: {
    ImportDeclaration(path, state) {
      if (
        !/[/\\]node_modules[/\\]@sentry[/\\]/.test(state.filename ?? '') ||
        !/^(?:\.\.?\/)+debug-build(?:\.js)?$/.test(path.node.source.value)
      ) {
        return
      }

      for (const specifier of path.get('specifiers')) {
        if (
          !specifier.isImportSpecifier() ||
          !types.isIdentifier(specifier.node.imported, {name: 'DEBUG_BUILD'})
        ) {
          continue
        }
        const binding = path.scope.getBinding(specifier.node.local.name)
        for (const reference of binding?.referencePaths ?? []) {
          // Preserve re-exports; only replace expressions using this binding.
          if (!reference.parentPath.isExportSpecifier()) {
            reference.replaceWith(types.booleanLiteral(false))
          }
        }
      }
    },
    ReferencedIdentifier(path) {
      if (
        path.node.name === '__SENTRY_DEBUG__' &&
        !path.scope.hasBinding('__SENTRY_DEBUG__')
      ) {
        path.replaceWith(types.booleanLiteral(false))
      }
    },
  },
})

/**
 * React Compiler inlines `Symbol.for("react.memo_cache_sentinel")` into every
 * memo block, so each render pays a global lookup and a registry call per
 * block. `Symbol.for` always returns the same symbol, so swap the calls for
 * one module-level constant. React Compiler rewrites the file on Program
 * enter, so its output is already in place when this visitor reaches it.
 *
 * @param {{types: typeof import('@babel/types')}} api
 * @returns {import('@babel/core').PluginObj<import('@babel/core').PluginPass & {sentinels?: Map<string, import('@babel/types').Identifier>}>}
 */
const hoistCompilerSentinels = ({types: t}) => {
  /** @type {Record<string, string>} */
  const names = {
    'react.memo_cache_sentinel': 'memoCacheSentinel',
    'react.early_return_sentinel': 'earlyReturnSentinel',
  }

  return {
    visitor: {
      CallExpression(path, state) {
        const {callee, arguments: args} = path.node
        const [arg] = args
        if (
          args.length !== 1 ||
          !t.isStringLiteral(arg) ||
          !Object.hasOwn(names, arg.value) ||
          !t.isMemberExpression(callee, {computed: false}) ||
          !t.isIdentifier(callee.object, {name: 'Symbol'}) ||
          !t.isIdentifier(callee.property, {name: 'for'}) ||
          // Not hasBinding(), which counts builtin globals like Symbol.
          path.scope.getBinding('Symbol') ||
          // Module-level code runs once, and is where the constant lives.
          !path.getFunctionParent() ||
          /*
           * Worklets are serialized for the UI runtime and can't capture
           * module scope. The Worklets plugin serializes them on enter, so
           * this only matters if plugin order changes.
           */
          path.findParent(
            p =>
              p.isFunction() &&
              t.isBlockStatement(p.node.body) &&
              p.node.body.directives.some(d => d.value.value === 'worklet'),
          )
        ) {
          return
        }

        state.sentinels ??= new Map()
        let id = state.sentinels.get(arg.value)
        if (!id) {
          id = path.scope
            .getProgramParent()
            .generateUidIdentifier(names[arg.value])
          state.sentinels.set(arg.value, id)
        }
        path.replaceWith(t.cloneNode(id))
      },
      Program: {
        exit(program, state) {
          if (!state.sentinels) return
          const declarations = program.unshiftContainer(
            'body',
            Array.from(state.sentinels, ([key, id]) =>
              t.variableDeclaration('const', [
                t.variableDeclarator(
                  t.cloneNode(id),
                  t.callExpression(
                    t.memberExpression(
                      t.identifier('Symbol'),
                      t.identifier('for'),
                    ),
                    [t.stringLiteral(key)],
                  ),
                ),
              ]),
            ),
          )
          for (const declaration of declarations) {
            program.scope.registerDeclaration(declaration)
          }
        },
      },
    },
  }
}

const workletsPluginOptions = {
  bundleMode: true,
  strictGlobal: true, // optional, but recommended
}

/**
 * @param {import("@babel/core").ConfigAPI} api
 * @returns {import("@babel/core").InputOptions}
 */
module.exports = function (api) {
  return {
    presets: [
      [
        'babel-preset-expo',
        {
          lazyImports: true,
          native: {
            // Disable ESM -> CJS compilation because Metro takes care of it.
            // However, we need it in Jest tests since those run without Metro.
            disableImportExportTransform: !api.env('test'),
          },
        },
      ],
    ],
    plugins: [
      '@lingui/babel-plugin-lingui-macro',
      ['babel-plugin-react-compiler', {target: '19'}],
      hoistCompilerSentinels,
      [
        'module-resolver',
        {
          alias: {
            // This needs to be mirrored in tsconfig.json
            '#': './src',
            crypto: './src/platform/crypto.ts',
          },
        },
      ],

      // cannot use `env` field because it will put them after
      // the `react-native-worklets/plugin` plugin
      ...(api.env('test')
        ? [
            '@babel/plugin-transform-class-static-block',
            // Compile `import()` to require so jest (which runs without
            // `--experimental-vm-modules`) can execute lazily-loaded modules
            // like `@ipld/dag-cbor` via its moduleNameMapper.
            '@babel/plugin-transform-dynamic-import',
          ]
        : []),
      ...(api.env('production')
        ? ['transform-remove-console', stripSentryDebug]
        : []),

      stripSymbolLocs,
      ['react-native-worklets/plugin', workletsPluginOptions], // NOTE: this plugin MUST be last
    ],
  }
}

module.exports.hoistCompilerSentinels = hoistCompilerSentinels
