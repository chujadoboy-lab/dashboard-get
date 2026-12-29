import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// 시트는 비공개이므로 대시보드(Apps Script)가 납기·상호·품목·후가공만 보내 줍니다.
// TV에서 대시보드 비밀번호를 한 번 넣으면 이 목록만 볼 수 있는 입장권을 받아 그 TV에 저장합니다.
// 비밀번호는 저장하지 않고, 이 코드에도 적지 않습니다.
const CONFIG = {
  api: import.meta.env.VITE_ORDERS_API ||
    'https://script.google.com/macros/s/AKfycbyjUEUa-k5VcmPvLNNWO-UPfW5M6qsgYPiga4yHMqVg-p-sQP3CePpRgFniBDWcUGfE/exec',
  ticketKey: 'designget-tv-ticket',
  refreshMilliseconds: 30_000,
  visibleLimit: 10,
};

interface Order {
  index: number;
  due: string;
  company: string;
  item: string;
  finishing: string;
}

interface OrdersResponse {
  ok: boolean;
  reason?: string;
  orders?: Order[];
}

function readTicket(): string {
  try { return window.localStorage.getItem(CONFIG.ticketKey) || ''; } catch { return ''; }
}

function saveTicket(ticket: string) {
  try { window.localStorage.setItem(CONFIG.ticketKey, ticket); } catch { /* 저장이 막힌 TV는 켤 때마다 넣습니다. */ }
}

// 비밀번호가 주소에 남지 않도록 본문으로 보냅니다.
async function requestTicket(pin: string): Promise<string> {
  let body: { ok?: boolean; ticket?: string; message?: string };
  try {
    const response = await fetch(CONFIG.api, { method: 'POST', body: JSON.stringify({ action: 'tv.login', pin }) });
    body = await response.json();
  } catch {
    throw new Error('대시보드에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.');
  }
  if (!body.ok || !body.ticket) throw new Error(body.message || '연결하지 못했습니다.');
  return body.ticket;
}

function sortOrders(orders: Order[]): Order[] {
  const sortDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '9999-99-99';
  return orders
    .map((order) => ({
      index: order.index, due: order.due || '-', company: order.company || '-',
      item: order.item || '-', finishing: order.finishing || '-',
    }))
    .sort((a, b) => sortDate(a.due).localeCompare(sortDate(b.due)) || b.index - a.index);
}

// 납기가 지났거나 오늘(한국 시간)인지 봅니다. 날짜가 없는 주문은 넣지 않습니다.
function isUrgent(due: string): boolean {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(due) && due <= today;
}

// 대시보드는 '품목 · 건명'으로 보내 줍니다.
function splitItem(text: string): [string, string] {
  const at = text.indexOf(' · ');
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 3)];
}

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map((part) => [part.type, part.value]));
  return (
    <time className="dg-tv-clock" dateTime={now.toISOString()}>
      {parts.year}년 {parts.month}월 {parts.day}일 {parts.weekday}
      <span>{parts.hour}:{parts.minute}</span>
    </time>
  );
}

