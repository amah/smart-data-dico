import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Diagram, umlItems, umlLooks } from '@hamak/smart-data-dico-diagram';

const MODEL = {
  packages: [{ id: 'sales', name: 'sales' }],
  classes: [
    { id: 'Order', name: 'Order', package: 'sales', keywords: ['Aggregate Root'], compartments: [['id: UUID {id}', 'placedOn: Date', 'total: Decimal'], ['+ cancel()']] },
    { id: 'OrderLine', name: 'OrderLine', package: 'sales', compartments: [['quantity: Integer']] },
    { id: 'Customer', name: 'Customer', compartments: [['name: String', 'email: Email [0..1]']] },
    { id: 'Document', name: 'Document', isAbstract: true },
    { id: 'Printable', name: 'Printable', keywords: ['interface'] },
  ],
  relations: [
    { id: 'lines', source: 'Order', target: 'OrderLine', sourceEnd: { multiplicity: '1', aggregation: 'composite' }, targetEnd: { name: 'lines', multiplicity: '1..*', navigable: true } },
    { id: 'customer', source: 'Order', target: 'Customer', label: 'placed by', sourceEnd: { multiplicity: '*' }, targetEnd: { name: 'customer', multiplicity: '1', navigable: true } },
    { id: 'isDocument', source: 'Order', target: 'Document', kind: 'generalization' },
    { id: 'canPrint', source: 'Document', target: 'Printable', kind: 'realization' },
  ],
};

const items = umlItems(MODEL);
const looks = [
  ...umlLooks({ text: 'var(--ink)', line: 'var(--ink)', background: 'var(--paper)', accent: '#0550ae' }),
  { for: 'box', marked: 'selected', look: { border: 'var(--choice)', borderWidth: 4 } },
];

window.log = [];
const onView = (view) => {
  window.view = view;
  if (!view) return;
  for (const gesture of ['tap', 'open', 'moved']) view.on(gesture, ({ box, line, at }) => window.log.push([gesture, (box ?? line)?.id ?? null, !!at]));
};

function App() {
  const [isShown, setIsShown] = useState(false);
  const [theme, setTheme] = useState('light');
  return (
    <div className={theme} style={{ background: 'var(--paper)' }}>
      <button onClick={() => setIsShown(!isShown)}>diagram</button>
      <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>theme</button>
      {isShown && <Diagram items={items} looks={looks} arrange={{ by: 'layers', direction: 'BT', layerGap: 110, animate: false }} onView={onView} style={{ height: 760 }} role="img" aria-label="Sales" />}
    </div>
  );
}
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
