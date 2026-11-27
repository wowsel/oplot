export declare const FRESH: readonly string[];
export declare function strategyFor(url: string, scope: string, shell: readonly string[]): 'network-first' | 'cache-first' | 'cache-on-use' | 'pass';
export declare const storeName: (build: string) => string;
export declare const staleStores: (names: readonly string[], build: string) => string[];
