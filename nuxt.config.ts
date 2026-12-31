export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/ui'],
  app: {
    head: {
        htmlAttrs: { lang: 'en' },
        link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]
    }
  },
  runtimeConfig: {
    public: {
        registrationEnabled: true
    }
  },
  css: ['~/assets/css/main.css'],
  components: [
    {
        path: '~/components',
        pathPrefix: false
    }
  ],
  imports: {
    dirs: [
        'composables/**'
    ]
  },
  nitro: {
    // Nitro 2 gives every chunk except the entry a fake import.meta.url. Prisma's
    // generated client reads it at load time, so the built server crashes on Windows.
    // Can be removed once https://github.com/nitrojs/nitro-v2/issues/66 is fixed.
    inlineDynamicImports: true
  }
})