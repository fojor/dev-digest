export interface HttpClient {
  get(url: string): Promise<{ status: number; body: unknown }>;
}

export interface Quote {
  symbol: string;
  price: number;
  currency: string;
}

export function formatPrice(quote: Quote): string {
  const amount = quote.price.toFixed(2);
  return quote.currency === 'USD' ? `$${amount}` : `${amount} ${quote.currency}`;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class PriceService {
  private cache = new Map<string, { quote: Quote; at: number }>();

  constructor(
    private readonly http: HttpClient,
    private readonly opts: { retries: number; baseDelayMs: number; cacheTtlMs: number } = {
      retries: 3,
      baseDelayMs: 200,
      cacheTtlMs: 60_000,
    },
  ) {}

  async getQuote(symbol: string): Promise<Quote> {
    const key = symbol.toUpperCase();
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < this.opts.cacheTtlMs) {
      return cached.quote;
    }
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.opts.retries; attempt++) {
      if (attempt > 0) {
        await sleep(this.opts.baseDelayMs * 2 ** (attempt - 1));
      }
      try {
        const res = await this.http.get(`/quotes/${key}`);
        if (res.status === 404) {
          throw new Error(`unknown symbol ${key}`);
        }
        if (res.status >= 500) {
          lastError = new Error(`upstream ${res.status}`);
          continue;
        }
        const quote = res.body as Quote;
        this.cache.set(key, { quote, at: Date.now() });
        return quote;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('unknown symbol')) throw err;
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('request failed');
  }

  async getDisplayPrice(symbol: string): Promise<string> {
    return formatPrice(await this.getQuote(symbol));
  }
}
