import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

// 출력실 직원용 화면입니다. 대시보드(Apps Script)가 작업 대기·출고 대기 목록만 보내 줍니다.
// 연락처는 오지 않고, 금액과 결제는 손님이 찾으러 왔을 때 확인하도록 출고 대기 주문에만 옵니다.
// 직원용 비밀번호는 저장하지 않고, 두 목록에만 쓸 수 있는 입장권을 기기에 30일 동안 저장합니다.
const API = import.meta.env.VITE_ORDERS_API ||
  'https://script.google.com/macros/s/AKfycbyjUEUa-k5VcmPvLNNWO-UPfW5M6qsgYPiga4yHMqVg-p-sQP3CePpRgFniBDWcUGfE/exec';
const TICKET_KEY = 'designget-staff-ticket';
const REFRESH_MILLISECONDS = 30_000;

type Stage = '대기' | '완료' | '출고';

const PAYMENTS = ['카드', '현금', '입금', '미수'] as const;

interface Line { name: string; spec: string; proc: string; qty: string }

interface Order {
  row: number;
  date: string;
  company: string;
  item: string;
  due: string;
  project: string;
  lines: Line[];
  finishing: string;
  memo: string;
  notice: 'send' | 'sent' | 'none' | 'nophone';
  sales?: number;
  payment?: string;
}

interface Lists { pending: Order[]; ready: Order[] }

interface Reply {
  ok: boolean;
  reason?: string;
  message?: string;
  ticket?: string;
  lists?: Lists;
  notification?: { state: string; message: string };
}

// payment가 있으면 결제도 함께 저장합니다. from과 to가 같으면 결제만 저장합니다.
interface Change { order: Order; from: Stage; to: Stage; payment?: string }

interface Notice { text: string; warning?: boolean; undo?: Change }

const NOTICE_TEXT = {
  send: '고객에게 제작완료 알림톡이 바로 갑니다. 보낸 알림톡은 취소할 수 없어요.',
  sent: '제작완료 안내를 이미 보낸 주문이라 다시 보내지 않아요.',
  none: '이 주문은 고객에게 알림톡을 보내지 않아요.',
  nophone: '연락처에 휴대폰 번호가 없어서 알림톡은 가지 않아요.',
};

function readTicket(): string {
  try { return window.localStorage.getItem(TICKET_KEY) || ''; } catch { return ''; }
}

function saveTicket(ticket: string) {
  try { window.localStorage.setItem(TICKET_KEY, ticket); } catch { /* 저장이 막힌 기기는 열 때마다 넣습니다. */ }
}

// 비밀번호와 입장권이 주소에 남지 않도록 본문으로 보냅니다.
async function call(body: Record<string, unknown>): Promise<Reply> {
  const response = await fetch(API, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error('연결 오류');
  return await response.json() as Reply;
}

const won = (value = 0) => `${value.toLocaleString('ko-KR')}원`;

const isUnpaid = (payment = '') => !payment || payment.includes('미수');

const paymentClass = (payment = '') => isUnpaid(payment) ? 'pay unpaid'
  : payment.includes('카드') ? 'pay card' : payment.includes('현금') ? 'pay cash' : 'pay bank';

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

// 납기가 지났거나 오늘(한국 시간)인지 봅니다. 날짜가 없는 주문은 넣지 않습니다.
function isUrgent(due: string): boolean {
  return isDate(due) && due <= new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
}

function sortByDue(orders: Order[]): Order[] {
  const key = (due: string) => isDate(due) ? due : '9999-99-99';
  return [...orders].sort((a, b) => key(a.due).localeCompare(key(b.due)) || b.row - a.row);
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
      const reply = await call({ action: 'staff.login', pin });
      if (reply.ok && reply.ticket) return onEnter(reply.ticket);
      setPin('');
      setMessage(reply.message || '연결하지 못했습니다.');
    } catch {
      setMessage('대시보드에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
    setBusy(false);
  };
  return (
    <main className="login">
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <h1>작업 · 출고</h1>
        <label htmlFor="staff-pin">직원용 비밀번호를 넣어 주세요.</label>
        <input id="staff-pin" type="password" autoFocus autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value)} />
        <button type="submit" className="primary" disabled={busy}>{busy ? '확인 중' : '열기'}</button>
        {message && <p className="warning" role="alert">{message}</p>}
      </form>
    </main>
  );
}

