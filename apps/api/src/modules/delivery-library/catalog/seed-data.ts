// Converted from the retired blueprint YAML files; edit the catalog in the database, not here.
// Contains no prices and no Billing identifiers (D18).
export type SeedRequirement = {
  title: string
  summary: string
  acceptanceCriteria: string[]
  priority: 'urgent' | 'high' | 'medium' | 'low'
  exclusions: string[]
}

export const convertedBlueprints = {
  "restaurant": {
    "assumptions": [
      "The client will supply finalized copy, dish names/prices, and high-resolution photography before the content population phase.",
      "Table reservations will link or embed an existing reservation provider (or use email-routed booking requests) rather than building custom table-floor management.",
      "Online takeout food ordering, kitchen POS integration, and gift-card e-commerce checkout are excluded from this blueprint baseline.",
      "Up to two venue locations share one unified brand layout and CMS instance unless multi-brand theming is requested.",
      "Client staff accounts require CMS editorial login only; public diners do not create customer accounts on the website."
    ],
    "library": {
      "stack": "nextjs-editorial",
      "starter": "restaurant-site",
      "skills": [
        "authentication",
        "cms-content",
        "seo-accessibility",
        "deployment-handover"
      ],
      "components": [
        "menu-catalog",
        "reservation-booking",
        "locations-hours",
        "inquiry-intake"
      ],
      "quality": [
        "accessibility-wcag-aa",
        "security-baseline",
        "launch-readiness"
      ]
    },
    "base": [
      {
        "title": "Provision editorial CMS workspace with authenticated staff roles",
        "summary": "Configure Payload CMS backed by PostgreSQL with authenticated admin and editor roles, draft/publish states, media object storage, and on-demand Next.js route revalidation.",
        "acceptanceCriteria": [
          "Staff editors can sign in over HTTPS with HTTP-only session cookies and manage pages, menus, and hours without developer assistance.",
          "Unpublished CMS drafts are hidden from anonymous visitors while published updates revalidate affected routes automatically.",
          "Public API routes expose published editorial content only and reject unauthenticated mutations."
        ],
        "priority": "high",
        "exclusions": [
          "Public diner account registration or loyalty points wallets",
          "Arbitrary raw HTML/script layout builder for editors"
        ]
      },
      {
        "title": "Build CMS-managed menu catalog with dietary filtering",
        "summary": "Implement the menu-catalog component supporting multi-service menus (e.g., Dinner, Brunch, Drinks), sections, dietary tags, allergen notes, and out-of-stock/seasonal toggling.",
        "acceptanceCriteria": [
          "Editors can create, reorder, and toggle availability of menu sections and dishes in the CMS.",
          "Guests can switch service menus and filter dishes by dietary tags using mouse or keyboard.",
          "Menu views render cleanly on mobile and desktop and include a clean print-friendly view."
        ],
        "priority": "high",
        "exclusions": [
          "Online food ordering cart, checkout, or delivery courier dispatch",
          "Live POS inventory sync or kitchen ticket printing"
        ]
      },
      {
        "title": "Publish venue locations, regular hours, and holiday overrides",
        "summary": "Implement the locations-hours component displaying full address, contact details, transit/accessibility notes, regular hours, and scheduled holiday closure overrides evaluated in the venue's local timezone.",
        "acceptanceCriteria": [
          "Open/closed status and holiday banners reflect the venue local timezone accurately.",
          "Phone, email, and map directions links are accessible via keyboard and screen readers.",
          "Footer and header display consistent venue hours sourced from one CMS single source of truth."
        ],
        "priority": "high",
        "exclusions": [
          "Interactive custom delivery-zone polygon calculators"
        ]
      },
      {
        "title": "Complete local SEO, WCAG AA audit, and production launch handover",
        "summary": "Apply technical SEO metadata, Restaurant Schema.org JSON-LD, analytics with consent handling, existing-site 301 redirects, WCAG 2.1 AA audit fixes, and production Vercel cutover with client editor training.",
        "acceptanceCriteria": [
          "Public pages emit valid canonical URLs, OpenGraph tags, dynamic sitemap.xml, robots.txt, and Restaurant JSON-LD.",
          "Automated and manual accessibility checks confirm zero critical WCAG 2.1 AA violations on core flows.",
          "Production DNS, TLS, verified domain email sending, monitoring, and vault credential pointers pass the launch readiness checklist."
        ],
        "priority": "high",
        "exclusions": [
          "Paid search/social advertising campaign management after launch",
          "Ongoing monthly photography shoots or copywriting retainers"
        ]
      }
    ],
    "reservations": [
      {
        "title": "Integrate table reservation booking experience",
        "summary": "Implement the reservation-booking component either linking/embedding the client's third-party reservation widget per location or providing a validated native reservation request form with email confirmation.",
        "acceptanceCriteria": [
          "Guests can launch or submit a reservation request for a selected location, date, party size, and seating preference.",
          "Parties exceeding the configured table threshold see guidance redirecting them to the private events inquiry form.",
          "Native request submissions validate inputs server-side, block spam, and send host + guest email notifications."
        ],
        "priority": "high",
        "exclusions": [
          "Custom floor-plan table assignment or SMS waitlist automation",
          "Credit-card no-show penalty charging inside the website backend"
        ]
      }
    ],
    "events": [
      {
        "title": "Deliver private events and catering inquiry intake",
        "summary": "Implement the inquiry-intake component tailored for private dining, buyouts, and catering requests with structured event fields, anti-spam checks, and transactional notifications.",
        "acceptanceCriteria": [
          "Form collects contact details, preferred event date, estimated guest count, event format, and notes with inline accessible validation.",
          "Server handler enforces anti-spam protection (honeypot/Turnstile and rate limit) before sending email notifications.",
          "Successful submission renders a clear confirmation screen and sends an acknowledgement email to the inquirer."
        ],
        "priority": "medium",
        "exclusions": [
          "Self-serve room floorplan configurator or instant automated banquet quoting",
          "Online deposit payment collection unless scoped separately"
        ]
      }
    ]
  },
  "store": {
    "assumptions": [
      "The client operates in one primary settlement currency with flat-rate or zone-based shipping rules configured at launch.",
      "Online payments use hosted Stripe Checkout and signed Stripe webhooks; raw card data never touches the application server.",
      "Product catalog data (SKUs, prices, initial stock quantities, descriptions, and imagery) is provided in structured CSV/JSON before build completion.",
      "Customer accounts use email magic links or credential sign-in managed directly by the storefront without third-party enterprise SSO.",
      "Multi-warehouse ERP synchronization, split-vendor marketplace payouts, and recurring subscription billing are out of scope."
    ],
    "library": {
      "stack": "nextjs-postgres",
      "starter": "storefront-app",
      "skills": [
        "authentication",
        "cms-content",
        "payments-checkout",
        "seo-accessibility",
        "deployment-handover"
      ],
      "components": [
        "product-cart",
        "customer-account",
        "inquiry-intake"
      ],
      "quality": [
        "accessibility-wcag-aa",
        "security-baseline",
        "launch-readiness"
      ]
    },
    "base": [
      {
        "title": "Implement product catalog, collections, variants, and stock tracking",
        "summary": "Build PostgreSQL/Prisma models and Next.js server routes for collections, products, option variants, integer minor-unit prices, and active stock quantities with category filtering and search.",
        "acceptanceCriteria": [
          "Shoppers can browse collections, filter by category/attributes, and switch product variants seeing live price and stock availability.",
          "All product prices are stored as integer minor units paired with an ISO currency code.",
          "Out-of-stock variants are clearly labeled and blocked from cart addition."
        ],
        "priority": "high",
        "exclusions": [
          "Custom multi-warehouse ERP stock orchestration",
          "Digital license key generation or streaming media DRM"
        ]
      },
      {
        "title": "Provide editable merchandising blocks, banners, and policy pages",
        "summary": "Enable client editors to manage homepage hero/featured collections, promotional announcement bars, FAQ entries, and legal/shipping/return policy pages with selective Next.js cache revalidation.",
        "acceptanceCriteria": [
          "Client team can update promotional banners, featured product sets, and policy copy without code deployments.",
          "Optional announcement banners hide cleanly when inactive without leaving empty layout space.",
          "Policy and FAQ pages validate required SEO metadata and accessible heading hierarchy."
        ],
        "priority": "medium",
        "exclusions": [
          "Arbitrary drag-and-drop freeform visual page builder"
        ]
      },
      {
        "title": "Complete commerce SEO, WCAG AA verification, and production launch",
        "summary": "Implement dynamic Product Schema.org JSON-LD, canonical URLs, dynamic sitemap, noindex directives on cart/account/checkout routes, WCAG 2.1 AA remediation, and production Vercel + Stripe live cutover.",
        "acceptanceCriteria": [
          "Product and collection pages render valid canonical URLs, OpenGraph metadata, and Product/Offer JSON-LD while cart/account routes carry noindex.",
          "Automated and keyboard-only WCAG 2.1 AA checks pass across browsing, cart drawer, account login, and checkout handoff.",
          "Production Stripe webhook signing, domain DNS/TLS, SPF/DKIM email auth, backups, and vault credential pointers pass the launch readiness gate."
        ],
        "priority": "high",
        "exclusions": [
          "Ongoing paid acquisition campaigns or external marketplace feed optimization"
        ]
      }
    ],
    "checkout": [
      {
        "title": "Build persistent cart and idempotent Stripe Checkout fulfillment",
        "summary": "Implement the product-cart component supporting guest and authenticated carts, server-side line-total/shipping/tax recalculation, hosted Stripe Checkout sessions, and idempotent webhook order confirmation.",
        "acceptanceCriteria": [
          "Cart mutations validate requested quantities against available variant stock and persist across page reloads.",
          "Server computes subtotal, shipping, and tax strictly from database prices before creating the Stripe Checkout session.",
          "Signed Stripe webhook handler deduplicates provider event IDs, creates the paid Order, decrements stock atomically, and clears the cart."
        ],
        "priority": "high",
        "exclusions": [
          "Multi-vendor split payouts or marketplace seller onboarding",
          "Subscription recurring billing or buy-now-pay-later custom lender integrations"
        ]
      },
      {
        "title": "Configure transactional order emails and storefront inquiry intake",
        "summary": "Deliver transactional order confirmation and fulfillment status emails triggered after verified payment/shipment updates, plus an anti-spam inquiry-intake form for customer support and wholesale requests.",
        "acceptanceCriteria": [
          "Order confirmation emails dispatch automatically after verified Stripe checkout webhook completion with itemized totals and order number.",
          "Shipping/fulfillment status updates can trigger customer notification emails cleanly.",
          "Storefront inquiry intake validates inputs server-side, blocks spam, and routes requests to support with confirmation."
        ],
        "priority": "medium",
        "exclusions": [
          "Full helpdesk ticketing UI or live two-way support chat widget",
          "Automated carrier label printing hardware integrations"
        ]
      }
    ],
    "accounts": [
      {
        "title": "Implement customer authentication, cart merge, and order portal",
        "summary": "Implement the customer-account component using HTTP-only session cookies, rate-limited login/verification flows, guest cart merging on sign-in, saved shipping addresses, and customer-scoped order history.",
        "acceptanceCriteria": [
          "Authenticated customers can sign in, manage saved shipping addresses, and inspect only their own order receipts and statuses.",
          "Guest cart items merge cleanly into the customer's cart on login without losing quantities.",
          "Unauthenticated requests to account pages or mutations redirect or reject with 401."
        ],
        "priority": "high",
        "exclusions": [
          "Enterprise B2B multi-approver purchasing workflows or net-terms invoicing"
        ]
      }
    ]
  }
}
