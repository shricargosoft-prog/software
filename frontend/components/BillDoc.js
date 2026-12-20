import Logo from '@/components/Logo';
import { formatDate, formatINR, formatNumber } from '@/lib/api';
import { BILL_FROM, COMPANY } from '@/lib/company';
import { amountInWords } from '@/lib/words';
import './bills.css';

export const BILL_FORMATS = [
  { id: 'classic', name: 'Classic', note: 'Black and white, full boxes' },
  { id: 'modern', name: 'Modern', note: 'Orange header' },
  { id: 'corporate', name: 'Corporate', note: 'Blue, amount due on top' },
  { id: 'simple', name: 'Simple', note: 'Clean, little ink' },
  { id: 'detailed', name: 'Detailed', note: 'Every charge of every docket' },
  { id: 'states', name: 'State-wise', note: 'Dockets grouped by state' },
  { id: 'days', name: 'Day-wise', note: 'One line per day' },
  { id: 'summary', name: 'Summary', note: 'Only totals, no docket list' },
  { id: 'letter', name: 'Letter', note: 'Covering letter with the bill' },
  { id: 'compact', name: 'Compact', note: 'Two columns, saves paper' },
];

const PREVIEW_ROWS = 11; // a preview shows the top of a long list; the printed bill has all of it
const n2 = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (iso) => `${iso.slice(8)}-${iso.slice(5, 7)}-${iso.slice(2, 4)}`;

// heading, value, right-aligned number?
const COL = {
  sr: ['Sr.', (i) => i.sr, true],
  date: ['Date', (i) => <span className="nb">{day(i.date)}</span>],
  docket: ['Docket No.', (i) => (i.docketNumber.length > 16 ? i.docketNumber : <span className="nb">{i.docketNumber}</span>)],
  receiver: ['Receiver', (i) => i.receiver],
  to: ['Destination', (i) => i.city],
  toFull: ['Destination', (i) => `${i.city}, ${i.state}`],
  inv: ['Invoice No.', (i) => i.invoiceNumber || '–'],
  boxes: ['Boxes', (i) => i.boxes, true],
  weight: ['Wt. (kg)', (i) => formatNumber(i.weight), true],
  ...Object.fromEntries([['freight', 'Freight'], ['fuel', 'Fuel'], ['docketCharge', 'Docket'], ['handling', 'Handl.'], ['oda', 'ODA'], ['taxable', 'Amount'], ['gst', 'GST'], ['total', 'Total']]
    .map(([k, head]) => [k, [head, (i) => n2(k === 'docketCharge' ? i.docket : i[k]), true]])),
};

const cells = (cols, row, Tag = 'td') => cols.map((c) => <Tag key={c} className={COL[c][2] ? 'r' : undefined}>{Tag === 'th' ? COL[c][0] : COL[c][1](row)}</Tag>);

// Total line under the given columns: the label fills the text columns before the first number that is added up
const ADDED = ['boxes', 'weight', 'freight', 'fuel', 'docketCharge', 'handling', 'oda', 'taxable', 'gst', 'total'];
function TotalRow({ cols, t, label, className = 'sum' }) {
  const first = cols.findIndex((c) => ADDED.includes(c));
  return <tr className={className}><td colSpan={first}>{label}</td>{cells(cols.slice(first), t)}</tr>;
}

const sumOf = (items) => Object.fromEntries(['boxes', 'weight', 'freight', 'fuel', 'docket', 'handling', 'oda', 'taxable', 'gst', 'total'].map((k) => [k, items.reduce((s, i) => s + Math.round(i[k] * 100), 0) / 100]));

function groupBy(items, k) {
  const groups = new Map();
  for (const i of items) groups.set(i[k], [...(groups.get(i[k]) || []), i]);
  return [...groups];
}