function OrderRow({ order, stage, saving, disabled, onChange }: {
  order: Order; stage: '대기' | '완료'; saving: boolean; disabled: boolean; onChange: (to: Stage) => void;
}) {
  const lines = order.lines.length ? order.lines : [{ name: order.item, spec: '', proc: '', qty: '' }];
  return (
    <li className="order">
      <div className="due">{order.due || '-'}</div>
      <div className="who">
        <strong>{order.company || '-'}</strong>
        {order.project && <span>{order.project}</span>}
      </div>
      <div className="work">
        {lines.map((line, index) => (
          <div className="line" key={index}>
            <span className="name">{line.name}</span>
            <span>{line.spec}</span>
            <span>{line.proc || (index === 0 ? order.finishing : '')}</span>
            <span className="qty">{line.qty && `${line.qty}개`}</span>
          </div>
        ))}
        {order.memo && <p className="memo">{order.memo}</p>}
      </div>
      {stage === '완료' && <div className="money">
        <strong>{won(order.sales)}</strong>
        <span className={paymentClass(order.payment)}>{order.payment || '미수'}</span>
      </div>}
      <div className="actions">
        <button type="button" className="primary" disabled={disabled} onClick={() => onChange(stage === '대기' ? '완료' : '출고')}>
          {saving ? '저장 중' : stage === '대기' ? '작업 완료' : isUnpaid(order.payment) ? '결제 · 출고' : '출고'}
        </button>
        {stage === '완료' && <button type="button" className="plain" disabled={disabled} onClick={() => onChange('대기')}>대기로 되돌리기</button>}
      </div>
    </li>
  );
}

