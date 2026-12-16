export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },

  app: {
    head: {
      htmlAttrs: {
        lang: 'en',
        translate: 'no',
      },
      title: 'cadence — turn static visuals into 3D motion',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#f5f5f7' },
        { name: 'color-scheme', content: 'light' },
        { name: 'format-detection', content: 'telephone=no' },
        { name: 'google', content: 'notranslate' },
        { name: 'application-name', content: 'cadence' },
        { name: 'apple-mobile-web-app-title', content: 'cadence' },
        { property: 'og:site_name', content: 'cadence' },
        { property: 'og:type', content: 'website' },
        { property: 'og:locale', content: 'en_US' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
        { rel: 'preload', as: 'font', type: 'font/woff2', href: '/fonts/InterTight-Variable.woff2', crossorigin: '' },
      ],
      script: [
        {
          innerHTML: "matchMedia('(pointer: fine)').matches&&document.documentElement.classList.add('has-ruler')",
          tagPosition: 'head',
        },
        {
          innerHTML: "history.scrollRestoration='manual';addEventListener('pagehide',function(){history.scrollRestoration='manual'});if(location.hash){document.documentElement.dataset.place=location.hash;history.replaceState(history.state,'',location.pathname+location.search)}",
          tagPosition: 'head',
        },
      ],
      noscript: [
        {
          innerHTML: '<style>.app-loader{display:none}[data-reveal]{visibility:visible}.story__room{height:0!important}.story__stage{position:relative!important;transform:none!important}</style>',
        },
      ],
    },
  },

  css: [
    '~/assets/css/theme.css',
    '~/assets/css/main.css',
  ],

  runtimeConfig: {
    public: {
      appUrl: 'https://app.cadence.io',
      handoffFrame: '',
      gtag: {
        enabled: false,
        initMode: 'manual',
        id: '',
        initCommands: [
          ['consent', 'default', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
          }],
        ],
        config: {
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          cookie_expires: 15552000,
        },
        url: 'https://www.googletagmanager.com/gtag/js',
      },
    },
  },

  nitro: {
    prerender: {
      routes: [
        '/',
        '/legal/terms',
        '/legal/privacy',
        '/legal/cookies',
        '/legal/acceptable-use',
        '/legal/refunds',
        '/legal/license',
      ],
    },
  },

  experimental: {
    payloadExtraction: false,
  },

  vite: {
    worker: {
      format: 'es',
    },
  },
})
