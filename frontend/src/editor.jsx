import React, { useEffect, useRef, useState } from 'react';
import { isOpening, makeRegion, relativePoint, types } from './model';
import { Button, Icon } from './ui';

function PhotoEditor({ image, regions = [], selected, points = [], reference = [], mode, onPoint, onSelect, onMove }) {
  const drag = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [moving, setMoving] = useState(null);
  const ready = photo?.url === image.url && photo.loaded;
  const pointString = coordinates => coordinates.map(point => point.map(value => value * 1000).join(',')).join(' ');
  const locate = event => relativePoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
  const pick = event => {
    if (event.button !== 0) return;
    const vertex = event.target.dataset.vertex;
    const region = event.target.dataset.region;
    if (mode === 'draw' || mode === 'reference') {
      onPoint(locate(event));
    } else if (vertex !== undefined) {
      drag.current = { index: Number(vertex), point: locate(event) };
      event.currentTarget.setPointerCapture(event.pointerId);
    } else if (region) {
      onSelect(region);
    }
  };
  const move = event => {
    if (!drag.current) return;
    drag.current.point = locate(event);
    setMoving({ ...drag.current });
  };
  const finish = event => {
    if (!drag.current) return;
    const { index } = drag.current;
    drag.current = null;
    setMoving(null);
    if (event.type !== 'pointercancel') onMove(index, locate(event));
  };
  const vertex = ([x, y], index, editable = false) => <ellipse key={index} cx={x * 1000} cy={y * 1000}
    rx={6 * 1000 / image.width} ry={6 * 1000 / image.height}
    className={editable ? 'vertex editable' : 'vertex'} data-vertex={editable ? index : undefined} />;
  return <div className="photo-editor">
    <img draggable="false" src={image.url} width={image.width} height={image.height}
      onLoad={() => setPhoto({ url: image.url, loaded: true })}
      onError={() => setPhoto({ url: image.url, loaded: false })}
      alt="House exterior for tracing and measuring" />
    {!ready && <p role="status">{photo?.url === image.url ? 'The photo could not be loaded.' : 'Loading photo for tracing...'}</p>}
    {ready && <svg data-testid="photo-editor" viewBox="0 0 1000 1000" preserveAspectRatio="none" className={mode || ''}
      onPointerDown={pick} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
      {regions.map(region => {
        const active = region.id === selected;
        const vertices = active && moving ? region.points.map((p, i) => i === moving.index ? moving.point : p) : region.points;
        return <g key={region.id}>
          <polygon data-region={region.id} className={`region-outline ${active ? 'active' : ''} ${isOpening(region.category) ? 'opening' : ''}`}
            points={pointString(vertices)} vectorEffect="non-scaling-stroke" />
        </g>;
      })}
      {!mode && regions.find(region => region.id === selected)?.points.map((point, index) =>
        vertex(moving?.index === index ? moving.point : point, index, true))}
      {points.length > 0 && <polyline className="draft-path" points={pointString(points)} vectorEffect="non-scaling-stroke" />}
      {points.map((point, index) => vertex(point, index))}
      {reference.length > 0 && <polyline className="reference-path" points={pointString(reference)} vectorEffect="non-scaling-stroke" />}
      {reference.map((point, index) => vertex(point, index))}
    </svg>}
  </div>;
}