function Cut({ rows, preview, span }) {
  if (!preview || rows.length <= PREVIEW_ROWS) return rows;
  return <>{rows.slice(0, PREVIEW_ROWS)}<tr className="more"><td colSpan={span}>… {rows.length - PREVIEW_ROWS} more lines in the printed bill</td></tr></>;
}

function Dockets({ bill, cols, preview }) {
  return (
    <table className="b-items">
      <thead><tr>{cells(cols, null, 'th')}</tr></thead>
      <tbody>
        <Cut preview={preview} span={cols.length} rows={bill.items.map((i) => <tr key={i.id}>{cells(cols, i)}</tr>)} />
        <TotalRow cols={cols} t={bill.totals} label="Total" />
      </tbody>
    </table>
  );
}

const title = BILL_FROM.gstin ? 'Tax Invoice' : 'Bill'; // a tax invoice needs our GST number

function From({ logo = true }) {
  return (
    <div className="b-from">
      {logo && <Logo compact />}
      <div>
        <div className="b-company">{COMPANY.name}</div>
        <div>{BILL_FROM.address}</div>
        {(BILL_FROM.phone || BILL_FROM.email) && <div>{[BILL_FROM.phone, BILL_FROM.email].filter(Boolean).join(' · ')}</div>}
        {BILL_FROM.gstin && <div>GSTIN: <b>{BILL_FROM.gstin}</b></div>}
      </div>
    </div>
  );
}

function To({ p, label = 'Bill to' }) {
  const place = [p.city, p.state].filter(Boolean).join(', ');
  return (
    <div className="b-to">
      <div className="b-label">{label}</div>
      <div className="b-party">{p.name}</div>
      {p.address && <div className="pre">{p.address}</div>}
      {place && <div>{place}</div>}
      {p.phone && <div>Phone: {p.phone}</div>}
      {p.gstNumber && <div>GSTIN: <b>{p.gstNumber}</b></div>}
    </div>
  );
}

const Meta = ({ bill }) => (
  <dl className="b-meta">
    <dt>Bill No.</dt><dd>{bill.number}</dd>
    <dt>Bill date</dt><dd>{formatDate(bill.date)}</dd>
    <dt>Period</dt><dd>{formatDate(bill.from)} to {formatDate(bill.to)}</dd>
  </dl>
);

// Amount, GST and grand total; charges = also freight, fuel, ...
function Totals({ bill, charges = false }) {
  const { totals: t, gstRate } = bill;
  const pct = (part) => (gstRate === null ? '' : ` @ ${formatNumber(gstRate / part)}%`);
  const lines = [
    ...(charges ? [['Freight', t.freight], ['Fuel charge', t.fuel], ['Docket charge', t.docket], ['Handling', t.handling], ['ODA', t.oda]].filter(([, v]) => v) : []),
    ['Amount before GST', t.taxable],
    ...(t.cgst || t.sgst ? [[`CGST${pct(2)}`, t.cgst], [`SGST${pct(2)}`, t.sgst]] : []),
    ...(t.igst ? [[`IGST${pct(1)}`, t.igst]] : []),
  ];
  return (
    <table className="b-totals">
      <tbody>
        {lines.map(([k, v]) => <tr key={k}><td>{k}</td><td className="r">{n2(v)}</td></tr>)}
        <tr className="grand"><td>Grand Total</td><td className="r">{formatINR(t.total)}</td></tr>
      </tbody>
    </table>
  );
}

const Words = ({ bill }) => <div className="b-words"><div className="b-label">Amount in words</div>{amountInWords(bill.totals.total)}</div>;
const Sign = () => <div className="b-sign"><span>For <b>{COMPANY.name}</b></span><span>Authorised signatory</span></div>;
const Bank = () => (BILL_FROM.bank ? <div className="b-bank"><div className="b-label">Bank details</div><div className="pre">{BILL_FROM.bank}</div></div> : null);