const STYLES = `
:root { color-scheme: dark; }
html, body, #root {
  margin: 0 !important; padding: 0 !important; width: 100% !important;
  height: 100% !important; max-width: none !important; min-width: 0 !important;
  overflow: hidden !important; background: #1e293b !important;
}
body, #root { display: block !important; text-align: left !important; }
.dg-tv, .dg-tv * { box-sizing: border-box; }
.dg-tv {
  --tv-font: clamp(20px, 1.45vw, 56px);
  position: fixed; inset: 0; z-index: 9999; width: 100%; height: 100%;
  display: flex; flex-direction: column; gap: clamp(14px, 1.2vw, 46px);
  padding: clamp(20px, 2vw, 76px); overflow: hidden;
  background: #1e293b; color: #f8fafc;
  font-family: Pretendard, 'Noto Sans KR', 'Malgun Gothic', system-ui, sans-serif;
  font-weight: 700; line-height: 1.45; text-align: left;
}
.dg-tv-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-shrink: 0; }
.dg-tv-heading { display: flex; align-items: center; gap: clamp(12px, 1vw, 38px); white-space: nowrap; }
.dg-tv h1 { margin: 0; color: #f8fafc; font-size: clamp(26px, 1.85vw, 72px); font-weight: 700; line-height: 1.3; }
.dg-tv-icon { width: 1em; height: 1em; border: 3px solid #60a5fa; border-radius: 50%; position: relative; font-size: clamp(26px, 1.85vw, 72px); flex-shrink: 0; }
.dg-tv-icon::before { content: ''; position: absolute; left: 46%; top: 16%; height: 34%; width: 3px; background: #60a5fa; }
.dg-tv-icon::after { content: ''; position: absolute; left: 46%; top: 46%; width: 28%; height: 3px; background: #60a5fa; transform: rotate(28deg); transform-origin: left center; }
.dg-tv-count { border-radius: 999px; background: #233b70; color: #93c5fd; font-size: var(--tv-font); padding: .3em .85em; font-variant-numeric: tabular-nums; }
.dg-tv-clock { display: block; white-space: nowrap; border: 1px solid #475569; border-radius: 9px; background: #334155; padding: .45em .9em; font-size: clamp(16px, 1.25vw, 48px); font-variant-numeric: tabular-nums; }
.dg-tv-clock span { color: #60a5fa; margin-left: .5em; }
.dg-tv-board { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.dg-tv-table { width: 100%; margin: 0; border-collapse: collapse; table-layout: fixed; font-size: var(--tv-font); }
.dg-tv-table th { text-align: left; font-weight: 700; color: #93c5fd; border-bottom: 2px solid #3b82f6; padding: .2em 1em .5em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dg-tv-row { height: var(--tv-row-height, clamp(42px, 3vw, 116px)); }
.dg-tv-table td { padding: 0 1em; border-bottom: 1px solid #475569; line-height: 1.45; vertical-align: middle; overflow: hidden; font-weight: 700; }
.dg-tv-table tr:last-child td { border-bottom: 0; }
.dg-tv-table td:first-child { font-variant-numeric: tabular-nums; }
.dg-tv-cell { display: block; width: 100%; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.dg-tv-empty { margin: 0; padding: 12vh 1em; text-align: center; color: #94a3b8; font-size: var(--tv-font); }
.dg-tv-bottom { position: absolute; bottom: 4px; left: 2vw; right: 2vw; display: flex; justify-content: space-between; align-items: center; gap: 16px; min-height: 1.4em; flex-shrink: 0; color: #94a3b8; font-size: clamp(14px, .95vw, 36px); }
/* 오늘까지 할 일: 맨 위에 모인 줄을 박스 하나로 묶습니다. */
.dg-tv-row.urgent td:first-child { border-left: 4px solid #fbbf24; }
.dg-tv-row.urgent td:last-child { border-right: 4px solid #fbbf24; }
.dg-tv-row.urgent-first td { border-top: 4px solid #fbbf24; }
.dg-tv-table tr.urgent-last td { border-bottom: 4px solid #fbbf24; }
.dg-tv-count.urgent { background: #fbbf24; color: #1e293b; }
.dg-tv-slash { color: #64748b; margin: 0 .45em; }
.dg-tv-login { margin: auto; width: min(90%, 560px); display: grid; gap: 18px; font-size: clamp(20px, 1.6vw, 48px); }
.dg-tv-login input { width: 100%; padding: .6em .8em; border: 2px solid #475569; border-radius: 12px; background: #0f172a; color: #f8fafc; font: inherit; }
.dg-tv-login input:focus { outline: none; border-color: #60a5fa; }
.dg-tv-login button { padding: .6em; border: 0; border-radius: 12px; background: #2563eb; color: #fff; font: inherit; cursor: pointer; }
.dg-tv-login button:focus { outline: 4px solid #93c5fd; }
.dg-tv-error { color: #fbbf24; margin: 0; font-weight: 500; }
@media (max-width: 850px) {
  .dg-tv { padding: 16px; }
  .dg-tv-header { align-items: flex-start; flex-wrap: wrap; gap: 12px; }
  .dg-tv-clock { margin-left: auto; }
  .dg-tv-table th, .dg-tv-table td { padding-inline: .5em; }
}
`;

function Columns() {
  return (
    <colgroup>
      <col style={{ width: '17%' }} /><col style={{ width: '20%' }} />
      <col style={{ width: '48%' }} /><col style={{ width: '15%' }} />
    </colgroup>
  );
}

