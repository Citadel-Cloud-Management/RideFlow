import { useState } from 'react';

interface PricingTier {
  readonly name: string;
  readonly price: string;
  readonly period: string;
  readonly description: string;
  readonly features: readonly string[];
  readonly cta: string;
  readonly highlighted: boolean;
  readonly badge?: string;
}

const PRICING_TIERS: readonly PricingTier[] = [
  {
    name: 'Starter',
    price: '$99',
    period: '/month',
    description: 'Launch your ride-hailing platform in days',
    features: [
      '1,000 rides/month included',
      'Up to 25 drivers',
      'Rider web app',
      'Stripe payments',
      'Basic analytics dashboard',
      'Community support',
      'API read access',
      '99.5% uptime SLA',
    ],
    cta: 'Start Free Trial',
    highlighted: false,
  },
  {
    name: 'Growth',
    price: '$499',
    period: '/month',
    description: 'Scale operations with advanced features',
    features: [
      '10,000 rides/month included',
      'Up to 250 drivers',
      'Rider + Driver web apps',
      'Stripe + 1 additional gateway',
      'Advanced analytics + exports',
      'Surge pricing engine',
      'Full white-label branding',
      'Email support (48h SLA)',
      'Full API access',
      '99.9% uptime SLA',
    ],
    cta: 'Start Free Trial',
    highlighted: true,
    badge: 'Most Popular',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'Enterprise-grade with dedicated support',
    features: [
      'Unlimited rides',
      'Unlimited drivers',
      'Full app suite + mobile',
      'All 5 payment gateways',
      'Custom BI + API + webhooks',
      'AI matching + fraud detection',
      'Ride pooling + negotiation',
      'Dedicated CSM + Slack channel',
      'SOC 2 + HIPAA + PCI compliance',
      '99.99% uptime SLA',
      'Custom integrations',
    ],
    cta: 'Contact Sales',
    highlighted: false,
  },
] as const;

const STATS = [
  { label: 'Rides Processed', value: '10M+' },
  { label: 'Active Drivers', value: '50K+' },
  { label: 'Uptime', value: '99.99%' },
  { label: 'Countries', value: '30+' },
] as const;

const FEATURES = [
  {
    title: 'Real-Time Matching',
    description: 'AI-powered driver-rider matching with proximity, rating, and demand-aware algorithms.',
    icon: '🎯',
  },
  {
    title: 'Multi-Payment Gateway',
    description: 'Stripe, PayPal, Braintree, Paystack, and Flutterwave — accept payments globally on day one.',
    icon: '💳',
  },
  {
    title: 'Dynamic Pricing',
    description: 'Automated surge pricing based on real-time supply and demand in each zone.',
    icon: '📈',
  },
  {
    title: 'White-Label Ready',
    description: 'Your brand, your domain, your apps. Fully customizable rider and driver experiences.',
    icon: '🏷️',
  },
  {
    title: 'Fraud Detection',
    description: 'ML-powered fraud prevention with velocity checks, device fingerprinting, and anomaly detection.',
    icon: '🛡️',
  },
  {
    title: 'Fleet Analytics',
    description: 'Real-time dashboards for revenue, utilization, driver performance, and operational KPIs.',
    icon: '📊',
  },
] as const;

