import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const base = { DATABASE_URL: 'postgresql://x@localhost/x', JWT_ACCESS_SECRET: 'x'.repeat(48) };

describe('parseEnv', () => {
  it('refuses to start with a short JWT secret', () => {
    expect(() => parseEnv({ ...base, JWT_ACCESS_SECRET: 'secret' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('keeps CORS closed and trusts only private proxies by default', () => {
    const env = parseEnv({ ...base, TRUST_PROXY: '', CORS_ORIGINS: '' });
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.TRUST_PROXY).toBe('loopback, linklocal, uniquelocal');
    expect(env.DEMO_SEED).toBe(false);
  });

  it('parses a hop count and an origin list', () => {
    const env = parseEnv({ ...base, TRUST_PROXY: '2', CORS_ORIGINS: 'https://a.example, https://b.example' });
    expect(env.TRUST_PROXY).toBe(2);
    expect(env.CORS_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('rejects trusting every proxy and malformed origins', () => {
    expect(() => parseEnv({ ...base, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ ...base, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
  });

  it('listens on the PORT a host injects unless API_PORT is set', () => {
    expect(parseEnv({ ...base, PORT: '10000' }).API_PORT).toBe(10000);
    expect(parseEnv({ ...base, PORT: '10000', API_PORT: '3000' }).API_PORT).toBe(3000);
  });
});