function LoginForm({ onEnter }: { onEnter: (ticket: string) => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submit = async () => {
    if (!pin || busy) return;
    setBusy(true);
    setMessage('');
    try {
      onEnter(await requestTicket(pin));
    } catch (error) {
      setPin('');
      setMessage((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <>
      <style>{STYLES}</style>
      <main className="dg-tv">
        <form className="dg-tv-login" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <h1>작업 대기 목록</h1>
          <label htmlFor="tv-pin">대시보드 비밀번호를 넣어 주세요.</label>
          <input id="tv-pin" type="password" autoFocus autoComplete="off" value={pin} onChange={(event) => setPin(event.target.value)} />
          <button type="submit" disabled={busy}>{busy ? '확인 중' : '연결'}</button>
          {message && <p className="dg-tv-error" role="alert">{message}</p>}
        </form>
      </main>
    </>
  );
}

export default function App() {
  const [ticket, setTicket] = useState(readTicket);
  const change = (value: string) => { saveTicket(value); setTicket(value); };
  // 대시보드 비밀번호가 바뀌면 입장권이 거절되어 다시 묻습니다.
  return ticket ? <Board ticket={ticket} onRejected={() => change('')} /> : <LoginForm onEnter={change} />;
}

function Board({ ticket, onRejected }: { ticket: string; onRejected: () => void }) {
  const rejectedRef = useRef(onRejected);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLTableSectionElement>(null);

  useLayoutEffect(() => {
    const board = boardRef.current;
    const header = headerRef.current;
    if (!board || !header) return;
    const measure = () => {
      // 화면의 실제 목록 높이를 10줄에 배분해 마지막 줄이 잘리지 않게 합니다.
      const preferredFont = Math.min(56, Math.max(20, window.innerWidth * 0.0145));
      const preferredHeight = Math.min(116, Math.max(42, window.innerWidth * 0.03)) * 0.98;
      // 글꼴부터 적용한 뒤 열 제목의 실제 높이를 측정합니다.
      const initialFont = Math.min(preferredFont, Math.max(1, board.clientHeight / 15));
      board.style.setProperty('--tv-font', `${initialFont}px`);
      const available = Math.max(1, board.clientHeight - header.getBoundingClientRect().height - 4);
      const rowHeight = Math.min(preferredHeight, available / CONFIG.visibleLimit);
      const fittedFont = Math.min(initialFont, Math.max(1, (rowHeight - 2) / 1.45));
      board.style.setProperty('--tv-font', `${fittedFont}px`);
      board.style.setProperty('--tv-row-height', `${rowHeight}px`);
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(board);
    observer?.observe(header);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    let activeController: AbortController | null = null;
    let lastUpdated: Date | null = null;
    document.title = '디자인겟 · 작업 대기 목록';

    const refresh = async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      const controller = new AbortController();
      activeController = controller;
      const timeout = window.setTimeout(() => controller.abort(), 25_000);
      try {
        const response = await fetch(
          `${CONFIG.api}?${new URLSearchParams({ tv: ticket, _: String(Date.now()) })}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!response.ok) throw new Error('주문 목록 연결을 확인해 주세요.');
        const body = await response.json() as OrdersResponse;
        if (disposed) return;
        if (!body.ok && body.reason === 'login') {
          rejectedRef.current();
          return;
        }
        if (!body.ok || !body.orders) throw new Error('주문 목록을 받지 못했습니다.');
        const result = sortOrders(body.orders);
        if (disposed) return;
        lastUpdated = new Date();
        setOrders(result);
        setLoaded(true);
        setError('');
      } catch {
        if (disposed) return;
        const last = lastUpdated
          ? ` · 마지막 조회 ${lastUpdated.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })}`
          : '';
        setError(`연결 지연 · 30초마다 다시 조회합니다${last}`);
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
      }
    };
    const refreshWhenVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const timer = window.setInterval(() => void refresh(), CONFIG.refreshMilliseconds);
    window.addEventListener('online', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      disposed = true;
      activeController?.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [ticket]);

  const visibleOrders = orders.slice(0, CONFIG.visibleLimit);
  // 납기순으로 정렬되어 있어 오늘까지 할 일은 항상 맨 위에 이어집니다.
  const urgentCount = orders.filter((order) => isUrgent(order.due)).length;
  const urgentVisible = Math.min(urgentCount, visibleOrders.length);

  return (
    <>
      <style>{STYLES}</style>
      <main className="dg-tv">
        <header className="dg-tv-header">
          <div className="dg-tv-heading">
            <span className="dg-tv-icon" aria-hidden="true" />
            <h1>작업 대기 목록</h1>
            <span className="dg-tv-count" aria-label="작업대기 총건수">
              {loaded ? `${orders.length.toLocaleString('ko-KR')}건` : '—건'}
            </span>
            {urgentCount > 0 && <span className="dg-tv-count urgent">오늘까지 {urgentCount.toLocaleString('ko-KR')}건</span>}
          </div>
          <Clock />
        </header>
        <div className="dg-tv-board" ref={boardRef}>
          <table className="dg-tv-table" aria-label="작업대기 주문">
            <Columns />
            <thead ref={headerRef}>
              <tr>{['납기예정일', '상호', '품목 / 건명', '후가공'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>
              {visibleOrders.map((order, row) => {
                const [item, project] = splitItem(order.item);
                const className = ['dg-tv-row', row < urgentVisible && 'urgent',
                  urgentVisible > 0 && row === 0 && 'urgent-first', row === urgentVisible - 1 && 'urgent-last'].filter(Boolean).join(' ');
                return (
                  <tr className={className} key={order.index}>
                    <td><span className="dg-tv-cell">{order.due}</span></td>
                    <td><span className="dg-tv-cell">{order.company}</span></td>
                    <td><span className="dg-tv-cell">
                      {item}
                      {project && <><span className="dg-tv-slash">/</span>{project}</>}
                    </span></td>
                    <td><span className="dg-tv-cell">{order.finishing}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {orders.length === 0 && <p className="dg-tv-empty">
            {loaded ? '작업대기 내역이 없습니다.' : error ? '대시보드 연결을 확인해 주세요.' : '작업대기 목록을 불러오는 중입니다.'}
          </p>}
        </div>
        {error && <footer className="dg-tv-bottom">
          <p className="dg-tv-error" role="status">{error}</p>
        </footer>}
      </main>
    </>
  );
}