function End({ bill, charges }) {
  return (
    <div className="b-end">
      <div className="b-endrow"><div><Words bill={bill} /><Bank /></div><Totals bill={bill} charges={charges} /></div>
      <Sign />
    </div>
  );
}

const MAIN = ['sr', 'date', 'docket', 'receiver', 'toFull', 'boxes', 'weight', 'taxable'];

const LAYOUT = {
  classic: ({ bill, preview }) => (
    <div className="b-box">
      <div className="b-title">{title}</div>
      <div className="b-two"><From logo={false} /><Meta bill={bill} /></div>
      <To p={bill.party} />
      <Dockets bill={bill} preview={preview} cols={['sr', 'date', 'docket', 'receiver', 'toFull', 'inv', 'boxes', 'weight', 'taxable']} />
      <End bill={bill} />
    </div>
  ),
  modern: ({ bill, preview }) => (
    <>
      <header className="b-band"><From /><div className="b-title">{title}</div></header>
      <div className="b-two"><To p={bill.party} /><Meta bill={bill} /></div>
      <Dockets bill={bill} preview={preview} cols={MAIN} />
      <End bill={bill} charges />
    </>
  ),
  corporate: ({ bill, preview }) => (
    <>
      <div className="b-two"><From /><div className="b-title">{title}</div></div>
      <div className="b-tiles">
        <div><span>Amount due</span><b>{formatINR(bill.totals.total)}</b></div>
        <div><span>Dockets</span><b>{bill.totals.dockets}</b></div>
        <div><span>Boxes</span><b>{bill.totals.boxes}</b></div>
        <div><span>Weight</span><b>{formatNumber(bill.totals.weight)} kg</b></div>
      </div>
      <div className="b-two"><To p={bill.party} /><Meta bill={bill} /></div>
      <Dockets bill={bill} preview={preview} cols={['date', 'docket', 'receiver', 'toFull', 'weight', 'taxable', 'gst', 'total']} />
      <End bill={bill} />
    </>
  ),
  simple: ({ bill, preview }) => (
    <>
      <div className="b-title">{title}</div>
      <div className="b-two"><From logo={false} /><To p={bill.party} label="To" /><Meta bill={bill} /></div>
      <Dockets bill={bill} preview={preview} cols={['date', 'docket', 'to', 'boxes', 'weight', 'taxable']} />
      <End bill={bill} />
    </>
  ),
  detailed: ({ bill, preview }) => (
    <>
      <div className="b-two"><From /><Meta bill={bill} /></div>
      <div className="b-title">{title} with charge details</div>
      <To p={bill.party} />
      <Dockets bill={bill} preview={preview} cols={['sr', 'date', 'docket', 'to', 'boxes', 'weight', 'freight', 'fuel', 'docketCharge', 'handling', 'oda', 'taxable', 'gst', 'total']} />
      <End bill={bill} charges />
    </>
  ),
  states: ({ bill, preview }) => {
    const cols = ['date', 'docket', 'receiver', 'to', 'boxes', 'weight', 'taxable'];
    const rows = groupBy([...bill.items].sort((a, b) => a.state.localeCompare(b.state)), 'state').flatMap(([state, items]) => [
      <tr key={state} className="group"><td colSpan={cols.length}>{state}</td></tr>,
      ...items.map((i) => <tr key={i.id}>{cells(cols, i)}</tr>),
      <TotalRow key={`${state} total`} cols={cols} t={sumOf(items)} label={`${state}: ${items.length} docket${items.length === 1 ? '' : 's'}`} className="sub" />,
    ]);
    return (
      <>
        <div className="b-two"><From /><div className="b-title">{title}</div></div>
        <div className="b-two"><To p={bill.party} /><Meta bill={bill} /></div>
        <table className="b-items">
          <thead><tr>{cells(cols, null, 'th')}</tr></thead>
          <tbody><Cut preview={preview} span={cols.length} rows={rows} /><TotalRow cols={cols} t={bill.totals} label="Total" /></tbody>
        </table>
        <End bill={bill} />
      </>
    );
  },
  days: ({ bill, preview }) => {
    const cols = ['boxes', 'weight', 'taxable', 'gst', 'total'];
    const rows = groupBy(bill.items, 'date').map(([date, items]) => (
      <tr key={date}><td className="nb">{formatDate(date)}</td><td>{items.map((i) => i.docketNumber).join(', ')}</td>{cells(cols, sumOf(items))}</tr>
    ));
    return (
      <>
        <header className="b-band"><div className="b-title">{title}</div><Meta bill={bill} /></header>
        <div className="b-two"><From logo={false} /><To p={bill.party} /></div>
        <table className="b-items">
          <thead><tr><th>Date</th><th>Docket numbers</th>{cells(cols, null, 'th')}</tr></thead>
          <tbody><Cut preview={preview} span={7} rows={rows} /><tr className="sum"><td colSpan={2}>Total: {bill.totals.dockets} dockets</td>{cells(cols, bill.totals)}</tr></tbody>
        </table>
        <End bill={bill} />
      </>
    );
  },
  summary: ({ bill }) => (
    <>
      <div className="b-center"><Logo compact /><From logo={false} /></div>
      <div className="b-title">{title}</div>
      <div className="b-two"><To p={bill.party} /><Meta bill={bill} /></div>
      <div className="b-tiles">
        <div><span>Dockets</span><b>{bill.totals.dockets}</b></div>
        <div><span>Boxes</span><b>{bill.totals.boxes}</b></div>
        <div><span>Chargeable weight</span><b>{formatNumber(bill.totals.weight)} kg</b></div>
      </div>
      <Totals bill={bill} charges />
      <Words bill={bill} /><Bank /><Sign />
    </>
  ),
  letter: ({ bill, preview }) => (
    <>
      <div className="b-two"><From /><Meta bill={bill} /></div>
      <To p={bill.party} label="To," />
      <p><b>Subject: Courier charges from {formatDate(bill.from)} to {formatDate(bill.to)}</b></p>
      <p>Dear {bill.party.contactPerson || 'Sir / Madam'},</p>
      <p>
        Please find below our bill for {bill.totals.dockets} docket{bill.totals.dockets === 1 ? '' : 's'} ({bill.totals.boxes} box{bill.totals.boxes === 1 ? '' : 'es'}) sent in this period.
        The total amount including GST is <b>{formatINR(bill.totals.total)}</b> ({amountInWords(bill.totals.total)}).
      </p>
      <p>Kindly arrange the payment. Thank you for your business.</p>
      <Dockets bill={bill} preview={preview} cols={['sr', 'date', 'docket', 'receiver', 'to', 'weight', 'taxable']} />
      <div className="b-end"><div className="b-endrow"><div><Bank /></div><Totals bill={bill} /></div><Sign /></div>
    </>
  ),
  compact: ({ bill, preview }) => {
    const shown = preview ? bill.items.slice(0, PREVIEW_ROWS * 4) : bill.items;
    return (
      <>
        <div className="b-two"><From logo={false} /><To p={bill.party} /><Meta bill={bill} /></div>
        <div className="b-list">
          {shown.map((i) => <div key={i.id}><span>{day(i.date)}</span><b>{i.docketNumber}</b><span>{i.city}</span><span className="r">{formatNumber(i.weight)} kg</span><span className="r">{n2(i.taxable)}</span></div>)}
        </div>
        {shown.length < bill.items.length && <p className="more">… {bill.items.length - shown.length} more lines in the printed bill</p>}
        <End bill={bill} />
      </>
    );
  },
};

// One bill on A4 paper in the chosen format. preview = long docket lists are cut short.
export default function BillDoc({ bill, format, preview = false }) {
  const Layout = LAYOUT[format];
  return <article className={`bill b-${format}`}><Layout bill={bill} preview={preview} /></article>;
}
