interface CacheEntry {
    data: any;
    timestamp: number;
    expiresAt: number;
}

interface CacheOptions {
    ttl?: number; // Time to live in milliseconds
    forceRefresh?: boolean;
}

class FetchCache {
    private cache: Map<string, CacheEntry> = new Map();
    private defaultTTL: number = 5 * 60 * 1000; // 5 minutes default

    /**
     * Cached fetch wrapper
     * @param url - The URL to fetch
     * @param options - Fetch options and cache options
     * @returns Promise with the response data
     */
    async fetch(url: string, options: RequestInit & CacheOptions = {}): Promise<any> {
        const { ttl = this.defaultTTL, forceRefresh = false, ...fetchOptions } = options;
        const cacheKey = this.getCacheKey(url, fetchOptions);

        // Check if we should use cache
        if (!forceRefresh && this.has(cacheKey)) {
            const cached = this.get(cacheKey);
            if (cached) {
                console.log(`[FetchCache] Cache hit for ${url}`);
                return cached;
            }
        }

        console.log(`[FetchCache] Cache miss for ${url}, fetching...`);

        // Fetch fresh data
        try {
            const response = await fetch(url, fetchOptions);

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();

            // Store in cache
            this.set(cacheKey, data, ttl);

            return data;
        } catch (error) {
            console.error(`[FetchCache] Error fetching ${url}:`, error);
            throw error;
        }
    }

    /**
     * Check if a cache entry exists and is valid
     */
    private has(key: string): boolean {
        const entry = this.cache.get(key);
        if (!entry) return false;

        // Check if expired
        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            return false;
        }

        return true;
    }

    /**
     * Get cached data
     */
    private get(key: string): any | null {
        const entry = this.cache.get(key);
        if (!entry) return null;

        // Check if expired
        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            return null;
        }

        return entry.data;
    }

    /**
     * Store data in cache
     */
    private set(key: string, data: any, ttl: number): void {
        const now = Date.now();
        this.cache.set(key, {
            data,
            timestamp: now,
            expiresAt: now + ttl,
        });
    }

    /**
     * Generate cache key from URL and options
     */
    private getCacheKey(url: string, options: RequestInit): string {
        const method = options.method || 'GET';
        const body = options.body ? JSON.stringify(options.body) : '';
        return `${method}:${url}:${body}`;
    }

    /**
     * Clear specific cache entry
     */
    invalidate(url: string, options: RequestInit = {}): void {
        const cacheKey = this.getCacheKey(url, options);
        this.cache.delete(cacheKey);
        console.log(`[FetchCache] Invalidated cache for ${url}`);
    }

    /**
     * Clear all cache
     */
    clear(): void {
        this.cache.clear();
        console.log('[FetchCache] Cleared all cache');
    }

    /**
     * Get cache statistics
     */
    getStats(): { size: number; entries: string[] } {
        return {
            size: this.cache.size,
            entries: Array.from(this.cache.keys()),
        };
    }

    /**
     * Clean up expired entries
     */
    cleanup(): void {
        const now = Date.now();
        let cleaned = 0;

        for (const [key, entry] of this.cache.entries()) {
            if (now > entry.expiresAt) {
                this.cache.delete(key);
                cleaned++;
            }
        }

        if (cleaned > 0) {
            console.log(`[FetchCache] Cleaned up ${cleaned} expired entries`);
        }
    }
}

// Export singleton instance
export const fetchCache = new FetchCache();

// Auto cleanup every 5 minutes
setInterval(() => {
    fetchCache.cleanup();
}, 5 * 60 * 1000);
