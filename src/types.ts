import type { Board, BoardQuote, Member, Directory } from "../electron/types"
export type { Board, BoardQuote, Member, Directory }
export type Market = 'SH' | 'SZ' | 'BJ' | 'HK'
export interface WatchItem { market: Market; code: string; name: string; hidden?: boolean; groupId?: string; costPrice?: number; holdingLots?: number; lotSize?: number }
export interface TrendPoint { time: string; value: number }
export interface IntradayPoint { time: string; open: number; close: number; high: number; low: number; volume: number; amount: number; average: number }
export interface OrderLevel { price: number; volume: number }
export interface InstitutionActivity { score: number | null; level: '样本不足' | '偏低' | '一般' | '活跃' | '高度活跃'; direction: 'inflow' | 'outflow' | 'neutral'; largeTradeAmount: number; netAmount: number; largeTradeRatio: number; largeTradeCount: number; activeMinuteRatio: number; sampleCount: number; coverageMinutes: number; confidence: number; threshold: number }
export interface QuantActivity { score: number | null; level: '样本不足' | '偏低' | '一般' | '活跃' | '高度活跃'; direction: 'inflow' | 'outflow' | 'neutral'; orderImbalance: number; tradesPerMinute: number; regularity: number; alternationRatio: number; smallTradeRatio: number; confidence: number }
export interface KlinePoint { date: string; open: number; close: number; high: number; low: number; volume: number; amount: number }
export interface Quote {
  market: Market; code: string; name: string; price: number | null; previousClose: number | null;
  change: number | null; changePercent: number | null; mainNetInflow: number | null; mainNetRatio: number | null;
  superLargeNet: number | null; largeNet: number | null; amount: number | null; volumeRatio: number | null; actualTurnoverRate: number | null;
  bid1Price: number | null; bid1Volume: number | null; ask1Price: number | null; ask1Volume: number | null;
  bids?: OrderLevel[]; asks?: OrderLevel[];
  updatedAt: string; fundsUpdatedAt?: string; status: 'live' | 'delayed' | 'offline';
}
export interface TradePrint { time: string; price: number; volume: number; side: 1 | 2 | 4 }
export interface DetailData { intraday: IntradayPoint[]; price: TrendPoint[]; averagePrice: TrendPoint[]; capital: TrendPoint[]; minuteCapital: TrendPoint[]; trades: TradePrint[]; institutionActivity: InstitutionActivity; quantActivity: QuantActivity; flow5m: number | null; flow10m: number | null; flow5mTradeCount: number; flow10mTradeCount: number; flowCoverageMinutes: number; klines: KlinePoint[]; updatedAt: string; tradesUpdatedAt?: string; tradeDate?: string; book?: Pick<Quote, 'bid1Price' | 'bid1Volume' | 'ask1Price' | 'ask1Volume' | 'bids' | 'asks' | 'updatedAt'> }
export interface HotRankItem extends Quote { rank: number; rankChange: number }
export interface SectorRankItem { code: string; name: string; kind: 'industry' | 'concept'; changePercent: number | null; mainNetInflow: number | null; mainNetRatio: number | null }
export type SectorLeaderLabel = '涨幅龙头' | '人气龙头' | '资金龙头'
export interface SectorStockItem extends Quote { leaderLabels: SectorLeaderLabel[]; popularityRank: number | null }
export type AlertMetric = 'priceAbove' | 'priceBelow' | 'changeAbove' | 'changeBelow'
export type WatchSortMode = 'manual' | 'change' | 'mainFlow' | 'flow5m' | 'flow10m' | 'volumeRatio' | 'profit'
export interface PriceAlert { id: string; secid: string; metric: AlertMetric; threshold: number; enabled: boolean; lastTriggered?: number }
export interface TodoItem { id: string; text: string; tag: string; completed: boolean; createdAt: string; completedAt?: string }
export interface TodoLog { id: string; savedAt: string; items: TodoItem[] }
export interface Settings {
  refreshMs: number; idleRefreshMs: number; opacity: number; theme: 'dark' | 'light'; colorMode: 'cn' | 'global'; tickerShortcut: string; notesShortcut: string; hideShortcut: string;
  notifications: boolean; launchAtLogin: boolean; locked: boolean; paused: boolean;
  commissionRate: number; minimumCommission: number; stampDutyRate: number;
  compactMode: boolean; positionsFirst: boolean; watchSortMode: WatchSortMode; largeOrderThreshold: number;
  autoHideEdge: boolean;
}
export interface WatchGroup { id: string; name: string }
export interface AppState { boards: Board[]; watchGroups: WatchGroup[]; watchlist: WatchItem[]; alerts: PriceAlert[]; todos: string; todoItems: TodoItem[]; todoLogs: TodoLog[]; settings: Settings; windowBounds?: { x: number; y: number; width: number; height: number } }
export interface SearchResult { market: Market; code: string; name: string }

export interface MarketFloatAPI {
  boardDirectory(): Promise<Directory>; boardQuotes(codes: string[]): Promise<BoardQuote[]>; boardMembers(code: string): Promise<{ items: Member[]; total: number; delayed: boolean }>; setPinned(value: boolean): Promise<void>
  loadState(): Promise<AppState>; saveState(patch: Partial<AppState>): Promise<AppState>;
  fetchQuotes(items: WatchItem[]): Promise<Quote[]>; fetchDetail(item: WatchItem, scope?: 'full' | 'live' | 'history', largeOrderThreshold?: number): Promise<DetailData>;
  fetchHotRank(): Promise<HotRankItem[]>; fetchSectorRank(): Promise<SectorRankItem[]>; fetchSectorStocks(sector: SectorRankItem): Promise<SectorStockItem[]>;
  searchStocks(query: string): Promise<SearchResult[]>; toggleDecoy(): Promise<boolean>; setDecoy(value: boolean): Promise<boolean>;
  setWindowOpacity(value: number): Promise<void>; setWindowLocked(value: boolean): Promise<void>; setAutoHideEdge(value: boolean): Promise<void>;
  exportConfig(): Promise<{ ok: boolean; path?: string; error?: string }>;
  importConfig(): Promise<{ ok: boolean; state?: AppState; error?: string }>;
  updateShortcut(tickerValue: string, notesValue: string, hideValue: string): Promise<{ ok: boolean; error?: string; values: Partial<Pick<Settings, 'tickerShortcut' | 'notesShortcut' | 'hideShortcut'>> }>;
  shortcutStatus(): Promise<{ values: Partial<Pick<Settings, 'tickerShortcut' | 'notesShortcut' | 'hideShortcut'>>; error?: string }>;
  setLaunchAtLogin(value: boolean): Promise<void>;
  notify(title: string, body: string): Promise<void>; hideWindow(): Promise<void>; quit(): Promise<void>;
  onDecoyChanged(callback: (value: boolean) => void): () => void;
}

declare global { interface Window { marketFloat: MarketFloatAPI } }