function Modal({ title, onCancel, children }: { title: string; onCancel: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}

function Target({ order }: { order: Order }) {
  return <p className="target">{order.company}<br />{[order.item, order.project].filter(Boolean).join(' / ')}</p>;
}

function ConfirmDialog({ change, onCancel, onConfirm }: { change: Change; onCancel: () => void; onConfirm: () => void }) {
  const { order, to } = change;
  return (
    <Modal title={to === '완료' ? '작업을 완료할까요?' : '작업 대기로 되돌릴까요?'} onCancel={onCancel}>
      <Target order={order} />
      <p className={to === '완료' && order.notice === 'send' ? 'warning' : undefined}>
        {to === '완료' ? NOTICE_TEXT[order.notice] : order.notice === 'sent'
          ? '이미 보낸 알림톡은 취소되지 않아요. 다시 완료해도 알림톡을 또 보내지는 않아요.' : '고객에게는 아무 안내도 가지 않아요.'}
      </p>
      <div className="dialog-actions">
        <button type="button" className="plain" onClick={onCancel}>취소</button>
        <button type="button" className="primary" onClick={onConfirm}>{to === '완료' ? '완료하기' : '되돌리기'}</button>
      </div>
    </Modal>
  );
}

// 손님이 찾으러 왔을 때: 금액을 확인하고, 받은 방법을 고른 뒤 출고합니다.
function PayDialog({ order, onCancel, onSave }: { order: Order; onCancel: () => void; onSave: (to: Stage, payment?: string) => void }) {
  const current = order.payment || '';
  const [payment, setPayment] = useState(isUnpaid(current) ? '미수' : current);
  const changed = payment !== (isUnpaid(current) ? '미수' : current);
  const choice = changed ? payment : undefined;
  return (
    <Modal title="결제 확인 · 출고" onCancel={onCancel}>
      <Target order={order} />
      <p className="total">{won(order.sales)}</p>
      <fieldset>
        <legend>어떻게 받으셨나요?</legend>
        <div className="choices">
          {PAYMENTS.map((value) => (
            <button type="button" key={value} aria-pressed={payment === value} onClick={() => setPayment(value)}>{value}</button>
          ))}
        </div>
      </fieldset>
      <button type="button" className="primary wide" onClick={() => onSave('출고', choice)}>
        {isUnpaid(payment) ? '미수로 출고' : `${payment} ${won(order.sales)} · 출고`}
      </button>
      <div className="dialog-actions even">
        <button type="button" className="plain" onClick={onCancel}>취소</button>
        <button type="button" className="plain" disabled={!changed} onClick={() => onSave('완료', choice)}>결제만 저장</button>
      </div>
    </Modal>
  );
}

export default function WorkBoard() {
  const [ticket, setTicket] = useState(readTicket);
  const change = useCallback((value: string) => { saveTicket(value); setTicket(value); }, []);
  const reject = useCallback(() => change(''), [change]);
  return ticket ? <Board ticket={ticket} onRejected={reject} /> : <LoginForm onEnter={change} />;
}

function Board({ ticket, onRejected }: { ticket: string; onRejected: () => void }) {
  const [lists, setLists] = useState<Lists | null>(null);
  const [stage, setStage] = useState<'대기' | '완료'>('대기');
  const [asking, setAsking] = useState<Change | null>(null);
  const [saving, setSaving] = useState<Change | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [offline, setOffline] = useState(false);
  // 저장보다 먼저 보낸 조회가 늦게 도착해 옛 목록으로 덮어쓰지 않도록 순서를 셉니다.
  const turn = useRef(0);
  const savingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (savingRef.current) return;
    const mine = ++turn.current;
    try {
      const reply = await call({ action: 'staff.list', ticket });
      if (mine !== turn.current) return;
      if (reply.reason === 'login') return onRejected();
      if (!reply.ok || !reply.lists) throw new Error(reply.message);
      setLists(reply.lists);
      setOffline(false);
    } catch {
      if (mine === turn.current) setOffline(true);
    }
  }, [ticket, onRejected]);

  useEffect(() => {
    const whenVisible = () => { if (!document.hidden) void refresh(); };
    const first = window.setTimeout(whenVisible, 0);
    const timer = window.setInterval(whenVisible, REFRESH_MILLISECONDS);
    window.addEventListener('online', whenVisible);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      turn.current += 1;
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener('online', whenVisible);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [refresh]);

  const save = async (change: Change) => {
    if (savingRef.current) return;
    savingRef.current = true;
    turn.current += 1;
    setAsking(null);
    setSaving(change);
    setNotice(null);
    const { order, from, to, payment } = change;
    let reload = true;
    try {
      const reply = await call({
        action: 'staff.set', ticket, row: order.row, date: order.date, company: order.company, item: order.item, from, to,
        ...(payment === undefined ? {} : { payment, paymentFrom: order.payment || '' }),
      });
      if (reply.reason === 'login') return onRejected();
      if (!reply.ok) {
        setNotice({ text: reply.message || '저장하지 못했습니다.', warning: true });
      } else {
        if (reply.lists) { setLists(reply.lists); setOffline(false); reload = false; }
        const state = reply.notification?.state;
        const paidText = payment === '미수' ? '미수' : `${payment} 결제`;
        if (state === 'warning') setNotice({ text: `${order.company} · ${reply.notification?.message}`, warning: true });
        else if (from === to) setNotice({ text: `${order.company} · ${paidText}로 저장했어요.` });
        else if (to === '출고') setNotice({ text: `${order.company} · ${payment ? `${paidText}로 저장하고 ` : ''}출고했어요.`, undo: { order, from: '출고', to: '완료' } });
        else if (from === '대기') setNotice({ text: `${order.company} · 완료로 바꿨어요. ${state === 'accepted' ? '고객에게 알림톡을 보냈어요.' : '알림톡은 보내지 않았어요.'}` });
        else setNotice({ text: `${order.company} · ${to === '대기' ? '작업 대기로 되돌렸어요.' : '출고 대기로 되돌렸어요.'}` });
      }
    } catch {
      setNotice({ text: `${order.company} · 저장됐는지 확인하지 못했습니다. 새 목록에서 이 주문을 확인해 주세요.`, warning: true });
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
    if (reload) void refresh();
  };


  const orders = sortByDue(lists ? (stage === '대기' ? lists.pending : lists.ready) : []);
  const urgent = stage === '대기' ? orders.filter((order) => isUrgent(order.due)) : [];
  const rest = orders.slice(urgent.length);
  const rows = (items: Order[]) => items.map((order) => (
    <OrderRow key={order.row} order={order} stage={stage} saving={saving?.order.row === order.row} disabled={saving !== null}
      onChange={(to) => setAsking({ order, from: stage, to })} />
  ));

  return (
    <main className={stage === '완료' ? 'board ready' : 'board'}>
      <header>
        <nav aria-label="목록 선택">
          {([['대기', '작업 대기', lists?.pending], ['완료', '출고 대기', lists?.ready]] as const).map(([value, label, items]) => (
            <button type="button" key={value} aria-pressed={stage === value} onClick={() => setStage(value)}>
              {label} <b>{items ? items.length : '—'}</b>
            </button>
          ))}
        </nav>
        {urgent.length > 0 && <span className="urgent-count">오늘까지 {urgent.length}건</span>}
      </header>
      {offline && <p className="warning" role="status">연결이 늦어지고 있어요. 30초마다 다시 불러옵니다.</p>}
      <div className="labels" aria-hidden="true">
        <span>납기예정일</span><span>상호 / 건명</span>
        <div className="line"><span>품목</span><span>규격</span><span>후가공</span><span>수량</span></div>
        {stage === '완료' && <span className="money">금액 / 결제</span>}
      </div>
      {urgent.length > 0 && <ul className="urgent" aria-label="오늘까지 할 일">{rows(urgent)}</ul>}
      {rest.length > 0 && <ul>{rows(rest)}</ul>}
      {orders.length === 0 && <p className="empty">
        {lists ? (stage === '대기' ? '작업 대기 주문이 없습니다.' : '출고 대기 주문이 없습니다.') : offline ? '목록을 불러오지 못했습니다.' : '목록을 불러오는 중입니다.'}
      </p>}
      {notice && <div className={notice.warning ? 'toast alert' : 'toast'} role="status">
        <span>{notice.text}</span>
        {notice.undo && <button type="button" onClick={() => { if (notice.undo) void save(notice.undo); }}>되돌리기</button>}
        <button type="button" onClick={() => setNotice(null)}>닫기</button>
      </div>}
      {asking?.to === '출고' && <PayDialog order={asking.order} onCancel={() => setAsking(null)}
        onSave={(to, payment) => void save({ ...asking, to, payment })} />}
      {asking && asking.to !== '출고' && <ConfirmDialog change={asking} onCancel={() => setAsking(null)} onConfirm={() => void save(asking)} />}
    </main>
  );
}