export function LandingPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (email.trim()) {
      setSubmitted(true);
    }
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-gray-100 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="text-2xl font-bold text-gray-900">
            Ride<span className="text-blue-600">Flow</span>
          </div>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#features" className="text-sm text-gray-600 hover:text-gray-900">Features</a>
            <a href="#pricing" className="text-sm text-gray-600 hover:text-gray-900">Pricing</a>
            <a href="#faq" className="text-sm text-gray-600 hover:text-gray-900">FAQ</a>
            <a href="/login" className="text-sm text-gray-600 hover:text-gray-900">Sign In</a>
            <a href="/signup" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Start Free Trial
            </a>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-32 pb-20">
        <div className="mx-auto max-w-7xl px-6 text-center">
          <div className="mx-auto max-w-4xl">
            <div className="mb-6 inline-flex items-center rounded-full bg-blue-50 px-4 py-1.5 text-sm text-blue-700">
              Now in public beta — 14-day free trial, no credit card required
            </div>
            <h1 className="mb-6 text-5xl font-bold tracking-tight text-gray-900 sm:text-6xl lg:text-7xl">
              Launch Your Ride-Hailing
              <span className="text-blue-600"> Platform in Days</span>
            </h1>
            <p className="mb-10 text-xl text-gray-600">
              Production-ready ride-hailing infrastructure with 19 microservices,
              AI-powered matching, multi-payment processing, and enterprise compliance.
              Stop building from scratch — start competing.
            </p>
          </div>
          <form onSubmit={handleEmailSubmit} className="mx-auto flex max-w-md gap-3">
            {submitted ? (
              <div className="w-full rounded-lg bg-green-50 p-4 text-green-700">
                Check your inbox — we sent you a trial link.
              </div>
            ) : (
              <>
                <input
                  type="email"
                  placeholder="Enter your work email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  aria-label="Work email address"
                  className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="submit"
                  className="whitespace-nowrap rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                >
                  Start Free Trial
                </button>
              </>
            )}
          </form>
          <p className="mt-4 text-sm text-gray-500">
            No credit card required. 14-day trial. Cancel anytime.
          </p>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-gray-100 bg-gray-50 py-12">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 md:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="text-center">
              <div className="text-3xl font-bold text-gray-900">{stat.value}</div>
              <div className="mt-1 text-sm text-gray-600">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-16 text-center">
            <h2 className="text-3xl font-bold text-gray-900 sm:text-4xl">
              Everything You Need to Compete with Uber
            </h2>
            <p className="mt-4 text-lg text-gray-600">
              19 production-ready microservices. Zero infrastructure to build.
            </p>
          </div>
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="rounded-xl border border-gray-200 p-6 transition hover:shadow-lg">
                <div className="mb-4 text-3xl">{feature.icon}</div>
                <h3 className="mb-2 text-lg font-semibold text-gray-900">{feature.title}</h3>
                <p className="text-gray-600">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-gray-50 py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-16 text-center">
            <h2 className="text-3xl font-bold text-gray-900 sm:text-4xl">
              Simple, Transparent Pricing
            </h2>
            <p className="mt-4 text-lg text-gray-600">
              Start free. Scale as you grow. No hidden fees.
            </p>
          </div>
          <div className="grid gap-8 lg:grid-cols-3">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`relative rounded-2xl bg-white p-8 shadow-sm ${
                  tier.highlighted
                    ? 'ring-2 ring-blue-600 shadow-lg'
                    : 'border border-gray-200'
                }`}
              >
                {tier.badge && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1 text-sm font-medium text-white">
                    {tier.badge}
                  </div>
                )}
                <h3 className="text-xl font-semibold text-gray-900">{tier.name}</h3>
                <p className="mt-2 text-sm text-gray-600">{tier.description}</p>
                <div className="mt-6">
                  <span className="text-4xl font-bold text-gray-900">{tier.price}</span>
                  <span className="text-gray-600">{tier.period}</span>
                </div>
                <a
                  href={tier.name === 'Enterprise' ? '/contact' : '/signup'}
                  className={`mt-8 block w-full rounded-lg py-3 text-center font-medium transition ${
                    tier.highlighted
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-gray-100 text-gray-900 hover:bg-gray-200'
                  }`}
                >
                  {tier.cta}
                </a>
                <ul className="mt-8 space-y-3">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-3 text-sm text-gray-600">
                      <svg className="mt-0.5 h-4 w-4 flex-shrink-0 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-3xl font-bold text-gray-900 sm:text-4xl">
            Ready to Launch Your Platform?
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            Join operators in 30+ countries who chose RideFlow over building from scratch.
          </p>
          <div className="mt-10">
            <a
              href="/signup"
              className="inline-block rounded-lg bg-blue-600 px-8 py-4 text-lg font-medium text-white hover:bg-blue-700"
            >
              Start Your 14-Day Free Trial
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-gray-50 py-12">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid gap-8 md:grid-cols-4">
            <div>
              <div className="text-lg font-bold text-gray-900">RideFlow</div>
              <p className="mt-2 text-sm text-gray-600">
                Production-ready ride-hailing platform-as-a-service.
              </p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900">Product</h4>
              <ul className="mt-3 space-y-2 text-sm text-gray-600">
                <li><a href="#features" className="hover:text-gray-900">Features</a></li>
                <li><a href="#pricing" className="hover:text-gray-900">Pricing</a></li>
                <li><a href="/docs" className="hover:text-gray-900">API Docs</a></li>
                <li><a href="/changelog" className="hover:text-gray-900">Changelog</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900">Company</h4>
              <ul className="mt-3 space-y-2 text-sm text-gray-600">
                <li><a href="/about" className="hover:text-gray-900">About</a></li>
                <li><a href="/blog" className="hover:text-gray-900">Blog</a></li>
                <li><a href="/careers" className="hover:text-gray-900">Careers</a></li>
                <li><a href="/contact" className="hover:text-gray-900">Contact</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900">Legal</h4>
              <ul className="mt-3 space-y-2 text-sm text-gray-600">
                <li><a href="/privacy" className="hover:text-gray-900">Privacy Policy</a></li>
                <li><a href="/terms" className="hover:text-gray-900">Terms of Service</a></li>
                <li><a href="/dpa" className="hover:text-gray-900">DPA</a></li>
                <li><a href="/security" className="hover:text-gray-900">Security</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-12 border-t border-gray-200 pt-8 text-center text-sm text-gray-500">
            &copy; {new Date().getFullYear()} RideFlow. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
