import { PRICING_PLANS } from '~/data/pricing'
import type { LegalDoc } from '~/data/legal'

const SITE = {
  url: 'https://cadence.io',
  name: 'cadence',
  app: 'https://app.cadence.io',
  email: 'hello@cadence.io',
  language: 'en',
}

const HERO_IMAGE_ALT =
  'Visuals crafted. Let them (spin). A ring of artworks turning in 3D space below the cadence wordmark.'

export const HOME_META = {
  title: 'cadence — turn static visuals into 3D motion',
  description:
    'Cadence turns static artwork into reactive 3D scenes right in your browser. Choose a spatial formation, swap your frames, and export clean loops.',
  image: {
    path: '/og-image.png',
    width: 1200,
    height: 630,
    alt: HERO_IMAGE_ALT,
  },
  twitter: {
    path: '/twitter-image.png',
    width: 1200,
    height: 600,
    alt: HERO_IMAGE_ALT,
  },
}

const MAX_DESC_LEN = 160

function joinRuns(runs: InlineRun[]): string {
  return runs.map((r) => r.text).join('')
}

function absoluteUrl(path: string): string {
  return new URL(path, SITE.url).href
}

const ORG_ID = `${SITE.url}/#organization`
const WEBSITE_ID = `${SITE.url}/#website`
const APP_ID = `${SITE.url}/#app`

function orgNode() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE.name,
    url: absoluteUrl('/'),
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/icon-512.png'),
      width: 512,
      height: 512,
    },
    email: SITE.email,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SITE.email,
    },
  }
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: absoluteUrl('/'),
    name: SITE.name,
    description: HOME_META.description,
    inLanguage: SITE.language,
    publisher: { '@id': ORG_ID },
  }
}

function offersNodes() {
  return PRICING_PLANS.flatMap((plan) => {
    const [monthly, yearly] = plan.price
    const makeOffer = (name: string, price: number, unitCode?: 'MON' | 'ANN') => ({
      '@type': 'Offer',
      name,
      price: price.toFixed(2),
      priceCurrency: 'USD',
      url: absoluteUrl('/#pricing'),
      availability: 'https://schema.org/InStock',
      ...(unitCode && {
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: price.toFixed(2),
          priceCurrency: 'USD',
          unitCode,
          referenceQuantity: {
            '@type': 'QuantitativeValue',
            value: 1,
            unitCode,
          },
        },
      }),
    })
    return monthly
      ? [makeOffer(`${plan.name}, monthly`, monthly, 'MON'), makeOffer(`${plan.name}, yearly`, yearly * 12, 'ANN')]
      : [makeOffer(plan.name, 0)]
  })
}

function webAppNode() {
  return {
    '@type': 'WebApplication',
    '@id': APP_ID,
    name: SITE.name,
    url: SITE.app,
    description: HOME_META.description,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any (web browser)',
    browserRequirements: 'Requires a modern browser with WebGL 2',
    image: absoluteUrl(HOME_META.image.path),
    featureList: [
      'Handcrafted spatial formations and camera presets',
      'Seamless looping exports built from your own visuals and clips',
      'Renders up to 4K in MP4 and WebM',
      'Direct AI scene orchestration over MCP',
      'Instant sandbox editing with zero sign-up',
    ],
    offers: offersNodes(),
    publisher: { '@id': ORG_ID },
  }
}

export function buildHomeSchema() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode(),
      websiteNode(),
      webAppNode(),
      {
        '@type': 'WebPage',
        '@id': `${absoluteUrl('/')}#webpage`,
        url: absoluteUrl('/'),
        name: HOME_META.title,
        description: HOME_META.description,
        inLanguage: SITE.language,
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': APP_ID },
        primaryImageOfPage: absoluteUrl(HOME_META.image.path),
      },
    ],
  }
}

export function buildLegalMeta(doc: LegalDoc) {
  const firstParagraph = parseLegalMarkdown(doc.source).intro.find((b) => b.kind === 'p')
  const raw = firstParagraph?.kind === 'p' ? joinRuns(firstParagraph.inline) : doc.title
  const description =
    raw.length <= MAX_DESC_LEN ? raw : `${raw.slice(0, 159).replace(/\s+\S*$/, '')}…`

  return {
    title: `${doc.title} — cadence`,
    description,
    path: `/legal/${doc.slug}`,
    image: {
      path: `/og-${doc.slug}.png`,
      width: 1200,
      height: 630,
      alt: `${doc.title}, cadence`,
    },
  }
}

export function buildLegalSchema(doc: LegalDoc) {
  const meta = buildLegalMeta(doc)
  const pageUrl = absoluteUrl(meta.path)

  return {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode(),
      websiteNode(),
      {
        '@type': 'WebPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: doc.title,
        description: meta.description,
        primaryImageOfPage: absoluteUrl(meta.image.path),
        inLanguage: SITE.language,
        isPartOf: { '@id': WEBSITE_ID },
        publisher: { '@id': ORG_ID },
        breadcrumb: {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
            { '@type': 'ListItem', position: 2, name: doc.title, item: pageUrl },
          ],
        },
      },
    ],
  }
}

export function usePageSeo(options: {
  title: string
  description: string
  path: string
  image: { path: string; width: number; height: number; alt: string }
  twitter?: { path: string; width: number; height: number; alt: string }
  schema: Record<string, unknown>
}) {
  const canonical = absoluteUrl(options.path)
  useSeoMeta({
    title: options.title,
    description: options.description,
    robots: 'index, follow, max-image-preview:large',
    ogUrl: canonical,
    ogTitle: options.title,
    ogDescription: options.description,
    ogImage: absoluteUrl(options.image.path),
    ogImageType: 'image/png',
    ogImageWidth: options.image.width,
    ogImageHeight: options.image.height,
    ogImageAlt: options.image.alt,
    twitterTitle: options.title,
    twitterDescription: options.description,
    ...(options.twitter && {
      twitterImage: absoluteUrl(options.twitter.path),
      twitterImageAlt: options.twitter.alt,
    }),
  })
  useHead({
    link: [{ rel: 'canonical', href: canonical }],
    script: [
      {
        type: 'application/ld+json',
        innerHTML: JSON.stringify(options.schema).replace(/</g, '\\u003c'),
      },
    ],
  })
}
