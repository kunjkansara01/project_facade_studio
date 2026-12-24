import React, { useEffect, useRef, useState } from 'react';
import { money } from './model';

const paths = {
  logo: 'M3 21V9l9-6 9 6v12H3Zm6 0v-7h6v7M9 8l3-2 3 2',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6 6-6-6 6-6',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  draw: 'M4 18l4-1 11-11-3-3L5 14l-1 4Zm0 3h16',
  layers: 'm3 9 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5m-18 4 9 5 9-5',
  compare: 'M4 5h16v14H4zM12 3v18M7 11l-2 1 2 1m10-2 2 1-2 1',
  ruler: 'M3 15 15 3l6 6L9 21l-6-6Zm4-4 2 2m1-5 2 2m1-5 2 2',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4m-9 5h6m-6 4h6',
  check: 'm5 12 4 4L19 6',
  undo: 'M9 7 4 12l5 5m-5-5h10a5 5 0 0 1 0 10',
  close: 'm6 6 12 12M18 6 6 18',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  folder: 'M3 6h7l2 3h9v10H3z',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V6Zm-3 5v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6',
};

export function Icon({ name, size = 20 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export function Button({ icon, children, variant = 'secondary', className = '', ...props }) {
  return <button type="button" className={`button ${variant} ${className}`} {...props}>
    {icon && <Icon name={icon} size={17} />}{children}
  </button>;
}

export function Brand({ onClick }) {
  return <button className="brand" aria-label="Facade Studio projects" onClick={onClick}>
    <span className="brand-mark"><Icon name="logo" size={24} /></span>
    <span>Facade <b>Studio</b></span>
  </button>;
}

export function Dialog({ title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return <dialog ref={ref} onCancel={event => { event.preventDefault(); onClose(); }} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button>
    </div>
    {children}
  </dialog>;
}

export function Empty({ icon = 'photo', title, children, action }) {
  return <div className="empty"><span className="empty-icon"><Icon name={icon} size={27} /></span>
    <h3>{title}</h3>{children && <p>{children}</p>}{action}
  </div>;
}

export function Swatch({ material }) {
  const className = `swatch swatch-${material.texture}`;
  const style = { '--swatch': material.color };
  return <div className={className} style={style} aria-hidden="true" />;
}

export function Comparison({ image, preview }) {
  const [split, setSplit] = useState(52);
  return <div className="comparison" style={{ '--split': `${split}%`, aspectRatio: image.width / image.height }}>
    <img src={image.url} alt="Original house exterior" />
    <img className="comparison-after" src={preview} alt="Renovated house exterior with selected finishes" />
    <span className="comparison-label original">Original</span>
    <span className="comparison-label after">Renovated</span>
    <span className="comparison-line" aria-hidden="true"><span>‹ ›</span></span>
    <input aria-label="Before and after comparison" type="range" min="0" max="100" value={split}
      aria-valuetext={`${split}% original`} onChange={event => setSplit(Number(event.target.value))} />
  </div>;
}

export function Totals({ estimate }) {
  const supplies = estimate.categories.reduce((total, row) => total + row.material_cost, 0);
  const labour = estimate.categories.reduce((total, row) => total + row.labour_cost, 0);
  return <dl className="totals">
    <div><dt>Materials</dt><dd>{money(supplies)}</dd></div>
    <div><dt>Labour</dt><dd>{money(labour)}</dd></div>
    <div className="grand"><dt>Estimated total</dt><dd>{money(estimate.grand_total)}</dd></div>
  </dl>;
}
