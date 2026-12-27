// Load test for the public pages. Start a production server first, then for example:
//   k6 run -e BASE_URL=http://localhost:3000 -e VUS=100 load/browse.js
import http from "k6/http";
import { check, sleep } from "k6";

const base = __ENV.BASE_URL || "http://localhost:3000";
const vus = Number(__ENV.VUS || 50);
const think = Number(__ENV.THINK || 3); // Average seconds a visitor looks at a page. 0 finds the ceiling.
const tail = Number(__ENV.TAIL || 0); // Seeded --count. One product visit in five then goes to a random, rarely seen product.

const page = (name) => `http_req_duration{page:${name}}`;
export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      // Visitors arrive over ten seconds. Opening every connection in one instant tests the operating system instead.
      stages: [
        { duration: "10s", target: vus },
        { duration: __ENV.DURATION || "20s", target: vus },
      ],
      gracefulRampDown: "0s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.001"],
    [page("home")]: ["p(95)<500"],
    [page("category")]: ["p(95)<500"],
    [page("product")]: ["p(95)<500"],
    [page("more")]: ["p(95)<500"],
    [page("search")]: ["p(95)<800"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

const categories = ["birthday", "weddings", "pets", "romantic", "anniversary", "thank-you"];
const words = ["rose", "chocolate box", "balloon", "teddy", "candle", "coffee", "spa gift", "music", "birth", "hamper"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Collects the best sellers, which receive most of the product visits. */
export function setup() {
  const slugs = [];
  let cursor = "";
  for (let i = 0; i < 40 && cursor !== null; i++) {
    const response = http.get(`${base}/api/products?sort=popular${cursor && `&cursor=${cursor}`}`, { tags: { page: "setup" } });
    const body = response.json();
    slugs.push(...body.products.map((product) => product.slug));
    cursor = body.nextCursor;
  }
  return { slugs };
}

export default function browse({ slugs }) {
  const roll = Math.random();
  // Each request poses as a different visitor, so the per-address limits do not apply.
  const ip = `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
  const visit = (name, path) =>
    http.get(base + path, { tags: { page: name, name }, headers: { "x-forwarded-for": ip, "accept-encoding": "gzip" } });
  let response;
  if (roll < 0.35) response = visit("home", "/");
  else if (roll < 0.6) response = visit("category", `/categories/${pick(categories)}`);
  else if (roll < 0.85) {
    const slug = tail && Math.random() < 0.2 ? `load-test-${1 + Math.floor(Math.random() * tail)}` : pick(slugs);
    response = visit("product", `/products/${slug}`);
  } else if (roll < 0.95) response = visit("more", `/api/products?category=${pick(categories)}&sort=${pick(["popular", "newest", "price-asc"])}`);
  else response = visit("search", `/search?q=${encodeURIComponent(pick(words))}`);
  check(response, { "status is 200": (r) => r.status === 200 });
  if (think) sleep(Math.random() * 2 * think);
}
