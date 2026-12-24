import React, { useRef, useState } from 'react';
import { basisFor, isOpening, money, number, types, withMaterial } from './model';
import { Button, Comparison, Empty, Icon, Swatch, Totals } from './ui';
import { Calibration } from './editor';

export const samples = [
  { filename: 'bungalow.jpg', name: 'California bungalow', description: 'Single-storey facade' },
  { filename: 'two-storey.jpg', name: 'Two-storey residence', description: 'Balconies, pillars and railings' },
  { filename: 'modern-kerala.jpg', name: 'Modern Kerala house', description: 'Contemporary residential exterior' },
  { filename: 'brick-rowhouse.jpg', name: 'Boston brick rowhouse', description: 'Flat brick facade and tall windows' },
  { filename: 'traditional-kerala.jpg', name: 'Traditional Kerala house', description: 'Traditional residential exterior' },
];

export function Dashboard({ projects, loaded, onCreate, onOpen, onSample }) {
  return <>
    <div className="hero">
      <div className="hero-content">
        <div className="eyebrow">EXTERIOR RENOVATION PLANNER</div>
        <h1>Plan your<br />home’s exterior</h1>
        <p>Try new finishes on your house photo, then build a material list and an itemized renovation estimate.</p>
        <Button icon="plus" variant="primary" onClick={onCreate}>New project</Button>
      </div>
      <div className="hero-image">
        <img src="/samples/bungalow.jpg" alt="Front garden and porch of a California bungalow" />
        <div className="hero-caption"><Icon name="photo" size={15} /> California bungalow</div>
      </div>
    </div>
    <section className="dashboard-section" aria-labelledby="projects-heading">
      <div className="section-heading"><h2 id="projects-heading">Your projects</h2>
        {projects.length > 0 && <span>{projects.length} saved</span>}
      </div>
      {!loaded ? <p>Loading your projects…</p> : projects.length ? <div className="project-grid">
        {projects.map(project => <button type="button" className="project-tile" key={project.id} onClick={() => onOpen(project.id)}>
          {project.has_image ?
            <img src={`/api/projects/${project.id}/image?updated=${encodeURIComponent(project.updated_at)}`} alt="" loading="lazy" /> :
            <span className="project-placeholder"><Icon name="folder" size={34} /></span>}
          <span className="project-details"><span><strong>{project.name}</strong><small>
            {project.variant_of ? 'Design variant · ' : ''}{new Date(project.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
          </small></span><Icon name="arrow" size={18} /></span>
        </button>)}
      </div> : <div className="panel"><Empty icon="folder" title="No saved projects">Create a project with your own exterior photo or start with a sample below.</Empty></div>}
    </section>
    <section className="dashboard-section" aria-labelledby="samples-heading">
      <div className="section-heading"><h2 id="samples-heading">Sample homes</h2></div>
      <div className="sample-grid">
        {samples.map(sample => <button type="button" key={sample.filename} onClick={() => onSample(sample)} className="sample-tile">
          <img src={`/samples/${sample.filename}`} alt="" loading="lazy" />
          <span><strong>{sample.name}</strong><small>{sample.description}</small></span><Icon name="arrow" size={18} />
        </button>)}
      </div>
    </section>
  </>;
}

export function UploadScreen({ draft, onFile, onSample, busy }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const drop = event => {
    event.preventDefault();
    setDragging(false);
    if (!busy && event.dataTransfer.files[0]) onFile(event.dataTransfer.files[0]);
  };
  return <div className="split-layout">
    <section className="panel editor-panel">
      {draft.image ? <>
        <div className="panel-toolbar"><div><h3>Project photograph</h3><p>{draft.image.width} × {draft.image.height} px working image</p></div>
          <Button icon="upload" onClick={() => input.current.click()}>Replace photo</Button></div>
        <div className="photo-editor"><img src={draft.image.url} alt="Uploaded house exterior" /></div>
        <div className="panel-foot"><span className="validated"><Icon name="check" size={16} /> Image validated</span><span>{draft.image.format}</span></div>
      </> : <div className={`drop-zone ${dragging ? 'dragging' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={drop}>
        <Empty icon="upload" title="Drop a house photo here" action={<Button icon="upload" variant="primary" onClick={() => input.current.click()}>Browse files</Button>}>
          JPG or PNG. Use a clear exterior view at least 480 × 240 px.
        </Empty>
      </div>}
      <input ref={input} className="file-input" aria-label="Choose house photo" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        onChange={event => { const file = event.target.files[0]; event.target.value = ''; if (file) onFile(file); }} />
    </section>
    <aside className="panel aside-panel">
      <h3>Choose a usable view</h3>
      <p>Use a well-lit, nearly straight-on view. Include the full surface you want to renovate and keep doors and windows visible.</p>
      {draft.image?.warnings.map(warning => <p className="warning" key={warning}>{warning}</p>)}
      {!draft.image && <><h4>Use a sample photo</h4><div className="stack">
        {samples.map(sample => <Button key={sample.filename} onClick={() => onSample(sample)}>{sample.name}</Button>)}
      </div></>}
    </aside>
  </div>;
}

export function MaterialsScreen({ draft, selected, setSelected, catalogue, updateRegion }) {
  const [category, setCategory] = useState('');
  const regions = draft.regions.filter(region => !isOpening(region.category));
  const active = regions.find(region => region.id === selected) || regions[0];
  const categories = [...new Set(catalogue.map(material => material.category))];
  const visible = catalogue.filter(material => (!category || material.category === category) && (!active || material.compatible.includes(active.category)));
  const assigned = new Map(catalogue.map(material => [material.id, material.name]));
  return <div className="split-layout material-layout">
    <section className="panel aside-panel">
      <div className="panel-toolbar flat">
        <div><h3>Finish catalogue</h3><p>{active ? `Compatible with ${types[active.category].toLowerCase()}` : 'Draw a surface to assign a material.'} · Illustrative INR rates</p></div>
        <label>Material category<select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      {visible.length ? <div className="materials-grid">{visible.map(material => {
        const applied = active?.assignment?.material_id === material.id;
        return <article className={applied ? 'material-card applied' : 'material-card'} key={material.id}>
          <Swatch material={material} />
          <div className="material-body">
            <small>{material.category}</small><h4>{material.name}</h4><p>{material.description}</p>
            <div className="material-rate"><strong>{money(material.material_rate)}</strong> / {material.unit}
              <small>{material.coverage} {material.basis} per {material.unit}{material.texture === 'paint' ? ' per coat' : ''}</small></div>
            <Button icon={applied ? 'check' : 'plus'} variant={applied ? 'soft' : 'secondary'}
              disabled={!active || applied} onClick={() => updateRegion(active.id, withMaterial(active, material))}>
              {applied ? 'Applied' : `Apply ${material.name}`}
            </Button>
          </div>
        </article>;
      })}</div> : <Empty icon="layers" title="No compatible finishes">Choose a different category or building region.</Empty>}
    </section>
    <aside className="panel aside-panel">
      <h3>Apply to a region</h3>
      <div className="region-list">
        {regions.map(region => <button type="button" key={region.id} className={region.id === active?.id ? 'region-row selected' : 'region-row'}
          onClick={() => { setSelected(region.id); setCategory(''); }}>
          <span className="legend-dot" /><span><strong>{region.name}</strong>
            <small>{assigned.get(region.assignment?.material_id) || region.assignment?.material_id || 'No finish applied'}</small></span>
          <Icon name="arrow" size={15} />
        </button>)}
      </div>
      {active?.assignment && <Button variant="quiet" onClick={() => updateRegion(active.id, withMaterial(active, null))}>Clear selected finish</Button>}
      <p className="note">Windows and doors are excluded from material application.</p>
    </aside>
  </div>;
}

export function PreviewScreen({ draft, preview, catalogue, generate, duplicate, goMaterials, projects, onOpen }) {
  const assigned = draft.regions.filter(region => region.assignment);
  const family = draft.variant_of || draft.id;
  const siblings = projects.filter(project => project.id === family || project.variant_of === family);
  return <div className="split-layout">
    <section className="panel editor-panel">
      <div className="panel-toolbar"><div><h3>Before and after</h3><p>Conceptual mask-based preview</p></div>
        <Button icon="compare" variant="primary" disabled={!assigned.length} onClick={generate}>{preview ? 'Regenerate' : 'Generate preview'}</Button></div>
      {preview ? <Comparison image={draft.image} preview={preview} /> :
        <div className="photo-editor"><img src={draft.image.url} alt="Original exterior before renovation" /></div>}
      <div className="panel-foot"><span>{preview ? 'Drag the divider to compare finishes.' : 'Original photograph'}</span>
        {!assigned.length && <button type="button" className="link-button" onClick={goMaterials}>Choose a finish</button>}</div>
    </section>
    <aside className="panel aside-panel">
      <h3>Selected finishes</h3>
      {assigned.length ? <ul className="finish-list">{assigned.map(region => <li key={region.id}>
        <strong>{region.name}</strong><span>{catalogue.find(item => item.id === region.assignment.material_id)?.name || region.assignment.material_id}</span>
      </li>)}</ul> : <p>No finishes assigned yet.</p>}
      {siblings.length > 1 && <label>Switch design<select value={draft.id} onChange={event => onOpen(event.target.value)}>
        {siblings.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>}
      <Button icon="copy" onClick={duplicate}>Save design variant</Button>
    </aside>
  </div>;
}

const settings = [
  ['material_rate', 'Material rate (INR)', 0, 10_000_000],
  ['labour_rate', 'Labour rate (INR)', 0, 10_000_000],
  ['waste', 'Wastage (%)', 0, 100],
  ['coverage', 'Coverage per unit', 0.001, 100_000],
  ['coats', 'Coats', 1, 12],
];

export function EstimateScreen({ draft, estimate, updateRegion, onReference, calculate, catalogue, selected }) {
  const [expanded, setExpanded] = useState(null);
  const regions = draft.regions.filter(region => !isOpening(region.category));
  return <>
    <Calibration draft={draft} onReference={onReference} />
    <section className="panel aside-panel estimate-panel">
      <div className="panel-toolbar flat">
        <div><h3>Measurements and rates</h3><p>Labour uses the installed area or length. Material wastage applies to supplies.</p></div>
        <Button icon="ruler" variant="primary" onClick={calculate}>Recalculate estimate</Button>
      </div>
      {regions.map(region => {
        const record = estimate?.rows.find(item => item.region_id === region.id);
        const material = catalogue.find(item => item.id === region.assignment?.material_id);
        return <div className={region.id === selected ? 'estimate-region voice-selected' : 'estimate-region'} key={region.id}>
          <button type="button" className="estimate-toggle" aria-expanded={expanded === region.id}
            onClick={() => setExpanded(expanded === region.id ? null : region.id)}>
            <span><strong>{region.name}</strong><small>{record?.method || types[region.category]}</small></span>
            <span>{record?.measurement == null ? 'Measurement pending' : `${number(record.measurement)} ${record.basis}`}</span>
            <span>{money(record?.total)}</span><Icon name={expanded === region.id ? 'close' : 'plus'} size={16} />
          </button>
          {expanded === region.id && <div className="rate-fields">
            <label>Net override ({basisFor(region.category)})<input type="number" min="0.001" max="100000" step="any"
              placeholder="Use photo reference" value={region.override ?? ''}
              onChange={event => updateRegion(region.id, { override: event.target.value === '' ? null : event.target.value })} /></label>
            {region.assignment && settings.filter(([key]) => key !== 'coats' || material?.texture === 'paint').map(([key, label, min, max]) =>
              <label key={key}>{label}<input type="number" min={min} max={max} step={key === 'coats' ? 1 : 'any'}
                value={region.assignment.inputs[key]}
                onChange={event => updateRegion(region.id, { assignment: { ...region.assignment,
                  inputs: { ...region.assignment.inputs, [key]: event.target.value } } })} /></label>)}
          </div>}
        </div>;
      })}
      {!regions.length && <p>Draw at least one exterior surface to calculate a measurement.</p>}
    </section>
    {estimate && <EstimateDetails estimate={estimate} />}
  </>;
}

function EstimateDetails({ estimate }) {
  return <section className="panel aside-panel estimate-panel">
    <div className="panel-toolbar flat"><div><h3>Itemized estimate</h3><p>Illustrative pricing in INR</p></div></div>
    <p className="scroll-hint">Scroll the table to see all cost columns.</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Itemized cost table"><table>
      <thead><tr>{['Region / finish', 'Net measure', 'Coverage / waste', 'Required', 'Material rate', 'Labour rate', 'Materials', 'Labour', 'Total'].map(name =>
        <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{estimate.rows.map(row => <tr key={row.region_id}>
        <td><strong>{row.region}</strong><small>{row.material || 'Unassigned'}</small></td>
        <td>{row.measurement == null ? 'Pending' : `${number(row.measurement)} ${row.basis}`}</td>
        <td>{row.material ? <>{number(row.coverage)} {row.basis}/{row.unit}<small>{number(row.waste)}% waste · {row.coats} coat(s)</small></> : '—'}</td>
        <td>{row.quantity == null ? '—' : `${number(row.quantity)} ${row.unit}`}</td>
        <td>{money(row.material_rate)}</td><td>{money(row.labour_rate)}</td><td>{money(row.material_cost)}</td>
        <td>{money(row.labour_cost)}</td><td><strong>{money(row.total)}</strong></td>
      </tr>)}</tbody>
    </table></div>
    <div className="estimate-summary">
      <div>{estimate.categories.length > 0 && <div className="table-scroll"><table>
        <thead><tr><th>Category</th><th>Materials</th><th>Labour</th><th>Total</th></tr></thead>
        <tbody>{estimate.categories.map(group => <tr key={group.category}>
          <td>{group.category}</td><td>{money(group.material_cost)}</td><td>{money(group.labour_cost)}</td><td>{money(group.total)}</td>
        </tr>)}</tbody>
      </table></div>}</div>
      <Totals estimate={estimate} />
    </div>
    {estimate.warnings.map(warning => <p className="warning" key={warning}>{warning}</p>)}
    <div className="assumptions"><h4>Assumptions</h4><ul>{estimate.assumptions.map(text => <li key={text}>{text}</li>)}</ul></div>
  </section>;
}

export function ReportScreen({ draft, preview, estimate, onDownload, toPreview }) {
  const canReport = estimate?.rows.some(row => row.total != null);
  return <>
    <div className="split-layout">
      <section className="panel editor-panel">
        <div className="panel-toolbar"><div><h3>Report images</h3><p>Original photograph and conceptual renovation</p></div></div>
        {preview ? <Comparison image={draft.image} preview={preview} /> : <Empty icon="compare" title="Preview pending"
          action={<Button onClick={toPreview}>Go to preview</Button>}>The report includes a generated preview of the saved finish assignments.</Empty>}
      </section>
      <aside className="panel aside-panel">
        <h3>Renovation report</h3>
        <p>Includes the project photo, selected finishes, quantities, category totals and measurement assumptions.</p>
        {estimate && <Totals estimate={estimate} />}
        {!canReport && <p className="warning">Price at least one finished region to create a report.</p>}
        <Button variant="primary" icon="file" onClick={onDownload} disabled={!canReport}>Download PDF</Button>
      </aside>
    </div>
    {estimate && <EstimateDetails estimate={estimate} />}
  </>;
}
