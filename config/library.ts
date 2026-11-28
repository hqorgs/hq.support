import type { LibraryConfig } from '@stacksjs/types'

export default {
  name: 'hq-support',
  owner: '@stacksjs',
  repository: 'stacksjs/hq.support',
  license: 'MIT',
  author: 'Chris Breuer',
  contributors: ['Chris Breuer <chris@stacksjs.com>'],
  packages: [{
    name: '@stacksjs/support-elements',
    version: '0.1.0-alpha.8',
    kind: 'web-components',
    description: 'Framework independent HQ.support messenger and support elements compiled from stx.',
    prefix: 'hq-support',
    include: ['support/*.stx'],
    registry: 'npm',
    readme: 'resources/components/support/README.md',
    hosted: {
      outputDir: 'public/widgets',
      retainRevisions: true,
      base: '/widgets',
      entry: 'public/support.js',
      styles: ['resources/functions/support/loader-layout.css'],
      loader: {
        source: 'resources/functions/support/loader.ts',
        exports: ['default', 'support', 'createSupport'],
        define: { SUPPORT_ELEMENT_MODULE: JSON.stringify('./bundle.js') },
      },
    },
  }],
} satisfies LibraryConfig
