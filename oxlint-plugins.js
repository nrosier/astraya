/**
 * oxlint JS plugin for Astraya's one custom lint rule (#1284, gating since #1329, tightened in #2130).
 *
 * `require-module-header` enforces the header CLAUDE.md's Code Standards section requires on every
 * `src/`, `server/` and `tools/` file (test/e2e/scripts/config are exempt): a `/** ... *\/` block
 * carrying `@module`, `@purpose`, `@conventions` and `@exports`, each followed by text, placed
 * before the first import or statement. Prose comments may come before it; it need not be the
 * first comment.
 * oxlint reads plugins from `jsPlugins` in `.oxlintrc.json` rather than from a flat-config
 * `plugins` key, which is the only reason this lives in its own file instead of inline.
 *
 * The plugin is named `local` so the diagnostic reads `local/require-module-header`.
 */
const REQUIRED_TAGS = ['@purpose', '@conventions', '@exports'];

export default {
  meta: { name: 'local' },
  rules: {
    'require-module-header': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'require a JSDoc header with @module, @purpose, @conventions and @exports (each with text) before the first statement',
        },
      },
      create(context) {
        const report = (message) => {
          context.report({ loc: { line: 1, column: 0 }, message: `${message} (CLAUDE.md Code Standards)` });
        };
        return {
          Program(node) {
            const firstCode = node.body[0]?.range[0] ?? Number.POSITIVE_INFINITY;
            const header = context.sourceCode
              .getAllComments()
              .find(
                (comment) =>
                  comment.type === 'Block' && comment.value.startsWith('*') && /@module\b/.test(comment.value),
              );
            if (header === undefined) {
              report(
                'Missing @module JSDoc header. Add @module/@purpose/@conventions/@exports to a /** */ comment before the first statement.',
              );
              return;
            }
            if (header.range[0] > firstCode) {
              report('The @module header must come before the first import or statement.');
              return;
            }
            const missing = REQUIRED_TAGS.filter((tag) => !new RegExp(`${tag}[ \\t]+\\S`).test(header.value));
            if (missing.length > 0) {
              report(`The @module header is missing ${missing.join(', ')} (each tag needs text after it).`);
            }
          },
        };
      },
    },
  },
};