export function RegionEditor({ draft, selected, setSelected, onRegions }) {
  const [points, setPoints] = useState([]);
  const [drawing, setDrawing] = useState(false);
  const [replacing, setReplacing] = useState(null);
  const [type, setType] = useState('wall');
  const [name, setName] = useState('');
  const [history, setHistory] = useState([]);
  const region = draft.regions.find(item => item.id === selected);
  const commit = regions => {
    setHistory(previous => [...previous.slice(-24), { regions: draft.regions, selected }]);
    onRegions(regions);
  };
  const undo = () => {
    if (drawing && points.length) return setPoints(previous => previous.slice(0, -1));
    if (drawing || !history.length) return;
    const previous = history.at(-1);
    onRegions(previous.regions);
    setSelected(previous.selected);
    setHistory(history.slice(0, -1));
  };
  const begin = id => {
    setReplacing(id);
    setPoints([]);
    setDrawing(true);
  };
  const cancel = () => { setPoints([]); setDrawing(false); setReplacing(null); };
  const finish = () => {
    if (points.length < 3) return;
    const replacingRegion = draft.regions.find(item => item.id === replacing);
    const next = replacingRegion ? { ...replacingRegion, points } : makeRegion(points, type, name);
    commit(replacingRegion ? draft.regions.map(item => item.id === replacing ? next : item) : [...draft.regions, next]);
    setSelected(next.id);
    setName('');
    cancel();
  };
  const change = patch => {
    if (!region) return;
    commit(draft.regions.map(item => item.id === region.id ? { ...item, ...patch } : item));
  };
  const changeType = category => {
    const changedBasis = (category === 'railing') !== (region.category === 'railing');
    const reset = isOpening(category) || changedBasis;
    change(reset ? { category, assignment: null, override: null } : { category });
  };
  useEffect(() => {
    if (!drawing) return;
    const key = event => {
      if (event.key === 'Escape') { cancel(); return; }
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName)) return;
      if (event.key === 'Backspace') { event.preventDefault(); undo(); }
      if (event.key === 'Enter') finish();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return <div className="split-layout">
    <section className="panel editor-panel">
      <div className="panel-toolbar">
        <div><h3>Facade tracing</h3><p>{drawing ? 'Click each corner in order, then confirm the polygon.' : 'Drag a selected corner to adjust the boundary.'}</p></div>
        <Button icon="undo" disabled={drawing ? !points.length : !history.length} onClick={undo}>Undo</Button>
      </div>
      <PhotoEditor image={draft.image} regions={draft.regions} selected={selected} points={points} mode={drawing ? 'draw' : null}
        onPoint={point => setPoints(previous => previous.length < 64 ? [...previous, point] : previous)} onSelect={setSelected}
        onMove={(index, point) => change({ points: region.points.map((vertex, i) => i === index ? point : vertex) })} />
      <div className="panel-foot">
        <span><span className="legend-dot" /> Surface <span className="legend-dot opening" /> Opening exclusion</span>
        <span>{drawing ? `${points.length} vertices` : `${draft.regions.length} of 48 regions`}</span>
      </div>
    </section>
    <aside className="panel aside-panel">
      <h3>Building regions</h3>
      {drawing ? <div className="stack">
        {replacing ? <p>Redraw the selected region.</p> : <>
          <label>Region name<input value={name} maxLength={80} placeholder={types[type]} onChange={event => setName(event.target.value)} /></label>
          <label>Region type<select value={type} onChange={event => setType(event.target.value)}>
            {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </>}
        <Button variant="primary" icon="check" onClick={finish} disabled={points.length < 3}>Confirm polygon</Button>
        <Button onClick={cancel}>Cancel drawing</Button>
      </div> : <Button variant="primary" icon="plus" onClick={() => begin(null)} disabled={draft.regions.length >= 48}>Draw a region</Button>}
      {!drawing && !draft.regions.length && <p className="muted">Trace each surface separately. Trace windows and doors to keep them clear.</p>}
      <div className="region-list">
        {draft.regions.map(item => <button type="button" key={item.id} className={item.id === selected ? 'region-row selected' : 'region-row'}
          disabled={drawing} onClick={() => setSelected(item.id)}>
          <span className={isOpening(item.category) ? 'legend-dot opening' : 'legend-dot'} />
          <span><strong>{item.name}</strong><small>{types[item.category]}</small></span>
          <Icon name="arrow" size={15} />
        </button>)}
      </div>
      {!drawing && region && <div className="stack region-properties">
        <label>Selected region name<input value={region.name} maxLength={80}
          onChange={event => change({ name: event.target.value })} /></label>
        <label>Selected region type<select value={region.category} onChange={event => changeType(event.target.value)}>
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="button-row">
          <Button onClick={() => begin(region.id)}>Redraw</Button>
          <Button variant="quiet" className="danger" onClick={() => {
            commit(draft.regions.filter(item => item.id !== region.id));
            setSelected(null);
          }}>Remove region</Button>
        </div>
      </div>}
    </aside>
  </div>;
}

export function Calibration({ draft, onReference }) {
  const [picking, setPicking] = useState(false);
  const [points, setPoints] = useState([]);
  const [feet, setFeet] = useState('');
  const [method, setMethod] = useState('actual');
  const [label, setLabel] = useState('Reference distance');
  const reference = draft.reference;
  function begin() {
    setPicking(true);
    setPoints(reference ? [reference.start, reference.end] : []);
    setFeet(reference?.feet || '');
    setLabel(reference?.label || 'Reference distance');
    setMethod(reference?.method || 'actual');
  }
  return <div className="split-layout measurement">
    <section className="panel editor-panel">
      <div className="panel-toolbar"><div><h3>Photo reference</h3>
        <p>{picking ? 'Click the two ends of a straight, known distance.' : 'Use a reference on the same plane as the surface.'}</p></div></div>
      <PhotoEditor image={draft.image} reference={picking ? points : (reference ? [reference.start, reference.end] : [])}
        mode={picking ? 'reference' : null} onPoint={point => setPoints(previous => previous.length === 2 ? [point] : [...previous, point])} />
    </section>
    <section className="panel aside-panel">
      <h3>Calibrate the photo</h3>
      {!picking ? <>
        <p>{reference ? `${reference.label} · ${reference.feet} ft (${reference.method})` : 'Use a known distance, such as the width of a door.'}</p>
        <Button icon="ruler" onClick={begin}>{reference ? 'Edit reference' : 'Set reference'}</Button>
        {reference && <Button variant="quiet" onClick={() => onReference(null)}>Clear reference</Button>}
      </> : <form className="stack" onSubmit={event => {
        event.preventDefault();
        if (points.length !== 2) return;
        onReference({ start: points[0], end: points[1], feet: Number(feet), method, label: label.trim() });
        setPicking(false);
      }}>
        <label>Reference label<input required maxLength={80} value={label} onChange={event => setLabel(event.target.value)} /></label>
        <label>Known distance (ft)<input required type="number" min="0.001" max="100000" step="any" value={feet}
          onChange={event => setFeet(event.target.value)} /></label>
        <label>Measurement source<select value={method} onChange={event => setMethod(event.target.value)}>
          <option value="actual">Actual measurement</option><option value="assumed">Assumed distance</option>
        </select></label>
        <Button onClick={() => setPoints([])} disabled={!points.length}>Reset points</Button>
        <div className="button-row"><Button variant="primary" type="submit" disabled={points.length !== 2}>Apply reference</Button>
          <Button onClick={() => setPicking(false)}>Cancel</Button></div>
      </form>}
      <p className="note">For a surface on a different plane or a railing with turns, enter its net measurement below.</p>
    </section>
  </div>;
}
