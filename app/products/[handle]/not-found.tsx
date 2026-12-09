import Link from 'next/link';

const TOP_CATEGORIES = [
  { href: '/horse', label: 'Horse' },
  { href: '/rider', label: 'Rider' },
  { href: '/clothing', label: 'Clothing' },
  { href: '/pet', label: 'Pet' },
  { href: '/accessories', label: 'Accessories' },
  { href: '/brands', label: 'Shop by Brand' },
] as const;

export default function ProductNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-gray-500">404 — Product Unavailable</p>
      <h1 className="mt-3 text-3xl font-bold text-gray-900 sm:text-4xl">
        This product is no longer available
      </h1>
      <p className="mt-4 text-base text-gray-600">
        The item you&apos;re looking for has been discontinued or removed from our catalogue.
        Try searching for a similar product or browse our main categories below.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/search"
          className="rounded-full bg-gray-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
        >
          Search Products
        </Link>
        <Link
          href="/"
          className="rounded-full border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-900 transition hover:bg-gray-50"
        >
          Back to Home
        </Link>
      </div>

      <section className="mt-12 border-t border-gray-200 pt-8" aria-label="Browse categories">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
          Browse by Category
        </h2>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">
          {TOP_CATEGORIES.map((cat) => (
            <Link
              key={cat.href}
              href={cat.href}
              className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 transition hover:border-gray-400 hover:bg-gray-50"
            >
              {cat.label}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
